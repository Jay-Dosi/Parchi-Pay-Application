import type { DbAdapter } from '../db';
import {
  isSupabaseConfigured,
  supabaseSelect,
  supabaseUpsert,
  type SupabaseRow,
} from './supabaseClient';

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
}

const SYNC_TABLES: SyncTableDef[] = [
  {
    local: 'farmers',
    remote: 'farmers',
    pk: 'id',
    compositeKey: 'trader_id,id',
    columns: ['id', 'name_hi', 'name_en', 'aliases', 'village', 'phone', 'upi_vpa', 'created_at'],
  },
  {
    local: 'rate_cards',
    remote: 'rate_cards',
    pk: 'id',
    compositeKey: 'trader_id,id',
    columns: ['id', 'effective_from', 'json', 'created_at'],
  },
  {
    local: 'settlements',
    remote: 'settlements',
    pk: 'id',
    compositeKey: 'trader_id,id',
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
    columns: ['id', 'at', 'mandi_date', 'settlement_id', 'book', 'account', 'dr', 'cr', 'memo'],
  },
  {
    local: 'payout_chunks',
    remote: 'payout_chunks',
    pk: 'id',
    compositeKey: 'trader_id,id',
    columns: [
      'id', 'settlement_id', 'seq', 'amount', 'channel', 'status',
      'paid_at', 'utr', 'upi_link',
    ],
  },
];

async function getLastSyncTime(db: DbAdapter, table: string): Promise<string> {
  const row = await db.get<{ last_synced_at: string }>(
    "SELECT value as last_synced_at FROM settings WHERE key = ?",
    [`sync_ts_${table}`],
  );
  return row?.last_synced_at ?? '1970-01-01T00:00:00Z';
}

async function setLastSyncTime(db: DbAdapter, table: string, ts: string): Promise<void> {
  await db.run(
    "INSERT OR REPLACE INTO settings (key, value) VALUES (?, ?)",
    [`sync_ts_${table}`, ts],
  );
}

export async function syncAll(
  db: DbAdapter,
  traderId: string,
): Promise<SyncResult> {
  const result: SyncResult = { ok: true, pushed: {}, pulled: {}, errors: [] };

  if (!isSupabaseConfigured()) {
    result.ok = false;
    result.errors.push('Supabase not configured');
    return result;
  }

  if (!traderId) {
    result.ok = false;
    result.errors.push('No trader ID for sync');
    return result;
  }

  const syncStartedAt = new Date().toISOString();

  for (const table of SYNC_TABLES) {
    try {
      const pushCount = await pushTable(db, traderId, table);
      result.pushed[table.local] = pushCount;

      const pullCount = await pullTable(db, traderId, table);
      result.pulled[table.local] = pullCount;

      await setLastSyncTime(db, table.local, syncStartedAt);
    } catch (err) {
      const msg = `${table.local}: ${err instanceof Error ? err.message : String(err)}`;
      result.errors.push(msg);
      result.ok = false;
      console.warn('[Sync] Table sync failed', { table: table.local, error: msg });
    }
  }

  console.info('[Sync] Complete', {
    ok: result.ok,
    pushed: result.pushed,
    pulled: result.pulled,
    errorCount: result.errors.length,
  });

  return result;
}

async function pushTable(
  db: DbAdapter,
  traderId: string,
  def: SyncTableDef,
): Promise<number> {
  const lastSync = await getLastSyncTime(db, def.local);

  const colList = def.columns.join(', ');
  let rows: SupabaseRow[];

  if (def.local === 'farmers' || def.local === 'rate_cards') {
    rows = await db.all<SupabaseRow>(
      `SELECT ${colList} FROM ${def.local} WHERE created_at > ?`,
      [lastSync],
    );
  } else if (def.local === 'settlements') {
    rows = await db.all<SupabaseRow>(
      `SELECT ${colList} FROM ${def.local} WHERE created_at > ?`,
      [lastSync],
    );
  } else {
    rows = await db.all<SupabaseRow>(
      `SELECT ${colList} FROM ${def.local} WHERE at > ?`,
      [lastSync],
    );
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

  const BATCH_SIZE = 100;
  let pushed = 0;
  for (let i = 0; i < cloudRows.length; i += BATCH_SIZE) {
    const batch = cloudRows.slice(i, i + BATCH_SIZE);
    const res = await supabaseUpsert(
      def.remote,
      batch,
      def.compositeKey ?? def.pk,
    );
    if (res.error) {
      throw new Error(res.error.message);
    }
    pushed += batch.length;
  }

  console.info('[Sync] Pushed', { table: def.local, count: pushed });
  return pushed;
}

async function pullTable(
  db: DbAdapter,
  traderId: string,
  def: SyncTableDef,
): Promise<number> {
  const lastSync = await getLastSyncTime(db, def.local);

  const query = `trader_id=eq.${encodeURIComponent(traderId)}&updated_at=gt.${encodeURIComponent(lastSync)}&order=updated_at.asc&limit=500`;
  const res = await supabaseSelect<SupabaseRow>(def.remote, query);

  if (res.error) {
    throw new Error(res.error.message);
  }

  const rows = res.data ?? [];
  if (rows.length === 0) return 0;

  const placeholders = def.columns.map(() => '?').join(', ');
  const colList = def.columns.join(', ');
  const updateSet = def.columns
    .filter((c) => c !== 'id')
    .map((c) => `${c} = excluded.${c}`)
    .join(', ');

  await db.transaction(async (tx) => {
    for (const row of rows) {
      const values = def.columns.map((col) => {
        const val = row[col];
        if (col === 'json' && typeof val === 'object' && val !== null) {
          return JSON.stringify(val);
        }
        if (col === 'aliases' && typeof val === 'object' && val !== null) {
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

  console.info('[Sync] Pulled', { table: def.local, count: rows.length });
  return rows.length;
}

export async function pushSettingsToCloud(
  db: DbAdapter,
  traderId: string,
  key: string,
  value: unknown,
): Promise<void> {
  if (!isSupabaseConfigured() || !traderId) return;
  try {
    await supabaseUpsert(
      'settings',
      [{ trader_id: traderId, key, value, updated_at: new Date().toISOString() }],
      'trader_id,key',
    );
  } catch (err) {
    console.warn('[Sync] Settings push failed', {
      key,
      error: err instanceof Error ? err.message : String(err),
    });
  }
}
