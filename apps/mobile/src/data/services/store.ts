import {
  defaultJurisdictionConfig,
  type BankBeneficiaryDetails,
  type CashPaymentReceipt,
  type ChunkExtendedMeta,
  type CommodityDef,
  type DetailedPaymentStatus,
  type ExtendedPayoutChannel,
  type Farmer,
  type JurisdictionConfig,
  type PakkiParchiPayload,
  type PayoutChunk,
  type RateCard,
  type Settlement,
  type Settings,
} from '@parchi/core';
import { ulid } from 'ulid';
import { DEFAULT_ANDROID_SETTINGS, type AndroidSettings } from '../config';
import type { DbExecutor } from '../db';
import { DEFAULT_SETTINGS } from '../seed';

export interface PakkiRecordRow {
  settlementId: string;
  slipNo: string;
  keyId: string;
  payload: PakkiParchiPayload;
  signatureB64Url: string;
  shortDigest8: string;
  qrUrl: string;
  farmerAckStatus: 'unacknowledged' | 'acknowledged' | 'discrepancy_reported';
  farmerAckNote?: string;
  ackAt?: string;
  createdAt: string;
}

export interface AuditLogRow {
  id: string;
  at: string;
  actor: string;
  category: string;
  entityId?: string;
  action: string;
  detail: Record<string, unknown>;
}

export async function appendAuditLog(
  db: DbExecutor,
  entry: {
    actor: string;
    category: string;
    entityId?: string;
    action: string;
    detail?: Record<string, unknown>;
    at?: string;
  },
): Promise<void> {
  await db.run(
    'INSERT INTO audit_log (id, at, actor, category, entity_id, action, detail_json) VALUES (?, ?, ?, ?, ?, ?, ?)',
    [
      ulid(),
      entry.at ?? new Date().toISOString(),
      entry.actor,
      entry.category,
      entry.entityId ?? null,
      entry.action,
      JSON.stringify(entry.detail ?? {}),
    ],
  );
}

export async function getAuditLogEntries(db: DbExecutor, limit = 50): Promise<AuditLogRow[]> {
  const rows = await db.all<{
    id: string;
    at: string;
    actor: string;
    category: string;
    entity_id: string | null;
    action: string;
    detail_json: string;
  }>('SELECT id, at, actor, category, entity_id, action, detail_json FROM audit_log ORDER BY at DESC LIMIT ?', [
    limit,
  ]);
  return rows.map((r) => ({
    id: r.id,
    at: r.at,
    actor: r.actor,
    category: r.category,
    ...(r.entity_id ? { entityId: r.entity_id } : {}),
    action: r.action,
    detail: JSON.parse(r.detail_json || '{}') as Record<string, unknown>,
  }));
}

export async function getJurisdictionConfig(db: DbExecutor): Promise<JurisdictionConfig> {
  const settings = await getSettings(db);
  const card = await getActiveRateCard(db);
  const row = await db.get<{ value: string }>("SELECT value FROM settings WHERE key = 'jurisdiction'");
  const base = defaultJurisdictionConfig(settings.profile, settings.mandiNameEn, card.id);
  if (!row) return base;
  return { ...base, ...(JSON.parse(row.value) as Partial<JurisdictionConfig>) };
}

export async function getPakkiRecord(db: DbExecutor, settlementId: string): Promise<PakkiRecordRow | null> {
  const row = await db.get<{
    settlement_id: string;
    slip_no: string;
    key_id: string;
    payload_json: string;
    signature_b64u: string;
    short_digest8: string;
    qr_url: string;
    farmer_ack_status: 'unacknowledged' | 'acknowledged' | 'discrepancy_reported';
    farmer_ack_note: string | null;
    ack_at: string | null;
    created_at: string;
  }>('SELECT * FROM pakki_records WHERE settlement_id = ?', [settlementId]);
  if (!row) return null;
  return {
    settlementId: row.settlement_id,
    slipNo: row.slip_no,
    keyId: row.key_id,
    payload: JSON.parse(row.payload_json) as PakkiParchiPayload,
    signatureB64Url: row.signature_b64u,
    shortDigest8: row.short_digest8,
    qrUrl: row.qr_url,
    farmerAckStatus: row.farmer_ack_status,
    ...(row.farmer_ack_note ? { farmerAckNote: row.farmer_ack_note } : {}),
    ...(row.ack_at ? { ackAt: row.ack_at } : {}),
    createdAt: row.created_at,
  };
}

export async function getChunkMetaMap(db: DbExecutor, settlementId: string): Promise<Record<string, ChunkExtendedMeta>> {
  const rows = await db.all<{
    chunk_id: string;
    detailed_status: DetailedPaymentStatus;
    extended_channel: ExtendedPayoutChannel;
    operator: string | null;
    initiated_at: string | null;
    reconciled_at: string | null;
    failed_reason: string | null;
    bank_beneficiary_json: string | null;
    cash_receipt_json: string | null;
  }>('SELECT * FROM chunk_meta WHERE settlement_id = ?', [settlementId]);
  const out: Record<string, ChunkExtendedMeta> = {};
  for (const r of rows) {
    out[r.chunk_id] = {
      detailedStatus: r.detailed_status,
      extendedChannel: r.extended_channel,
      ...(r.operator ? { operator: r.operator } : {}),
      ...(r.initiated_at ? { initiatedAt: r.initiated_at } : {}),
      ...(r.reconciled_at ? { reconciledAt: r.reconciled_at } : {}),
      ...(r.failed_reason ? { failedReason: r.failed_reason } : {}),
      ...(r.bank_beneficiary_json ? { bankBeneficiary: JSON.parse(r.bank_beneficiary_json) as BankBeneficiaryDetails } : {}),
      ...(r.cash_receipt_json ? { cashReceipt: JSON.parse(r.cash_receipt_json) as CashPaymentReceipt } : {}),
    };
  }
  return out;
}

export async function getSettings(db: DbExecutor): Promise<Settings> {
  const row = await db.get<{ value: string }>("SELECT value FROM settings WHERE key = 'app'");
  if (!row) return { ...DEFAULT_SETTINGS };
  return { ...DEFAULT_SETTINGS, ...(JSON.parse(row.value) as Partial<Settings>) };
}

export async function getAndroidSettings(db: DbExecutor): Promise<AndroidSettings> {
  const row = await db.get<{ value: string }>("SELECT value FROM settings WHERE key = 'android'");
  if (!row) return { ...DEFAULT_ANDROID_SETTINGS };
  return { ...DEFAULT_ANDROID_SETTINGS, ...(JSON.parse(row.value) as Partial<AndroidSettings>) };
}

export async function getActiveRateCard(db: DbExecutor, forDate?: string): Promise<RateCard> {
  const row = forDate
    ? await db.get<{ json: string }>(
        'SELECT json FROM rate_cards WHERE effective_from <= ? ORDER BY effective_from DESC, created_at DESC LIMIT 1',
        [forDate],
      )
    : undefined;

  const fallback =
    row ??
    (await db.get<{ json: string }>(
      'SELECT json FROM rate_cards ORDER BY effective_from DESC, created_at DESC LIMIT 1',
    ));

  if (!fallback) {
    throw new Error('No rate card found in database');
  }
  return JSON.parse(fallback.json) as RateCard;
}

export function mapFarmerRow(r: {
  id: string;
  name_hi: string | null;
  name_en: string | null;
  aliases: string;
  village: string | null;
  phone: string | null;
  upi_vpa: string | null;
  created_at: string;
}): Farmer {
  return {
    id: r.id,
    nameHi: r.name_hi ?? '',
    nameEn: r.name_en ?? '',
    aliases: JSON.parse(r.aliases) as string[],
    village: r.village ?? '',
    phone: r.phone ?? '',
    upiVpa: r.upi_vpa ?? '',
    createdAt: r.created_at,
  };
}

export async function listFarmers(db: DbExecutor): Promise<Farmer[]> {
  const rows = await db.all<Parameters<typeof mapFarmerRow>[0]>(
    'SELECT id, name_hi, name_en, aliases, village, phone, upi_vpa, created_at FROM farmers ORDER BY name_en, name_hi',
  );
  return rows.map(mapFarmerRow);
}

export async function getFarmerById(db: DbExecutor, id: string): Promise<Farmer | null> {
  const row = await db.get<Parameters<typeof mapFarmerRow>[0]>(
    'SELECT id, name_hi, name_en, aliases, village, phone, upi_vpa, created_at FROM farmers WHERE id = ?',
    [id],
  );
  return row ? mapFarmerRow(row) : null;
}

export function mapChunkRow(r: {
  id: string;
  seq: number;
  amount: number;
  channel: 'upi' | 'bank' | 'cash';
  status: 'pending' | 'paid';
  paid_at: string | null;
  utr: string | null;
  upi_link: string | null;
}): PayoutChunk {
  return {
    id: r.id,
    seq: r.seq,
    amountPaise: r.amount,
    channel: r.channel,
    status: r.status,
    ...(r.paid_at ? { paidAt: r.paid_at } : {}),
    ...(r.utr ? { utr: r.utr } : {}),
    ...(r.upi_link ? { upiLink: r.upi_link } : {}),
  };
}

export async function getSettlementById(db: DbExecutor, id: string): Promise<Settlement | null> {
  const row = await db.get<{
    json: string;
    status: 'confirmed' | 'void';
    void_reason: string | null;
    superseded_by: string | null;
  }>('SELECT json, status, void_reason, superseded_by FROM settlements WHERE id = ?', [id]);
  if (!row) return null;

  const settlement = JSON.parse(row.json) as Settlement;
  const chunkRows = await db.all<Parameters<typeof mapChunkRow>[0]>(
    'SELECT id, seq, amount, channel, status, paid_at, utr, upi_link FROM payout_chunks WHERE settlement_id = ? ORDER BY seq ASC',
    [id],
  );
  const storedChunks = settlement.payout.chunks;

  settlement.status = row.status;
  if (row.void_reason) settlement.voidReason = row.void_reason;
  if (row.superseded_by) settlement.supersededBy = row.superseded_by;
  settlement.payout = {
    ...(settlement.payout.recipients ? { recipients: settlement.payout.recipients } : {}),
    chunks: chunkRows.map((chunkRow) => {
      const chunk = mapChunkRow(chunkRow);
      const storedChunk = storedChunks.find((stored) => stored.id === chunk.id);
      return storedChunk?.recipientId ? { ...chunk, recipientId: storedChunk.recipientId } : chunk;
    }),
  };
  return settlement;
}

export async function listCustomCommodities(db: DbExecutor): Promise<CommodityDef[]> {
  const rows = await db.all<{ key: string; label_hi: string; label_en: string; aliases: string }>(
    'SELECT key, label_hi, label_en, aliases FROM custom_commodities ORDER BY label_en',
  );
  return rows.map((r) => ({
    key: r.key,
    labelHi: r.label_hi,
    labelEn: r.label_en,
    aliases: JSON.parse(r.aliases) as string[],
  }));
}

export async function insertCustomCommodity(
  db: DbExecutor,
  commodity: { key: string; labelHi: string; labelEn: string; aliases?: string[] },
): Promise<void> {
  await db.run(
    'INSERT OR IGNORE INTO custom_commodities (key, label_hi, label_en, aliases, created_at) VALUES (?, ?, ?, ?, ?)',
    [
      commodity.key,
      commodity.labelHi,
      commodity.labelEn,
      JSON.stringify(commodity.aliases ?? []),
      new Date().toISOString(),
    ],
  );
}
