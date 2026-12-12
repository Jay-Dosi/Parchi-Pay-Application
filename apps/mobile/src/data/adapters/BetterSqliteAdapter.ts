import { mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import type { DbAdapter, DbExecutor } from '../db';

interface LocalSqliteStatement {
  get(...params: unknown[]): unknown;
  all(...params: unknown[]): unknown[];
  run(...params: unknown[]): { changes: number | bigint };
}

interface LocalSqliteDatabase {
  exec(sql: string): void;
  prepare(sql: string): LocalSqliteStatement;
  close(): void;
}

export class BetterSqliteAdapter implements DbAdapter {
  private txChain: Promise<unknown> = Promise.resolve();

  constructor(private readonly raw: LocalSqliteDatabase) {}

  async exec(sql: string): Promise<void> {
    this.raw.exec(sql);
  }

  async get<T = Record<string, unknown>>(sql: string, params: unknown[] = []): Promise<T | undefined> {
    return this.raw.prepare(sql).get(...params) as T | undefined;
  }

  async all<T = Record<string, unknown>>(sql: string, params: unknown[] = []): Promise<T[]> {
    return this.raw.prepare(sql).all(...params) as T[];
  }

  async run(sql: string, params: unknown[] = []): Promise<{ changes: number }> {
    const info = this.raw.prepare(sql).run(...params);
    return { changes: Number(info.changes) };
  }

  transaction<T>(fn: (tx: DbExecutor) => Promise<T>): Promise<T> {
    const run = this.txChain.then(async () => {
      this.raw.exec('BEGIN IMMEDIATE');
      try {
        const res = await fn(this);
        this.raw.exec('COMMIT');
        return res;
      } catch (err) {
        try {
          this.raw.exec('ROLLBACK');
        } catch {
          // ignore rollback errors
        }
        throw err;
      }
    });
    this.txChain = run.catch(() => undefined);
    return run;
  }

  async close(): Promise<void> {
    this.raw.close();
  }
}

export async function openNodeTestDatabase(dataDirOrFile = ':memory:'): Promise<DbAdapter> {
  const isMemory = dataDirOrFile === ':memory:';
  const dbPath = isMemory
    ? ':memory:'
    : dataDirOrFile.endsWith('.db')
      ? dataDirOrFile
      : join(dataDirOrFile, 'parchi.db');

  if (!isMemory) {
    mkdirSync(dirname(dbPath), { recursive: true });
  }

  const pragmas = isMemory
    ? 'PRAGMA synchronous = NORMAL; PRAGMA foreign_keys = ON;'
    : 'PRAGMA journal_mode = WAL; PRAGMA synchronous = NORMAL; PRAGMA foreign_keys = ON;';

  let raw: LocalSqliteDatabase;
  try {
    const { default: BetterSqlite3 } = await import('better-sqlite3');
    raw = new BetterSqlite3(dbPath) as unknown as LocalSqliteDatabase;
  } catch {
    const sqliteModule = 'node:sqlite';
    const { DatabaseSync } = (await import(sqliteModule)) as {
      DatabaseSync: new (location: string) => LocalSqliteDatabase;
    };
    raw = new DatabaseSync(dbPath);
  }

  raw.exec(pragmas);
  return new BetterSqliteAdapter(raw);
}
