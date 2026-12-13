export const DEFAULT_GEMINI_MODEL = 'gemini-3.5-flash-lite';

const VALID_GEMINI_PREFIX_RE = /^gemini-/i;

export function resolveGeminiModel(model?: string): string {
  const trimmed = (model ?? '').trim();
  if (!trimmed || !VALID_GEMINI_PREFIX_RE.test(trimmed)) return DEFAULT_GEMINI_MODEL;
  return trimmed;
}

export interface AndroidSettings {
  offlineMic: boolean;
  appLock: boolean;
  aiAssistEnabled: boolean;
  aiModel: string;
  aiAutoParseOnStt: boolean;
  thermalBluetooth: boolean;
  lastBackupAt?: string;
}

export const DEFAULT_ANDROID_SETTINGS: AndroidSettings = {
  offlineMic: false,
  appLock: false,
  aiAssistEnabled: true,
  aiModel: DEFAULT_GEMINI_MODEL,
  aiAutoParseOnStt: true,
  thermalBluetooth: false,
};

export interface LlmConfig {
  llmAssistEnabled: boolean;
  apiKey?: string;
  /** All available API keys for rotation; falls back to [apiKey] when absent. */
  apiKeys?: string[];
  backendUrl?: string;
  llmModel: string;
  llmTimeoutMs: number;
}

export const DEFAULT_LLM_TIMEOUT_MS = 4000;

export const PLACEHOLDER_CONFIG_RE = /placeholder|your[-_ ]?key|your[-_ ]?gemini|your-pc-ip|your-backend|xxxx|changeme/i;

export function getConfiguredGeminiApiKey(): string {
  const raw = (process.env.EXPO_PUBLIC_GEMINI_API_KEY ?? '').trim();
  if (!raw || PLACEHOLDER_CONFIG_RE.test(raw)) return '';
  return raw;
}

/** Returns all configured Gemini API keys (primary + _1 + _2), skipping blanks/placeholders. */
export function getGeminiApiKeys(): string[] {
  const candidates = [
    process.env.EXPO_PUBLIC_GEMINI_API_KEY,
    process.env.EXPO_PUBLIC_GEMINI_API_KEY_1,
    process.env.EXPO_PUBLIC_GEMINI_API_KEY_2,
  ];
  return candidates
    .map((k) => (k ?? '').trim())
    .filter((k) => k.length > 0 && !PLACEHOLDER_CONFIG_RE.test(k));
}

/** API key for the RAG pipeline (embeddings + LLM answering). Falls back to main Gemini key. */
export function getConfiguredRagApiKey(): string {
  const ragRaw = (process.env.EXPO_PUBLIC_RAG_GEMINI_API_KEY ?? '').trim();
  if (ragRaw && !PLACEHOLDER_CONFIG_RE.test(ragRaw)) return ragRaw;
  return getConfiguredGeminiApiKey();
}

/** LLM model used for RAG answers. Defaults to gemini-3.5-flash-lite. */
export function getRagModel(): string {
  const raw = (process.env.EXPO_PUBLIC_RAG_MODEL ?? '').trim();
  if (raw && !PLACEHOLDER_CONFIG_RE.test(raw)) return raw;
  return 'gemini-3.5-flash-lite';
}

export function getConfiguredAiBackendUrl(): string {
  const raw = (process.env.EXPO_PUBLIC_AI_BACKEND_URL ?? '').trim();
  if (!raw || PLACEHOLDER_CONFIG_RE.test(raw)) return '';
  return raw.replace(/\/+$/, '');
}

export function isLlmConfigured(cfg: {
  llmAssistEnabled?: boolean;
  apiKey?: string;
  backendUrl?: string;
}): boolean {
  const url = (cfg.backendUrl ?? '').trim();
  if (url && !PLACEHOLDER_CONFIG_RE.test(url)) return true;
  const key = (cfg.apiKey ?? '').trim();
  if (key && !PLACEHOLDER_CONFIG_RE.test(key)) return true;
  return false;
}

/**
 * Fixed-offset IST date (UTC + 5:30; India has no DST).
 * Avoids Intl timezone bugs on Hermes.
 */
export function getIstDate(date: Date = new Date()): string {
  return new Date(date.getTime() + 330 * 60000).toISOString().slice(0, 10);
}

export function formatSlipDateCode(mandiDate: string): string {
  const [y, m, d] = mandiDate.split('-');
  return `${(y ?? '').slice(-2)}${m ?? '01'}${d ?? '01'}`;
}
