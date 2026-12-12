import { ulid } from 'ulid';
import {
  buildPakkiParchiPayload,
  encodePakkiParchiQrUrl,
  reverseLedgerEntries,
  signPakkiParchi,
  type LedgerEntry,
  type Settlement,
} from '@parchi/core';
import { getIstDate } from '../config';
import type { DbAdapter } from '../db';
import { ensureFirmSigningKey } from '../signingKeys';
import { ApiError } from './errors';
import {
  appendAuditLog,
  getFarmerById,
  getJurisdictionConfig,
  getSettlementById,
  getSettings,
} from './store';

export async function voidSettlement(
  db: DbAdapter,
  settlementId: string,
  reason: string,
): Promise<Settlement> {
  const trimmedReason = reason.trim();
  if (!trimmedReason) {
    throw new ApiError(400, 'validation_error', 'Void reason is required');
  }

  return db.transaction(async (tx): Promise<Settlement> => {
    const existing = await getSettlementById(tx, settlementId);
    if (!existing) {
      throw new ApiError(404, 'settlement_not_found', `Settlement ${settlementId} not found`);
    }
    if (existing.status === 'void') {
      throw new ApiError(409, 'already_void', 'Settlement is already voided');
    }

    const now = new Date();
    const voidAt = now.toISOString();
    const mandiDate = getIstDate(now);

    const existingRows = await tx.all<{
      id: string;
      at: string;
      mandi_date: string;
      settlement_id: string;
      book: 'farmer' | 'day';
      account: string;
      dr: number;
      cr: number;
      memo: string;
    }>(
      'SELECT id, at, mandi_date, settlement_id, book, account, dr, cr, memo FROM ledger_entries WHERE settlement_id = ?',
      [settlementId],
    );

    const mapped: LedgerEntry[] = existingRows.map((r) => ({
      id: r.id,
      at: r.at,
      mandiDate: r.mandi_date,
      settlementId: r.settlement_id,
      book: r.book,
      account: r.account,
      dr: r.dr,
      cr: r.cr,
      memo: r.memo,
    }));

    const reversals = reverseLedgerEntries(mapped, voidAt, mandiDate, trimmedReason, () => ulid());
    for (const r of reversals) {
      await tx.run(
        'INSERT INTO ledger_entries (id, at, mandi_date, settlement_id, book, account, dr, cr, memo) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
        [r.id, r.at, r.mandiDate, r.settlementId, r.book, r.account, r.dr, r.cr, r.memo],
      );
    }

    existing.status = 'void';
    existing.voidReason = trimmedReason;

    await tx.run('UPDATE settlements SET status = ?, void_reason = ?, json = ? WHERE id = ?', [
      'void',
      trimmedReason,
      JSON.stringify(existing),
      settlementId,
    ]);

    const pakkiExists = await tx.get<{ settlement_id: string }>(
      'SELECT settlement_id FROM pakki_records WHERE settlement_id = ?',
      [settlementId],
    );
    if (pakkiExists) {
      const settings = await getSettings(tx);
      const farmer = await getFarmerById(tx, existing.farmerId);
      const jurisdiction = await getJurisdictionConfig(tx);
      const signingKey = await ensureFirmSigningKey(tx, {
        firmNameEn: settings.firmNameEn,
        licenceNo: settings.licenceNo,
      });
      const voidPayload = buildPakkiParchiPayload({
        settlement: existing,
        farmerDisplay: farmer
          ? `${farmer.nameHi || farmer.nameEn}${farmer.village ? `, ${farmer.village}` : ''}`
          : existing.farmerId,
        firmNameHi: settings.firmNameHi,
        firmNameEn: settings.firmNameEn,
        licenceNo: settings.licenceNo,
        mandiNameEn: settings.mandiNameEn,
        stateCode: jurisdiction.stateCode,
        keyId: signingKey.keyId,
        publicKeyB64Url: signingKey.publicKeyB64Url,
        paymentStatusSummary: 'VOID',
      });
      const signed = signPakkiParchi(voidPayload, signingKey.privateKeyHex);
      await tx.run(
        'UPDATE pakki_records SET payload_json = ?, signature_b64u = ?, short_digest8 = ?, qr_url = ? WHERE settlement_id = ?',
        [
          JSON.stringify(signed.payload),
          signed.signatureB64Url,
          signed.shortDigest8,
          encodePakkiParchiQrUrl(signed),
          settlementId,
        ],
      );
    }

    await appendAuditLog(tx, {
      actor: 'Operator',
      category: 'settlement',
      entityId: settlementId,
      action: 'void',
      detail: { slipNo: existing.slipNo, reason: trimmedReason },
      at: voidAt,
    });

    return existing;
  });
}
