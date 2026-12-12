import * as SecureStore from 'expo-secure-store';
import { z } from 'zod';
import { DEFAULT_LLM_TIMEOUT_MS, isLlmConfigured, type LlmConfig } from './config';

const AI_KEY_STORAGE_KEY = 'parchi_anthropic_api_key_v1';

export const AssistSuggestionSchema = z.object({
  farmerName: z.string().optional(),
  commodity: z.string().optional(),
  quintals: z.number().nonnegative().optional(),
  kilos: z.number().nonnegative().optional(),
  bhavRupees: z.number().positive().optional(),
  bags: z.number().int().nonnegative().optional(),
  cashAdvanceRupees: z.number().nonnegative().optional(),
  village: z.string().optional(),
});

export type AssistSuggestion = z.infer<typeof AssistSuggestionSchema>;

const SYSTEM_PROMPT = `You extract structured mandi grain settlement fields from a Hindi/Hinglish spoken transcript.
Return ONLY valid JSON matching this schema, with no markdown fences and no totals:
{
  "farmerName": string (optional),
  "commodity": one of ["soyabean","gehu","chana","makka","lehsun","pyaz","masoor","sarson","tuar","moong","urad"] (optional),
  "quintals": number (optional),
  "kilos": number (optional),
  "bhavRupees": number (optional),
  "bags": integer (optional),
  "cashAdvanceRupees": number (optional),
  "village": string (optional)
}
Never guess missing values. Omit uncertain fields.`;

let memoryFallbackKey = '';

export async function getStoredAiApiKey(): Promise<string> {
  try {
    const val = await SecureStore.getItemAsync(AI_KEY_STORAGE_KEY);
    return val ?? '';
  } catch {
    return memoryFallbackKey;
  }
}

export async function setStoredAiApiKey(apiKey: string): Promise<void> {
  const trimmed = apiKey.trim();
  memoryFallbackKey = trimmed;
  try {
    if (!trimmed) {
      await SecureStore.deleteItemAsync(AI_KEY_STORAGE_KEY);
    } else {
      await SecureStore.setItemAsync(AI_KEY_STORAGE_KEY, trimmed);
    }
  } catch {
    // Fallback used in non-Expo Node test environment
  }
}

export function redactPiiForAi(rawText: string): string {
  return rawText
    .replace(/\b\d{10}\b/g, '[PHONE]')
    .replace(/[a-zA-Z0-9._-]+@[a-zA-Z0-9.-]+/g, '[VPA]');
}

export async function runLlmAssistParse(
  text: string,
  cfg: LlmConfig,
): Promise<{ ok: true; suggestion: AssistSuggestion } | { ok: false; code: 'key_not_set' | 'unavailable' }> {
  if (!isLlmConfigured(cfg)) {
    return { ok: false, code: 'key_not_set' };
  }

  const sanitisedText = redactPiiForAi(text);
  const controller = new AbortController();
  const timeoutMs = cfg.llmTimeoutMs || DEFAULT_LLM_TIMEOUT_MS;
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const resp = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'x-api-key': cfg.anthropicApiKey,
        'anthropic-version': '2023-06-01',
      },
      body: JSON.stringify({
        model: cfg.llmModel,
        max_tokens: 400,
        temperature: 0,
        system: SYSTEM_PROMPT,
        messages: [{ role: 'user', content: sanitisedText }],
      }),
      signal: controller.signal,
    });

    if (!resp.ok) {
      return { ok: false, code: 'unavailable' };
    }

    const body = (await resp.json()) as {
      content?: Array<{ type: string; text?: string }>;
    };
    const rawText = body.content?.find((c) => c.type === 'text')?.text?.trim();
    if (!rawText) {
      return { ok: false, code: 'unavailable' };
    }

    const jsonStr = rawText.replace(/^```json\s*/i, '').replace(/```$/i, '').trim();
    const parsed = AssistSuggestionSchema.safeParse(JSON.parse(jsonStr));
    if (!parsed.success) {
      return { ok: false, code: 'unavailable' };
    }

    return { ok: true, suggestion: parsed.data };
  } catch {
    return { ok: false, code: 'unavailable' };
  } finally {
    clearTimeout(timer);
  }
}
