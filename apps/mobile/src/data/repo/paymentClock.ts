import {
  deriveSettlementPaymentState,
  formatINR,
  type DetailedPaymentStatus,
  type Settlement,
} from '@parchi/core';
import { getIstDate } from '../config';
import type { DbAdapter } from '../db';
import { getChunkMetaMap, getJurisdictionConfig, getPakkiRecord, listFarmers } from '../services/store';

export interface PaymentClockItem {
  settlementId: string;
  slipNo: string;
  mandiDate: string;
  createdAt: string;
  farmerId: string;
  farmerNameHi: string;
  farmerNameEn: string;
  farmerVillage: string;
  payablePaise: number;
  paidPaise: number;
  remainingPaise: number;
  paymentState: DetailedPaymentStatus;
  channels: string[];
  operators: string[];
  utrs: string[];
  farmerAckStatus: 'unacknowledged' | 'acknowledged' | 'discrepancy_reported';
  dueAtIso: string;
  isDueToday: boolean;
  isOverdue: boolean;
  hoursElapsed: number;
}

export interface PaymentClockSnapshot {
  asOfIso: string;
  todayDate: string;
  deadlineHours: number;
  totalPendingSettlements: number;
  totalOutstandingPaise: number;
  amountPaidTodayPaise: number;
  partiallyPaidCount: number;
  dueTodayCount: number;
  overdueCount: number;
  items: PaymentClockItem[];
  eodUnpaidReportTextHi: string;
  eodUnpaidReportTextEn: string;
}

export async function getPaymentClockSnapshot(
  db: DbAdapter,
  now: Date = new Date(),
): Promise<PaymentClockSnapshot> {
  const todayDate = getIstDate(now);
  const jurisdiction = await getJurisdictionConfig(db);
  const deadlineHours = Math.max(1, jurisdiction.paymentDeadlineHours || 24);
  const farmers = await listFarmers(db);
  const farmerMap = new Map(farmers.map((f) => [f.id, f]));

  const rows = await db.all<{ id: string; json: string }>(
    "SELECT id, json FROM settlements WHERE status = 'confirmed' ORDER BY created_at DESC",
  );
  const chunkRows = await db.all<{
    id: string;
    settlement_id: string;
    amount: number;
    channel: string;
    status: 'pending' | 'paid';
    paid_at: string | null;
    utr: string | null;
  }>('SELECT id, settlement_id, amount, channel, status, paid_at, utr FROM payout_chunks');

  const chunksBySettlement = new Map<string, typeof chunkRows>();
  let amountPaidTodayPaise = 0;
  for (const ch of chunkRows) {
    const arr = chunksBySettlement.get(ch.settlement_id) ?? [];
    arr.push(ch);
    chunksBySettlement.set(ch.settlement_id, arr);
    if (ch.status === 'paid' && ch.paid_at && getIstDate(new Date(ch.paid_at)) === todayDate) {
      amountPaidTodayPaise += ch.amount;
    }
  }

  const items: PaymentClockItem[] = [];
  let totalOutstandingPaise = 0;
  let totalPendingSettlements = 0;
  let partiallyPaidCount = 0;
  let dueTodayCount = 0;
  let overdueCount = 0;

  for (const row of rows) {
    const s = JSON.parse(row.json) as Settlement;
    const chunks = chunksBySettlement.get(s.id) ?? [];
    const metaMap = await getChunkMetaMap(db, s.id);
    const pakki = await getPakkiRecord(db, s.id);

    const enrichedChunks = chunks.map((c) => ({
      id: c.id,
      seq: 1,
      amountPaise: c.amount,
      channel: c.channel as 'upi' | 'bank' | 'cash',
      status: c.status,
      ...(c.utr ? { utr: c.utr } : {}),
      ...(metaMap[c.id]?.detailedStatus ? { detailedStatus: metaMap[c.id]!.detailedStatus } : {}),
    }));

    const paymentState = deriveSettlementPaymentState(
      enrichedChunks,
      s.inputs.cashAtSettlementPaise,
      s.lines.payable,
    );

    const paidChunksPaise = chunks.filter((c) => c.status === 'paid').reduce((a, c) => a + c.amount, 0);
    const paidPaise = Math.min(s.lines.payable, s.inputs.cashAtSettlementPaise + paidChunksPaise);
    const remainingPaise = Math.max(0, s.lines.payable - paidPaise);

    if (s.mandiDate === todayDate && s.inputs.cashAtSettlementPaise > 0) {
      amountPaidTodayPaise += s.inputs.cashAtSettlementPaise;
    }

    if (remainingPaise <= 0) {
      continue;
    }

    const createdMs = new Date(s.createdAt).getTime();
    const dueMs = createdMs + deadlineHours * 3_600_000;
    const dueAtIso = new Date(dueMs).toISOString();
    const hoursElapsed = Math.max(0, Math.floor((now.getTime() - createdMs) / 3_600_000));
    const isOverdue = now.getTime() > dueMs;
    const isDueToday = getIstDate(new Date(dueMs)) === todayDate;

    totalPendingSettlements += 1;
    totalOutstandingPaise += remainingPaise;
    if (paymentState === 'PARTIALLY_PAID') partiallyPaidCount += 1;
    if (isDueToday) dueTodayCount += 1;
    if (isOverdue) overdueCount += 1;

    const farmer = farmerMap.get(s.farmerId);
    const channels = [...new Set(chunks.map((c) => metaMap[c.id]?.extendedChannel ?? c.channel))];
    const operators = [...new Set(chunks.map((c) => metaMap[c.id]?.operator).filter(Boolean) as string[])];
    const utrs = [...new Set(chunks.map((c) => c.utr).filter(Boolean) as string[])];

    items.push({
      settlementId: s.id,
      slipNo: s.slipNo,
      mandiDate: s.mandiDate,
      createdAt: s.createdAt,
      farmerId: s.farmerId,
      farmerNameHi: farmer?.nameHi ?? s.farmerId,
      farmerNameEn: farmer?.nameEn ?? s.farmerId,
      farmerVillage: farmer?.village ?? '',
      payablePaise: s.lines.payable,
      paidPaise,
      remainingPaise,
      paymentState,
      channels,
      operators: operators.length > 0 ? operators : ['Operator'],
      utrs,
      farmerAckStatus: pakki?.farmerAckStatus ?? 'unacknowledged',
      dueAtIso,
      isDueToday,
      isOverdue,
      hoursElapsed,
    });
  }

  const linesHi = items.slice(0, 15).map(
    (it) =>
      `• ${it.slipNo} | ${it.farmerNameHi} (${it.farmerVillage}) | बाकी ${formatINR(it.remainingPaise)} | ${it.isOverdue ? `समय से ऊपर (${it.hoursElapsed}घं)` : 'देय'}`,
  );
  const linesEn = items.slice(0, 15).map(
    (it) =>
      `• ${it.slipNo} | ${it.farmerNameEn} (${it.farmerVillage}) | Due ${formatINR(it.remainingPaise)} | ${it.isOverdue ? `OVERDUE (${it.hoursElapsed}h)` : 'Due'}`,
  );

  const eodUnpaidReportTextHi = [
    `बकाया भुगतान रिपोर्ट (${todayDate})`,
    `कुल लंबित पर्ची: ${totalPendingSettlements} | कुल बाकी: ${formatINR(totalOutstandingPaise)} | आज भुगतान: ${formatINR(amountPaidTodayPaise)}`,
    ...(linesHi.length > 0 ? linesHi : ['कोई बकाया भुगतान शेष नहीं है।']),
  ].join('\n');

  const eodUnpaidReportTextEn = [
    `EOD Unpaid Settlement Report (${todayDate})`,
    `Pending slips: ${totalPendingSettlements} | Total outstanding: ${formatINR(totalOutstandingPaise)} | Paid today: ${formatINR(amountPaidTodayPaise)}`,
    ...(linesEn.length > 0 ? linesEn : ['No pending payouts remaining.']),
  ].join('\n');

  return {
    asOfIso: now.toISOString(),
    todayDate,
    deadlineHours,
    totalPendingSettlements,
    totalOutstandingPaise,
    amountPaidTodayPaise,
    partiallyPaidCount,
    dueTodayCount,
    overdueCount,
    items,
    eodUnpaidReportTextHi,
    eodUnpaidReportTextEn,
  };
}
