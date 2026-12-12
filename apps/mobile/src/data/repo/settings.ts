import { z } from 'zod';
import type { JurisdictionConfig, Settings } from '@parchi/core';
import type { AndroidSettings } from '../config';
import type { DbAdapter } from '../db';
import { ApiError } from '../services/errors';
import { appendAuditLog, getAndroidSettings, getJurisdictionConfig, getSettings } from '../services/store';

const SettingsPatchSchema = z.object({
  firmNameHi: z.string().min(1).optional(),
  firmNameEn: z.string().min(1).optional(),
  proprietor: z.string().min(1).optional(),
  mandiNameHi: z.string().min(1).optional(),
  mandiNameEn: z.string().min(1).optional(),
  licenceNo: z.string().min(1).optional(),
  uiLang: z.enum(['hi', 'en']).optional(),
  slipSize: z.enum(['a5', 'thermal58']).optional(),
  upiCapPaise: z.number().int().positive().optional(),
  dailyUpiCapPaise: z.number().int().positive().optional(),
  speechLang: z.enum(['hi-IN', 'en-IN']).optional(),
  confirmStep: z.enum(['off', 'risky', 'always']).optional(),
  profile: z.enum(['demo', 'mp']).optional(),
  upiSplit: z.enum(['greedy', 'equal']).optional(),
});

const AndroidSettingsPatchSchema = z.object({
  offlineMic: z.boolean().optional(),
  appLock: z.boolean().optional(),
  aiAssistEnabled: z.boolean().optional(),
  aiModel: z.string().min(1).optional(),
  aiAutoParseOnStt: z.boolean().optional(),
  thermalBluetooth: z.boolean().optional(),
  lastBackupAt: z.string().optional(),
});

export async function saveSettings(
  db: DbAdapter,
  patch: Partial<Settings>,
): Promise<Settings> {
  const parsed = SettingsPatchSchema.safeParse(patch);
  if (!parsed.success) {
    throw new ApiError(400, 'validation_error', 'Invalid settings payload', parsed.error.flatten());
  }
  const current = await getSettings(db);
  const next = { ...current, ...parsed.data };
  await db.run("INSERT OR REPLACE INTO settings (key, value) VALUES ('app', ?)", [
    JSON.stringify(next),
  ]);
  return next;
}

export async function saveAndroidSettings(
  db: DbAdapter,
  patch: Partial<AndroidSettings>,
): Promise<AndroidSettings> {
  const parsed = AndroidSettingsPatchSchema.safeParse(patch);
  if (!parsed.success) {
    throw new ApiError(400, 'validation_error', 'Invalid android settings', parsed.error.flatten());
  }
  const current = await getAndroidSettings(db);
  const next = { ...current, ...parsed.data };
  await db.run("INSERT OR REPLACE INTO settings (key, value) VALUES ('android', ?)", [
    JSON.stringify(next),
  ]);
  return next;
}

export async function saveJurisdictionConfig(
  db: DbAdapter,
  patch: Partial<JurisdictionConfig>,
  actor = 'Operator',
  reason = 'Configuration updated',
): Promise<JurisdictionConfig> {
  const before = await getJurisdictionConfig(db);
  const next: JurisdictionConfig = { ...before, ...patch };
  await db.run("INSERT OR REPLACE INTO settings (key, value) VALUES ('jurisdiction', ?)", [
    JSON.stringify(next),
  ]);
  await appendAuditLog(db, {
    actor,
    category: 'jurisdiction_config',
    action: 'update_jurisdiction',
    detail: { reason, before, after: next },
  });
  return next;
}

export async function getOnboardingCompleted(db: DbAdapter): Promise<{ completed: boolean; mode: 'demo' | 'live' }> {
  const row = await db.get<{ value: string }>("SELECT value FROM settings WHERE key = 'onboarding'");
  if (!row) return { completed: false, mode: 'demo' };
  const parsed = JSON.parse(row.value) as { completed?: boolean; mode?: 'demo' | 'live' };
  return { completed: Boolean(parsed.completed), mode: parsed.mode ?? 'demo' };
}

export async function saveOnboardingState(
  db: DbAdapter,
  state: { completed: boolean; mode: 'demo' | 'live' },
): Promise<void> {
  await db.run("INSERT OR REPLACE INTO settings (key, value) VALUES ('onboarding', ?)", [
    JSON.stringify(state),
  ]);
  await appendAuditLog(db, {
    actor: 'Operator',
    category: 'onboarding',
    action: 'update_onboarding',
    detail: state,
  });
}
