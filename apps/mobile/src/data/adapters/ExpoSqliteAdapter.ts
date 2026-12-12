import * as SQLite from 'expo-sqlite';
import type { DbAdapter, DbExecutor } from '../db';
import { getWorkspaceDbFileName, isDemoAccount } from '../repo/auth';
import { runMigrations } from '../migrations';
import { seedDatabaseIfEmpty } from '../seed';

export class ExpoSqliteAdapter implements DbAdapter {
  private txChain: Promise<unknown> = Promise.resolve();

  constructor(private readonly db: SQLite.SQLiteDatabase) {}

  async exec(sql: string): Promise<void> {
    await this.db.execAsync(sql);
  }

  async get<T = Record<string, unknown>>(sql: string, params: unknown[] = []): Promise<T | undefined> {
    const row = await this.db.getFirstAsync<T>(sql, ...(params as SQLite.SQLiteBindValue[]));
    return row ?? undefined;
  }

  async all<T = Record<string, unknown>>(sql: string, params: unknown[] = []): Promise<T[]> {
    return this.db.getAllAsync<T>(sql, ...(params as SQLite.SQLiteBindValue[]));
  }

  async run(sql: string, params: unknown[] = []): Promise<{ changes: number }> {
    const res = await this.db.runAsync(sql, ...(params as SQLite.SQLiteBindValue[]));
    return { changes: res.changes };
  }

  private createExecutor(
    conn: Pick<SQLite.SQLiteDatabase, 'execAsync' | 'getFirstAsync' | 'getAllAsync' | 'runAsync'>,
  ): DbExecutor {
    return {
      exec: async (sql: string) => {
        await conn.execAsync(sql);
      },
      get: async <R = Record<string, unknown>>(sql: string, params: unknown[] = []) => {
        const row = await conn.getFirstAsync<R>(sql, ...(params as SQLite.SQLiteBindValue[]));
        return row ?? undefined;
      },
      all: async <R = Record<string, unknown>>(sql: string, params: unknown[] = []) => {
        return conn.getAllAsync<R>(sql, ...(params as SQLite.SQLiteBindValue[]));
      },
      run: async (sql: string, params: unknown[] = []) => {
        const res = await conn.runAsync(sql, ...(params as SQLite.SQLiteBindValue[]));
        return { changes: res.changes };
      },
    };
  }

  transaction<T>(fn: (tx: DbExecutor) => Promise<T>): Promise<T> {
    const run = this.txChain.then(async () => {
      let result!: T;
      if (this.db.databasePath === ':memory:') {
        // withExclusiveTransactionAsync opens a second connection, which creates an empty :memory: DB.
        await this.db.withTransactionAsync(async () => {
          result = await fn(this.createExecutor(this.db));
        });
      } else {
        await this.db.withExclusiveTransactionAsync(async (txn) => {
          result = await fn(this.createExecutor(txn));
        });
      }
      return result;
    });
    this.txChain = run.catch(() => undefined);
    return run;
  }

  async close(): Promise<void> {
    await this.db.closeAsync();
  }
}

let cachedRegistryDb: DbAdapter | null = null;
let registryInitPromise: Promise<DbAdapter> | null = null;
const workspaceDbCache = new Map<string, DbAdapter>();
const workspaceInitPromises = new Map<string, Promise<DbAdapter>>();

async function openConfiguredDeviceDb(
  dbFileName: string,
  seedSampleFarmers: boolean,
): Promise<DbAdapter> {
  const rawDb = await SQLite.openDatabaseAsync(dbFileName);
  const adapter = new ExpoSqliteAdapter(rawDb);
  await adapter.exec('PRAGMA journal_mode = WAL; PRAGMA synchronous = NORMAL; PRAGMA foreign_keys = ON;');
  await runMigrations(adapter);
  await seedDatabaseIfEmpty(adapter, { seedSampleFarmers });
  return adapter;
}

export async function getDeviceDatabase(): Promise<DbAdapter> {
  if (cachedRegistryDb) return cachedRegistryDb;
  if (!registryInitPromise) {
    registryInitPromise = (async () => {
      // Registry DB stores trader_accounts + auth_session + global AuthScreen settings; never pre-seed farmers here.
      const adapter = await openConfiguredDeviceDb('parchi.db', false);
      cachedRegistryDb = adapter;
      return adapter;
    })();
  }
  return registryInitPromise;
}

export async function getDeviceWorkspaceDatabase(accountId: string | null): Promise<DbAdapter> {
  const dbFileName = getWorkspaceDbFileName(accountId);
  const cached = workspaceDbCache.get(dbFileName);
  if (cached) return cached;

  let pending = workspaceInitPromises.get(dbFileName);
  if (!pending) {
    pending = (async () => {
      const adapter = await openConfiguredDeviceDb(dbFileName, isDemoAccount(accountId));
      workspaceDbCache.set(dbFileName, adapter);
      return adapter;
    })();
    workspaceInitPromises.set(dbFileName, pending);
  }
  return pending;
}
