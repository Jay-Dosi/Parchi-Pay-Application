import {
  formatINR,
  formatKhataFarmerBalance,
  formatKhataTodayCount,
  parseKhataQuery,
  type KhataQueryIntent,
} from '@parchi/core';
import { getIstDate } from '../config';
import type { DbAdapter } from '../db';
import { listFarmers } from '../services/store';
import { getFarmerLedger } from './farmers';

export interface KhataQaResult {
  intent: KhataQueryIntent;
  answerHi: string;
  answerEn: string;
  needsClarification: boolean;
}

function addDaysIst(baseDate: string, deltaDays: number): string {
  const ms = Date.parse(`${baseDate}T00:00:00Z`) + deltaDays * 86_400_000;
  return new Date(ms).toISOString().slice(0, 10);
}

/**
 * Deterministic Ask-Your-Khata query execution against local SQLite.
 * Never invents balances or estimates; reports exact ledger/settlement sums.
 */
export async function answerKhataQuestion(
  db: DbAdapter,
  rawQuestion: string,
  todayOverride?: string,
): Promise<KhataQaResult> {
  const today = todayOverride ?? getIstDate();
  const farmers = await listFarmers(db);
  const parsed = parseKhataQuery(rawQuestion, farmers);

  if (parsed.intent === 'AMBIGUOUS') {
    return {
      intent: 'AMBIGUOUS',
      answerHi: parsed.clarificationHi ?? 'कृपया प्रश्न स्पष्ट करें।',
      answerEn: parsed.clarificationEn ?? 'Please clarify your question.',
      needsClarification: true,
    };
  }

  if (parsed.intent === 'TODAY_COUNT') {
    const row = await db.get<{ cnt: number; total_payable: number }>(
      "SELECT COUNT(*) as cnt, COALESCE(SUM(payable), 0) as total_payable FROM settlements WHERE mandi_date = ? AND status = 'confirmed'",
      [today],
    );
    const fmt = formatKhataTodayCount(row?.cnt ?? 0, row?.total_payable ?? 0);
    return { intent: 'TODAY_COUNT', answerHi: fmt.hi, answerEn: fmt.en, needsClarification: false };
  }

  if (parsed.intent === 'FARMER_BALANCE' && parsed.matchedFarmer) {
    const ledger = await getFarmerLedger(db, parsed.matchedFarmer.id);
    const fmt = formatKhataFarmerBalance(parsed.matchedFarmer, ledger.balancePaise);
    return { intent: 'FARMER_BALANCE', answerHi: fmt.hi, answerEn: fmt.en, needsClarification: false };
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
    };
  }

  return {
    intent: 'AMBIGUOUS',
    answerHi: 'सवाल समझ नहीं आया।',
    answerEn: 'Could not understand the Khata question.',
    needsClarification: true,
  };
}
