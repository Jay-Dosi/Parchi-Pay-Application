import { existsSync, readFileSync } from 'node:fs';
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  buildSchemaSystemPrompt,
  parseAndSanitizeAssistJson,
  redactPiiForAi,
  type AssistParseContext,
  type AssistSuggestion,
} from '@parchi/core';

export const DEFAULT_GEMINI_MODEL = 'gemini-3.5-flash-lite';
const DEFAULT_PORT = 8787;
const DEFAULT_TIMEOUT_MS = 4500;
const MAX_BODY_BYTES = 256 * 1024;
const PLACEHOLDER_KEY_RE = /placeholder|your[-_ ]?key|xxxx|changeme/i;

export function isValidGeminiKey(key: string | undefined): boolean {
  const trimmed = (key ?? '').trim();
  if (!trimmed) return false;
  return !PLACEHOLDER_KEY_RE.test(trimmed);
}

/**
 * Lightweight zero-dependency .env loader that populates `process.env` only
 * for keys not already set in the environment.
 */
export function loadDotEnv(filePaths: string[]): void {
  for (const filePath of filePaths) {
    if (!existsSync(filePath)) continue;
    const content = readFileSync(filePath, 'utf8');
    for (const rawLine of content.split(/\r?\n/)) {
      const line = rawLine.trim();
      if (!line || line.startsWith('#')) continue;
      const eqIdx = line.indexOf('=');
      if (eqIdx <= 0) continue;
      const key = line.slice(0, eqIdx).trim();
      let val = line.slice(eqIdx + 1).trim();
      if (
        (val.startsWith('"') && val.endsWith('"')) ||
        (val.startsWith("'") && val.endsWith("'"))
      ) {
        val = val.slice(1, -1);
      }
      if (!process.env[key]) {
        process.env[key] = val;
      }
    }
  }
}

export interface ServerConfig {
  geminiApiKey?: string;
  defaultModel?: string;
  timeoutMs?: number;
  fetchImpl?: typeof fetch;
}

export type GeminiParseOutcome =
  | { ok: true; suggestion: AssistSuggestion; provider: 'gemini'; model: string }
  | { ok: false; statusCode: number; code: 'key_not_set' | 'bad_request' | 'unavailable'; error: string };

export async function callGeminiSchemaMatch(
  payload: {
    text: string;
    model?: string;
    context?: AssistParseContext;
  },
  cfg: ServerConfig,
): Promise<GeminiParseOutcome> {
  const apiKey = (cfg.geminiApiKey ?? '').trim();
  if (!isValidGeminiKey(apiKey)) {
    return {
      ok: false,
      statusCode: 503,
      code: 'key_not_set',
      error: 'GEMINI_API_KEY is not configured on backend server',
    };
  }

  const trimmedText = payload.text.trim();
  if (!trimmedText) {
    return {
      ok: false,
      statusCode: 400,
      code: 'bad_request',
      error: 'Transcript text is required',
    };
  }

  const model = (payload.model ?? cfg.defaultModel ?? DEFAULT_GEMINI_MODEL).trim() || DEFAULT_GEMINI_MODEL;
  const context = payload.context ?? {};
  const systemPrompt = buildSchemaSystemPrompt(context);
  const sanitisedText = redactPiiForAi(trimmedText);
  const timeoutMs = cfg.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  const fetchFn = cfg.fetchImpl ?? globalThis.fetch;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  const startedAt = Date.now();

  try {
    const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`;
    console.info('[Gemini] API call', { model });
    const resp = await fetchFn(endpoint, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'x-goog-api-key': apiKey,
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
        status: resp.status,
        durationMs: Date.now() - startedAt,
        ok: false,
      });
      return {
        ok: false,
        statusCode: 502,
        code: 'unavailable',
        error: `Gemini upstream error (${resp.status})`,
      };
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

    const suggestion = parseAndSanitizeAssistJson(rawText, context);
    if (!suggestion) {
      console.info('[Gemini] API result', {
        model,
        status: resp.status,
        durationMs: Date.now() - startedAt,
        ok: false,
        error: 'invalid_schema_json',
      });
      return {
        ok: false,
        statusCode: 502,
        code: 'unavailable',
        error: 'Gemini returned invalid schema JSON',
      };
    }

    console.info('[Gemini] Schema filled', {
      model,
      status: resp.status,
      durationMs: Date.now() - startedAt,
      ok: true,
      suggestion,
    });
    return { ok: true, suggestion, provider: 'gemini', model };
  } catch (err) {
    console.info('[Gemini] API result', {
      model,
      durationMs: Date.now() - startedAt,
      ok: false,
      error: err instanceof Error ? err.message : 'Gemini request failed',
    });
    return {
      ok: false,
      statusCode: 502,
      code: 'unavailable',
      error: err instanceof Error ? err.message : 'Gemini request failed',
    };
  } finally {
    clearTimeout(timer);
  }
}

function sendJson(res: ServerResponse, statusCode: number, data: unknown): void {
  const body = JSON.stringify(data);
  res.writeHead(statusCode, {
    'content-type': 'application/json; charset=utf-8',
    'access-control-allow-origin': '*',
    'access-control-allow-methods': 'GET, POST, OPTIONS',
    'access-control-allow-headers': 'content-type',
  });
  res.end(body);
}

async function readJsonBody(req: IncomingMessage): Promise<unknown> {
  const chunks: Buffer[] = [];
  let total = 0;
  for await (const chunk of req) {
    const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    total += buf.length;
    if (total > MAX_BODY_BYTES) {
      throw new Error('Request payload too large');
    }
    chunks.push(buf);
  }
  const text = Buffer.concat(chunks).toString('utf8').trim();
  if (!text) return {};
  return JSON.parse(text);
}

export function createAssistServer(cfg: ServerConfig = {}): Server {
  const resolveCfg = (): ServerConfig => ({
    geminiApiKey: cfg.geminiApiKey ?? process.env.GEMINI_API_KEY,
    defaultModel: cfg.defaultModel ?? process.env.GEMINI_MODEL ?? DEFAULT_GEMINI_MODEL,
    timeoutMs: cfg.timeoutMs ?? DEFAULT_TIMEOUT_MS,
    fetchImpl: cfg.fetchImpl,
  });

  return createServer(async (req, res) => {
    const method = req.method ?? 'GET';
    const urlPath = (req.url ?? '/').split('?')[0];

    if (method === 'OPTIONS') {
      res.writeHead(204, {
        'access-control-allow-origin': '*',
        'access-control-allow-methods': 'GET, POST, OPTIONS',
        'access-control-allow-headers': 'content-type',
      });
      res.end();
      return;
    }

    if (method === 'GET' && urlPath === '/health') {
      const activeCfg = resolveCfg();
      sendJson(res, 200, {
        ok: true,
        provider: 'gemini',
        model: activeCfg.defaultModel,
        configured: isValidGeminiKey(activeCfg.geminiApiKey),
      });
      return;
    }

    if (method === 'POST' && urlPath === '/api/assist-parse') {
      let body: unknown;
      try {
        body = await readJsonBody(req);
      } catch {
        sendJson(res, 400, {
          ok: false,
          code: 'bad_request',
          error: 'Invalid JSON request body',
        });
        return;
      }

      if (!body || typeof body !== 'object' || typeof (body as { text?: unknown }).text !== 'string') {
        sendJson(res, 400, {
          ok: false,
          code: 'bad_request',
          error: 'Expected JSON body with string "text"',
        });
        return;
      }

      const typed = body as {
        text: string;
        model?: string;
        context?: AssistParseContext;
      };
      const result = await callGeminiSchemaMatch(typed, resolveCfg());
      if (!result.ok) {
        const failure = result as { ok: false; statusCode: number; code: string; error: string };
        sendJson(res, failure.statusCode, {
          ok: false,
          code: failure.code,
          error: failure.error,
        });
        return;
      }

      sendJson(res, 200, {
        ok: true,
        suggestion: result.suggestion,
        provider: result.provider,
        model: result.model,
      });
      return;
    }

    sendJson(res, 404, { ok: false, error: 'Not found' });
  });
}

const isEntrypoint = (() => {
  try {
    return resolve(process.argv[1] ?? '') === resolve(fileURLToPath(import.meta.url));
  } catch {
    return false;
  }
})();

if (isEntrypoint) {
  const here = dirname(fileURLToPath(import.meta.url));
  const serverRoot = resolve(here, '..');
  const repoRoot = resolve(serverRoot, '..', '..');
  loadDotEnv([resolve(serverRoot, '.env'), resolve(repoRoot, '.env')]);

  const port = Number(process.env.PORT || DEFAULT_PORT);
  const server = createAssistServer();
  server.listen(port, '0.0.0.0', () => {
    const keyReady = isValidGeminiKey(process.env.GEMINI_API_KEY);
    console.log(
      `[Parchi AI Backend] Listening on http://0.0.0.0:${port} (model=${process.env.GEMINI_MODEL || DEFAULT_GEMINI_MODEL}, keyConfigured=${keyReady})`,
    );
  });
}
