import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { AppState, type AppStateStatus } from 'react-native';
import {
  DEFAULT_COMMODITIES,
  DEFAULT_INDORE_RATE_CARD,
  type CommodityDef,
  type Farmer,
  type RateCard,
  type Settlement,
  type Settings,
} from '@parchi/core';
import {
  api,
  type BootstrapPayload,
  type SignInInput,
  type SignUpInput,
  type TraderAccount,
} from '../data/api';
import {
  DEFAULT_ANDROID_SETTINGS,
  getConfiguredAiBackendUrl,
  getConfiguredGeminiApiKey,
  getIstDate,
  isLlmConfigured,
  type AndroidSettings,
} from '../data/config';
import { setDraftAccountScope } from '../data/draft';
import { DEFAULT_SETTINGS } from '../data/seed';
import { isSupabaseConfigured, syncAll } from '../data/sync';
import { runRuntimeGuard, type RuntimeCheckResult } from '../runtimeGuard';

interface AppStateContextValue {
  ready: boolean;
  runtimeGuard: RuntimeCheckResult;
  initError: string | null;
  boot: BootstrapPayload;
  androidSettings: AndroidSettings;
  llmConfigured: boolean;
  supersedesTarget: Settlement | null;
  toastMessage: string | null;
  locked: boolean;
  setLocked: (v: boolean) => void;
  authAccount: TraderAccount | null;
  signIn: (input: SignInInput) => Promise<TraderAccount>;
  signUp: (input: SignUpInput) => Promise<TraderAccount>;
  signInDemo: () => Promise<TraderAccount>;
  signOut: () => Promise<void>;
  hasUnsavedDraftRef: React.MutableRefObject<boolean>;
  reloadBootstrap: () => Promise<void>;
  patchSettings: (patch: Partial<Settings>) => Promise<void>;
  patchAndroidSettings: (patch: Partial<AndroidSettings>) => Promise<void>;
  setRateCard: (rc: RateCard) => void;
  onFarmerCreated: (f: Farmer) => void;
  onFarmerUpdated: (f: Farmer) => void;
  onCommodityAdded: (c: CommodityDef) => void;
  onSettlementConfirmed: (s: Settlement) => void;
  onSettlementUpdated: (s: Settlement) => void;
  setSupersedesTarget: (s: Settlement | null) => void;
  showToast: (msg: string) => void;
}

const AppStateContext = createContext<AppStateContextValue | null>(null);

export function AppStateProvider({ children }: { children: React.ReactNode }) {
  const [runtimeResult] = useState<RuntimeCheckResult>(() => runRuntimeGuard());
  const [ready, setReady] = useState(false);
  const [initError, setInitError] = useState<string | null>(
    runtimeResult.ok ? null : runtimeResult.errorMessage ?? 'Runtime guard failed',
  );
  const [boot, setBoot] = useState<BootstrapPayload>({
    today: getIstDate(),
    settings: DEFAULT_SETTINGS,
    rateCard: DEFAULT_INDORE_RATE_CARD,
    farmers: [],
    commodities: DEFAULT_COMMODITIES,
    todaySettlements: [],
    bhavAverages: {},
    llm: { configured: false },
    demoRoutesEnabled: true,
  });
  const [androidSettings, setAndroidSettings] = useState<AndroidSettings>(DEFAULT_ANDROID_SETTINGS);
  const [llmConfigured, setLlmConfigured] = useState(false);
  const [supersedesTarget, setSupersedesTarget] = useState<Settlement | null>(null);
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const [locked, setLocked] = useState(false);
  const [authAccount, setAuthAccount] = useState<TraderAccount | null>(null);
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const backgroundAtRef = useRef<number | null>(null);
  const hasUnsavedDraftRef = useRef(false);

  const showToast = useCallback((msg: string) => {
    setToastMessage(msg);
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    toastTimerRef.current = setTimeout(() => {
      setToastMessage(null);
    }, 2400);
  }, []);

  const reloadBootstrap = useCallback(async () => {
    const acct = await api.getAuthSession();
    setDraftAccountScope(acct?.id ?? null);
    const [b, a] = await Promise.all([api.bootstrap(), api.getAndroidSettings()]);
    setBoot(b);
    setAndroidSettings(a);
    setAuthAccount(acct);
    setLlmConfigured(
      isLlmConfigured({
        apiKey: getConfiguredGeminiApiKey(),
        backendUrl: getConfiguredAiBackendUrl(),
      }),
    );
  }, []);

  useEffect(() => {
    if (!runtimeResult.ok) {
      setReady(true);
      return;
    }
    (async () => {
      try {
        const acct = await api.getAuthSession();
        setDraftAccountScope(acct?.id ?? null);
        const [b, a] = await Promise.all([api.bootstrap(), api.getAndroidSettings()]);
        setBoot(b);
        setAndroidSettings(a);
        setAuthAccount(acct);
        setLlmConfigured(
          isLlmConfigured({
            apiKey: getConfiguredGeminiApiKey(),
            backendUrl: getConfiguredAiBackendUrl(),
          }),
        );
        if (a.appLock && acct) {
          setLocked(true);
        }
      } catch (err) {
        setInitError(err instanceof Error ? err.message : 'Database initialization failed');
      } finally {
        setReady(true);
      }
    })();
  }, [runtimeResult.ok]);

  // App lock after 2 minutes in background (PRD 5.3 HI10)
  useEffect(() => {
    const sub = AppState.addEventListener('change', (nextState: AppStateStatus) => {
      if (nextState === 'background' || nextState === 'inactive') {
        backgroundAtRef.current = Date.now();
      } else if (nextState === 'active') {
        if (
          androidSettings.appLock &&
          backgroundAtRef.current !== null &&
          Date.now() - backgroundAtRef.current >= 120_000
        ) {
          setLocked(true);
        }
        backgroundAtRef.current = null;
      }
    });
    return () => sub.remove();
  }, [androidSettings.appLock]);

  useEffect(() => {
    if (!ready || !authAccount || !isSupabaseConfigured()) return;
    let cancelled = false;
    const doSync = () => {
      if (cancelled) return;
      api.syncToCloud().catch((err: unknown) => {
        console.warn('[Sync] Background sync failed', {
          error: err instanceof Error ? err.message : String(err),
        });
      });
    };
    doSync();
    const interval = setInterval(doSync, 5 * 60_000);
    return () => {
      cancelled = true;
      clearInterval(interval);
    };
  }, [ready, authAccount]);

  const patchSettings = useCallback(async (patch: Partial<Settings>) => {
    setBoot((prev) => ({ ...prev, settings: { ...prev.settings, ...patch } }));
    const saved = await api.saveSettings(patch);
    setBoot((prev) => ({ ...prev, settings: saved }));
  }, []);

  const patchAndroidSettings = useCallback(
    async (patch: Partial<AndroidSettings>) => {
      const next = await api.saveAndroidSettings(patch);
      setAndroidSettings(next);
      setLlmConfigured(
        isLlmConfigured({
          apiKey: getConfiguredGeminiApiKey(),
          backendUrl: getConfiguredAiBackendUrl(),
        }),
      );
    },
    [],
  );

  const signIn = useCallback(
    async (input: SignInInput) => {
      const acct = await api.signIn(input);
      setSupersedesTarget(null);
      await reloadBootstrap();
      setAuthAccount(acct);
      setLocked(false);
      return acct;
    },
    [reloadBootstrap],
  );

  const signUp = useCallback(
    async (input: SignUpInput) => {
      const acct = await api.signUp(input);
      setSupersedesTarget(null);
      await reloadBootstrap();
      setAuthAccount(acct);
      setLocked(false);
      return acct;
    },
    [reloadBootstrap],
  );

  const signInDemo = useCallback(async () => {
    const acct = await api.signInDemo();
    setSupersedesTarget(null);
    await reloadBootstrap();
    setAuthAccount(acct);
    setLocked(false);
    return acct;
  }, [reloadBootstrap]);

  const signOut = useCallback(async () => {
    await api.signOut();
    setDraftAccountScope(null);
    setSupersedesTarget(null);
    setAuthAccount(null);
    setLocked(false);
  }, []);

  const setRateCard = useCallback((rc: RateCard) => {
    setBoot((prev) => ({ ...prev, rateCard: rc }));
  }, []);

  const onFarmerCreated = useCallback((f: Farmer) => {
    setBoot((prev) => ({ ...prev, farmers: [...prev.farmers, f] }));
  }, []);

  const onCommodityAdded = useCallback((c: CommodityDef) => {
    setBoot((prev) => ({
      ...prev,
      commodities: prev.commodities.some((x) => x.key === c.key)
        ? prev.commodities
        : [...prev.commodities, c],
    }));
  }, []);

  const onFarmerUpdated = useCallback((f: Farmer) => {
    setBoot((prev) => ({
      ...prev,
      farmers: prev.farmers.map((x) => (x.id === f.id ? f : x)),
    }));
  }, []);

  const onSettlementConfirmed = useCallback((s: Settlement) => {
    setBoot((prev) => ({
      ...prev,
      todaySettlements: [
        {
          id: s.id,
          slipNo: s.slipNo,
          farmerId: s.farmerId,
          commodity: s.commodity,
          status: s.status,
          grams: s.inputs.grams,
          bhavPaisePerQuintal: s.inputs.bhavPaisePerQuintal,
          gross: s.lines.gross,
          payable: s.lines.payable,
          createdAt: s.createdAt,
          pendingChunks: s.payout.chunks.filter((c) => c.status === 'pending').length,
          totalChunks: s.payout.chunks.length,
          pendingUpiPaise: s.payout.chunks
            .filter((c) => c.status === 'pending' && c.channel === 'upi')
            .reduce((a, c) => a + c.amountPaise, 0),
          paidUpiPaise: s.payout.chunks
            .filter((c) => c.status === 'paid' && c.channel === 'upi')
            .reduce((a, c) => a + c.amountPaise, 0),
        },
        ...prev.todaySettlements,
      ],
    }));
  }, []);

  const onSettlementUpdated = useCallback((s: Settlement) => {
    setBoot((prev) => ({
      ...prev,
      todaySettlements: prev.todaySettlements.map((row) =>
        row.id === s.id
          ? {
              ...row,
              status: s.status,
              pendingChunks: s.payout.chunks.filter((c) => c.status === 'pending').length,
              totalChunks: s.payout.chunks.length,
              pendingUpiPaise: s.payout.chunks
                .filter((c) => c.status === 'pending' && c.channel === 'upi')
                .reduce((a, c) => a + c.amountPaise, 0),
              paidUpiPaise: s.payout.chunks
                .filter((c) => c.status === 'paid' && c.channel === 'upi')
                .reduce((a, c) => a + c.amountPaise, 0),
            }
          : row,
      ),
    }));
  }, []);

  return (
    <AppStateContext.Provider
      value={{
        ready,
        runtimeGuard: runtimeResult,
        initError,
        boot,
        androidSettings,
        llmConfigured,
        supersedesTarget,
        toastMessage,
        locked,
        setLocked,
        authAccount,
        signIn,
        signUp,
        signInDemo,
        signOut,
        hasUnsavedDraftRef,
        reloadBootstrap,
        patchSettings,
        patchAndroidSettings,
        setRateCard,
        onFarmerCreated,
        onFarmerUpdated,
        onCommodityAdded,
        onSettlementConfirmed,
        onSettlementUpdated,
        setSupersedesTarget,
        showToast,
      }}
    >
      {children}
    </AppStateContext.Provider>
  );
}

export function useAppState(): AppStateContextValue {
  const ctx = useContext(AppStateContext);
  if (!ctx) {
    throw new Error('useAppState must be used within AppStateProvider');
  }
  return ctx;
}
