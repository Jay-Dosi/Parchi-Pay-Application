import {
  formatINR,
  formatKhataFarmerBalance,
  formatKhataTodayCount,
  parseKhataQuery,
  type Farmer,
  type KhataQueryIntent,
} from '@parchi/core';
import {
  DEFAULT_GEMINI_MODEL,
  getConfiguredAiBackendUrl,
  getConfiguredGeminiApiKey,
  getIstDate,
  isLlmConfigured,
  PLACEHOLDER_CONFIG_RE,
  resolveGeminiModel,
} from '../config';
import type { DbAdapter } from '../db';
import { getAndroidSettings, listFarmers } from '../services/store';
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

interface LedgerContext {
  today: string;
  farmers: Farmer[];
  todaySlips: { count: number; totalPayable: number };
  pendingPayments: Array<{ farmerName: string; amount: number }>;
  todayCash: number;
  weeklySlips: { count: number; totalPayable: number };
  topFarmerBalances: Array<{ name: string; village: string; balance: number }>;
  recentSettlements: Array<{
    farmerName: string;
    commodity: string;
    payable: number;
    date: string;
  }>;
}

async function gatherLedgerContext(db: DbAdapter, today: string): Promise<LedgerContext> {
  const farmers = await listFarmers(db);
  const fromDate = addDaysIst(today, -6);

  const [todaySlipsRow, pendingRows, cashRow, weeklyRow, recentRows] = await Promise.all([
    db.get<{ cnt: number; total_payable: number }>(
      "SELECT COUNT(*) as cnt, COALESCE(SUM(payable), 0) as total_payable FROM settlements WHERE mandi_date = ? AND status = 'confirmed'",
      [today],
    ),
    db.all<{ farmer_id: string; pending_amt: number }>(
      `SELECT s.farmer_id, SUM(pc.amount) as pending_amt
       FROM payout_chunks pc
       JOIN settlements s ON s.id = pc.settlement_id
       WHERE s.status = 'confirmed' AND pc.status = 'pending'
       GROUP BY s.farmer_id
       ORDER BY pending_amt DESC
       LIMIT 15`,
    ),
    db.get<{ cash_out: number }>(
      "SELECT COALESCE(SUM(dr), 0) as cash_out FROM ledger_entries WHERE book = 'day' AND account = 'cash' AND mandi_date = ?",
      [today],
    ),
    db.get<{ cnt: number; pay_sum: number }>(
      "SELECT COUNT(*) as cnt, COALESCE(SUM(payable), 0) as pay_sum FROM settlements WHERE mandi_date >= ? AND mandi_date <= ? AND status = 'confirmed'",
      [fromDate, today],
    ),
    db.all<{ farmer_id: string; commodity: string; payable: number; mandi_date: string }>(
      "SELECT farmer_id, commodity, payable, mandi_date FROM settlements WHERE status = 'confirmed' ORDER BY created_at DESC LIMIT 20",
    ),
  ]);

  const fMap = new Map(farmers.map((f) => [f.id, f]));

  const topBalances: LedgerContext['topFarmerBalances'] = [];
  for (const f of farmers.slice(0, 20)) {
    try {
      const ledger = await getFarmerLedger(db, f.id);
      if (ledger.balancePaise !== 0) {
        topBalances.push({
          name: f.nameEn || f.nameHi,
          village: f.village,
          balance: ledger.balancePaise,
        });
      }
    } catch {
      // skip
    }
  }
  topBalances.sort((a, b) => Math.abs(b.balance) - Math.abs(a.balance));

  return {
    today,
    farmers,
    todaySlips: {
      count: todaySlipsRow?.cnt ?? 0,
      totalPayable: todaySlipsRow?.total_payable ?? 0,
    },
    pendingPayments: pendingRows.map((r) => ({
      farmerName: fMap.get(r.farmer_id)?.nameEn ?? r.farmer_id,
      amount: r.pending_amt,
    })),
    todayCash: cashRow?.cash_out ?? 0,
    weeklySlips: {
      count: weeklyRow?.cnt ?? 0,
      totalPayable: weeklyRow?.pay_sum ?? 0,
    },
    topFarmerBalances: topBalances.slice(0, 10),
    recentSettlements: recentRows.map((r) => ({
      farmerName: fMap.get(r.farmer_id)?.nameEn ?? r.farmer_id,
      commodity: r.commodity,
      payable: r.payable,
      date: r.mandi_date,
    })),
  };
}

function buildKhataRagPrompt(context: LedgerContext): string {
  const lines: string[] = [
    'You are a mandi (agricultural market) khata (ledger) assistant for an Indian trader.',
    'Answer the user\'s question based ONLY on the data below. Never invent numbers.',
    'Respond in this exact JSON format: {"answerHi": "...", "answerEn": "..."}',
    'answerHi should be in Hindi, answerEn in English. Keep answers concise (1-3 sentences).',
    `All amounts are in paise (100 paise = ₹1). Use ₹ symbol with rupees in answers.`,
    '',
    `Today: ${context.today}`,
    '',
    `Today's slips: ${context.todaySlips.count} confirmed, total payable: ${context.todaySlips.totalPayable} paise`,
    `Today's cash disbursed: ${context.todayCash} paise`,
    `This week (7 days): ${context.weeklySlips.count} slips, total payable: ${context.weeklySlips.totalPayable} paise`,
    '',
  ];

  if (context.pendingPayments.length > 0) {
    lines.push('Pending payments:');
    for (const p of context.pendingPayments) {
      lines.push(`  ${p.farmerName}: ${p.amount} paise`);
    }
    lines.push('');
  } else {
    lines.push('No pending payments.');
    lines.push('');
  }

  if (context.topFarmerBalances.length > 0) {
    lines.push('Farmer balances (positive = trader owes farmer, negative = farmer advance):');
    for (const f of context.topFarmerBalances) {
      lines.push(`  ${f.name} (${f.village}): ${f.balance} paise`);
    }
    lines.push('');
  }

  if (context.recentSettlements.length > 0) {
    lines.push('Recent settlements:');
    for (const s of context.recentSettlements) {
      lines.push(`  ${s.date} | ${s.farmerName} | ${s.commodity} | payable: ${s.payable} paise`);
    }
    lines.push('');
  }

  lines.push(`Registered farmers (${context.farmers.length} total):`);
  for (const f of context.farmers.slice(0, 30)) {
    lines.push(`  ${f.nameEn} / ${f.nameHi} — ${f.village}`);
  }

  return lines.join('\n');
}

async function askGeminiKhata(
  db: DbAdapter,
  question: string,
  context: LedgerContext,
): Promise<KhataQaResult | null> {
  const androidSettings = await getAndroidSettings(db);
  const backendUrl = getConfiguredAiBackendUrl();
  const rawApiKey = getConfiguredGeminiApiKey();

  if (!isLlmConfigured({ apiKey: rawApiKey, backendUrl })) {
    return null;
  }

  const model = resolveGeminiModel(androidSettings.aiModel);
  const systemPrompt = buildKhataRagPrompt(context);

  const apiKey = rawApiKey && !PLACEHOLDER_CONFIG_RE.test(rawApiKey) ? rawApiKey : '';
  const cleanBackendUrl = backendUrl && !PLACEHOLDER_CONFIG_RE.test(backendUrl) ? backendUrl : '';

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 6000);

  try {
    let rawText: string | undefined;

    if (cleanBackendUrl) {
      const resp = await fetch(`${cleanBackendUrl}/api/khata-ask`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ question, context: systemPrompt, model }),
        signal: controller.signal,
      });
      if (!resp.ok) return null;
      const body = (await resp.json()) as { answerHi?: string; answerEn?: string };
      if (body.answerHi && body.answerEn) {
        return {
          intent: 'RAG',
          answerHi: body.answerHi,
          answerEn: body.answerEn,
          needsClarification: false,
          source: 'gemini',
        };
      }
      return null;
    }

    const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`;
    const resp = await fetch(endpoint, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'x-goog-api-key': apiKey,
      },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: systemPrompt }] },
        contents: [
          { role: 'user', parts: [{ text: `Question: ${question}` }] },
        ],
        generationConfig: {
          temperature: 0,
          maxOutputTokens: 400,
          responseMimeType: 'application/json',
        },
      }),
      signal: controller.signal,
    });

    if (!resp.ok) {
      console.warn('[KhataRAG] Gemini API error', { status: resp.status });
      return null;
    }

    const body = (await resp.json()) as {
      candidates?: Array<{
        content?: { parts?: Array<{ text?: string }> };
      }>;
    };
    rawText = body.candidates?.[0]?.content?.parts
      ?.map((p) => p.text ?? '')
      .join('')
      .trim();

    if (!rawText) return null;

    console.info('[KhataRAG] Gemini response', { rawText: rawText.slice(0, 300) });

    const parsed = JSON.parse(rawText) as { answerHi?: string; answerEn?: string };
    if (parsed.answerHi && parsed.answerEn) {
      return {
        intent: 'RAG',
        answerHi: parsed.answerHi,
        answerEn: parsed.answerEn,
        needsClarification: false,
        source: 'gemini',
      };
    }
    return null;
  } catch (err) {
    console.warn('[KhataRAG] Gemini failed', {
      error: err instanceof Error ? err.message : String(err),
    });
    return null;
  } finally {
    clearTimeout(timer);
  }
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

  const context = await gatherLedgerContext(db, today);

  console.info('[KhataRAG] Question received', {
    question: rawQuestion.slice(0, 100),
    farmerCount: farmers.length,
    todaySlips: context.todaySlips.count,
  });

  const geminiResult = await askGeminiKhata(db, rawQuestion, context);
  if (geminiResult) {
    console.info('[KhataRAG] Gemini answered', { intent: geminiResult.intent });
    return geminiResult;
  }

  console.info('[KhataRAG] Falling back to deterministic');
  return answerDeterministic(db, rawQuestion, today, farmers);
}
