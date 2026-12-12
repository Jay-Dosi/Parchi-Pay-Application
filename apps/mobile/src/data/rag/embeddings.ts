import { getConfiguredRagApiKey, PLACEHOLDER_CONFIG_RE } from '../config';

const EMBEDDING_MODELS: Array<{ name: string; dim: number }> = [
  { name: 'gemini-embedding-2', dim: 3072 },
  { name: 'text-embedding-004', dim: 768 },
  { name: 'embedding-001', dim: 768 },
];

/** Dimension of the preferred (highest-quality) embedding model. */
export const PREFERRED_EMBEDDING_DIM = EMBEDDING_MODELS[0]!.dim;

/** Tracks whether we've already warned about a persistent embed failure this session */
let embedUnavailableWarned = false;

/** Call this to reset the session-level embed warning (e.g. after key update) */
export function resetEmbedWarning(): void {
  embedUnavailableWarned = false;
}

/** Which model index succeeded last time (cached to avoid retrying failed models) */
let workingModelIdx = 0;

export async function embedText(
  text: string,
  apiKey?: string,
  taskType: 'RETRIEVAL_DOCUMENT' | 'RETRIEVAL_QUERY' = 'RETRIEVAL_DOCUMENT',
): Promise<number[] | null> {
  const resolvedKey = apiKey ?? getConfiguredRagApiKey();
  if (!resolvedKey || PLACEHOLDER_CONFIG_RE.test(resolvedKey)) return null;
  // shadow with resolved key for the rest of the function
  apiKey = resolvedKey;

  for (let i = workingModelIdx; i < EMBEDDING_MODELS.length; i++) {
    const model = EMBEDDING_MODELS[i]!;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 8000);

    try {
      const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${model.name}:embedContent`;
      const resp = await fetch(endpoint, {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-goog-api-key': apiKey },
        body: JSON.stringify({
          model: `models/${model.name}`,
          content: { parts: [{ text }] },
          taskType,
        }),
        signal: controller.signal,
      });

      if (!resp.ok) {
        if (i < EMBEDDING_MODELS.length - 1) {
          console.info(`[RAG] ${model.name} unavailable (${resp.status}), trying fallback model`);
          continue;
        }
        if (!embedUnavailableWarned) {
          embedUnavailableWarned = true;
          console.warn('[RAG] All embedding models unavailable — using keyword-only retrieval', {
            status: resp.status,
          });
        }
        return null;
      }

      const body = (await resp.json()) as { embedding?: { values?: number[] } };
      const values = body.embedding?.values;
      if (!values || values.length !== model.dim) return null;

      if (i !== workingModelIdx) {
        workingModelIdx = i;
        console.info(`[RAG] Using embedding model: ${model.name}`);
      }
      return values;
    } catch (err) {
      if (i === EMBEDDING_MODELS.length - 1) {
        console.warn('[RAG] Embed failed', { err: err instanceof Error ? err.message : String(err) });
      }
      return null;
    } finally {
      clearTimeout(timer);
    }
  }
  return null;
}

export function cosineSimilarity(a: number[], b: number[]): number {
  if (a.length !== b.length) return 0;
  let dot = 0;
  let normA = 0;
  let normB = 0;
  for (let i = 0; i < a.length; i++) {
    dot += a[i]! * b[i]!;
    normA += a[i]! * a[i]!;
    normB += b[i]! * b[i]!;
  }
  const denom = Math.sqrt(normA) * Math.sqrt(normB);
  return denom === 0 ? 0 : dot / denom;
}

/** Keyword overlap score used as BM25-style fallback when embeddings are unavailable */
export function keywordScore(query: string, document: string): number {
  const normalize = (s: string) =>
    s
      .toLowerCase()
      .replace(/[^\wऀ-ॿ\s]/g, ' ')
      .split(/\s+/)
      .filter((t) => t.length > 1);
  const qTokens = new Set(normalize(query));
  const dTokens = normalize(document);
  if (qTokens.size === 0) return 0;
  let matches = 0;
  for (const t of dTokens) {
    if (qTokens.has(t)) matches++;
  }
  const tf = matches / (dTokens.length + 10);
  const coverage = matches / qTokens.size;
  return tf * 0.5 + coverage * 0.5;
}

/** Recency weight: today=1.0, 1 day ago=0.9, ≤3=0.7, ≤7=0.5, ≤30=0.3, older=0.1 */
export function recencyWeight(chunkDate: string | undefined, today: string): number {
  if (!chunkDate) return 0.5;
  const daysDiff = Math.round(
    (Date.parse(`${today}T00:00:00Z`) - Date.parse(`${chunkDate}T00:00:00Z`)) / 86_400_000,
  );
  if (daysDiff <= 0) return 1.0;
  if (daysDiff <= 1) return 0.9;
  if (daysDiff <= 3) return 0.7;
  if (daysDiff <= 7) return 0.5;
  if (daysDiff <= 30) return 0.3;
  return 0.1;
}
