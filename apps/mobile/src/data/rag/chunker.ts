import { formatINR } from '@parchi/core';
import type { DbAdapter } from '../db';
import { getFarmerLedger } from '../repo/farmers';
import { listFarmers } from '../services/store';

export interface RagChunk {
  id: string;
  chunkType: 'farmer_summary' | 'settlement' | 'daily_summary' | 'pending_payout';
  refId: string;
  text: string;
  metadata: {
    date?: string;
    farmerName?: string;
    amountPaise?: number;
    farmerId?: string;
  };
}

export async function buildAllChunks(db: DbAdapter, today: string): Promise<RagChunk[]> {
  const chunks: RagChunk[] = [];

  // 1. Farmer summary chunks (one per farmer)
  const farmers = await listFarmers(db);
  for (const farmer of farmers) {
    try {
      const ledger = await getFarmerLedger(db, farmer.id);
      const name = farmer.nameEn || farmer.nameHi;
      const balanceRs = ledger.balancePaise / 100;
      const balanceDesc =
        ledger.balancePaise > 0
          ? `trader owes farmer ₹${balanceRs.toFixed(2)}`
          : ledger.balancePaise < 0
          ? `farmer advance ₹${Math.abs(balanceRs).toFixed(2)}`
          : 'balance zero';
      chunks.push({
        id: `farmer_${farmer.id}`,
        chunkType: 'farmer_summary',
        refId: farmer.id,
        text: `Farmer: ${name} (${farmer.village || 'unknown village'}) | ${balanceDesc} | Phone: ${farmer.phone || 'N/A'}`,
        metadata: { farmerName: name, amountPaise: ledger.balancePaise, farmerId: farmer.id },
      });
    } catch {
      // skip farmer if ledger unavailable
    }
  }

  // 2. Recent settlement chunks (last 50)
  const slipRows = await db.all<{
    id: string;
    farmer_id: string;
    commodity: string;
    grams: number;
    bhav: number;
    payable: number;
    mandi_date: string;
    slip_no: string;
  }>(
    "SELECT id, farmer_id, commodity, grams, bhav, payable, mandi_date, slip_no FROM settlements WHERE status = 'confirmed' ORDER BY created_at DESC LIMIT 50",
  );
  const fMap = new Map(farmers.map((f) => [f.id, f]));
  for (const row of slipRows) {
    const farmer = fMap.get(row.farmer_id);
    const name = farmer ? (farmer.nameEn || farmer.nameHi) : row.farmer_id;
    const quintals = (row.grams / 100_000).toFixed(2);
    chunks.push({
      id: `slip_${row.id}`,
      chunkType: 'settlement',
      refId: row.id,
      text: `Settlement ${row.slip_no}: Date ${row.mandi_date} | Farmer: ${name} | Crop: ${row.commodity} | Weight: ${quintals}q | Bhav: ₹${(row.bhav / 100).toFixed(0)}/q | Payable: ${formatINR(row.payable)}`,
      metadata: { date: row.mandi_date, farmerName: name, amountPaise: row.payable },
    });
  }

  // 3. Pending payout chunks
  const pendingRows = await db.all<{
    farmer_id: string;
    slip_no: string;
    pending_amt: number;
    mandi_date: string;
  }>(
    `SELECT s.farmer_id, s.slip_no, SUM(pc.amount) as pending_amt, s.mandi_date
     FROM payout_chunks pc
     JOIN settlements s ON s.id = pc.settlement_id
     WHERE s.status = 'confirmed' AND pc.status = 'pending'
     GROUP BY s.id
     ORDER BY s.created_at DESC
     LIMIT 20`,
  );
  for (const row of pendingRows) {
    const farmer = fMap.get(row.farmer_id);
    const name = farmer ? (farmer.nameEn || farmer.nameHi) : row.farmer_id;
    chunks.push({
      id: `pending_${row.slip_no}`,
      chunkType: 'pending_payout',
      refId: row.slip_no,
      text: `Pending payment: Farmer ${name} | Slip ${row.slip_no} (${row.mandi_date}) | Amount due: ${formatINR(row.pending_amt)}`,
      metadata: { date: row.mandi_date, farmerName: name, amountPaise: row.pending_amt },
    });
  }

  // 4. Daily summary chunks (last 7 days)
  const dayRows = await db.all<{ mandi_date: string; cnt: number; pay_sum: number; cash_out: number }>(
    `SELECT s.mandi_date,
            COUNT(*) as cnt,
            COALESCE(SUM(s.payable), 0) as pay_sum,
            COALESCE((SELECT SUM(le.dr) FROM ledger_entries le WHERE le.book = 'day' AND le.account = 'cash' AND le.mandi_date = s.mandi_date), 0) as cash_out
     FROM settlements s
     WHERE s.status = 'confirmed' AND s.mandi_date >= date(?, '-6 days')
     GROUP BY s.mandi_date
     ORDER BY s.mandi_date DESC`,
    [today],
  );
  for (const row of dayRows) {
    chunks.push({
      id: `day_${row.mandi_date}`,
      chunkType: 'daily_summary',
      refId: row.mandi_date,
      text: `Daily summary ${row.mandi_date}: ${row.cnt} confirmed slips | Total payable: ${formatINR(row.pay_sum)} | Cash given: ${formatINR(row.cash_out)}`,
      metadata: { date: row.mandi_date, amountPaise: row.pay_sum },
    });
  }

  // Always add a meta-summary chunk so the index is never empty.
  // Gemini uses this to answer state questions even on a fresh account.
  const metaText =
    farmers.length === 0
      ? 'Khata is empty: no farmers registered yet, no settlements recorded, no pending payouts.'
      : `Khata overview: ${farmers.length} farmers registered, ${slipRows.length} recent confirmed settlements, ${pendingRows.length} slips with pending payouts.`;
  chunks.push({
    id: 'meta_summary',
    chunkType: 'daily_summary',
    refId: 'meta',
    text: metaText,
    metadata: {},
  });

  return chunks;
}
