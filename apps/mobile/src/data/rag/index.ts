export { buildAllChunks, type RagChunk } from './chunker';
export { cosineSimilarity, embedText, keywordScore, recencyWeight } from './embeddings';
export { indexChunks, retrieveChunks, type RetrievedChunk } from './retriever';

import { getIstDate } from '../config';
import type { DbAdapter } from '../db';
import { buildAllChunks } from './chunker';
import { indexChunks } from './retriever';

/** Build all chunks from current DB state and embed them. Safe to call repeatedly — only re-embeds changed chunks. */
export async function rebuildRagIndex(db: DbAdapter): Promise<void> {
  const today = getIstDate();
  const chunks = await buildAllChunks(db, today);
  await indexChunks(db, chunks);
}
