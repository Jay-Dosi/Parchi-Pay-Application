import { ulid } from 'ulid';
import {
  buildPakkiParchiPayload,
  computeSettlement,
  encodePakkiParchiQrUrl,
  postLedger,
  signPakkiParchi,
  type DeductionOverrideInput,
  type GuardOverrideRecord,
  type PayoutRecipientInput,
  type Settlement,
} from '@parchi/core';
import { formatSlipDateCode, getIstDate } from '../config';
import type { DbAdapter } from '../db';
import { ensureFirmSigningKey } from '../signingKeys';
import { ApiError } from './errors';
import { appendAuditLog, getActiveRateCard, getFarmerById, getJurisdictionConfig, getSettings } from './store';
import { computeVerifyCode } from './verifyCode';

export interface ConfirmSettlementInput {
  farmerId: string;
  commodity: string;
  grams: number;
  bhavPaisePerQuintal: number;
  bags?: number;
  cashAdvancesPaise: number[];
  overrides: Record<string, DeductionOverrideInput>;
  cashAtSettlementPaise?: number;
  rawUtterance: string;
  payoutRecipients?: PayoutRecipientInput[];
  supersedes?: string;
  expectedPayablePaise: number;
  mandiDateOverride?: string;
  guardOverrides?: GuardOverrideRecord[];
  approvedDraftVersion?: number;
  operatorName?: string;
}

export async function confirmSettlement(
  db: DbAdapter,
  input: ConfirmSettlementInput,
): Promise<Settlement> {
  return db.transaction(async (tx): Promise<Settlement> => {
    const farmer = await getFarmerById(tx, input.farmerId);
    if (!farmer) {
      throw new ApiError(404, 'farmer_not_found', `Farmer ${input.farmerId} not found`);
    }

    const now = new Date();
    const createdAt = now.toISOString();
    const mandiDate = input.mandiDateOverride ?? getIstDate(now);
    const settings = await getSettings(tx);
    const rateCard = await getActiveRateCard(tx, mandiDate);

    if (input.supersedes) {
      const oldRow = await tx.get<{ id: string; superseded_by: string | null }>(
        'SELECT id, superseded_by FROM settlements WHERE id = ?',
        [input.supersedes],
      );
      if (!oldRow) {
        throw new ApiError(404, 'supersedes_not_found', `Settlement ${input.supersedes} not found`);
      }
    }

    const counterRow = await tx.get<{ last: number }>(
      'INSERT INTO slip_counters (mandi_date, last) VALUES (?, 1) ON CONFLICT(mandi_date) DO UPDATE SET last = last + 1 RETURNING last',
      [mandiDate],
    );

    const slipNo = `PP-${formatSlipDateCode(mandiDate)}-${String(counterRow!.last).padStart(3, '0')}`;
    const settlementId = ulid();

    const settlementInputs = {
      farmerId: input.farmerId,
      commodity: input.commodity,
      grams: input.grams,
      bhavPaisePerQuintal: input.bhavPaisePerQuintal,
      ...(input.bags !== undefined ? { bags: input.bags } : {}),
      cashAdvancesPaise: input.cashAdvancesPaise,
      overrides: input.overrides,
      cashAtSettlementPaise: input.cashAtSettlementPaise ?? 0,
    };
    const computeOptions = {
      id: settlementId,
      slipNo,
      createdAt,
      mandiDate,
      rawUtterance: input.rawUtterance,
      upiCapPaise: settings.upiCapPaise,
      upiSplit: settings.upiSplit,
      farmerVpa: farmer.upiVpa || undefined,
      farmerName: farmer.nameEn || farmer.nameHi,
      chunkIdGenerator: () => ulid(),
    };
    const baseSettlement = computeSettlement(
      settlementInputs,
      rateCard,
      settings.profile,
      computeOptions,
    );

    if (baseSettlement.flags?.some((f) => f.startsWith('bag_count_needed:'))) {
      throw new ApiError(400, 'bag_count_needed', 'Bag ginti chahiye', {
        flags: baseSettlement.flags,
      });
    }

    if (baseSettlement.lines.payable !== input.expectedPayablePaise) {
      throw new ApiError(
        409,
        'payable_mismatch',
        'Computed payable differs from client expectedPayablePaise',
        {
          expectedPayablePaise: input.expectedPayablePaise,
          computedPayablePaise: baseSettlement.lines.payable,
        },
      );
    }

    let computed = baseSettlement;
    if (input.payoutRecipients) {
      const recipientsTotal = input.payoutRecipients.reduce(
        (sum, recipient) => sum + recipient.amountPaise,
        0,
      );
      if (recipientsTotal !== baseSettlement.lines.payable) {
        throw new ApiError(
          400,
          'payout_recipients_mismatch',
          'Recipient amounts must equal the settlement payable',
          {
            recipientTotalPaise: recipientsTotal,
            payablePaise: baseSettlement.lines.payable,
          },
        );
      }
      const cashAtSettlementPaise = input.cashAtSettlementPaise ?? 0;
      if (cashAtSettlementPaise > baseSettlement.lines.payable) {
        throw new ApiError(
          400,
          'cash_at_settlement_exceeds_payable',
          'Cash at settlement cannot exceed the payable',
        );
      }
      let counterCashRemaining = cashAtSettlementPaise;
      for (const recipient of input.payoutRecipients) {
        const counterCash = Math.min(counterCashRemaining, recipient.amountPaise);
        counterCashRemaining -= counterCash;
        if (recipient.amountPaise > counterCash && recipient.channel !== 'cash' && !recipient.destination) {
          throw new ApiError(
            400,
            'payout_recipient_destination_required',
            'Each bank or UPI recipient needs a destination',
          );
        }
      }
      computed = computeSettlement(settlementInputs, rateCard, settings.profile, {
        ...computeOptions,
        payoutRecipients: input.payoutRecipients,
      });
    }

    if (input.supersedes) {
      computed.supersedes = input.supersedes;
    }

    computed.verifyCode = await computeVerifyCode(computed);

    await tx.run(
      `INSERT INTO settlements (
        id, slip_no, mandi_date, farmer_id, commodity, status, grams, bhav, gross, payable,
        json, verify_code, supersedes, superseded_by, void_reason, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, NULL, ?)`,
      [
        computed.id,
        computed.slipNo,
        computed.mandiDate,
        computed.farmerId,
        computed.commodity,
        computed.status,
        computed.inputs.grams,
        computed.inputs.bhavPaisePerQuintal,
        computed.lines.gross,
        computed.lines.payable,
        JSON.stringify(computed),
        computed.verifyCode,
        computed.supersedes ?? null,
        computed.createdAt,
      ],
    );

    for (const chunk of computed.payout.chunks) {
      await tx.run(
        'INSERT INTO payout_chunks (id, settlement_id, seq, amount, channel, status, paid_at, utr, upi_link) VALUES (?, ?, ?, ?, ?, ?, NULL, NULL, ?)',
        [
          chunk.id,
          computed.id,
          chunk.seq,
          chunk.amountPaise,
          chunk.channel,
          chunk.status,
          chunk.upiLink ?? null,
        ],
      );
      await tx.run(
        'INSERT INTO chunk_meta (chunk_id, settlement_id, detailed_status, extended_channel, operator) VALUES (?, ?, ?, ?, ?)',
        [
          chunk.id,
          computed.id,
          chunk.status === 'paid' ? 'MANUALLY_MARKED_PAID' : 'PENDING',
          chunk.channel,
          input.operatorName ?? settings.proprietor,
        ],
      );
    }

    const jurisdiction = await getJurisdictionConfig(tx);
    const signingKey = await ensureFirmSigningKey(tx, {
      firmNameEn: settings.firmNameEn,
      licenceNo: settings.licenceNo,
    });
    const pakkiPayload = buildPakkiParchiPayload({
      settlement: computed,
      farmerDisplay: `${farmer.nameHi || farmer.nameEn}${farmer.village ? `, ${farmer.village}` : ''}`,
      firmNameHi: settings.firmNameHi,
      firmNameEn: settings.firmNameEn,
      licenceNo: settings.licenceNo,
      mandiNameEn: settings.mandiNameEn,
      stateCode: jurisdiction.stateCode,
      keyId: signingKey.keyId,
      publicKeyB64Url: signingKey.publicKeyB64Url,
      paymentStatusSummary: computed.payout.chunks.length === 0 ? 'NO_BALANCE_DUE' : 'PENDING',
    });
    const signedPakki = signPakkiParchi(pakkiPayload, signingKey.privateKeyHex);
    const qrUrl = encodePakkiParchiQrUrl(signedPakki);
    await tx.run(
      'INSERT INTO pakki_records (settlement_id, slip_no, key_id, payload_json, signature_b64u, short_digest8, qr_url, farmer_ack_status, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
      [
        computed.id,
        computed.slipNo,
        signingKey.keyId,
        JSON.stringify(signedPakki.payload),
        signedPakki.signatureB64Url,
        signedPakki.shortDigest8,
        qrUrl,
        'unacknowledged',
        createdAt,
      ],
    );

    if (input.guardOverrides && input.guardOverrides.length > 0) {
      for (const gov of input.guardOverrides) {
        await appendAuditLog(tx, {
          actor: gov.operator,
          category: 'mandi_guard_override',
          entityId: computed.id,
          action: 'override_warning',
          detail: {
            warningId: gov.warningId,
            field: gov.field,
            reason: gov.reason,
            draftVersion: gov.draftVersion,
          },
          at: createdAt,
        });
      }
    }

    await appendAuditLog(tx, {
      actor: input.operatorName ?? settings.proprietor,
      category: 'settlement',
      entityId: computed.id,
      action: 'confirm',
      detail: {
        slipNo: computed.slipNo,
        payablePaise: computed.lines.payable,
        pakkiKeyId: signingKey.keyId,
        ...(input.approvedDraftVersion !== undefined ? { approvedDraftVersion: input.approvedDraftVersion } : {}),
      },
      at: createdAt,
    });

    const ledgerEntries = postLedger(computed, () => ulid());
    for (const le of ledgerEntries) {
      await tx.run(
        'INSERT INTO ledger_entries (id, at, mandi_date, settlement_id, book, account, dr, cr, memo) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
        [le.id, le.at, le.mandiDate, le.settlementId, le.book, le.account, le.dr, le.cr, le.memo],
      );
    }

    if (input.rawUtterance.trim()) {
      await tx.run(
        'INSERT INTO utterances (id, at, mandi_date, text, settlement_id) VALUES (?, ?, ?, ?, ?)',
        [ulid(), createdAt, mandiDate, input.rawUtterance.trim(), computed.id],
      );
    }

    if (input.supersedes) {
      const prevRow = await tx.get<{ json: string }>('SELECT json FROM settlements WHERE id = ?', [
        input.supersedes,
      ]);
      const prevJson = JSON.parse(prevRow!.json) as Settlement;
      prevJson.supersededBy = computed.id;
      await tx.run('UPDATE settlements SET superseded_by = ?, json = ? WHERE id = ?', [
        computed.id,
        JSON.stringify(prevJson),
        input.supersedes,
      ]);
    }

    return computed;
  });
}
