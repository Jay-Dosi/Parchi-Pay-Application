import {
  buildSchemaSystemPrompt,
  parseAndSanitizeAssistJson,
  redactPiiForAi,
  sanitizeAssistSuggestion,
  type AssistParseContext,
  type AssistSuggestion,
} from '@parchi/core';
import { z } from 'zod';
import {
  DEFAULT_GEMINI_MODEL,
  DEFAULT_LLM_TIMEOUT_MS,
  PLACEHOLDER_CONFIG_RE,
  isLlmConfigured,
  type LlmConfig,
} from './config';

export { buildSchemaSystemPrompt, redactPiiForAi, sanitizeAssistSuggestion };
export type { AssistParseContext, AssistSuggestion };

export const AssistDeductionItemSchema = z.object({
  key: z.string().min(1),
  action: z.enum(['set', 'remove']).default('set'),
  basis: z
    .enum([
      'per_quintal',
      'percent_of_gross',
      'per_bag',
      'flat',
      'per_bag_weight',
      'percent_of_weight',
      'flat_weight',
    ])
    .optional(),
  rate: z.number().nonnegative().optional(),
  bags: z.number().int().nonnegative().optional(),
});

export type AssistDeductionItem = z.infer<typeof AssistDeductionItemSchema>;

export const AssistSuggestionSchema = z.object({
  farmerId: z.string().optional(),
  farmerName: z.string().optional(),
  village: z.string().optional(),
  commodity: z.string().optional(),
  quintals: z.number().nonnegative().optional(),
  kilos: z.number().nonnegative().optional(),
  bags: z.number().int().nonnegative().optional(),
  bhavRupees: z.number().positive().optional(),
  cashAdvanceRupees: z.number().nonnegative().optional(),
  removeCash: z.boolean().optional(),
  upiHint: z.boolean().optional(),
  deductions: z.array(AssistDeductionItemSchema).optional(),
  previousBalanceRupees: z.number().nonnegative().optional(),
  unresolvedCharges: z
    .array(
      z.object({
        label: z.string().min(1),
        amountRupees: z.number().nonnegative().optional(),
      }),
    )
    .optional(),
});

function buildCompactContext(context: AssistParseContext): AssistParseContext {
  return {
    ...(context.farmers
      ? {
          farmers: context.farmers.map((f) => ({
            id: f.id,
            nameHi: f.nameHi,
            nameEn: f.nameEn,
            aliases: f.aliases,
            village: f.village,
            phone: '',
            upiVpa: '',
            createdAt: f.createdAt,
          })),
        }
      : {}),
    ...(context.commodities ? { commodities: context.commodities } : {}),
    ...(context.rateCard ? { rateCard: context.rateCard } : {}),
  };
}

/**
 * Calls either a configured backend (`EXPO_PUBLIC_AI_BACKEND_URL`) or Gemini 3.5 Flash-Lite
 * directly using the pre-configured build key (`EXPO_PUBLIC_GEMINI_API_KEY`).
 * No API key prompt or input exists on the phone UI.
 */
export async function runLlmAssistParse(
  text: string,
  cfg: LlmConfig,
  context: AssistParseContext = {},
): Promise<
  | { ok: true; suggestion: AssistSuggestion; provider: 'gemini'; model: string }
  | { ok: false; code: 'key_not_set' | 'unavailable' }
> {
  if (!isLlmConfigured(cfg)) {
    return { ok: false, code: 'key_not_set' };
  }

  const rawBackendUrl = (cfg.backendUrl ?? '').trim().replace(/\/+$/, '');
  const backendUrl = rawBackendUrl && !PLACEHOLDER_CONFIG_RE.test(rawBackendUrl) ? rawBackendUrl : '';
  const rawApiKey = (cfg.apiKey ?? '').trim();
  const apiKey = rawApiKey && !PLACEHOLDER_CONFIG_RE.test(rawApiKey) ? rawApiKey : '';

  const model = cfg.llmModel.trim() || DEFAULT_GEMINI_MODEL;
  const sanitisedText = redactPiiForAi(text);
  const compactContext = buildCompactContext(context);

  console.info('[Gemini] Input', {
    model,
    rawLength: text.length,
    redactedText: sanitisedText.slice(0, 200),
    farmers: compactContext.farmers?.length ?? 0,
    commodities: compactContext.commodities?.length ?? 0,
    rateCardHeads: compactContext.rateCard?.heads?.length ?? 0,
  });

  const controller = new AbortController();
  const timeoutMs = cfg.llmTimeoutMs || DEFAULT_LLM_TIMEOUT_MS;
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    if (backendUrl) {
      const startedAt = Date.now();
      console.info('[Gemini] API call', { model, route: 'backend' });
      const resp = await fetch(`${backendUrl}/api/assist-parse`, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
        },
        body: JSON.stringify({
          text: sanitisedText,
          model,
          context: compactContext,
        }),
        signal: controller.signal,
      });

      if (resp.status === 503) {
        console.info('[Gemini] API result', {
          model,
          route: 'backend',
          status: resp.status,
          durationMs: Date.now() - startedAt,
          ok: false,
        });
        return { ok: false, code: 'key_not_set' };
      }
      if (!resp.ok) {
        console.info('[Gemini] API result', {
          model,
          route: 'backend',
          status: resp.status,
          durationMs: Date.now() - startedAt,
          ok: false,
        });
        return { ok: false, code: 'unavailable' };
      }

      const body = (await resp.json()) as {
        ok?: boolean;
        suggestion?: unknown;
        model?: string;
      };
      const parsed = AssistSuggestionSchema.safeParse(body.suggestion);
      if (!parsed.success) {
        console.info('[Gemini] API result', {
          model,
          route: 'backend',
          status: resp.status,
          durationMs: Date.now() - startedAt,
          ok: false,
          error: 'invalid_schema',
        });
        return { ok: false, code: 'unavailable' };
      }

      const suggestion = sanitizeAssistSuggestion(parsed.data as AssistSuggestion, context);
      console.info('[Gemini] Schema filled', {
        model: body.model?.trim() || model,
        route: 'backend',
        status: resp.status,
        durationMs: Date.now() - startedAt,
        ok: true,
        suggestion,
      });
      return {
        ok: true,
        suggestion,
        provider: 'gemini',
        model: body.model?.trim() || model,
      };
    }

    // Standalone direct Gemini API call — tries all configured keys in order
    const keysToTry = (cfg.apiKeys && cfg.apiKeys.length > 0 ? cfg.apiKeys : [apiKey]).filter(Boolean);
    const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`;
    const systemPrompt = buildSchemaSystemPrompt(compactContext);

    for (let keyIdx = 0; keyIdx < keysToTry.length; keyIdx++) {
      const currentKey = keysToTry[keyIdx]!;
      const isLastKey = keyIdx === keysToTry.length - 1;
      const startedAt = Date.now();
      console.info('[Gemini] API call', { model, route: 'direct', keyIndex: keyIdx });

      const resp = await fetch(endpoint, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          'x-goog-api-key': currentKey,
        },
        body: JSON.stringify({
          systemInstruction: {
            parts: [{ text: systemPrompt }],
          },
          contents: [
            {
              role: 'user',
              parts: [{ text: `Transcript:\n${sanitisedText}` }],
            },
          ],
          generationConfig: {
            temperature: 0,
            maxOutputTokens: 800,
            responseMimeType: 'application/json',
          },
        }),
        signal: controller.signal,
      });

      if (!resp.ok) {
        console.info('[Gemini] API result', {
          model,
          route: 'direct',
          keyIndex: keyIdx,
          status: resp.status,
          durationMs: Date.now() - startedAt,
          ok: false,
          rotating: !isLastKey,
        });
        if (!isLastKey) continue;
        return { ok: false, code: 'unavailable' };
      }

      const body = (await resp.json()) as {
        candidates?: Array<{
          content?: {
            parts?: Array<{ text?: string }>;
          };
        }>;
      };
      const rawText = body.candidates?.[0]?.content?.parts
        ?.map((p) => p.text ?? '')
        .join('')
        .trim();

      console.info('[Gemini] Raw response', {
        route: 'direct',
        keyIndex: keyIdx,
        durationMs: Date.now() - startedAt,
        rawText: (rawText ?? '').slice(0, 500),
      });

      const sanitized = parseAndSanitizeAssistJson(rawText, context);
      if (!sanitized) {
        console.info('[Gemini] API result', {
          model,
          route: 'direct',
          keyIndex: keyIdx,
          status: resp.status,
          durationMs: Date.now() - startedAt,
          ok: false,
          error: 'invalid_schema_json',
        });
        return { ok: false, code: 'unavailable' };
      }
      const parsed = AssistSuggestionSchema.safeParse(sanitized);
      if (!parsed.success) {
        console.info('[Gemini] API result', {
          model,
          route: 'direct',
          keyIndex: keyIdx,
          status: resp.status,
          durationMs: Date.now() - startedAt,
          ok: false,
          error: 'invalid_schema',
        });
        return { ok: false, code: 'unavailable' };
      }

      console.info('[Gemini] Schema filled', {
        model,
        route: 'direct',
        keyIndex: keyIdx,
        status: resp.status,
        durationMs: Date.now() - startedAt,
        ok: true,
        suggestion: parsed.data,
      });
      return {
        ok: true,
        suggestion: parsed.data as AssistSuggestion,
        provider: 'gemini',
        model,
      };
    }

    return { ok: false, code: 'unavailable' };
  } catch (err) {
    console.info('[Gemini] API result', {
      ok: false,
      error: err instanceof Error ? err.message : 'Gemini request failed',
    });
    return { ok: false, code: 'unavailable' };
  } finally {
    clearTimeout(timer);
  }
}
