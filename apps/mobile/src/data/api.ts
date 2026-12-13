import {
  DEFAULT_COMMODITIES,
  type AssistCurrentValues,
  type DeductionOverrideInput,
  type Farmer,
  type GuardOverrideRecord,
  type JurisdictionConfig,
  type PayoutChannel,
  type PayoutRecipientInput,
  type RateCard,
  type Settlement,
  type Settings,
} from '@parchi/core';
import { runLlmAssistParse, type AssistSuggestion } from './assist';
import { exportBackup, exportEncryptedBackup, restoreBackup, restoreEncryptedBackup, type BackupPayload } from './backup';
import {
  DEFAULT_LLM_TIMEOUT_MS,
  getConfiguredAiBackendUrl,
  getConfiguredGeminiApiKey,
  getGeminiApiKeys,
  getIstDate,
  isLlmConfigured,
  resolveGeminiModel,
  type AndroidSettings,
} from './config';
import type { DbAdapter } from './db';
import { resetDatabase, seedDemoDay } from './demo';
import { getBootstrap, type BootstrapPayload, type TodaySettlementSummary } from './repo/bootstrap';
import {
  DEMO_ACCOUNT_ID,
  ensureDemoAccountExists,
  getAuthSession,
  isDemoAccount,
  signInDemoTrader,
  signInTrader,
  signOutTrader,
  signUpTrader,
  syncSettingsForAccount,
  type SignInInput,
  type SignUpInput,
  type TraderAccount,
} from './repo/auth';
import { commitFarmerCsvImport, previewFarmerCsvImport, type CsvImportPreview, type ParsedFarmerCsvRow } from './repo/csvImport';
import { createFarmer, getAllFarmers, getFarmerLedger, updateFarmer, type FarmerLedgerResponse } from './repo/farmers';
import { answerKhataQuestion, type KhataQaResult } from './repo/khataQa';
import { rebuildRagIndex } from './rag';
import { getPaymentClockSnapshot, type PaymentClockSnapshot } from './repo/paymentClock';
import { getActiveProfileRateCard, getRateCardVersions, saveRateCard } from './repo/ratecard';
import { exportLedgerCsv, exportSettlementsCsv, getDayReport, getUtterances, type DayReportPayload } from './repo/reports';
import { getOnboardingCompleted, saveAndroidSettings, saveJurisdictionConfig, saveOnboardingState, saveSettings } from './repo/settings';
import { recordFarmerPakkiAction, verifyPakkiQrUrl, verifySlip, type VerifySlipResult } from './repo/verify';
import { listTrustedIssuerKeys } from './signingKeys';
import { updatePayoutChunk, type ChunkPatchInput } from './services/chunks';
import { confirmSettlement } from './services/confirm';
import { ApiError } from './services/errors';
import {
  getActiveRateCard,
  getAndroidSettings,
  getAuditLogEntries,
  getChunkMetaMap,
  getJurisdictionConfig,
  getPakkiRecord,
  getSettlementById,
  insertCustomCommodity,
  listFarmers,
  type AuditLogRow,
  type PakkiRecordRow,
} from './services/store';
import { syncAll, type SyncResult } from './sync';
import { voidSettlement } from './services/void';

export { ApiError };
export type {
  AuditLogRow,
  BootstrapPayload,
  CsvImportPreview,
  DayReportPayload,
  FarmerLedgerResponse,
  KhataQaResult,
  PakkiRecordRow,
  ParsedFarmerCsvRow,
  PaymentClockSnapshot,
  SignInInput,
  SignUpInput,
  SyncResult,
  TodaySettlementSummary,
  TraderAccount,
  VerifySlipResult,
};

let activeDb: DbAdapter | null = null;
let lazyDbResolver: (() => Promise<DbAdapter>) | null = null;
let lazyWorkspaceResolver: ((accountId: string | null) => Promise<DbAdapter>) | null = null;

export function setApiDatabase(db: DbAdapter | null): void {
  activeDb = db;
  if (!db) {
    lazyWorkspaceResolver = null;
  }
}

export function registerDefaultDatabaseOpener(opener: () => Promise<DbAdapter>): void {
  lazyDbResolver = opener;
}

export function registerWorkspaceDatabaseOpener(
  opener: ((accountId: string | null) => Promise<DbAdapter>) | null,
): void {
  lazyWorkspaceResolver = opener;
}

async function requireAuthDb(): Promise<DbAdapter> {
  if (activeDb) return activeDb;
  if (lazyDbResolver) {
    activeDb = await lazyDbResolver();
    return activeDb;
  }
  const { getDeviceDatabase } = await import('./adapters/ExpoSqliteAdapter');
  return getDeviceDatabase();
}

async function requireDb(explicitAccountId?: string | null): Promise<DbAdapter> {
  if (activeDb && !lazyWorkspaceResolver) {
    return activeDb;
  }
  const authDb = await requireAuthDb();
  let accountId = explicitAccountId;
  if (accountId === undefined) {
    const session = await getAuthSession(authDb);
    accountId = session?.id ?? null;
  }
  if (lazyWorkspaceResolver) {
    return lazyWorkspaceResolver(accountId);
  }
  const { getDeviceWorkspaceDatabase } = await import('./adapters/ExpoSqliteAdapter');
  return getDeviceWorkspaceDatabase(accountId);
}

async function resolveLlmConfig(db: DbAdapter) {
  const androidSettings = await getAndroidSettings(db);
  const backendUrl = getConfiguredAiBackendUrl();
  const apiKey = getConfiguredGeminiApiKey();
  const apiKeys = getGeminiApiKeys();
  return {
    llmAssistEnabled: true,
    apiKey,
    apiKeys,
    backendUrl,
    llmModel: resolveGeminiModel(androidSettings.aiModel),
    llmTimeoutMs: DEFAULT_LLM_TIMEOUT_MS,
  };
}

export const api = {
  bootstrap: async (): Promise<BootstrapPayload> => {
    const authDb = await requireAuthDb();
    const session = await getAuthSession(authDb);
    const db = await requireDb(session?.id ?? null);
    if (session) {
      await syncSettingsForAccount(db, session);
    }
    const llmCfg = await resolveLlmConfig(db);
    const envDemoEnabled = process.env.EXPO_PUBLIC_DEMO_TOOLS !== 'false';
    const demoRoutesEnabled = envDemoEnabled && (!session || isDemoAccount(session.id));
    return getBootstrap(db, {
      llmAssistEnabled: llmCfg.llmAssistEnabled,
      apiKey: llmCfg.apiKey,
      backendUrl: llmCfg.backendUrl,
      demoRoutesEnabled,
    });
  },

  health: async (): Promise<{ ok: boolean; llm: { configured: boolean } }> => {
    const db = await requireDb();
    const llmCfg = await resolveLlmConfig(db);
    return {
      ok: true,
      llm: { configured: isLlmConfigured(llmCfg) },
    };
  },

  getFarmers: async (): Promise<Farmer[]> => getAllFarmers(await requireDb()),

  createFarmer: async (body: {
    nameHi?: string;
    nameEn?: string;
    aliases?: string[];
    village?: string;
    phone?: string;
    upiVpa?: string;
  }): Promise<Farmer> => createFarmer(await requireDb(), body),

  updateFarmer: async (id: string, body: Partial<Farmer>): Promise<Farmer> =>
    updateFarmer(await requireDb(), id, body),

  addCommodity: async (commodity: { key: string; labelHi: string; labelEn: string }): Promise<void> =>
    insertCustomCommodity(await requireDb(), commodity),

  getFarmerLedger: async (id: string, from?: string, to?: string): Promise<FarmerLedgerResponse> =>
    getFarmerLedger(await requireDb(), id, from, to),

  confirmSettlement: async (body: {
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
  }): Promise<Settlement> => confirmSettlement(await requireDb(), body),

  getSettlement: async (id: string): Promise<Settlement> => {
    const s = await getSettlementById(await requireDb(), id);
    if (!s) {
      throw new ApiError(404, 'settlement_not_found', `Settlement ${id} not found`);
    }
    return s;
  },

  voidSettlement: async (id: string, reason: string): Promise<Settlement> =>
    voidSettlement(await requireDb(), id, reason),

  updateChunk: async (
    settlementId: string,
    chunkId: string,
    patch: ChunkPatchInput,
  ): Promise<Settlement> => updatePayoutChunk(await requireDb(), settlementId, chunkId, patch),

  getChunkMeta: async (settlementId: string) =>
    getChunkMetaMap(await requireDb(), settlementId),

  getPakkiRecord: async (settlementId: string): Promise<PakkiRecordRow | null> =>
    getPakkiRecord(await requireDb(), settlementId),

  acknowledgePakki: async (settlementId: string, note?: string) =>
    recordFarmerPakkiAction(await requireDb(), settlementId, 'acknowledged', note),

  reportPakkiDiscrepancy: async (settlementId: string, note: string) =>
    recordFarmerPakkiAction(await requireDb(), settlementId, 'discrepancy_reported', note),

  verifyPakkiQr: async (rawQrUrl: string) =>
    verifyPakkiQrUrl(await requireDb(), rawQrUrl),

  getTrustedIssuerKeys: async () =>
    listTrustedIssuerKeys(await requireDb()),

  getJurisdictionConfig: async () =>
    getJurisdictionConfig(await requireDb()),

  saveJurisdictionConfig: async (
    patch: Partial<JurisdictionConfig>,
    actor?: string,
    reason?: string,
  ) => saveJurisdictionConfig(await requireDb(), patch, actor, reason),

  getOnboardingState: async () =>
    getOnboardingCompleted(await requireDb()),

  saveOnboardingState: async (state: { completed: boolean; mode: 'demo' | 'live' }) =>
    saveOnboardingState(await requireDb(), state),

  getAuditLog: async (limit?: number): Promise<AuditLogRow[]> =>
    getAuditLogEntries(await requireDb(), limit),

  getPaymentClock: async (): Promise<PaymentClockSnapshot> =>
    getPaymentClockSnapshot(await requireDb()),

  askKhata: async (question: string): Promise<KhataQaResult> =>
    answerKhataQuestion(await requireDb(), question),

  rebuildKhataIndex: async (): Promise<void> => {
    try {
      await rebuildRagIndex(await requireDb());
    } catch (err) {
      console.warn('[RAG] rebuildKhataIndex failed', { err: err instanceof Error ? err.message : String(err) });
    }
  },

  previewFarmerCsv: async (csvText: string): Promise<CsvImportPreview> =>
    previewFarmerCsvImport(await requireDb(), csvText),

  commitFarmerCsv: async (rows: ParsedFarmerCsvRow[], actor?: string) =>
    commitFarmerCsvImport(await requireDb(), rows, actor),

  exportEncryptedBackup: async (passphrase: string) =>
    exportEncryptedBackup(await requireDb(), passphrase),

  restoreEncryptedBackup: async (envelope: unknown, passphrase: string) =>
    restoreEncryptedBackup(await requireDb(), envelope, passphrase),

  verify: async (slipNo: string, code: string): Promise<VerifySlipResult> =>
    verifySlip(await requireDb(), slipNo, code),

  verifySlip: async (slipNo: string, code: string): Promise<VerifySlipResult> =>
    verifySlip(await requireDb(), slipNo, code),

  getDayReport: async (date?: string): Promise<DayReportPayload> =>
    getDayReport(await requireDb(), date),

  getUtterances: async (date?: string) => getUtterances(await requireDb(), date),

  getRateCard: async (): Promise<RateCard> => getActiveProfileRateCard(await requireDb()),

  getRateCardVersions: async () => getRateCardVersions(await requireDb()),

  saveRateCard: async (card: Omit<RateCard, 'id'>): Promise<RateCard> =>
    saveRateCard(await requireDb(), card),

  saveSettings: async (patch: Partial<Settings>): Promise<Settings> =>
    saveSettings(await requireDb(), patch),

  getAndroidSettings: async (): Promise<AndroidSettings> =>
    getAndroidSettings(await requireDb()),

  saveAndroidSettings: async (patch: Partial<AndroidSettings>): Promise<AndroidSettings> =>
    saveAndroidSettings(await requireDb(), patch),

  assistParse: async (
    text: string,
    currentValues?: AssistCurrentValues,
  ): Promise<{ suggestion: AssistSuggestion; provider: 'gemini'; model: string }> => {
    const db = await requireDb();
    const [llmCfg, farmers, rateCard] = await Promise.all([
      resolveLlmConfig(db),
      listFarmers(db),
      getActiveRateCard(db, getIstDate()),
    ]);
    const res = await runLlmAssistParse(text, llmCfg, {
      farmers,
      commodities: DEFAULT_COMMODITIES,
      rateCard,
      currentValues,
    });
    if (!res.ok) {
      if ('code' in res && res.code === 'key_not_set') {
        throw new ApiError(503, 'key_not_set', 'AI assist key not set');
      }
      throw new ApiError(502, 'unavailable', 'AI assist unavailable');
    }
    return { suggestion: res.suggestion, provider: res.provider, model: res.model };
  },

  syncToCloud: async (): Promise<SyncResult> => {
    const authDb = await requireAuthDb();
    const session = await getAuthSession(authDb);
    if (!session) throw new ApiError(401, 'not_authenticated', 'Sign in to sync');
    const db = await requireDb(session.id);
    return syncAll(db, session.id, session);
  },

  getBackup: async (): Promise<BackupPayload> => exportBackup(await requireDb()),

  restoreBackup: async (backup: unknown): Promise<{ ok: boolean }> =>
    restoreBackup(await requireDb(), backup),

  seedDemoDay: async (): Promise<{ ok: boolean; seeded: number }> => seedDemoDay(await requireDb()),

  resetDemo: async (): Promise<{ ok: boolean }> => {
    const authDb = await requireAuthDb();
    const session = await getAuthSession(authDb);
    const db = await requireDb(session?.id ?? null);
    const seedSampleFarmers = !session || isDemoAccount(session.id);
    return resetDatabase(db, { seedSampleFarmers });
  },

  exportSettlementsCsv: async (from?: string, to?: string): Promise<string> =>
    exportSettlementsCsv(await requireDb(), from, to),

  exportLedgerCsv: async (from?: string, to?: string): Promise<string> =>
    exportLedgerCsv(await requireDb(), from, to),

  getAuthSession: async (): Promise<TraderAccount | null> =>
    getAuthSession(await requireAuthDb()),

  signUp: async (input: SignUpInput): Promise<TraderAccount> => {
    const authDb = await requireAuthDb();
    const acct = await signUpTrader(authDb, input);
    const wsDb = await requireDb(acct.id);
    if (wsDb !== authDb) {
      await syncSettingsForAccount(wsDb, acct, { isNewLiveWorkspace: true });
    }
    return acct;
  },

  signIn: async (input: SignInInput): Promise<TraderAccount> => {
    const authDb = await requireAuthDb();
    const acct = await signInTrader(authDb, input);
    const wsDb = await requireDb(acct.id);
    if (wsDb !== authDb) {
      await syncSettingsForAccount(wsDb, acct);
    }
    return acct;
  },

  signInDemo: async (): Promise<TraderAccount> => {
    const authDb = await requireAuthDb();
    await ensureDemoAccountExists(authDb);
    const wsDb = await requireDb(DEMO_ACCOUNT_ID);
    return signInDemoTrader(authDb, wsDb !== authDb ? { workspaceDb: wsDb } : {});
  },

  signOut: async (): Promise<void> =>
    signOutTrader(await requireAuthDb()),
};
