import {
  getConfiguredSupabaseUrl,
  getConfiguredSupabaseAnonKey,
} from './syncConfig';

export interface SupabaseRow {
  [key: string]: unknown;
}

export interface SupabaseResponse<T = SupabaseRow[]> {
  data: T | null;
  error: { message: string; code?: string } | null;
}

let cachedUrl = '';
let cachedKey = '';

function getHeaders(): Record<string, string> {
  const key = cachedKey || getConfiguredSupabaseAnonKey();
  cachedKey = key;
  return {
    apikey: key,
    Authorization: `Bearer ${key}`,
    'Content-Type': 'application/json',
    Prefer: 'return=representation',
  };
}

function getBaseUrl(): string {
  if (!cachedUrl) cachedUrl = getConfiguredSupabaseUrl();
  return cachedUrl;
}

export function resetSupabaseCache(): void {
  cachedUrl = '';
  cachedKey = '';
}

export function isSupabaseConfigured(): boolean {
  return !!(getConfiguredSupabaseUrl() && getConfiguredSupabaseAnonKey());
}

export async function supabaseSelect<T = SupabaseRow>(
  table: string,
  query: string = '',
): Promise<SupabaseResponse<T[]>> {
  const url = `${getBaseUrl()}/rest/v1/${table}${query ? `?${query}` : ''}`;
  try {
    const resp = await fetch(url, { headers: getHeaders() });
    if (!resp.ok) {
      const body = await resp.text();
      return { data: null, error: { message: body, code: String(resp.status) } };
    }
    const data = (await resp.json()) as T[];
    return { data, error: null };
  } catch (err) {
    return { data: null, error: { message: err instanceof Error ? err.message : 'Network error' } };
  }
}

export async function supabaseUpsert<T = SupabaseRow>(
  table: string,
  rows: T[],
  onConflict: string,
): Promise<SupabaseResponse<T[]>> {
  if (rows.length === 0) return { data: [], error: null };
  const url = `${getBaseUrl()}/rest/v1/${table}?on_conflict=${onConflict}`;
  try {
    const resp = await fetch(url, {
      method: 'POST',
      headers: {
        ...getHeaders(),
        Prefer: 'resolution=merge-duplicates,return=representation',
      },
      body: JSON.stringify(rows),
    });
    if (!resp.ok) {
      const body = await resp.text();
      return { data: null, error: { message: body, code: String(resp.status) } };
    }
    const data = (await resp.json()) as T[];
    return { data, error: null };
  } catch (err) {
    return { data: null, error: { message: err instanceof Error ? err.message : 'Network error' } };
  }
}
