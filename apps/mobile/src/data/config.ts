export interface AndroidSettings {
  offlineMic: boolean;
  appLock: boolean;
  aiAssistEnabled: boolean;
  aiModel: string;
  thermalBluetooth: boolean;
  lastBackupAt?: string;
}

export const DEFAULT_ANDROID_SETTINGS: AndroidSettings = {
  offlineMic: false,
  appLock: false,
  aiAssistEnabled: false,
  aiModel: 'claude-haiku-5-5',
  thermalBluetooth: false,
};

export interface LlmConfig {
  llmAssistEnabled: boolean;
  anthropicApiKey: string;
  llmModel: string;
  llmTimeoutMs: number;
}

export const DEFAULT_LLM_TIMEOUT_MS = 4000;

export const PLACEHOLDER_KEY_RE = /placeholder|your[-_ ]?key|xxxx|changeme/i;

export function isLlmConfigured(cfg: { llmAssistEnabled: boolean; anthropicApiKey: string }): boolean {
  if (!cfg.llmAssistEnabled) return false;
  const key = cfg.anthropicApiKey.trim();
  if (!key) return false;
  if (PLACEHOLDER_KEY_RE.test(key)) return false;
  return true;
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
