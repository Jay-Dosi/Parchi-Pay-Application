const PLACEHOLDER_RE = /placeholder|your[-_ ]?url|your[-_ ]?key|xxxx|changeme/i;

export function getConfiguredSupabaseUrl(): string {
  const raw = (process.env.EXPO_PUBLIC_SUPABASE_URL ?? '').trim();
  if (!raw || PLACEHOLDER_RE.test(raw)) return '';
  return raw.replace(/\/+$/, '');
}

export function getConfiguredSupabaseAnonKey(): string {
  const raw = (process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY ?? '').trim();
  if (!raw || PLACEHOLDER_RE.test(raw)) return '';
  return raw;
}
