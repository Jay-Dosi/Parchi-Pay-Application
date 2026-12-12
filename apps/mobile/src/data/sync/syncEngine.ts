import { ulid } from 'ulid';
import type { DbAdapter } from '../db';
import type { TraderAccount } from '../repo/auth';
import { getSupabaseClient } from './supabaseClient';

export interface SyncResult {
  ok: boolean;
  pushed: Record<string, number>;
  pulled: Record<string, number>;
  errors: string[];
}

interface SyncTableDef {
  local: string;
  remote: string;
  pk: string;
  columns: string[];
  compositeKey?: string;
  timestampCol: string | null;
}

const SYNC_TABLES: SyncTableDef[] = [
  {
    local: 'farmers',
    remote: 'farmers',
    pk: 'id',
    compositeKey: 'trader_id,id',
    timestampCol: 'created_at',
    columns: ['id', 'name_hi', 'name_en', 'aliases', 'village', 'phone', 'upi_vpa', 'created_at'],
  },
  {
    local: 'rate_cards',
    remote: 'rate_cards',
    pk: 'id',
    compositeKey: 'trader_id,id',
    timestampCol: 'created_at',
    columns: ['id', 'effective_from', 'json', 'created_at'],
  },
  {
    local: 'settlements',
    remote: 'settlements',
    pk: 'id',
    compositeKey: 'trader_id,id',
    timestampCol: 'created_at',
    columns: [
      'id', 'slip_no', 'mandi_date', 'farmer_id', 'commodity', 'status',
      'grams', 'bhav', 'gross', 'payable', 'json', 'verify_code',
      'supersedes', 'superseded_by', 'void_reason', 'created_at',
    ],
  },
  {
    local: 'ledger_entries',
    remote: 'ledger_entries',
    pk: 'id',
    compositeKey: 'trader_id,id',
    timestampCol: 'at',
    columns: ['id', 'at', 'mandi_date', 'settlement_id', 'book', 'account', 'dr', 'cr', 'memo'],
  },
  {
    local: 'payout_chunks',
    remote: 'payout_chunks',
    pk: 'id',
    compositeKey: 'trader_id,id',
    timestampCol: null,
    columns: [
      'id', 'settlement_id', 'seq', 'amount', 'channel', 'status',
      'paid_at', 'utr', 'upi_link',
    ],
  },
];

async function getOrCreateCloudTraderId(db: DbAdapter): Promise<string> {
  const row = await db.get<{ value: string }>(
    "SELECT value FROM settings WHERE key = 'cloud_trader_id'",
  );
  if (row?.value) return row.value;
  const id = `trd_${ulid()}`;
  await db.run(
    "INSERT OR REPLACE INTO settings (key, value) VALUES ('cloud_trader_id', ?)",
    [id],
  );
  return id;
}

async function getLastSyncTime(db: DbAdapter, table: string): Promise<string> {
  const row = await db.get<{ value: string }>(
    "SELECT value FROM settings WHERE key = ?",
    [`sync_ts_${table}`],
  );
  return row?.value ?? '1970-01-01T00:00:00Z';
}

async function setLastSyncTime(db: DbAdapter, table: string, ts: string): Promise<void> {
  await db.run(
    "INSERT OR REPLACE INTO settings (key, value) VALUES (?, ?)",
    [`sync_ts_${table}`, ts],
  );
}

async function pushTable(db: DbAdapter, traderId: string, def: SyncTableDef): Promise<number> {
  const lastSync = await getLastSyncTime(db, def.local);
  const colList = def.columns.join(', ');

  type AnyRow = Record<string, unknown>;
  let rows: AnyRow[];

  if (def.timestampCol) {
    rows = await db.all<AnyRow>(
      `SELECT ${colList} FROM ${def.local} WHERE ${def.timestampCol} > ?`,
      [lastSync],
    );
  } else {
    rows = await db.all<AnyRow>(`SELECT ${colList} FROM ${def.local}`, []);
  }

  if (rows.length === 0) return 0;

  const cloudRows = rows.map((r) => ({
    ...r,
    trader_id: traderId,
    updated_at: new Date().toISOString(),
    ...(def.local === 'rate_cards' && typeof r.json === 'string'
      ? { json: JSON.parse(r.json as string) }
      : {}),
    ...(def.local === 'farmers' && typeof r.aliases === 'string'
      ? { aliases: JSON.parse(r.aliases as string) }
      : {}),
  }));

  const BATCH = 100;
  let pushed = 0;
  for (let i = 0; i < cloudRows.length; i += BATCH) {
    const batch = cloudRows.slice(i, i + BATCH);
    const { error } = await getSupabaseClient()
      .from(def.remote)
      .upsert(batch, { onConflict: def.compositeKey ?? def.pk });
    if (error) throw new Error(error.message);
    pushed += batch.length;
  }

  return pushed;
}

async function pullTable(db: DbAdapter, traderId: string, def: SyncTableDef): Promise<number> {
  const lastSync = await getLastSyncTime(db, def.local);

  type AnyRow = Record<string, unknown>;
  const { data, error } = await getSupabaseClient()
    .from(def.remote)
    .select('*')
    .eq('trader_id', traderId)
    .gt('updated_at', lastSync)
    .order('updated_at', { ascending: true })
    .limit(500);

  if (error) throw new Error(error.message);
  const rows = (data ?? []) as AnyRow[];
  if (rows.length === 0) return 0;

  const colList = def.columns.join(', ');
  const placeholders = def.columns.map(() => '?').join(', ');
  const updateSet = def.columns
    .filter((c) => c !== 'id')
    .map((c) => `${c} = excluded.${c}`)
    .join(', ');

  await db.transaction(async (tx) => {
    for (const row of rows) {
      const values = def.columns.map((col) => {
        const val = row[col];
        if ((col === 'json' || col === 'aliases') && typeof val === 'object' && val !== null) {
          return JSON.stringify(val);
        }
        return val as string | number | null;
      });
      await tx.run(
        `INSERT INTO ${def.local} (${colList}) VALUES (${placeholders})
         ON CONFLICT(${def.pk}) DO UPDATE SET ${updateSet}`,
        values,
      );
    }
  });

  return rows.length;
}

export async function syncAll(
  db: DbAdapter,
  _localTraderId: string,
  trader?: TraderAccount,
): Promise<SyncResult> {
  const result: SyncResult = { ok: true, pushed: {}, pulled: {}, errors: [] };

  if (!_localTraderId) {
    result.ok = false;
    result.errors.push('No trader ID for sync');
    return result;
  }

  const cloudTraderId = await getOrCreateCloudTraderId(db);

  if (trader) {
    const { error } = await getSupabaseClient().from('traders').upsert([{
      id: cloudTraderId,
      name: trader.name,
      phone: trader.phone,
      firm_name_hi: trader.firmNameHi,
      firm_name_en: trader.firmNameEn,
      mandi_name: trader.mandiName,
      created_at: trader.createdAt,
      updated_at: new Date().toISOString(),
    }], { onConflict: 'id' });

    if (error) {
      result.ok = false;
      result.errors.push(`traders: ${error.message}`);
      return result;
    }
  }

  const syncStartedAt = new Date().toISOString();

  for (const table of SYNC_TABLES) {
    try {
      result.pushed[table.local] = await pushTable(db, cloudTraderId, table);
      result.pulled[table.local] = await pullTable(db, cloudTraderId, table);
      await setLastSyncTime(db, table.local, syncStartedAt);
    } catch (err) {
      const msg = `${table.local}: ${err instanceof Error ? err.message : String(err)}`;
      result.errors.push(msg);
      result.ok = false;
    }
  }

  return result;
}
