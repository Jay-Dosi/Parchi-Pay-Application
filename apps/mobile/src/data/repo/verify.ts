import {
  decodePakkiParchiQrUrl,
  verifyPakkiParchi,
  type PakkiParchiVerificationResult,
} from '@parchi/core';
import type { DbAdapter } from '../db';
import { listTrustedIssuerKeys } from '../signingKeys';
import { appendAuditLog, getPakkiRecord, getSettlementById } from '../services/store';
import { computeVerifyCode } from '../services/verifyCode';

export interface VerifySlipResult {
  valid: boolean;
  mismatch?: string;
  slipNo?: string;
  status?: string;
  mandiDate?: string;
  commodity?: string;
  grams?: number;
  gross?: number;
  payable?: number;
}

export async function verifySlip(
  db: DbAdapter,
  rawSlipNo: string,
  rawCode: string,
): Promise<VerifySlipResult> {
  const slipNo = (rawSlipNo || '').trim().toUpperCase();
  const code = (rawCode || '').trim().toUpperCase();

  if (!slipNo || !code) {
    return { valid: false, mismatch: 'missing_params' };
  }

  const row = await db.get<{ id: string; verify_code: string }>(
    'SELECT id, verify_code FROM settlements WHERE UPPER(slip_no) = ?',
    [slipNo],
  );

  if (!row) {
    return { valid: false, mismatch: 'slip_not_found' };
  }

  const settlement = await getSettlementById(db, row.id);
  if (!settlement) {
    return { valid: false, mismatch: 'slip_not_found' };
  }

  const recomputed = await computeVerifyCode(settlement);
  const storedMatchesRecomputed = recomputed === row.verify_code.toUpperCase();
  const inputMatches = code === recomputed;

  if (!storedMatchesRecomputed || !inputMatches) {
    return {
      valid: false,
      mismatch: storedMatchesRecomputed ? 'code_mismatch' : 'tampered_record',
      status: settlement.status,
    };
  }

  return {
    valid: true,
    slipNo: settlement.slipNo,
    status: settlement.status,
    mandiDate: settlement.mandiDate,
    commodity: settlement.commodity,
    grams: settlement.inputs.grams,
    gross: settlement.lines.gross,
    payable: settlement.lines.payable,
  };
}

export async function verifyPakkiQrUrl(
  db: DbAdapter,
  rawQrUrl: string,
): Promise<PakkiParchiVerificationResult> {
  const decoded = decodePakkiParchiQrUrl(rawQrUrl);
  if (!decoded) {
    return { valid: false, reason: 'malformed_payload' };
  }
  const trustedKeys = await listTrustedIssuerKeys(db);
  return verifyPakkiParchi(decoded.payload, decoded.signatureB64Url, trustedKeys);
}

export async function recordFarmerPakkiAction(
  db: DbAdapter,
  settlementId: string,
  action: 'acknowledged' | 'discrepancy_reported',
  note?: string,
): Promise<void> {
  const existing = await getPakkiRecord(db, settlementId);
  if (!existing) return;
  const now = new Date().toISOString();
  await db.run(
    'UPDATE pakki_records SET farmer_ack_status = ?, farmer_ack_note = ?, ack_at = ? WHERE settlement_id = ?',
    [action, note?.trim() || null, now, settlementId],
  );
  await appendAuditLog(db, {
    actor: 'Farmer',
    category: 'pakki_parchi',
    entityId: settlementId,
    action,
    detail: { slipNo: existing.slipNo, ...(note?.trim() ? { note: note.trim() } : {}) },
    at: now,
  });
}
