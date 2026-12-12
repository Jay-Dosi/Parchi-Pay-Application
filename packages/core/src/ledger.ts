import type { LedgerEntry, PayoutChunk, Settlement } from './types.js';

function dayBookAccountForHead(key: string): string {
  switch (key) {
    case 'aadhat':
      return 'aadhat_income';
    case 'hamali':
      return 'hamali_payable';
    case 'tulai':
      return 'tulai_payable';
    case 'bardana':
      return 'bardana_payable';
    case 'mandi_fee':
      return 'mandi_fee_payable';
    default:
      return `${key}_payable`;
  }
}

/**
 * Generate double-entry ledger entries on settlement confirmation.
 * Payout chunks are posted when marked paid (or if cashAtSettlementPaise > 0).
 */
export function postLedger(
  settlement: Settlement,
  idGen: (index: number) => string,
): LedgerEntry[] {
  const entries: LedgerEntry[] = [];
  let idx = 0;
  const nextId = () => idGen(idx++);
  const at = settlement.createdAt;
  const mandiDate = settlement.mandiDate;
  const sid = settlement.id;

  // Farmer Book: Cr gross value of produce
  entries.push({
    id: nextId(),
    at,
    mandiDate,
    settlementId: sid,
    book: 'farmer',
    account: settlement.farmerId,
    dr: 0,
    cr: settlement.lines.gross,
    memo: `Maal (${settlement.commodity})`,
  });

  // Farmer deductions: Dr farmer, Cr day-book head
  for (const d of settlement.lines.deductions) {
    if (d.amount === 0) continue;
    entries.push({
      id: nextId(),
      at,
      mandiDate,
      settlementId: sid,
      book: 'farmer',
      account: settlement.farmerId,
      dr: d.amount,
      cr: 0,
      memo: `${d.labelHi} / ${d.labelEn}`,
    });
    entries.push({
      id: nextId(),
      at,
      mandiDate,
      settlementId: sid,
      book: 'day',
      account: dayBookAccountForHead(d.key),
      dr: 0,
      cr: d.amount,
      memo: `${settlement.slipNo} ${d.labelEn}`,
    });
  }

  // Cash advances: Dr farmer, Dr/out in day book
  if (settlement.lines.cashPaid > 0) {
    entries.push({
      id: nextId(),
      at,
      mandiDate,
      settlementId: sid,
      book: 'farmer',
      account: settlement.farmerId,
      dr: settlement.lines.cashPaid,
      cr: 0,
      memo: 'Nagad diya (cash advance)',
    });
    entries.push({
      id: nextId(),
      at,
      mandiDate,
      settlementId: sid,
      book: 'day',
      account: 'cash',
      dr: settlement.lines.cashPaid,
      cr: 0,
      memo: `${settlement.slipNo} Cash out to farmer`,
    });
  }

  // Cash at settlement (if clerk opted to pay cash at counter)
  if (settlement.inputs.cashAtSettlementPaise > 0) {
    entries.push({
      id: nextId(),
      at,
      mandiDate,
      settlementId: sid,
      book: 'farmer',
      account: settlement.farmerId,
      dr: settlement.inputs.cashAtSettlementPaise,
      cr: 0,
      memo: 'Cash at settlement',
    });
    entries.push({
      id: nextId(),
      at,
      mandiDate,
      settlementId: sid,
      book: 'day',
      account: 'cash',
      dr: settlement.inputs.cashAtSettlementPaise,
      cr: 0,
      memo: `${settlement.slipNo} Cash at settlement`,
    });
  }

  // Kasar (round-off):
  // roundOff = payable - balance.
  // If roundOff < 0 (e.g. -5 paise), farmer receives 5 paise less -> Dr farmer 5, Cr day kasar 5.
  // If roundOff > 0 (e.g. +20 paise), farmer receives 20 paise more -> Cr farmer 20, Dr day kasar 20.
  const ro = settlement.lines.roundOff;
  if (ro < 0) {
    entries.push({
      id: nextId(),
      at,
      mandiDate,
      settlementId: sid,
      book: 'farmer',
      account: settlement.farmerId,
      dr: -ro,
      cr: 0,
      memo: 'Kasar (round-off)',
    });
    entries.push({
      id: nextId(),
      at,
      mandiDate,
      settlementId: sid,
      book: 'day',
      account: 'kasar',
      dr: 0,
      cr: -ro,
      memo: `${settlement.slipNo} Round-off retained`,
    });
  } else if (ro > 0) {
    entries.push({
      id: nextId(),
      at,
      mandiDate,
      settlementId: sid,
      book: 'farmer',
      account: settlement.farmerId,
      dr: 0,
      cr: ro,
      memo: 'Kasar (round-off)',
    });
    entries.push({
      id: nextId(),
      at,
      mandiDate,
      settlementId: sid,
      book: 'day',
      account: 'kasar',
      dr: ro,
      cr: 0,
      memo: `${settlement.slipNo} Round-off given`,
    });
  }

  // Buyer-borne charges (e.g. profile 'mp' aadhat):
  // Post pair buyer_receivable (Dr) / <head>_income (Cr); excluded from farmer book and farmer reconciliation.
  for (const bc of settlement.lines.buyerCharges) {
    if (bc.amount === 0) continue;
    const creditAccount = bc.key === 'aadhat' ? 'aadhat_income' : `${bc.key}_receivable_credit`;
    entries.push({
      id: nextId(),
      at,
      mandiDate,
      settlementId: sid,
      book: 'day',
      account: 'buyer_receivable',
      dr: bc.amount,
      cr: 0,
      memo: `${settlement.slipNo} Buyer receivable (${bc.labelEn})`,
    });
    entries.push({
      id: nextId(),
      at,
      mandiDate,
      settlementId: sid,
      book: 'day',
      account: creditAccount,
      dr: 0,
      cr: bc.amount,
      memo: `${settlement.slipNo} ${bc.labelEn} (buyer-borne)`,
    });
  }

  return entries;
}

/**
 * Generate ledger entries when a payout chunk is marked paid.
 */
export function postChunkPaidLedger(
  settlement: Pick<Settlement, 'id' | 'slipNo' | 'farmerId' | 'mandiDate'>,
  chunk: PayoutChunk,
  paidAt: string,
  idGen: (index: number) => string,
): LedgerEntry[] {
  const dayAccount =
    chunk.channel === 'upi' ? 'upi_out' : chunk.channel === 'bank' ? 'bank_out' : 'cash';
  const utrSuffix = chunk.utr ? ` UTR ${chunk.utr}` : '';
  return [
    {
      id: idGen(0),
      at: paidAt,
      mandiDate: settlement.mandiDate,
      settlementId: settlement.id,
      book: 'farmer',
      account: settlement.farmerId,
      dr: chunk.amountPaise,
      cr: 0,
      memo: `Payout (${chunk.channel.toUpperCase()} #${chunk.seq}${utrSuffix})`,
    },
    {
      id: idGen(1),
      at: paidAt,
      mandiDate: settlement.mandiDate,
      settlementId: settlement.id,
      book: 'day',
      account: dayAccount,
      dr: chunk.amountPaise,
      cr: 0,
      memo: `${settlement.slipNo} Payout #${chunk.seq}${utrSuffix}`,
    },
  ];
}

/**
 * Generate reversing ledger entries for a voided settlement.
 */
export function reverseLedgerEntries(
  existing: LedgerEntry[],
  voidAt: string,
  mandiDate: string,
  reason: string,
  idGen: (index: number) => string,
): LedgerEntry[] {
  return existing.map((e, i) => ({
    id: idGen(i),
    at: voidAt,
    mandiDate,
    settlementId: e.settlementId,
    book: e.book,
    account: e.account,
    dr: e.cr,
    cr: e.dr,
    memo: `VOID (${reason}): ${e.memo}`,
  }));
}
