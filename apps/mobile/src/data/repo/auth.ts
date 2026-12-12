import { ulid } from 'ulid';
import { hashAccountSecret, verifyAccountSecret } from '@parchi/core';
import type { DbAdapter } from '../db';
import { DEFAULT_SETTINGS } from '../seed';
import { ApiError } from '../services/errors';
import { appendAuditLog, getSettings } from '../services/store';
import { saveOnboardingState, saveSettings } from './settings';

export interface TraderAccount {
  id: string;
  name: string;
  phone: string;
  firmNameHi: string;
  firmNameEn: string;
  mandiName: string;
  workspaceDb?: string;
  createdAt: string;
}

interface StoredTraderRow extends TraderAccount {
  passwordSalt: string;
  passwordHash: string;
}

export interface SignUpInput {
  name: string;
  phone: string;
  firmNameHi: string;
  firmNameEn?: string;
  mandiName?: string;
  password: string;
}

export interface SignInInput {
  phone: string;
  password: string;
}

export const DEMO_ACCOUNT_ID = 'acct_demo_indore';
export const DEMO_ACCOUNT_PHONE = '9826000000';
export const DEMO_ACCOUNT_PIN = '1234';

export function isDemoAccount(accountId?: string | null): boolean {
  return accountId === DEMO_ACCOUNT_ID;
}

export function getWorkspaceDbFileName(accountId?: string | null): string {
  if (!accountId || accountId === DEMO_ACCOUNT_ID) {
    return 'parchi_ws_demo.db';
  }
  const safeId = accountId.replace(/[^a-zA-Z0-9_-]/g, '');
  return `parchi_ws_${safeId || 'live'}.db`;
}

export function normaliseIndianPhone(raw: string): string {
  const digits = raw.replace(/\D/g, '');
  if (digits.length === 12 && digits.startsWith('91')) {
    return digits.slice(2);
  }
  if (digits.length === 11 && digits.startsWith('0')) {
    return digits.slice(1);
  }
  return digits;
}

function mapRow(row: {
  id: string;
  name: string;
  phone: string;
  firm_name_hi: string;
  firm_name_en: string;
  mandi_name: string;
  password_salt: string;
  password_hash: string;
  workspace_db?: string | null;
  created_at: string;
}): StoredTraderRow {
  return {
    id: row.id,
    name: row.name,
    phone: row.phone,
    firmNameHi: row.firm_name_hi,
    firmNameEn: row.firm_name_en,
    mandiName: row.mandi_name,
    workspaceDb: row.workspace_db || getWorkspaceDbFileName(row.id),
    passwordSalt: row.password_salt,
    passwordHash: row.password_hash,
    createdAt: row.created_at,
  };
}

function toPublicAccount(row: StoredTraderRow): TraderAccount {
  return {
    id: row.id,
    name: row.name,
    phone: row.phone,
    firmNameHi: row.firmNameHi,
    firmNameEn: row.firmNameEn,
    mandiName: row.mandiName,
    workspaceDb: row.workspaceDb,
    createdAt: row.createdAt,
  };
}

export async function ensureDemoAccountExists(db: DbAdapter): Promise<TraderAccount> {
  const existing = await db.get<{
    id: string;
    name: string;
    phone: string;
    firm_name_hi: string;
    firm_name_en: string;
    mandi_name: string;
    password_salt: string;
    password_hash: string;
    workspace_db?: string | null;
    created_at: string;
  }>('SELECT * FROM trader_accounts WHERE phone = ?', [DEMO_ACCOUNT_PHONE]);

  if (existing) {
    return toPublicAccount(mapRow(existing));
  }

  const now = new Date().toISOString();
  const id = DEMO_ACCOUNT_ID;
  const workspaceDb = getWorkspaceDbFileName(id);
  const { saltB64Url, hashB64Url } = hashAccountSecret(DEMO_ACCOUNT_PIN);
  await db.run(
    `INSERT INTO trader_accounts (
      id, name, phone, firm_name_hi, firm_name_en, mandi_name, password_salt, password_hash, workspace_db, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      id,
      'रामेश्वर पाटीदार (Sample)',
      DEMO_ACCOUNT_PHONE,
      'श्री गणेश आढ़त (sample)',
      'Sri Ganesh Aadhat (sample)',
      'Indore Mandi',
      saltB64Url,
      hashB64Url,
      workspaceDb,
      now,
    ],
  );
  return {
    id,
    name: 'रामेश्वर पाटीदार (Sample)',
    phone: DEMO_ACCOUNT_PHONE,
    firmNameHi: 'श्री गणेश आढ़त (sample)',
    firmNameEn: 'Sri Ganesh Aadhat (sample)',
    mandiName: 'Indore Mandi',
    workspaceDb,
    createdAt: now,
  };
}

async function persistSession(db: DbAdapter, account: TraderAccount): Promise<void> {
  await db.run("INSERT OR REPLACE INTO settings (key, value) VALUES ('auth_session', ?)", [
    JSON.stringify({ accountId: account.id, phone: account.phone, loggedInAt: new Date().toISOString() }),
  ]);
}

export async function syncSettingsForAccount(
  wsDb: DbAdapter,
  account: TraderAccount,
  opts: { isNewLiveWorkspace?: boolean } = {},
): Promise<void> {
  const isLive = !isDemoAccount(account.id);
  const current = await getSettings(wsDb);
  const needsLiveInit =
    opts.isNewLiveWorkspace || (isLive && current.firmNameHi === DEFAULT_SETTINGS.firmNameHi);

  if (opts.isNewLiveWorkspace || needsLiveInit) {
    await saveSettings(wsDb, {
      proprietor: account.name,
      firmNameHi: account.firmNameHi,
      firmNameEn: account.firmNameEn,
      mandiNameHi: account.mandiName,
      mandiNameEn: account.mandiName,
      ...(isLive && current.licenceNo === DEFAULT_SETTINGS.licenceNo ? { licenceNo: '—' } : {}),
    });
    if (isLive) {
      await saveOnboardingState(wsDb, { completed: false, mode: 'live' });
    }
    return;
  }

  // On demo sign-in, keep sample demo identity refreshed cleanly without clobbering live firm edits
  if (!isLive) {
    await saveSettings(wsDb, {
      proprietor: account.name,
      firmNameHi: account.firmNameHi,
      firmNameEn: account.firmNameEn,
      mandiNameEn: account.mandiName,
    });
  }
}

export async function getAuthSession(db: DbAdapter): Promise<TraderAccount | null> {
  await ensureDemoAccountExists(db);
  const row = await db.get<{ value: string }>("SELECT value FROM settings WHERE key = 'auth_session'");
  if (!row) return null;
  try {
    const parsed = JSON.parse(row.value) as { accountId?: string };
    if (!parsed.accountId) return null;
    const acct = await db.get<{
      id: string;
      name: string;
      phone: string;
      firm_name_hi: string;
      firm_name_en: string;
      mandi_name: string;
      password_salt: string;
      password_hash: string;
      workspace_db?: string | null;
      created_at: string;
    }>('SELECT * FROM trader_accounts WHERE id = ?', [parsed.accountId]);
    return acct ? toPublicAccount(mapRow(acct)) : null;
  } catch {
    return null;
  }
}

export async function signUpTrader(
  db: DbAdapter,
  input: SignUpInput,
  opts: { workspaceDb?: DbAdapter } = {},
): Promise<TraderAccount> {
  const name = input.name.trim();
  const phone = normaliseIndianPhone(input.phone);
  const firmNameHi = input.firmNameHi.trim();
  const firmNameEn = (input.firmNameEn ?? '').trim() || firmNameHi;
  const mandiName = (input.mandiName ?? '').trim() || 'Indore Mandi';
  const password = input.password;

  if (name.length < 2) {
    throw new ApiError(400, 'validation_error', 'Enter full name (at least 2 characters)');
  }
  if (phone.length !== 10) {
    throw new ApiError(400, 'validation_error', 'Enter a valid 10-digit mobile number');
  }
  if (firmNameHi.length < 2) {
    throw new ApiError(400, 'validation_error', 'Enter firm or shop name');
  }
  if (password.length < 4) {
    throw new ApiError(400, 'validation_error', 'Password / PIN must be at least 4 characters');
  }

  const dup = await db.get<{ id: string }>('SELECT id FROM trader_accounts WHERE phone = ?', [phone]);
  if (dup) {
    throw new ApiError(409, 'phone_exists', 'An account with this mobile number already exists');
  }

  const id = `acct_${ulid()}`;
  const workspaceDbFile = getWorkspaceDbFileName(id);
  const now = new Date().toISOString();
  const { saltB64Url, hashB64Url } = hashAccountSecret(password);

  await db.run(
    `INSERT INTO trader_accounts (
      id, name, phone, firm_name_hi, firm_name_en, mandi_name, password_salt, password_hash, workspace_db, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [id, name, phone, firmNameHi, firmNameEn, mandiName, saltB64Url, hashB64Url, workspaceDbFile, now],
  );

  const account: TraderAccount = {
    id,
    name,
    phone,
    firmNameHi,
    firmNameEn,
    mandiName,
    workspaceDb: workspaceDbFile,
    createdAt: now,
  };
  await persistSession(db, account);

  const wsDb = opts.workspaceDb;
  if (wsDb) {
    await syncSettingsForAccount(wsDb, account, { isNewLiveWorkspace: true });
    await appendAuditLog(wsDb, {
      actor: account.name,
      category: 'auth',
      entityId: account.id,
      action: 'sign_up',
      detail: { phone: account.phone, firmNameEn: account.firmNameEn },
    });
  } else if (db === opts.workspaceDb || opts.workspaceDb === undefined) {
    // Single-DB mode fallback (e.g., direct unit-test calls without separate workspace DB)
    await syncSettingsForAccount(db, account, { isNewLiveWorkspace: true });
    await appendAuditLog(db, {
      actor: account.name,
      category: 'auth',
      entityId: account.id,
      action: 'sign_up',
      detail: { phone: account.phone, firmNameEn: account.firmNameEn },
    });
  }
  return account;
}

export async function signInTrader(
  db: DbAdapter,
  input: SignInInput,
  opts: { workspaceDb?: DbAdapter } = {},
): Promise<TraderAccount> {
  await ensureDemoAccountExists(db);
  const phone = normaliseIndianPhone(input.phone);
  if (phone.length !== 10) {
    throw new ApiError(400, 'validation_error', 'Enter a valid 10-digit mobile number');
  }
  if (!input.password) {
    throw new ApiError(400, 'validation_error', 'Enter your password or PIN');
  }

  const row = await db.get<{
    id: string;
    name: string;
    phone: string;
    firm_name_hi: string;
    firm_name_en: string;
    mandi_name: string;
    password_salt: string;
    password_hash: string;
    workspace_db?: string | null;
    created_at: string;
  }>('SELECT * FROM trader_accounts WHERE phone = ?', [phone]);

  if (!row || !verifyAccountSecret(input.password, row.password_salt, row.password_hash)) {
    throw new ApiError(401, 'invalid_credentials', 'Invalid mobile number or password/PIN');
  }

  const account = toPublicAccount(mapRow(row));
  await persistSession(db, account);
  if (opts.workspaceDb) {
    await syncSettingsForAccount(opts.workspaceDb, account);
    await appendAuditLog(opts.workspaceDb, {
      actor: account.name,
      category: 'auth',
      entityId: account.id,
      action: 'sign_in',
      detail: { phone: account.phone },
    });
  } else {
    await syncSettingsForAccount(db, account);
    await appendAuditLog(db, {
      actor: account.name,
      category: 'auth',
      entityId: account.id,
      action: 'sign_in',
      detail: { phone: account.phone },
    });
  }
  return account;
}

export async function signInDemoTrader(
  db: DbAdapter,
  opts: { workspaceDb?: DbAdapter } = {},
): Promise<TraderAccount> {
  const demo = await ensureDemoAccountExists(db);
  await persistSession(db, demo);
  const targetDb = opts.workspaceDb ?? db;
  await syncSettingsForAccount(targetDb, demo);
  await appendAuditLog(targetDb, {
    actor: demo.name,
    category: 'auth',
    entityId: demo.id,
    action: 'sign_in_demo',
    detail: { phone: demo.phone },
  });
  return demo;
}

export async function signOutTrader(db: DbAdapter): Promise<void> {
  const current = await getAuthSession(db);
  await db.run("DELETE FROM settings WHERE key = 'auth_session'");
  if (current) {
    await appendAuditLog(db, {
      actor: current.name,
      category: 'auth',
      entityId: current.id,
      action: 'sign_out',
      detail: { phone: current.phone },
    });
  }
}
