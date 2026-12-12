import {
  formatINR,
  formatKhataFarmerBalance,
  formatKhataTodayCount,
  parseKhataQuery,
  type Farmer,
  type KhataQueryIntent,
} from '@parchi/core';
import {
  getConfiguredAiBackendUrl,
  getConfiguredRagApiKey,
  getIstDate,
  isLlmConfigured,
  PLACEHOLDER_CONFIG_RE,
  getRagModel,
} from '../config';
import type { DbAdapter } from '../db';
import { buildAllChunks } from '../rag/chunker';
import { indexChunks, retrieveChunks, type RetrievedChunk } from '../rag/retriever';
import { listFarmers } from '../services/store';
import { getFarmerLedger } from './farmers';

export interface KhataQaResult {
  intent: KhataQueryIntent | 'RAG';
  answerHi: string;
  answerEn: string;
  needsClarification: boolean;
  source?: 'gemini' | 'local';
}

function addDaysIst(baseDate: string, deltaDays: number): string {
  const ms = Date.parse(`${baseDate}T00:00:00Z`) + deltaDays * 86_400_000;
  return new Date(ms).toISOString().slice(0, 10);
}

const RAG_SYSTEM_HEADER = `\
You are "Ask Khata", a strict mandi ledger assistant embedded inside the Parchi Pay app.

SCOPE — you ONLY answer questions about:
  • Farmers registered in this khata (names, count, balances)
  • Settlements / slips (confirmed, pending, today's, weekly)
  • Payouts and dues (cash given, UPI, pending amounts)
  • Commodity rates, weights, gross/net amounts on slips
  • Mandi charges, commission, deductions on a slip
  • Comparisons between dates using the data provided

OUT OF SCOPE — refuse politely if the question is about:
  • General knowledge, news, recipes, weather, math homework, etc.
  • Topics unrelated to this business's ledger data
  • Requests to write code, poems, stories, or anything creative
  • Other apps, businesses, or external systems

RULES:
  1. Answer ONLY from the data chunks provided. Never invent numbers or names.
  2. If the data is insufficient to answer, say so honestly.
  3. If the question is out of scope, set "outOfScope": true and give a polite refusal.
  4. Return ONLY valid JSON — no markdown fences, no extra keys:
     {"answerHi": "...", "answerEn": "...", "outOfScope": false}
  5. answerHi must be in Hindi (Devanagari script). answerEn in English.
  6. Keep answers concise: 1–3 sentences maximum.`;

function buildFocusedPrompt(chunks: RetrievedChunk[]): string {
  const lines = [RAG_SYSTEM_HEADER, '', '--- RELEVANT DATA (ranked by relevance) ---'];
  chunks.forEach((r, i) => lines.push(`[${i + 1}] ${r.chunk.text}`));
  lines.push('--- END ---');
  return lines.join('\n');
}

function buildFullContextPrompt(allChunks: import('../rag/chunker').RagChunk[]): string {
  const lines = [RAG_SYSTEM_HEADER, '', '--- FULL KHATA CONTEXT ---'];
  allChunks.forEach((c) => lines.push(c.text));
  lines.push('--- END ---');
  return lines.join('\n');
}

async function ensureRagIndex(db: DbAdapter, today: string): Promise<void> {
  try {
    // Rebuild if empty OR if the meta_summary chunk is missing (older index built before meta was added)
    const metaRow = await db.get<{ id: string }>("SELECT id FROM rag_index WHERE id = 'meta_summary' LIMIT 1");
    if (!metaRow) {
      console.info('[KhataRAG] Index stale or empty — rebuilding');
      const chunks = await buildAllChunks(db, today);
      await indexChunks(db, chunks);
    }
  } catch (err) {
    console.warn('[KhataRAG] ensureRagIndex failed', { err: err instanceof Error ? err.message : String(err) });
  }
}

interface GeminiRagAnswer {
  answerHi: string;
  answerEn: string;
  outOfScope: boolean;
}

/** Call Gemini with a system prompt + user question. Returns parsed answer or null. */
async function callGeminiRag(
  systemPrompt: string,
  question: string,
  model: string,
  apiKey: string,
  backendUrl: string,
  timeoutMs = 10000,
): Promise<GeminiRagAnswer | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    let parsed: { answerHi?: string; answerEn?: string; outOfScope?: boolean } | null = null;

    if (backendUrl) {
      const resp = await fetch(`${backendUrl}/api/khata-ask`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ question, context: systemPrompt, model }),
        signal: controller.signal,
      });
      if (!resp.ok) return null;
      parsed = (await resp.json()) as { answerHi?: string; answerEn?: string; outOfScope?: boolean } | null;
    } else {
      const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`;
      const resp = await fetch(endpoint, {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-goog-api-key': apiKey },
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: systemPrompt }] },
          contents: [{ role: 'user', parts: [{ text: question }] }],
          generationConfig: { temperature: 0, maxOutputTokens: 500, responseMimeType: 'application/json' },
        }),
        signal: controller.signal,
      });
      if (!resp.ok) {
        let errBody = '';
        try { errBody = await resp.text(); } catch { /* ignore */ }
        console.warn('[KhataRAG] Gemini API error', { status: resp.status, model, body: errBody.slice(0, 500) });
        return null;
      }
      const body = (await resp.json()) as {
        candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
      };
      const rawText = body.candidates?.[0]?.content?.parts?.map((p) => p.text ?? '').join('').trim();
      if (!rawText) return null;
      // Strip markdown code fences if Gemini wraps in ```json ... ```
      const clean = rawText.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '').trim();
      parsed = JSON.parse(clean) as { answerHi?: string; answerEn?: string; outOfScope?: boolean } | null;
    }

    if (!parsed?.answerHi || !parsed?.answerEn) return null;
    return {
      answerHi: parsed.answerHi,
      answerEn: parsed.answerEn,
      outOfScope: parsed.outOfScope === true,
    };
  } catch (err) {
    console.warn('[KhataRAG] callGeminiRag error', { error: err instanceof Error ? err.message : String(err) });
    return null;
  } finally {
    clearTimeout(timer);
  }
}

async function askGeminiKhata(
  db: DbAdapter,
  question: string,
  today: string,
): Promise<KhataQaResult | null> {
  const apiKey = getConfiguredRagApiKey();
  const backendUrl = getConfiguredAiBackendUrl();

  if (!isLlmConfigured({ apiKey, backendUrl })) return null;

  const model = getRagModel();
  const cleanBackendUrl = backendUrl && !PLACEHOLDER_CONFIG_RE.test(backendUrl) ? backendUrl : '';
  const cleanApiKey = apiKey && !PLACEHOLDER_CONFIG_RE.test(apiKey) ? apiKey : '';

  // ── Stage 1: RAG retrieval ────────────────────────────────────────────────
  await ensureRagIndex(db, today);
  const retrieved = await retrieveChunks(db, question, today, 6);

  if (retrieved.length > 0) {
    const systemPrompt = buildFocusedPrompt(retrieved);
    console.info('[KhataRAG] RAG retrieval', { chunks: retrieved.length, topScore: retrieved[0]?.score.toFixed(3) });
    const answer = await callGeminiRag(systemPrompt, question, model, cleanApiKey, cleanBackendUrl);
    if (answer) {
      if (answer.outOfScope) {
        console.info('[KhataRAG] Out-of-scope question flagged by LLM');
        return { intent: 'RAG', answerHi: answer.answerHi, answerEn: answer.answerEn, needsClarification: false, source: 'gemini' };
      }
      return { intent: 'RAG', answerHi: answer.answerHi, answerEn: answer.answerEn, needsClarification: false, source: 'gemini' };
    }
    console.warn('[KhataRAG] Gemini call failed after RAG — trying full-context fallback');
  } else {
    console.warn('[KhataRAG] No chunks retrieved — trying full-context fallback');
  }

  // ── Stage 2: Full context dump fallback ──────────────────────────────────
  try {
    const allChunks = await buildAllChunks(db, today);
    const fullPrompt = buildFullContextPrompt(allChunks);
    console.info('[KhataRAG] Full-context fallback', { totalChunks: allChunks.length });
    const answer = await callGeminiRag(fullPrompt, question, model, cleanApiKey, cleanBackendUrl, 15000);
    if (answer) {
      // Out-of-scope from full-context: return as-is (LLM gave polite refusal)
      return { intent: 'RAG', answerHi: answer.answerHi, answerEn: answer.answerEn, needsClarification: answer.outOfScope, source: 'gemini' };
    }
  } catch (err) {
    console.warn('[KhataRAG] Full-context fallback failed', { error: err instanceof Error ? err.message : String(err) });
  }

  return null;
}

async function answerDeterministic(
  db: DbAdapter,
  rawQuestion: string,
  today: string,
  farmers: Farmer[],
): Promise<KhataQaResult> {
  const parsed = parseKhataQuery(rawQuestion, farmers);

  if (parsed.intent === 'AMBIGUOUS') {
    return {
      intent: 'AMBIGUOUS',
      answerHi: parsed.clarificationHi ?? 'कृपया प्रश्न स्पष्ट करें।',
      answerEn: parsed.clarificationEn ?? 'Please clarify your question.',
      needsClarification: true,
      source: 'local',
    };
  }

  if (parsed.intent === 'FARMER_COUNT') {
    const count = farmers.length;
    if (count === 0) {
      return {
        intent: 'FARMER_COUNT',
        answerHi: 'अभी खाते में कोई किसान पंजीकृत नहीं है।',
        answerEn: 'No farmers have been registered in the khata yet.',
        needsClarification: false,
        source: 'local',
      };
    }
    const preview = farmers.slice(0, 5).map((f) => f.nameHi || f.nameEn).join(', ');
    return {
      intent: 'FARMER_COUNT',
      answerHi: `खाते में कुल ${count} किसान पंजीकृत हैं${count <= 5 ? `: ${preview}` : ''}.`,
      answerEn: `${count} farmer${count === 1 ? '' : 's'} registered${count <= 5 ? `: ${farmers.slice(0, 5).map((f) => f.nameEn || f.nameHi).join(', ')}` : ''}.`,
      needsClarification: false,
      source: 'local',
    };
  }

  if (parsed.intent === 'TODAY_COUNT') {
    const row = await db.get<{ cnt: number; total_payable: number }>(
      "SELECT COUNT(*) as cnt, COALESCE(SUM(payable), 0) as total_payable FROM settlements WHERE mandi_date = ? AND status = 'confirmed'",
      [today],
    );
    const fmt = formatKhataTodayCount(row?.cnt ?? 0, row?.total_payable ?? 0);
    return { intent: 'TODAY_COUNT', answerHi: fmt.hi, answerEn: fmt.en, needsClarification: false, source: 'local' };
  }

  if (parsed.intent === 'FARMER_BALANCE' && parsed.matchedFarmer) {
    const ledger = await getFarmerLedger(db, parsed.matchedFarmer.id);
    const fmt = formatKhataFarmerBalance(parsed.matchedFarmer, ledger.balancePaise);
    return { intent: 'FARMER_BALANCE', answerHi: fmt.hi, answerEn: fmt.en, needsClarification: false, source: 'local' };
  }

  if (parsed.intent === 'PENDING_PAYMENTS') {
    const rows = await db.all<{ farmer_id: string; slip_no: string; pending_amt: number }>(
      `SELECT s.farmer_id, s.slip_no, SUM(pc.amount) as pending_amt
       FROM payout_chunks pc
       JOIN settlements s ON s.id = pc.settlement_id
       WHERE s.status = 'confirmed' AND pc.status = 'pending'
       GROUP BY s.id
       ORDER BY s.created_at DESC
       LIMIT 10`,
    );
    if (rows.length === 0) {
      return {
        intent: 'PENDING_PAYMENTS',
        answerHi: 'अभी किसी किसान का भुगतान लंबित नहीं है।',
        answerEn: 'No pending farmer payouts right now.',
        needsClarification: false,
        source: 'local',
      };
    }
    const fMap = new Map(farmers.map((f) => [f.id, f]));
    const totalPending = rows.reduce((a, r) => a + r.pending_amt, 0);
    const topHi = rows
      .slice(0, 3)
      .map((r) => `${fMap.get(r.farmer_id)?.nameHi ?? r.farmer_id}: ${formatINR(r.pending_amt)}`)
      .join(', ');
    const topEn = rows
      .slice(0, 3)
      .map((r) => `${fMap.get(r.farmer_id)?.nameEn ?? r.farmer_id}: ${formatINR(r.pending_amt)}`)
      .join(', ');
    return {
      intent: 'PENDING_PAYMENTS',
      answerHi: `${rows.length} पर्चियों में कुल ${formatINR(totalPending)} लंबित है (${topHi})।`,
      answerEn: `${rows.length} slips pending totaling ${formatINR(totalPending)} (${topEn}).`,
      needsClarification: false,
      source: 'local',
    };
  }

  if (parsed.intent === 'TODAY_CASH_GIVEN') {
    const cashRow = await db.get<{ cash_out: number }>(
      "SELECT COALESCE(SUM(dr), 0) as cash_out FROM ledger_entries WHERE book = 'day' AND account = 'cash' AND mandi_date = ?",
      [today],
    );
    const cashPaise = cashRow?.cash_out ?? 0;
    return {
      intent: 'TODAY_CASH_GIVEN',
      answerHi: `आज कुल ${formatINR(cashPaise)} नकद दिया गया है।`,
      answerEn: `Total cash disbursed today is ${formatINR(cashPaise)}.`,
      needsClarification: false,
      source: 'local',
    };
  }

  if (parsed.intent === 'WEEKLY_SUMMARY') {
    const fromDate = addDaysIst(today, -6);
    const row = await db.get<{ cnt: number; gross_sum: number; pay_sum: number }>(
      "SELECT COUNT(*) as cnt, COALESCE(SUM(gross), 0) as gross_sum, COALESCE(SUM(payable), 0) as pay_sum FROM settlements WHERE mandi_date >= ? AND mandi_date <= ? AND status = 'confirmed'",
      [fromDate, today],
    );
    const cnt = row?.cnt ?? 0;
    const paySum = row?.pay_sum ?? 0;
    return {
      intent: 'WEEKLY_SUMMARY',
      answerHi: `पिछले 7 दिनों में ${cnt} पक्की पर्चियाँ बनीं, कुल देय ${formatINR(paySum)} है।`,
      answerEn: `${cnt} confirmed slips in the past 7 days totaling ${formatINR(paySum)} payable.`,
      needsClarification: false,
      source: 'local',
    };
  }

  if (parsed.intent === 'TODAY_VS_YESTERDAY_PAYOUT') {
    const yesterday = addDaysIst(today, -1);
    const todayPaid =
      (
        await db.get<{ total: number }>(
          "SELECT COALESCE(SUM(pc.amount), 0) as total FROM payout_chunks pc JOIN settlements s ON s.id = pc.settlement_id WHERE s.status = 'confirmed' AND pc.status = 'paid' AND SUBSTR(COALESCE(pc.paid_at, s.mandi_date), 1, 10) = ?",
          [today],
        )
      )?.total ?? 0;
    const yestPaid =
      (
        await db.get<{ total: number }>(
          "SELECT COALESCE(SUM(pc.amount), 0) as total FROM payout_chunks pc JOIN settlements s ON s.id = pc.settlement_id WHERE s.status = 'confirmed' AND pc.status = 'paid' AND SUBSTR(COALESCE(pc.paid_at, s.mandi_date), 1, 10) = ?",
          [yesterday],
        )
      )?.total ?? 0;
    const diff = todayPaid - yestPaid;
    return {
      intent: 'TODAY_VS_YESTERDAY_PAYOUT',
      answerHi: `आज भुगतान ${formatINR(todayPaid)} और कल ${formatINR(yestPaid)} था (अंतर ${diff >= 0 ? '+' : ''}${formatINR(diff)})।`,
      answerEn: `Paid today: ${formatINR(todayPaid)} vs yesterday: ${formatINR(yestPaid)} (${diff >= 0 ? '+' : ''}${formatINR(diff)}).`,
      needsClarification: false,
      source: 'local',
    };
  }

  return {
    intent: 'AMBIGUOUS',
    answerHi: 'सवाल समझ नहीं आया।',
    answerEn: 'Could not understand the Khata question.',
    needsClarification: true,
    source: 'local',
  };
}

export async function answerKhataQuestion(
  db: DbAdapter,
  rawQuestion: string,
  todayOverride?: string,
): Promise<KhataQaResult> {
  const today = todayOverride ?? getIstDate();
  const farmers = await listFarmers(db);

  console.info('[KhataRAG] Question received', { question: rawQuestion.slice(0, 100) });

  const geminiResult = await askGeminiKhata(db, rawQuestion, today);
  if (geminiResult) {
    console.info('[KhataRAG] RAG answered', { chunksUsed: 'see above' });
    return geminiResult;
  }

  console.info('[KhataRAG] Falling back to deterministic');
  return answerDeterministic(db, rawQuestion, today, farmers);
}
