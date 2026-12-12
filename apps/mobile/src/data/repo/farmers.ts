import { ulid } from 'ulid';
import { z } from 'zod';
import type { Farmer } from '@parchi/core';
import type { DbAdapter } from '../db';
import { ApiError } from '../services/errors';
import { getFarmerById, listFarmers } from '../services/store';

const CreateFarmerSchema = z.object({
  nameHi: z.string().trim().optional().default(''),
  nameEn: z.string().trim().optional().default(''),
  aliases: z.array(z.string().trim()).optional().default([]),
  village: z.string().trim().optional().default(''),
  phone: z.string().trim().optional().default(''),
  upiVpa: z.string().trim().optional().default(''),
});

const PatchFarmerSchema = CreateFarmerSchema.partial();

export async function getAllFarmers(db: DbAdapter): Promise<Farmer[]> {
  return listFarmers(db);
}

export async function createFarmer(
  db: DbAdapter,
  body: {
    nameHi?: string;
    nameEn?: string;
    aliases?: string[];
    village?: string;
    phone?: string;
    upiVpa?: string;
  },
): Promise<Farmer> {
  const parsed = CreateFarmerSchema.safeParse(body);
  if (!parsed.success) {
    throw new ApiError(400, 'validation_error', 'Invalid farmer payload', parsed.error.flatten());
  }
  const data = parsed.data;
  if (!data.nameHi && !data.nameEn) {
    throw new ApiError(400, 'validation_error', 'Farmer name (Hindi or English) is required');
  }
  const id = ulid();
  const createdAt = new Date().toISOString();
  await db.run(
    'INSERT INTO farmers (id, name_hi, name_en, aliases, village, phone, upi_vpa, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
    [
      id,
      data.nameHi,
      data.nameEn,
      JSON.stringify(data.aliases),
      data.village,
      data.phone,
      data.upiVpa,
      createdAt,
    ],
  );
  return (await getFarmerById(db, id))!;
}

export async function updateFarmer(
  db: DbAdapter,
  id: string,
  patch: Partial<Farmer>,
): Promise<Farmer> {
  const existing = await getFarmerById(db, id);
  if (!existing) {
    throw new ApiError(404, 'farmer_not_found', `Farmer ${id} not found`);
  }
  const parsed = PatchFarmerSchema.safeParse(patch);
  if (!parsed.success) {
    throw new ApiError(400, 'validation_error', 'Invalid farmer patch', parsed.error.flatten());
  }
  const p = parsed.data;
  await db.run(
    'UPDATE farmers SET name_hi = ?, name_en = ?, aliases = ?, village = ?, phone = ?, upi_vpa = ? WHERE id = ?',
    [
      p.nameHi ?? existing.nameHi,
      p.nameEn ?? existing.nameEn,
      JSON.stringify(p.aliases ?? existing.aliases),
      p.village ?? existing.village,
      p.phone ?? existing.phone,
      p.upiVpa ?? existing.upiVpa,
      id,
    ],
  );
  return (await getFarmerById(db, id))!;
}

export interface FarmerLedgerResponse {
  farmer: Farmer;
  entries: Array<{
    id: string;
    at: string;
    mandiDate: string;
    settlementId: string | null;
    slipNo: string | null;
    dr: number;
    cr: number;
    memo: string;
    balance: number;
  }>;
  balancePaise: number;
  pendingPayoutPaise: number;
}

export async function getFarmerLedger(
  db: DbAdapter,
  id: string,
  from?: string,
  to?: string,
): Promise<FarmerLedgerResponse> {
  const farmer = await getFarmerById(db, id);
  if (!farmer) {
    throw new ApiError(404, 'farmer_not_found', `Farmer ${id} not found`);
  }

  const params: unknown[] = [id];
  let sql = `
    SELECT le.id, le.at, le.mandi_date, le.settlement_id, le.dr, le.cr, le.memo, s.slip_no
    FROM ledger_entries le
    LEFT JOIN settlements s ON s.id = le.settlement_id
    WHERE le.book = 'farmer' AND le.account = ?
  `;
  if (from) {
    sql += ' AND le.mandi_date >= ?';
    params.push(from);
  }
  if (to) {
    sql += ' AND le.mandi_date <= ?';
    params.push(to);
  }
  sql += ' ORDER BY le.at ASC, le.rowid ASC';

  const rows = await db.all<{
    id: string;
    at: string;
    mandi_date: string;
    settlement_id: string | null;
    dr: number;
    cr: number;
    memo: string;
    slip_no: string | null;
  }>(sql, params);

  let runningBalance = 0;
  const entries = rows.map((r) => {
    runningBalance += r.cr - r.dr;
    return {
      id: r.id,
      at: r.at,
      mandiDate: r.mandi_date,
      settlementId: r.settlement_id,
      slipNo: r.slip_no,
      dr: r.dr,
      cr: r.cr,
      memo: r.memo,
      balance: runningBalance,
    };
  });

  const pendingRow = await db.get<{ totalPending: number | null }>(
    `SELECT SUM(pc.amount) as totalPending
     FROM payout_chunks pc
     JOIN settlements s ON s.id = pc.settlement_id
     WHERE s.farmer_id = ? AND s.status = 'confirmed' AND pc.status = 'pending'`,
    [id],
  );

  return {
    farmer,
    entries,
    balancePaise: runningBalance,
    pendingPayoutPaise: pendingRow?.totalPending ?? 0,
  };
}
