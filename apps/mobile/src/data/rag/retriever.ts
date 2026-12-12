import { getConfiguredRagApiKey } from '../config';
import type { DbAdapter } from '../db';
import { type RagChunk } from './chunker';
import { cosineSimilarity, embedText, keywordScore, PREFERRED_EMBEDDING_DIM, recencyWeight } from './embeddings';

export interface RetrievedChunk {
  chunk: RagChunk;
  score: number;
  semanticScore: number;
  keywordScore: number;
}

interface StoredRow {
  id: string;
  chunk_type: string;
  ref_id: string;
  chunk_text: string;
  embedding: string | null;
  metadata_json: string;
  embedded_at: string | null;
  embedding_dim: number | null;
}

/** Upsert chunks into rag_index, embedding new/changed ones via Gemini API */
export async function indexChunks(db: DbAdapter, chunks: RagChunk[]): Promise<void> {
  const apiKey = getConfiguredRagApiKey();
  const now = new Date().toISOString();

  const existing = await db.all<{ id: string; chunk_text: string; embedded_at: string | null; embedding_dim: number | null }>(
    'SELECT id, chunk_text, embedded_at, embedding_dim FROM rag_index',
  );
  const existingMap = new Map(existing.map((r) => [r.id, r]));

  let embeddedCount = 0;
  let embedFailed = false;
  for (const chunk of chunks) {
    const prev = existingMap.get(chunk.id);
    const textChanged = !prev || prev.chunk_text !== chunk.text;
    // Re-embed if text changed, never embedded, or stored with a different (stale) dimension
    const dimMismatch = prev?.embedding_dim != null && prev.embedding_dim !== PREFERRED_EMBEDDING_DIM;
    const needsEmbed = !embedFailed && (textChanged || !prev?.embedded_at || dimMismatch);

    let embeddingJson: string | null = null;
    let embeddedAt: string | null = prev?.embedded_at ?? null;
    let embeddingDim: number | null = prev?.embedding_dim ?? null;

    if (needsEmbed) {
      const vec = await embedText(chunk.text, apiKey, 'RETRIEVAL_DOCUMENT');
      if (vec) {
        embeddingJson = JSON.stringify(vec);
        embeddedAt = now;
        embeddingDim = vec.length;
        embeddedCount++;
      } else {
        embedFailed = true;
      }
    }

    const metaJson = JSON.stringify(chunk.metadata);
    if (prev) {
      await db.run(
        `UPDATE rag_index SET
           chunk_text = ?,
           embedding = COALESCE(?, embedding),
           embedding_dim = COALESCE(?, embedding_dim),
           metadata_json = ?,
           embedded_at = COALESCE(?, embedded_at)
         WHERE id = ?`,
        [chunk.text, embeddingJson, embeddingDim, metaJson, embeddedAt, chunk.id],
      );
    } else {
      await db.run(
        'INSERT INTO rag_index (id, chunk_type, ref_id, chunk_text, embedding, embedding_dim, metadata_json, created_at, embedded_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
        [chunk.id, chunk.chunkType, chunk.refId, chunk.text, embeddingJson, embeddingDim, metaJson, now, embeddedAt],
      );
    }
  }

  console.info('[RAG] Index updated', { total: chunks.length, newlyEmbedded: embeddedCount, preferredDim: PREFERRED_EMBEDDING_DIM });
}

/** Retrieve top-K chunks most relevant to the question */
export async function retrieveChunks(
  db: DbAdapter,
  question: string,
  today: string,
  topK = 5,
): Promise<RetrievedChunk[]> {
  try {
    const apiKey = getConfiguredRagApiKey();

    const rows = await db.all<StoredRow>(
      'SELECT id, chunk_type, ref_id, chunk_text, embedding, embedding_dim, metadata_json, embedded_at FROM rag_index ORDER BY created_at DESC LIMIT 300',
    );
    if (rows.length === 0) return [];

    // Embed the query (null if offline/unconfigured — falls back to keyword scoring)
    const queryEmbedding = await embedText(question, apiKey, 'RETRIEVAL_QUERY');

    const scored: RetrievedChunk[] = rows.map((row) => {
      const metadata = JSON.parse(row.metadata_json) as RagChunk['metadata'];
      const chunk: RagChunk = {
        id: row.id,
        chunkType: row.chunk_type as RagChunk['chunkType'],
        refId: row.ref_id,
        text: row.chunk_text,
        metadata,
      };

      let semScore = 0;
      if (queryEmbedding && row.embedding) {
        // Skip cosine if the stored embedding was created with a different model dimension
        const dimMatch = !row.embedding_dim || row.embedding_dim === queryEmbedding.length;
        if (dimMatch) {
          try {
            const docEmb = JSON.parse(row.embedding) as number[];
            semScore = cosineSimilarity(queryEmbedding, docEmb);
          } catch {
            semScore = 0;
          }
        }
      }

      const kwScore = keywordScore(question, row.chunk_text);
      const rWeight = recencyWeight(metadata.date, today);

      // Reranking: semantic-first when embeddings available, keyword+recency otherwise
      const score = queryEmbedding
        ? 0.60 * semScore + 0.25 * kwScore + 0.15 * rWeight
        : 0.50 * kwScore + 0.50 * rWeight;

      return { chunk, score, semanticScore: semScore, keywordScore: kwScore };
    });

    scored.sort((a, b) => b.score - a.score);
    const top = scored.slice(0, topK);

    console.info('[RAG] Retrieved', {
      question: question.slice(0, 60),
      total: rows.length,
      hasEmbeddings: queryEmbedding !== null,
      top: top.map((r) => ({ id: r.chunk.id, score: r.score.toFixed(3) })),
    });

    return top;
  } catch (err) {
    console.warn('[RAG] retrieveChunks error', { err: err instanceof Error ? err.message : String(err) });
    return [];
  }
}
