import { ulid } from 'ulid';
import {
  isSettledDetailedStatus,
  postChunkPaidLedger,
  type BankBeneficiaryDetails,
  type CashPaymentReceipt,
  type DetailedPaymentStatus,
  type ExtendedPayoutChannel,
  type PayoutChannel,
  type Settlement,
} from '@parchi/core';
import type { DbAdapter } from '../db';
import { ApiError } from './errors';
import { appendAuditLog, getChunkMetaMap, getSettlementById } from './store';

export interface ChunkPatchInput {
  status?: 'pending' | 'paid';
  detailedStatus?: DetailedPaymentStatus;
  utr?: string;
  channel?: PayoutChannel;
  extendedChannel?: ExtendedPayoutChannel;
  operator?: string;
  failedReason?: string;
  bankBeneficiary?: BankBeneficiaryDetails;
  cashReceipt?: CashPaymentReceipt;
}

function mapExtendedToBaseChannel(ch: ExtendedPayoutChannel): PayoutChannel {
  if (ch === 'upi') return 'upi';
  if (ch === 'cash') return 'cash';
  return 'bank';
}

export async function updatePayoutChunk(
  db: DbAdapter,
  settlementId: string,
  chunkId: string,
  patch: ChunkPatchInput,
): Promise<Settlement> {
  return db.transaction(async (tx): Promise<Settlement> => {
    const settlement = await getSettlementById(tx, settlementId);
    if (!settlement) {
      throw new ApiError(404, 'settlement_not_found', `Settlement ${settlementId} not found`);
    }
    if (settlement.status === 'void') {
      throw new ApiError(409, 'settlement_void', 'Cannot update payout chunk on a voided slip');
    }

    const chunk = settlement.payout.chunks.find((c) => c.id === chunkId);
    if (!chunk) {
      throw new ApiError(404, 'chunk_not_found', `Chunk ${chunkId} not found`);
    }

    const metaMap = await getChunkMetaMap(tx, settlementId);
    const existingMeta = metaMap[chunkId];

    const nextExtChannel: ExtendedPayoutChannel =
      patch.extendedChannel ?? patch.channel ?? existingMeta?.extendedChannel ?? chunk.channel;
    const nextChannel: PayoutChannel = patch.channel ?? mapExtendedToBaseChannel(nextExtChannel);
    const nextUtr = patch.utr !== undefined ? patch.utr.trim().slice(0, 40) : chunk.utr;

    let nextDetailedStatus: DetailedPaymentStatus =
      patch.detailedStatus ??
      (patch.status === 'paid'
        ? nextUtr
          ? 'UTR_RECORDED'
          : 'MANUALLY_MARKED_PAID'
        : patch.status === 'pending'
          ? 'PENDING'
          : existingMeta?.detailedStatus ?? (chunk.status === 'paid' ? 'MANUALLY_MARKED_PAID' : 'PENDING'));

    if (patch.detailedStatus === undefined && patch.utr && nextStatusShouldRecordUtr(patch.status)) {
      nextDetailedStatus = 'UTR_RECORDED';
    }

    const nextStatus: 'pending' | 'paid' =
      patch.status ?? (isSettledDetailedStatus(nextDetailedStatus) ? 'paid' : chunk.status);

    const transitioningToPaid = chunk.status === 'pending' && nextStatus === 'paid';
    const nowIso = new Date().toISOString();
    const paidAt = transitioningToPaid ? nowIso : chunk.paidAt;
    const initiatedAt =
      nextDetailedStatus === 'INITIATED' ? nowIso : existingMeta?.initiatedAt;
    const reconciledAt =
      nextDetailedStatus === 'RECONCILED' ? nowIso : existingMeta?.reconciledAt;

    await tx.run(
      'UPDATE payout_chunks SET channel = ?, status = ?, paid_at = ?, utr = ? WHERE id = ?',
      [nextChannel, nextStatus, paidAt ?? null, nextUtr ?? null, chunkId],
    );

    await tx.run(
      `INSERT OR REPLACE INTO chunk_meta (
        chunk_id, settlement_id, detailed_status, extended_channel, operator,
        initiated_at, reconciled_at, failed_reason, bank_beneficiary_json, cash_receipt_json
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        chunkId,
        settlementId,
        nextDetailedStatus,
        nextExtChannel,
        patch.operator ?? existingMeta?.operator ?? 'Operator',
        initiatedAt ?? null,
        reconciledAt ?? null,
        patch.failedReason ?? existingMeta?.failedReason ?? null,
        patch.bankBeneficiary
          ? JSON.stringify(patch.bankBeneficiary)
          : existingMeta?.bankBeneficiary
            ? JSON.stringify(existingMeta.bankBeneficiary)
            : null,
        patch.cashReceipt
          ? JSON.stringify(patch.cashReceipt)
          : existingMeta?.cashReceipt
            ? JSON.stringify(existingMeta.cashReceipt)
            : null,
      ],
    );

    const updatedChunk = {
      ...chunk,
      channel: nextChannel,
      status: nextStatus,
      ...(paidAt ? { paidAt } : {}),
      ...(nextUtr ? { utr: nextUtr } : {}),
    };

    if (transitioningToPaid) {
      const entries = postChunkPaidLedger(settlement, updatedChunk, paidAt!, () => ulid());
      for (const le of entries) {
        await tx.run(
          'INSERT INTO ledger_entries (id, at, mandi_date, settlement_id, book, account, dr, cr, memo) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
          [le.id, le.at, le.mandiDate, le.settlementId, le.book, le.account, le.dr, le.cr, le.memo],
        );
      }
    }

    await appendAuditLog(tx, {
      actor: patch.operator ?? existingMeta?.operator ?? 'Operator',
      category: 'payment',
      entityId: settlementId,
      action: `chunk_${nextDetailedStatus.toLowerCase()}`,
      detail: {
        chunkId,
        channel: nextExtChannel,
        ...(nextUtr ? { utr: nextUtr } : {}),
        ...(patch.failedReason ? { failedReason: patch.failedReason } : {}),
      },
      at: nowIso,
    });

    const updated = (await getSettlementById(tx, settlementId))!;
    await tx.run('UPDATE settlements SET json = ? WHERE id = ?', [
      JSON.stringify(updated),
      settlementId,
    ]);
    return updated;
  });
}

function nextStatusShouldRecordUtr(status?: 'pending' | 'paid'): boolean {
  return status === 'paid';
}
