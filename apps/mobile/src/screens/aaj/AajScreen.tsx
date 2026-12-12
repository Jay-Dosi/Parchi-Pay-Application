import React, { useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import {
  AccessibilityInfo,
  Animated,
  BackHandler,
  Easing,
  FlatList,
  Pressable,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import {
  applyCorrection,
  buildFullReadBackSpeech,
  computeSettlement,
  evaluateMandiGuard,
  formatINR,
  formatWeightQuintals,
  isCorrectionUtterance,
  parseDeal,
  type DeductionBasis,
  type DeductionOverrideInput,
  type DraftDealState,
  type ParseContext,
  type ParsedDeal,
  type ParsedDeduction,
  type PayoutRecipientInput,
  type ValueSource,
} from '@parchi/core';
import { AskKhataCard } from '../../components/AskKhataCard';
import { Banner } from '../../components/Banner';
import { Button } from '../../components/Button';
import { CheckStrip } from '../../components/CheckStrip';
import { ConfirmSheet } from '../../components/ConfirmSheet';
import { Field } from '../../components/Field';
import { MicIcon, SpeakerIcon } from '../../components/Icons';
import { KeyboardAwareScrollView } from '../../components/KeyboardAwareScrollView';
import { ListeningWave } from '../../components/ListeningWave';
import { Panel } from '../../components/Panel';
import { PaymentClockCard } from '../../components/PaymentClockCard';
import { RuledRow } from '../../components/RuledTable';
import { api, ApiError, type PaymentClockSnapshot, type TodaySettlementSummary } from '../../data/api';
import type { AssistSuggestion } from '../../data/assist';
import {
  computeSanityWarnings,
  loadDraftState,
  SAMPLE_BOLIS,
  saveDraftState,
} from '../../data/draft';
import { getAndroidDict, getDict } from '../../i18n';
import type { AajStackParamList } from '../../navigation/types';
import { useAppState } from '../../state/AppStateContext';
import { colors, fonts, gap, radius } from '../../theme/tokens';
import { textStyles } from '../../theme/typography';
import {
  isHindiReadbackSupported,
  speakCheckFigures,
  speakFullReadBack,
  speakPrompt,
  stopReadback,
} from '../../voice/readback';
import {
  checkSpeechCapability,
  ensureMicPermission,
  MANDI_CONTEXTUAL_STRINGS,
  openAppPermissionSettings,
  SILENCE_AUTO_STOP_MS,
  startNativeRecognition,
  stopNativeRecognition,
  triggerOfflineHindiDownload,
  useNativeSpeechEvents,
  type SpeechCapability,
} from '../../voice/speech';
import {
  abortIndicCapture,
  isIndicModelInstalled,
  startIndicCapture,
  stopAndTranscribeIndic,
} from '../../voice/indicConformerOffline';
import { ReviewTable } from './ReviewTable';
import { TranscriptMirror } from './TranscriptMirror';

interface RecipientDraft {
  id: number;
  name: string;
  amountRupees: string;
  channel: 'upi' | 'bank';
  destination: string;
}

const HOLD_TO_SPEAK_MS = 350;
const INDIC_VOICE_ACTIVITY_THRESHOLD = 32;

function parseRecipientAmount(value: string): number | null {
  const amount = Number(value);
  return Number.isFinite(amount) && amount >= 0 ? Math.round(amount * 100) : null;
}

const TodaySlipRow = React.memo(function TodaySlipRow({
  item,
  farmerName,
  dict,
  onPress,
}: {
  item: TodaySettlementSummary;
  farmerName: string;
  dict: ReturnType<typeof getDict>;
  onPress: () => void;
}) {
  return (
    <Pressable onPress={onPress} accessibilityRole="button">
      <RuledRow>
        <View style={styles.dayColSlip}>
          <Text style={[textStyles.monoBold, styles.stampColor]}>{item.slipNo}</Text>
        </View>
        <View style={styles.dayColFarmer}>
          <Text style={textStyles.body} numberOfLines={1}>
            {farmerName}
          </Text>
        </View>
        <View style={styles.dayColPayable}>
          <Text style={textStyles.numBold}>
            {formatINR(item.payable, { showDecimals: false })}
          </Text>
        </View>
        <View style={styles.dayColStatus}>
          {item.status === 'void' ? (
            <Text style={[textStyles.stampText, styles.statusRight]}>{dict.aaj.voidTag}</Text>
          ) : item.pendingChunks > 0 ? (
            <Text style={[textStyles.warnText, styles.statusRight]}>
              UPI {item.pendingChunks} {dict.aaj.upiPendingTag}
            </Text>
          ) : (
            <Text style={[textStyles.okText, styles.statusRight]}>{dict.aaj.paidTag}</Text>
          )}
        </View>
      </RuledRow>
    </Pressable>
  );
});

export function AajScreen() {
  const navigation = useNavigation<NativeStackNavigationProp<AajStackParamList, 'AajMain'>>();
  const { width } = useWindowDimensions();
  const isTablet = width >= 840;

  const {
    boot,
    androidSettings,
    llmConfigured,
    supersedesTarget,
    hasUnsavedDraftRef,
    patchSettings,
    patchAndroidSettings,
    onFarmerCreated,
    onCommodityAdded,
    onSettlementConfirmed,
    setSupersedesTarget,
    showToast,
  } = useAppState();

  const { settings, rateCard, farmers, commodities, todaySettlements, bhavAverages } = boot;
  const dict = getDict(settings.uiLang);
  const adict = getAndroidDict(settings.uiLang);

  const initialDraft = useMemo(() => loadDraftState(), []);
  const [rawText, setRawText] = useState<string>(initialDraft.rawText);
  const rawTextRef = useRef(rawText);
  const followUpPendingRef = useRef(false);
  const [debouncedText, setDebouncedText] = useState<string>(initialDraft.rawText);
  const deferredText = useDeferredValue(debouncedText);

  // Manual overrides
  const [manualFarmerId, setManualFarmerId] = useState<string | undefined>();
  const [manualCommodity, setManualCommodity] = useState<string | undefined>();
  const [manualGrams, setManualGrams] = useState<number | undefined>();
  const [manualBhavPaise, setManualBhavPaise] = useState<number | undefined>();
  const [manualBags, setManualBags] = useState<number | undefined>();
  const [manualCashPaise, setManualCashPaise] = useState<number | undefined>();
  const [manualDeductions, setManualDeductions] = useState<Record<string, DeductionOverrideInput>>({});
  const [sources, setSources] = useState<{
    farmer?: ValueSource;
    commodity?: ValueSource;
    weight?: ValueSource;
    bhav?: ValueSource;
    cash?: ValueSource;
  }>({});

  // Recipients
  const [additionalRecipients, setAdditionalRecipients] = useState<RecipientDraft[]>(
    initialDraft.additionalRecipients ?? [],
  );
  const [defaultRecipientChannel, setDefaultRecipientChannel] = useState<'upi' | 'bank'>(
    initialDraft.defaultRecipientChannel ?? 'upi',
  );
  const [defaultRecipientDestination, setDefaultRecipientDestination] = useState<string | undefined>(
    initialDraft.defaultRecipientDestination,
  );
  const recipientIdRef = useRef(initialDraft.additionalRecipients?.length ?? 0);

  // Speech + TTS state
  const [speechCap, setSpeechCap] = useState<SpeechCapability>({
    available: true,
    onDeviceSupported: false,
    localeInstalledOffline: false,
  });
  const [indicReady, setIndicReady] = useState(false);
  const [indicRecording, setIndicRecording] = useState(false);
  const [indicBusy, setIndicBusy] = useState(false);
  const indicRecordingRef = useRef(false);
  const [ttsSupported, setTtsSupported] = useState(true);
  const [listening, setListening] = useState(false);
  const [micOwner, setMicOwner] = useState<string | null>(null);
  const [fromMic, setFromMic] = useState(false);
  const [micLevel, setMicLevel] = useState(0);
  const [micErrorNote, setMicErrorNote] = useState('');
  const [micStatusNote, setMicStatusNote] = useState('');
  const [micPermissionDenied, setMicPermissionDenied] = useState(false);
  const [micHeld, setMicHeld] = useState(false);
  const [reduceMotion, setReduceMotion] = useState(false);
  const micPulseAnim = useRef(new Animated.Value(1)).current;
  const micBaseTextRef = useRef('');
  const micIsFollowUpRef = useRef(false);
  const nativeCompatRetriedRef = useRef(false);
  const suppressNextNativeEndRef = useRef(false);
  const pendingFallbackTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const fallbackAttemptedRef = useRef(false);
  const sessionTranscriptRef = useRef('');
  const micStartingRef = useRef(false);
  const micWasActiveAtPressInRef = useRef(false);
  const micPressStartAtRef = useRef(0);
  const micCaptureStartedAtRef = useRef(0);
  const micPendingStopRef = useRef(false);
  const micHandledByPressInOutRef = useRef(false);
  const indicSilenceTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const stopIndicOfflineSessionRef = useRef<() => Promise<void>>(async () => {});

  // Confirm, Guard, Read-Back & Payment Clock state
  const [confirmSheetOpen, setConfirmSheetOpen] = useState(false);
  const [confirmBusy, setConfirmBusy] = useState(false);
  const [confirmError, setConfirmError] = useState('');
  const [draftVersion, setDraftVersion] = useState(1);
  const [readBackVersion, setReadBackVersion] = useState<number | null>(null);
  const [readBackPlaying, setReadBackPlaying] = useState(false);
  const [turnInput, setTurnInput] = useState('');
  const [paymentClock, setPaymentClock] = useState<PaymentClockSnapshot | null>(null);
  const [samplesOpen, setSamplesOpen] = useState(false);
  const [payoutSplitOpen, setPayoutSplitOpen] = useState(false);
  const [slipsOpen, setSlipsOpen] = useState(false);
  const [clockOpen, setClockOpen] = useState(false);
  const [khataOpen, setKhataOpen] = useState(false);
  const [addFarmerOpen, setAddFarmerOpen] = useState(false);
  const [newFarmerHi, setNewFarmerHi] = useState('');
  const [newFarmerEn, setNewFarmerEn] = useState('');
  const [newFarmerVillage, setNewFarmerVillage] = useState('');
  const [newFarmerPhone, setNewFarmerPhone] = useState('');
  const [newFarmerVpa, setNewFarmerVpa] = useState('');

  // New commodity consent state
  const [pendingNewCommodity, setPendingNewCommodity] = useState<string | null>(null);

  // Gemini-first / AI assist state
  const [aiBusy, setAiBusy] = useState(false);
  const [aiError, setAiError] = useState('');
  const [aiStatusNote, setAiStatusNote] = useState('');
  const [aiSuggestion, setAiSuggestion] = useState<AssistSuggestion | null>(null);
  const sttAiSeqRef = useRef(0);
  const lastGeminiMatchedTextRef = useRef('');
  const sourcesRef = useRef(sources);
  sourcesRef.current = sources;

  const lastBackPressRef = useRef<number>(0);

  const refreshVoiceRef = useRef<() => void>(() => {});
  refreshVoiceRef.current = () => {
    void checkSpeechCapability(settings.speechLang).then(setSpeechCap);
    void isIndicModelInstalled().then(setIndicReady);
  };

  useEffect(() => {
    refreshVoiceRef.current();
  }, [settings.speechLang]);

  useEffect(() => {
    if (typeof navigation.addListener !== 'function') return undefined;
    return navigation.addListener('focus', () => refreshVoiceRef.current());
  }, [navigation]);

  useEffect(() => {
    return () => {
      if (indicSilenceTimerRef.current) {
        clearTimeout(indicSilenceTimerRef.current);
        indicSilenceTimerRef.current = null;
      }
      if (pendingFallbackTimerRef.current) {
        clearTimeout(pendingFallbackTimerRef.current);
        pendingFallbackTimerRef.current = null;
      }
      void abortIndicCapture();
    };
  }, []);

  useEffect(() => {
    void isHindiReadbackSupported().then(setTtsSupported);
    let mounted = true;
    AccessibilityInfo.isReduceMotionEnabled()
      .then((enabled) => {
        if (mounted) setReduceMotion(enabled);
      })
      .catch(() => {});
    return () => {
      mounted = false;
    };
  }, []);

  useEffect(() => {
    if (!listening || reduceMotion) {
      micPulseAnim.setValue(1);
      return undefined;
    }
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(micPulseAnim, {
          toValue: 1.08,
          duration: 650,
          easing: Easing.inOut(Easing.sin),
          useNativeDriver: true,
        }),
        Animated.timing(micPulseAnim, {
          toValue: 0.96,
          duration: 650,
          easing: Easing.inOut(Easing.sin),
          useNativeDriver: true,
        }),
      ]),
    );
    loop.start();
    return () => {
      loop.stop();
      micPulseAnim.setValue(1);
    };
  }, [listening, micPulseAnim, reduceMotion]);

  useEffect(() => {
    if (typeof api.getPaymentClock !== 'function') return;
    api
      .getPaymentClock()
      .then(setPaymentClock)
      .catch(() => {
        // Fallback silently in mocked Jest component tests
      });
  }, [todaySettlements]);

  // Cancel any outdated spoken read-back and invalidate prior approval whenever draft mutates
  const prevSnapshotRef = useRef('');
  useEffect(() => {
    const snap = JSON.stringify({
      debouncedText,
      manualFarmerId,
      manualCommodity,
      manualGrams,
      manualBhavPaise,
      manualBags,
      manualCashPaise,
      manualDeductions,
    });
    if (prevSnapshotRef.current && prevSnapshotRef.current !== snap) {
      if (readBackPlaying) {
        stopReadback();
        setReadBackPlaying(false);
      }
      setDraftVersion((v) => v + 1);
      setReadBackVersion(null);
    }
    prevSnapshotRef.current = snap;
  }, [
    debouncedText,
    manualFarmerId,
    manualCommodity,
    manualGrams,
    manualBhavPaise,
    manualBags,
    manualCashPaise,
    manualDeductions,
    readBackPlaying,
  ]);

  // Android hardware back button: double-tap to exit when unsaved draft exists
  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (!navigation.isFocused()) return false;
      if (!rawTextRef.current.trim()) return false;
      const now = Date.now();
      if (now - lastBackPressRef.current < 2000) {
        return false; // allow default exit
      }
      lastBackPressRef.current = now;
      showToast(adict.backExitToast);
      return true;
    });
    return () => sub.remove();
  }, [adict.backExitToast, navigation, showToast]);

  // Persist draft and debounce parse at 120 ms
  useEffect(() => {
    rawTextRef.current = rawText;
    hasUnsavedDraftRef.current = Boolean(rawText.trim());
    saveDraftState({
      rawText,
      defaultRecipientChannel,
      defaultRecipientDestination,
      additionalRecipients,
    });
    const id = setTimeout(() => setDebouncedText(rawText), 120);
    return () => clearTimeout(id);
  }, [rawText, defaultRecipientChannel, defaultRecipientDestination, additionalRecipients, hasUnsavedDraftRef]);

  // Pre-fill when reissuing a voided slip
  useEffect(() => {
    if (!supersedesTarget) return;
    rawTextRef.current = supersedesTarget.rawUtterance || '';
    setRawText(supersedesTarget.rawUtterance || '');
    setDebouncedText(supersedesTarget.rawUtterance || '');
    setManualFarmerId(supersedesTarget.farmerId);
    setManualCommodity(supersedesTarget.commodity);
    setManualGrams(supersedesTarget.inputs.grams);
    setManualBhavPaise(supersedesTarget.inputs.bhavPaisePerQuintal);
    setManualBags(supersedesTarget.inputs.bags);
    setManualCashPaise(supersedesTarget.lines.cashPaid);
    setManualDeductions(supersedesTarget.inputs.overrides ?? {});
    setSources({
      farmer: 'manual',
      commodity: 'manual',
      weight: 'manual',
      bhav: 'manual',
      cash: 'manual',
    });
  }, [supersedesTarget]);

  const parseCtx: ParseContext = useMemo(
    () => ({
      rateCard,
      profile: settings.profile,
      farmers,
      commodities,
      fromMic: true,
    }),
    [rateCard, settings.profile, farmers, commodities],
  );

  function clearPriorAiOverrides() {
    const curSources = sourcesRef.current;
    const nextSources = { ...curSources };
    console.info('[STT→Gemini] Clearing prior AI overrides — local parser will fill parchi', {
      currentAiFields: Object.entries(curSources)
        .filter(([, v]) => v === 'ai')
        .map(([k]) => k),
    });
    let clearedBagOwner = false;
    if (curSources.farmer === 'ai') {
      setManualFarmerId(undefined);
      delete nextSources.farmer;
    }
    if (curSources.commodity === 'ai') {
      setManualCommodity(undefined);
      delete nextSources.commodity;
    }
    if (curSources.weight === 'ai') {
      setManualGrams(undefined);
      delete nextSources.weight;
      clearedBagOwner = true;
    }
    if (curSources.bhav === 'ai') {
      setManualBhavPaise(undefined);
      delete nextSources.bhav;
    }
    if (curSources.cash === 'ai') {
      setManualCashPaise(undefined);
      delete nextSources.cash;
    }
    if (clearedBagOwner) {
      setManualBags(undefined);
    }
    sourcesRef.current = nextSources;
    sourcesRef.current = nextSources;
    setSources(nextSources);
    setManualDeductions((prev) => {
      const next: Record<string, DeductionOverrideInput> = {};
      for (const [k, v] of Object.entries(prev)) {
        if (v.source === 'ai') continue;
        next[k] = v;
      }
      return next;
    });
  }

  function applyAiSchemaSuggestion(
    suggestion: AssistSuggestion,
    opts: { clearPriorAiOnly?: boolean } = {},
  ) {
    const clearAi = Boolean(opts.clearPriorAiOnly);
    const curSources = sourcesRef.current;
    const nextSources = { ...curSources };
    console.info('[STT→Gemini] Applying suggestion', {
      clearPriorAiOnly: clearAi,
      farmerId: suggestion.farmerId,
      farmerName: suggestion.farmerName,
      village: suggestion.village,
      commodity: suggestion.commodity,
      quintals: suggestion.quintals,
      kilos: suggestion.kilos,
      bags: suggestion.bags,
      bhavRupees: suggestion.bhavRupees,
      cashAdvanceRupees: suggestion.cashAdvanceRupees,
      removeCash: suggestion.removeCash,
      deductions: suggestion.deductions?.length ?? 0,
    });

    const validFarmerId =
      suggestion.farmerId && farmers.some((f) => f.id === suggestion.farmerId)
        ? suggestion.farmerId
        : undefined;
    if (validFarmerId) {
      setManualFarmerId(validFarmerId);
      nextSources.farmer = 'ai';
      console.info('[STT→Gemini] Field set: farmer', { farmerId: validFarmerId });
    } else if (suggestion.farmerId) {
      console.warn('[STT→Gemini] Field skipped: farmer', { reason: 'id_not_in_list', farmerId: suggestion.farmerId, farmerName: suggestion.farmerName });
    } else if (clearAi && curSources.farmer === 'ai') {
      setManualFarmerId(undefined);
      delete nextSources.farmer;
    }

    const validCommodity =
      suggestion.commodity && commodities.some((c) => c.key === suggestion.commodity)
        ? suggestion.commodity
        : undefined;
    if (validCommodity) {
      setManualCommodity(validCommodity);
      nextSources.commodity = 'ai';
      console.info('[STT→Gemini] Field set: commodity', { commodity: validCommodity });
    } else if (suggestion.commodity) {
      console.warn('[STT→Gemini] Field skipped: commodity', { reason: 'key_not_in_list', commodity: suggestion.commodity });
      setPendingNewCommodity(suggestion.commodity);
    } else if (clearAi && curSources.commodity === 'ai') {
      setManualCommodity(undefined);
      delete nextSources.commodity;
    }

    const aiGrams =
      suggestion.quintals !== undefined || suggestion.kilos !== undefined
        ? Math.round((suggestion.quintals ?? 0) * 100_000) +
          Math.round((suggestion.kilos ?? 0) * 1_000)
        : 0;
    if (aiGrams > 0) {
      setManualGrams(aiGrams);
      nextSources.weight = 'ai';
      console.info('[STT→Gemini] Field set: weight', { grams: aiGrams, quintals: suggestion.quintals, kilos: suggestion.kilos });
    } else if (clearAi && curSources.weight === 'ai') {
      setManualGrams(undefined);
      delete nextSources.weight;
    }

    if (suggestion.bags !== undefined) {
      setManualBags(suggestion.bags);
      console.info('[STT→Gemini] Field set: bags', { bags: suggestion.bags });
    }

    if (suggestion.bhavRupees !== undefined && suggestion.bhavRupees > 0) {
      setManualBhavPaise(Math.round(suggestion.bhavRupees * 100));
      nextSources.bhav = 'ai';
      console.info('[STT→Gemini] Field set: bhav', { bhavRupees: suggestion.bhavRupees });
    } else if (clearAi && curSources.bhav === 'ai') {
      setManualBhavPaise(undefined);
      delete nextSources.bhav;
    }

    if (suggestion.removeCash) {
      setManualCashPaise(0);
      nextSources.cash = 'ai';
      console.info('[STT→Gemini] Field set: cash', { action: 'remove' });
    } else if (suggestion.cashAdvanceRupees !== undefined) {
      setManualCashPaise(Math.round(suggestion.cashAdvanceRupees * 100));
      nextSources.cash = 'ai';
      console.info('[STT→Gemini] Field set: cash', { cashAdvanceRupees: suggestion.cashAdvanceRupees });
    } else if (clearAi && curSources.cash === 'ai') {
      setManualCashPaise(undefined);
      delete nextSources.cash;
    }

    sourcesRef.current = nextSources;
    setSources(nextSources);

    setManualDeductions((prev) => {
      const next: Record<string, DeductionOverrideInput> = {};
      for (const [k, v] of Object.entries(prev)) {
        if (clearAi && v.source === 'ai') continue;
        next[k] = v;
      }
      for (const item of suggestion.deductions ?? []) {
        const cardHead = rateCard.heads.find((h) => h.key === item.key);
        if (!cardHead) continue;
        if (item.action === 'remove') {
          next[cardHead.key] = { removed: true, source: 'ai' };
          continue;
        }
        const basis: DeductionBasis = item.basis ?? cardHead.basis;
        let rate: number | undefined;
        if (item.rate !== undefined) {
          rate =
            basis === 'per_bag_weight' || basis === 'flat_weight'
              ? Math.round(item.rate)
              : Math.round(item.rate * 100);
        }
        if (item.bags !== undefined && cardHead.key === 'bardana' && suggestion.bags === undefined) {
          setManualBags(item.bags);
        }
        next[cardHead.key] = {
          enabled: true,
          basis,
          ...(rate !== undefined ? { rate } : {}),
          removed: false,
          source: 'ai',
        };
      }
      return next;
    });
  }

  async function runGeminiFirstOnStt(transcript: string, trigger = 'stt') {
    const trimmed = transcript.trim();
    if (!trimmed) return;

    if (!llmConfigured) {
      console.info('[STT→Gemini] Skipped', { trigger, reason: 'gemini_not_configured' });
      return;
    }
    if (androidSettings.aiAutoParseOnStt === false) {
      console.info('[STT→Gemini] Skipped', { trigger, reason: 'auto_parse_disabled' });
      setAiStatusNote(adict.aiAutoParseOffStatus);
      return;
    }
    if (trimmed === lastGeminiMatchedTextRef.current) {
      console.info('[STT→Gemini] Skipped', { trigger, reason: 'duplicate_transcript' });
      return;
    }

    lastGeminiMatchedTextRef.current = trimmed;
    const seq = ++sttAiSeqRef.current;

    console.info('[STT→Gemini] Calling Gemini', {
      trigger,
      seq,
      textPreview: trimmed.slice(0, 120),
      isFollowUp: micIsFollowUpRef.current,
    });

    setAiBusy(true);
    setAiError('');
    setAiStatusNote(adict.aiMatchingGemini);
    try {
      const currentValues = micIsFollowUpRef.current
        ? {
            bhavRupees: manualBhavPaise !== undefined ? manualBhavPaise / 100 : undefined,
            quintals: manualGrams !== undefined ? manualGrams / 100_000 : undefined,
            kilos: manualGrams !== undefined ? (manualGrams % 100_000) / 1_000 : undefined,
            bags: manualBags,
            cashAdvanceRupees: manualCashPaise !== undefined ? manualCashPaise / 100 : undefined,
            commodity: manualCommodity,
            farmerName: manualFarmerId
              ? farmers.find((f) => f.id === manualFarmerId)?.nameEn
              : undefined,
          }
        : undefined;
      const res = await api.assistParse(trimmed, currentValues);
      if (seq !== sttAiSeqRef.current) {
        console.info('[STT→Gemini] Result discarded (outdated seq)', { seq });
        return;
      }
      console.info('[STT→Gemini] Gemini success — applying to parchi', {
        seq,
        model: res.model,
        suggestion: res.suggestion,
      });
      setAiSuggestion(res.suggestion);
      applyAiSchemaSuggestion(res.suggestion, {
        clearPriorAiOnly: !micIsFollowUpRef.current,
      });
      setAiStatusNote(adict.aiGeminiApplied);
    } catch (err) {
      if (seq !== sttAiSeqRef.current) return;
      console.warn('[STT→Gemini] Gemini failed — falling back to local parser', {
        seq,
        trigger,
        error: err instanceof Error ? err.message : String(err),
      });
      if (!micIsFollowUpRef.current) {
        clearPriorAiOverrides();
      }
      setAiSuggestion(null);
      const localParsed = parseDeal(trimmed, parseCtx);
      const localFields: string[] = [];
      if (localParsed.farmer?.matchedFarmerId) {
        setManualFarmerId(localParsed.farmer.matchedFarmerId);
        localFields.push('farmer');
      }
      if (localParsed.commodity?.value) {
        setManualCommodity(localParsed.commodity.value);
        localFields.push('commodity');
      }
      if (localParsed.weightGrams?.value) {
        setManualGrams(localParsed.weightGrams.value);
        localFields.push('weight');
      }
      if (localParsed.bhavPaisePerQuintal?.value) {
        setManualBhavPaise(localParsed.bhavPaisePerQuintal.value);
        localFields.push('bhav');
      }
      if (localParsed.bags?.value) {
        setManualBags(localParsed.bags.value);
        localFields.push('bags');
      }
      if (localParsed.cashAdvancesPaise.length > 0) {
        setManualCashPaise(localParsed.cashAdvancesPaise[0]!.value);
        localFields.push('cash');
      }
      if (Object.keys(localParsed.deductions).length > 0) {
        setManualDeductions((prev) => {
          const next = { ...prev };
          for (const [k, d] of Object.entries(localParsed.deductions)) {
            next[k] = {
              ...(d.enabled !== undefined
                ? { enabled: d.enabled }
                : !d.removed && d.rate !== undefined
                  ? { enabled: true }
                  : {}),
              ...(d.basis ? { basis: d.basis } : {}),
              ...(d.rate !== undefined ? { rate: d.rate } : {}),
              ...(d.removed ? { removed: true } : {}),
              source: d.source,
            };
          }
          return next;
        });
        localFields.push('deductions');
      }
      console.info('[STT→Gemini] Local fallback applied', { fields: localFields });
      setAiStatusNote(localFields.length > 0 ? '' : '');
      setAiError(
        localFields.length > 0
          ? `${adict.aiOfflineFallback} (${localFields.length} fields parsed locally)`
          : adict.aiOfflineFallback,
      );
    } finally {
      if (seq === sttAiSeqRef.current) {
        setAiBusy(false);
      }
    }
  }

  function applyVoiceTranscript(transcript: string) {
    setFromMic(true);
    const nextText =
      micIsFollowUpRef.current && micBaseTextRef.current
        ? `${micBaseTextRef.current} ${transcript}`.trim()
        : transcript;
    rawTextRef.current = nextText;
    setRawText(nextText);
    setDebouncedText(nextText);
  }

  function promptMissingFollowUp(currentText: string) {
    if (!currentText) return;
    const parsedAtEnd = parseDeal(currentText, parseCtx);
    const missing = parsedAtEnd.missingRequired.filter((field) => {
      if (field === 'farmer') return !manualFarmerId;
      if (field === 'commodity') return !manualCommodity;
      if (field === 'weight') return !manualGrams;
      return !manualBhavPaise;
    });
    if (!manualFarmerId && !parsedAtEnd.farmer?.matchedFarmerId && !missing.includes('farmer')) {
      missing.unshift('farmer');
    }
    followUpPendingRef.current = missing.length > 0;
    if (missing.length === 0 || !ttsSupported) return;

    const promptDict = getDict(settings.speechLang === 'hi-IN' ? 'hi' : 'en');
    const enDict = getDict('en');
    const field = missing[0]!;
    let prompt: string;
    let enFallback: string;
    if (field === 'farmer') {
      const f = parsedAtEnd.farmer;
      if (f && f.candidates.length > 1) {
        prompt = promptDict.aaj.missingFollowUp.farmerAmbiguous;
        enFallback = enDict.aaj.missingFollowUp.farmerAmbiguous;
      } else if (f && f.candidates.length === 0) {
        prompt = promptDict.aaj.missingFollowUp.newFarmer.replace('{name}', f.value);
        enFallback = enDict.aaj.missingFollowUp.newFarmer.replace('{name}', f.value);
      } else {
        prompt = promptDict.aaj.missingFollowUp.farmer;
        enFallback = enDict.aaj.missingFollowUp.farmer;
      }
    } else {
      prompt = promptDict.aaj.missingFollowUp[field];
      enFallback = enDict.aaj.missingFollowUp[field];
    }
    speakPrompt(prompt, settings.speechLang, enFallback);
  }

  function clearIndicSilenceTimer() {
    if (indicSilenceTimerRef.current) {
      clearTimeout(indicSilenceTimerRef.current);
      indicSilenceTimerRef.current = null;
    }
  }

  function resetIndicSilenceTimer() {
    clearIndicSilenceTimer();
    indicSilenceTimerRef.current = setTimeout(() => {
      if (!indicRecordingRef.current) return;
      void stopIndicOfflineSessionRef.current();
    }, SILENCE_AUTO_STOP_MS);
  }

  async function startIndicOfflineSession(statusBanner?: string, handoffDelayMs = 0) {
    setMicErrorNote('');
    setMicStatusNote(statusBanner ?? adict.micModeOffline);
    indicRecordingRef.current = true;
    setIndicRecording(true);
    setListening(true);
    setMicLevel(20);
    try {
      if (handoffDelayMs > 0) {
        await new Promise<void>((resolve) => setTimeout(resolve, handoffDelayMs));
      }
      if (!indicRecordingRef.current) return;
      await startIndicCapture({
        onLevelChange: (lvl) => {
          setMicLevel(lvl);
          if (lvl >= INDIC_VOICE_ACTIVITY_THRESHOLD) {
            resetIndicSilenceTimer();
          }
        },
        onError: (msg) => setMicErrorNote(msg),
      });
      if (!indicRecordingRef.current) return;
      micCaptureStartedAtRef.current = Date.now();
      resetIndicSilenceTimer();
      if (micPendingStopRef.current) {
        micPendingStopRef.current = false;
        await stopIndicOfflineSession();
      }
    } catch (err) {
      clearIndicSilenceTimer();
      console.warn('[AI4Bharat] startIndicOfflineSession failed:', err);
      indicRecordingRef.current = false;
      setIndicRecording(false);
      setListening(false);
      setMicLevel(0);
      setMicErrorNote(err instanceof Error ? err.message : 'Offline recorder error');
    }
  }

  async function stopIndicOfflineSession() {
    clearIndicSilenceTimer();
    micPendingStopRef.current = false;
    indicRecordingRef.current = false;
    setIndicRecording(false);
    setListening(false);
    setMicLevel(0);
    setIndicBusy(true);
    setMicStatusNote(adict.indicTranscribing);
    try {
      const text = await stopAndTranscribeIndic();
      if (text) {
        console.info('[AI4Bharat] Transcript ready', { text: text.slice(0, 120) });
        applyVoiceTranscript(text);
        setMicStatusNote(adict.indicFallbackUsed);
        void runGeminiFirstOnStt(rawTextRef.current, 'ai4bharat');
        promptMissingFollowUp(rawTextRef.current.trim());
      } else {
        setMicErrorNote(adict.micNoSpeechNote);
      }
    } catch (err) {
      console.warn('[AI4Bharat] stopIndicOfflineSession failed:', err);
      setMicErrorNote(err instanceof Error ? err.message : 'AI4Bharat transcription error');
    } finally {
      setIndicBusy(false);
    }
  }
  stopIndicOfflineSessionRef.current = stopIndicOfflineSession;

  // Native speech recognition events (Built-in main -> automatic AI4Bharat / Android offline fallback)
  useNativeSpeechEvents({
    activeOwnerId: 'aaj',
    currentOwnerId: micOwner,
    parseCtx,
    onTranscript: (transcript, isFinal) => {
      sessionTranscriptRef.current = transcript;
      applyVoiceTranscript(transcript);
      if (isFinal && transcript.trim()) {
        console.info('[VoiceRecognition] Final transcript received', { text: transcript.slice(0, 120) });
        void runGeminiFirstOnStt(rawTextRef.current, 'stt_final');
      }
    },
    onLevelChange: (lvl) => {
      setMicLevel(Math.max(20, lvl));
    },
    onEnd: () => {
      if (suppressNextNativeEndRef.current) {
        suppressNextNativeEndRef.current = false;
        return;
      }
      if (indicRecordingRef.current) return;
      setListening(false);
      setMicOwner(null);
      setMicLevel(0);
      const finalText = rawTextRef.current.trim();
      if (finalText) {
        console.info('[VoiceRecognition] STT session ended', { text: finalText.slice(0, 120) });
        void runGeminiFirstOnStt(finalText, 'stt_end');
      }
      promptMissingFollowUp(finalText);
    },
    onError: (code, message) => {
      if (code === 'client' && !nativeCompatRetriedRef.current && !sessionTranscriptRef.current.trim()) {
        nativeCompatRetriedRef.current = true;
        suppressNextNativeEndRef.current = true;
        if (pendingFallbackTimerRef.current) {
          clearTimeout(pendingFallbackTimerRef.current);
        }
        const retryOnDevice =
          androidSettings.offlineMic &&
          speechCap.onDeviceSupported &&
          speechCap.localeInstalledOffline;
        console.log('[VoiceRecognition] Native client error — retrying in compatibility mode (continuous=false)', {
          retryOnDevice,
        });
        setMicOwner('aaj');
        setListening(true);
        pendingFallbackTimerRef.current = setTimeout(() => {
          pendingFallbackTimerRef.current = null;
          try {
            startNativeRecognition({
              lang: settings.speechLang,
              requiresOnDevice: retryOnDevice,
              continuous: false,
              includeContextualStrings: false,
            });
          } catch (err) {
            setListening(false);
            setMicOwner(null);
            if (indicReady && !fallbackAttemptedRef.current) {
              fallbackAttemptedRef.current = true;
              void startIndicOfflineSession(adict.indicFallbackUsed, 180);
              return;
            }
            console.warn('[VoiceRecognition] Compatibility retry failed:', err);
          }
        }, 180);
        return;
      }

      const canFallback =
        !androidSettings.offlineMic &&
        !fallbackAttemptedRef.current &&
        (code === 'client' ||
          code === 'network' ||
          code === 'service-not-allowed' ||
          code === 'busy' ||
          code === 'audio-capture' ||
          code === 'language-not-supported');

      if (canFallback) {
        fallbackAttemptedRef.current = true;
        if (indicReady) {
          console.log('[VoiceRecognition] Falling back to AI4Bharat IndicConformer after native error:', code);
          suppressNextNativeEndRef.current = true;
          setMicOwner(null);
          void startIndicOfflineSession(adict.indicFallbackUsed, 180);
          return;
        }
        if (speechCap.onDeviceSupported && speechCap.localeInstalledOffline) {
          console.log('[VoiceRecognition] Falling back to Android Offline Pack after native error:', code);
          suppressNextNativeEndRef.current = true;
          setMicOwner('aaj');
          setListening(true);
          setMicStatusNote(adict.androidOfflineFallbackUsed);
          if (pendingFallbackTimerRef.current) {
            clearTimeout(pendingFallbackTimerRef.current);
          }
          pendingFallbackTimerRef.current = setTimeout(() => {
            pendingFallbackTimerRef.current = null;
            try {
              startNativeRecognition({
                lang: settings.speechLang,
                requiresOnDevice: true,
                continuous: false,
                includeContextualStrings: false,
              });
            } catch {
              setListening(false);
              setMicOwner(null);
              if (code !== 'client') {
                setMicErrorNote(message || code);
              }
            }
          }, 180);
          return;
        }
      }

      suppressNextNativeEndRef.current = false;
      setListening(false);
      setMicOwner(null);
      setMicLevel(0);
      if (code === 'not-allowed') {
        setMicPermissionDenied(true);
      } else if (code === 'no-speech' || code === 'speech-timeout') {
        if (!rawTextRef.current.trim() || !micIsFollowUpRef.current) {
          setMicErrorNote(adict.micNoSpeechNote);
        }
      } else if (code === 'client') {
        console.warn('[VoiceRecognition] Native client error suppressed from UI:', message);
      } else if (code !== 'aborted') {
        setMicErrorNote(message || code);
      }
    },
  });

  // Parse utterance (pure, < 10 ms)
  const parsed: ParsedDeal | null = useMemo(() => {
    if (!deferredText.trim()) return null;
    const lines = deferredText
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);
    const baseLine = lines[0] ?? '';
    const baseParsed = parseDeal(baseLine, {
      rateCard,
      profile: settings.profile,
      farmers,
      commodities,
      fromMic,
    });
    if (lines.length > 1) {
      let draft: DraftDealState = {
        farmerId: baseParsed.farmer?.matchedFarmerId,
        commodity: baseParsed.commodity?.value,
        grams: baseParsed.weightGrams?.value,
        bhavPaisePerQuintal: baseParsed.bhavPaisePerQuintal?.value,
        bags: baseParsed.bags?.value,
        cashAdvancesPaise: baseParsed.cashAdvancesPaise.map((c) => c.value),
        overrides: { ...baseParsed.deductions },
        cashAtSettlementPaise: 0,
      };
      for (let idx = 1; idx < lines.length; idx++) {
        const line = lines[idx]!;
        if (isCorrectionUtterance(line)) {
          const res = applyCorrection(draft, line, {
            rateCard,
            profile: settings.profile,
            farmers,
            commodities,
          });
          draft = { ...res.draft, overrides: { ...res.draft.overrides } };
        }
      }
      if (draft.bhavPaisePerQuintal !== undefined && baseParsed.bhavPaisePerQuintal) {
        baseParsed.bhavPaisePerQuintal.value = draft.bhavPaisePerQuintal;
      } else if (draft.bhavPaisePerQuintal !== undefined) {
        baseParsed.bhavPaisePerQuintal = {
          value: draft.bhavPaisePerQuintal,
          source: 'voice',
          confidence: 'exact',
          spans: [],
        };
      }
      if (draft.grams !== undefined && baseParsed.weightGrams) {
        baseParsed.weightGrams.value = draft.grams;
      }
      if (draft.cashAdvancesPaise.length > 0) {
        baseParsed.cashAdvancesPaise = draft.cashAdvancesPaise.map((v) => ({
          value: v,
          source: 'voice',
          confidence: 'exact',
          spans: [],
        }));
      }
      const nextDeductions: Record<string, ParsedDeduction> = {};
      for (const [k, ov] of Object.entries(draft.overrides)) {
        const existing = baseParsed.deductions[k];
        nextDeductions[k] = {
          key: k,
          confidence: existing?.confidence ?? 'exact',
          spans: existing?.spans ?? [],
          source: ov.source ?? existing?.source ?? 'voice',
          ...(ov.enabled !== undefined ? { enabled: ov.enabled } : {}),
          ...(ov.basis ? { basis: ov.basis } : {}),
          ...(ov.rate !== undefined ? { rate: ov.rate } : {}),
          ...(ov.removed ? { removed: true } : {}),
        };
      }
      baseParsed.deductions = nextDeductions;
    }
    return baseParsed;
  }, [deferredText, rateCard, settings.profile, farmers, commodities, fromMic]);

  const effectiveFarmerId = manualFarmerId ?? parsed?.farmer?.matchedFarmerId;
  const effectiveFarmer = farmers.find((f) => f.id === effectiveFarmerId);
  const effectiveCommodity = manualCommodity ?? parsed?.commodity?.value;
  const effectiveGrams = manualGrams ?? parsed?.weightGrams?.value;
  const effectiveBhavPaise = manualBhavPaise ?? parsed?.bhavPaisePerQuintal?.value;
  const effectiveBags = manualBags ?? parsed?.bags?.value;
  const effectiveCashPaise =
    manualCashPaise ??
    (parsed ? parsed.cashAdvancesPaise.reduce((a, c) => a + c.value, 0) : 0);

  useEffect(() => {
    setAdditionalRecipients([]);
    setDefaultRecipientChannel('upi');
    setDefaultRecipientDestination(undefined);
  }, [effectiveFarmerId]);

  const effectiveOverrides = useMemo(() => {
    const merged: Record<string, DeductionOverrideInput> = {};
    if (parsed) {
      for (const [k, d] of Object.entries(parsed.deductions)) {
        merged[k] = {
          ...(d.enabled !== undefined
            ? { enabled: d.enabled }
            : !d.removed && d.rate !== undefined
              ? { enabled: true }
              : {}),
          ...(d.basis ? { basis: d.basis } : {}),
          ...(d.rate !== undefined ? { rate: d.rate } : {}),
          ...(d.removed ? { removed: true } : {}),
          source: d.source,
        };
      }
    }
    for (const [k, ov] of Object.entries(manualDeductions)) {
      merged[k] = { ...(merged[k] ?? {}), ...ov };
    }
    return merged;
  }, [parsed, manualDeductions]);

  const effectiveSources = {
    farmer: sources.farmer ?? (parsed?.farmer?.matchedFarmerId ? 'voice' : undefined),
    commodity: sources.commodity ?? parsed?.commodity?.source,
    weight: sources.weight ?? parsed?.weightGrams?.source,
    bhav: sources.bhav ?? parsed?.bhavPaisePerQuintal?.source,
    cash: sources.cash ?? (parsed && parsed.cashAdvancesPaise.length > 0 ? 'voice' : undefined),
  };

  const settlementInputs = useMemo(() => {
    if (!effectiveCommodity || !effectiveGrams || !effectiveBhavPaise) {
      return null;
    }
    return {
      farmerId: effectiveFarmerId ?? 'draft_farmer',
      commodity: effectiveCommodity,
      grams: effectiveGrams,
      bhavPaisePerQuintal: effectiveBhavPaise,
      ...(effectiveBags !== undefined ? { bags: effectiveBags } : {}),
      cashAdvancesPaise: effectiveCashPaise > 0 ? [effectiveCashPaise] : [],
      overrides: effectiveOverrides,
    };
  }, [
    effectiveFarmerId,
    effectiveCommodity,
    effectiveGrams,
    effectiveBhavPaise,
    effectiveBags,
    effectiveCashPaise,
    effectiveOverrides,
  ]);

  const previewBaseSettlement = useMemo(
    () =>
      settlementInputs
        ? computeSettlement(settlementInputs, rateCard, settings.profile, {
            upiCapPaise: settings.upiCapPaise,
            upiSplit: settings.upiSplit,
          })
        : null,
    [settlementInputs, rateCard, settings.profile, settings.upiCapPaise, settings.upiSplit],
  );

  const additionalRecipientAmounts = useMemo(
    () => additionalRecipients.map((r) => parseRecipientAmount(r.amountRupees)),
    [additionalRecipients],
  );
  const additionalRecipientTotalPaise = additionalRecipientAmounts.reduce<number>(
    (sum, amt) => sum + (amt ?? 0),
    0,
  );
  const defaultRecipientAmountPaise = Math.max(
    0,
    (previewBaseSettlement?.lines.payable ?? 0) - additionalRecipientTotalPaise,
  );
  const effectiveDefaultDestination =
    defaultRecipientDestination ?? effectiveFarmer?.upiVpa ?? '';
  const additionalRecipientsValid = additionalRecipients.every((recipient, index) => {
    const amount = additionalRecipientAmounts[index];
    return Boolean(
      recipient.name.trim() &&
        amount !== null &&
        amount !== undefined &&
        amount > 0 &&
        recipient.destination.trim(),
    );
  });
  const recipientAllocationsValid = Boolean(
    previewBaseSettlement &&
      effectiveFarmer &&
      additionalRecipientTotalPaise <= previewBaseSettlement.lines.payable &&
      additionalRecipientsValid &&
      (defaultRecipientAmountPaise === 0 || effectiveDefaultDestination.trim()),
  );
  const canDeferPayoutDestination = Boolean(
    previewBaseSettlement &&
      effectiveFarmer &&
      additionalRecipients.length === 0 &&
      defaultRecipientChannel === 'upi',
  );

  const payoutRecipientInputs = useMemo<PayoutRecipientInput[] | null>(() => {
    if (!previewBaseSettlement || !recipientAllocationsValid || !effectiveFarmer) return null;
    const recipients: PayoutRecipientInput[] = [];
    if (defaultRecipientAmountPaise > 0) {
      recipients.push({
        name: effectiveFarmer.nameEn || effectiveFarmer.nameHi,
        amountPaise: defaultRecipientAmountPaise,
        channel: defaultRecipientChannel,
        destination: effectiveDefaultDestination,
      });
    }
    additionalRecipients.forEach((recipient, index) => {
      const amountPaise = additionalRecipientAmounts[index];
      if (amountPaise == null || amountPaise === 0) return;
      recipients.push({
        name: recipient.name.trim(),
        amountPaise,
        channel: recipient.channel,
        destination: recipient.destination.trim(),
      });
    });
    return recipients;
  }, [
    previewBaseSettlement,
    recipientAllocationsValid,
    effectiveFarmer,
    defaultRecipientAmountPaise,
    defaultRecipientChannel,
    effectiveDefaultDestination,
    additionalRecipients,
    additionalRecipientAmounts,
  ]);

  const previewSettlement = useMemo(() => {
    if (!settlementInputs || !previewBaseSettlement || !payoutRecipientInputs) {
      return previewBaseSettlement;
    }
    return computeSettlement(settlementInputs, rateCard, settings.profile, {
      upiCapPaise: settings.upiCapPaise,
      upiSplit: settings.upiSplit,
      payoutRecipients: payoutRecipientInputs,
    });
  }, [
    settlementInputs,
    previewBaseSettlement,
    payoutRecipientInputs,
    rateCard,
    settings.profile,
    settings.upiCapPaise,
    settings.upiSplit,
  ]);

  const sanityWarnings = useMemo(
    () =>
      computeSanityWarnings({
        settlement: previewSettlement,
        parsed,
        farmerId: effectiveFarmerId,
        commodity: effectiveCommodity,
        grams: effectiveGrams,
        bhavPaise: effectiveBhavPaise,
        bhavAverages,
        todaySettlements,
      }),
    [
      previewSettlement,
      parsed,
      effectiveFarmerId,
      effectiveCommodity,
      effectiveGrams,
      effectiveBhavPaise,
      bhavAverages,
      todaySettlements,
    ],
  );

  const hasBagFlag = Boolean(
    previewSettlement?.flags?.some((f) => f.startsWith('bag_count_needed:')),
  );
  const hasWeightAmbiguity = Boolean(
    parsed?.ambiguities.some((a) => a.field === 'weight') && !manualGrams,
  );

  const guardReport = useMemo(
    () =>
      evaluateMandiGuard({
        parsed,
        settlement: previewSettlement,
        farmerId: effectiveFarmerId,
        commodity: effectiveCommodity,
        grams: effectiveGrams,
        bhavPaise: effectiveBhavPaise,
        profile: settings.profile,
        mandiDate: boot.today,
        fromMic,
        bhavAverages,
        existingDaySlips: todaySettlements.map((s) => ({
          id: s.id,
          slipNo: s.slipNo,
          farmerId: s.farmerId,
          commodity: s.commodity,
          grams: s.grams,
          status: s.status,
        })),
      }),
    [
      parsed,
      previewSettlement,
      effectiveFarmerId,
      effectiveCommodity,
      effectiveGrams,
      effectiveBhavPaise,
      settings.profile,
      boot.today,
      fromMic,
      bhavAverages,
      todaySettlements,
    ],
  );

  const hasDraftActivity = Boolean(
    rawText.trim() || manualFarmerId || manualCommodity || manualGrams || manualBhavPaise,
  );
  useEffect(() => {
    if (!hasDraftActivity || guardReport.alerts.length === 0) return;
    console.warn(
      '[MandiGuard] Aaj validation alerts',
      guardReport.alerts.map(({ id, severity, field, whatEn, whyEn, actionEn }) => ({
        id,
        severity,
        field,
        message: whatEn,
        reason: whyEn,
        action: actionEn,
      })),
    );
  }, [guardReport, hasDraftActivity]);

  const canConfirm =
    Boolean(effectiveFarmerId) &&
    Boolean(effectiveCommodity) &&
    Boolean(effectiveGrams && effectiveGrams > 0) &&
    Boolean(effectiveBhavPaise && effectiveBhavPaise > 0) &&
    Boolean(previewSettlement) &&
    (recipientAllocationsValid || canDeferPayoutDestination) &&
    !hasBagFlag &&
    !hasWeightAmbiguity &&
    guardReport.canProceed;

  function resetDraftForm() {
    clearIndicSilenceTimer();
    micPendingStopRef.current = false;
    setMicHeld(false);
    stopNativeRecognition();
    setListening(false);
    setMicOwner(null);
    rawTextRef.current = '';
    followUpPendingRef.current = false;
    setRawText('');
    setDebouncedText('');
    setFromMic(false);
    setManualFarmerId(undefined);
    setManualCommodity(undefined);
    setManualGrams(undefined);
    setManualBhavPaise(undefined);
    setManualBags(undefined);
    setManualCashPaise(undefined);
    setManualDeductions({});
    setSources({});
    setConfirmSheetOpen(false);
    setConfirmError('');
    stopReadback();
    setReadBackPlaying(false);
    setReadBackVersion(null);
    setTurnInput('');
    setDraftVersion((v) => v + 1);
    sttAiSeqRef.current += 1;
    lastGeminiMatchedTextRef.current = '';
    setAiBusy(false);
    setAiError('');
    setAiStatusNote('');
    setAiSuggestion(null);
    setAdditionalRecipients([]);
    setDefaultRecipientChannel('upi');
    setDefaultRecipientDestination(undefined);
    setPayoutSplitOpen(false);
    setAddFarmerOpen(false);
    onClearSupersedesSafe();
    saveDraftState({ rawText: '' });
  }

  function onClearSupersedesSafe() {
    setSupersedesTarget(null);
  }

  async function stopActiveMic() {
    micPendingStopRef.current = false;
    clearIndicSilenceTimer();
    if (pendingFallbackTimerRef.current) {
      clearTimeout(pendingFallbackTimerRef.current);
      pendingFallbackTimerRef.current = null;
    }
    suppressNextNativeEndRef.current = false;
    if (indicRecordingRef.current || indicRecording) {
      await stopIndicOfflineSession();
      return;
    }
    if (listening) {
      stopNativeRecognition();
      setListening(false);
      setMicOwner(null);
    }
  }

  async function beginMicCapture() {
    if (indicBusy || indicRecordingRef.current || listening) return;
    sttAiSeqRef.current += 1;
    lastGeminiMatchedTextRef.current = '';
    setAiError('');
    setAiStatusNote('');
    console.info('[VoiceRecognition] New mic session started', { seq: sttAiSeqRef.current });
    if (!followUpPendingRef.current) {
      clearPriorAiOverrides();
      setAiSuggestion(null);
    }
    micStartingRef.current = true;
    if (pendingFallbackTimerRef.current) {
      clearTimeout(pendingFallbackTimerRef.current);
      pendingFallbackTimerRef.current = null;
    }
    nativeCompatRetriedRef.current = false;
    suppressNextNativeEndRef.current = false;
    setMicErrorNote('');
    setMicStatusNote('');
    fallbackAttemptedRef.current = false;
    sessionTranscriptRef.current = '';

    try {
      const perm = await ensureMicPermission();
      if (!perm.granted) {
        setMicPermissionDenied(true);
        micPendingStopRef.current = false;
        return;
      }
      setMicPermissionDenied(false);
      micIsFollowUpRef.current = followUpPendingRef.current;
      micBaseTextRef.current = rawTextRef.current.trim();
      const farmerContextual = farmers
        .flatMap((f) => [f.nameEn, f.nameHi, f.village])
        .filter(Boolean);
      const hasIndic = await isIndicModelInstalled().catch(() => indicReady);
      if (hasIndic !== indicReady) {
        setIndicReady(hasIndic);
      }

      console.log('[VoiceRecognition] Mic capture requested', {
        offlineMicToggle: androidSettings.offlineMic,
        speechLang: settings.speechLang,
        nativeAvailable: speechCap.available,
        nativeOnDeviceSupported: speechCap.onDeviceSupported,
        nativeLocaleOffline: speechCap.localeInstalledOffline,
        ai4bharatInstalled: hasIndic,
      });

      if (androidSettings.offlineMic) {
        if (hasIndic) {
          console.log('[VoiceRecognition] Active engine: AI4Bharat IndicConformer (offlineMic=true)');
          await startIndicOfflineSession();
          return;
        }
        console.log('[VoiceRecognition] Active engine: Android built-in recognizer (offlineMic=true, AI4Bharat not installed)', {
          requiresOnDevice: speechCap.onDeviceSupported && speechCap.localeInstalledOffline,
        });
        setMicOwner('aaj');
        setListening(true);
        micCaptureStartedAtRef.current = Date.now();
        try {
          startNativeRecognition({
            lang: settings.speechLang,
            requiresOnDevice: speechCap.onDeviceSupported && speechCap.localeInstalledOffline,
            contextualStrings: [...MANDI_CONTEXTUAL_STRINGS, ...farmerContextual],
          });
        } catch (err) {
          setListening(false);
          setMicOwner(null);
          setMicErrorNote(err instanceof Error ? err.message : 'Mic error');
          return;
        }
        if (micPendingStopRef.current) {
          await stopActiveMic();
        }
        return;
      }

      // Primary: Built-in phone speech recognition (AI4Bharat IndicConformer / pack engaged automatically on fallback)
      if (!speechCap.available) {
        if (hasIndic) {
          console.log('[VoiceRecognition] Active engine: AI4Bharat IndicConformer fallback (native recognizer unavailable)');
          await startIndicOfflineSession(adict.indicFallbackUsed);
        } else {
          console.warn('[VoiceRecognition] No speech recognizer available (native unavailable & AI4Bharat not installed)');
          setMicErrorNote(adict.micUnavailableDevice);
        }
        return;
      }

      console.log('[VoiceRecognition] Active engine: Android built-in Phone Mic (primary)');
      setMicStatusNote(settings.uiLang === 'hi' ? 'फ़ोन माइक (मुख्य)' : 'Phone Mic (Main)');
      setMicOwner('aaj');
      setListening(true);
      micCaptureStartedAtRef.current = Date.now();
      try {
        startNativeRecognition({
          lang: settings.speechLang,
          requiresOnDevice: false,
          contextualStrings: [...MANDI_CONTEXTUAL_STRINGS, ...farmerContextual],
        });
      } catch (err) {
        setListening(false);
        setMicOwner(null);
        if (hasIndic) {
          console.warn('[VoiceRecognition] Native start failed, falling back to AI4Bharat IndicConformer:', err);
          fallbackAttemptedRef.current = true;
          await startIndicOfflineSession(adict.indicFallbackUsed);
        } else {
          setMicErrorNote(err instanceof Error ? err.message : 'Mic error');
          return;
        }
      }
      if (micPendingStopRef.current) {
        await stopActiveMic();
      }
    } finally {
      micStartingRef.current = false;
    }
  }

  async function toggleMic() {
    if (indicBusy) return;
    if (indicRecordingRef.current || indicRecording || listening) {
      await stopActiveMic();
      return;
    }
    await beginMicCapture();
  }

  function handleMicPressIn() {
    if (indicBusy) return;
    micHandledByPressInOutRef.current = true;
    if (listening || indicRecording || indicRecordingRef.current) {
      micWasActiveAtPressInRef.current = true;
      return;
    }
    micWasActiveAtPressInRef.current = false;
    micPressStartAtRef.current = Date.now();
    micCaptureStartedAtRef.current = 0;
    micPendingStopRef.current = false;
    setMicHeld(true);
    void beginMicCapture();
  }

  function handleMicPressOut() {
    setMicHeld(false);
    if (micWasActiveAtPressInRef.current) {
      micWasActiveAtPressInRef.current = false;
      void stopActiveMic();
      return;
    }
    const heldMs = Date.now() - micPressStartAtRef.current;
    const captureStarted =
      micCaptureStartedAtRef.current > 0 || indicRecordingRef.current || listening;
    if (heldMs >= HOLD_TO_SPEAK_MS && captureStarted) {
      if (micStartingRef.current) {
        micPendingStopRef.current = true;
      } else {
        void stopActiveMic();
      }
    }
  }

  function handleMicPress() {
    if (micHandledByPressInOutRef.current) {
      micHandledByPressInOutRef.current = false;
      return;
    }
    void toggleMic();
  }

  async function executeConfirm() {
    if (
      !canConfirm ||
      !previewSettlement ||
      !effectiveFarmerId ||
      !effectiveCommodity ||
      !effectiveGrams ||
      !effectiveBhavPaise
    ) {
      return;
    }
    setConfirmBusy(true);
    setConfirmError('');
    try {
      const created = await api.confirmSettlement({
        farmerId: effectiveFarmerId,
        commodity: effectiveCommodity,
        grams: effectiveGrams,
        bhavPaisePerQuintal: effectiveBhavPaise,
        ...(effectiveBags !== undefined ? { bags: effectiveBags } : {}),
        cashAdvancesPaise: effectiveCashPaise > 0 ? [effectiveCashPaise] : [],
        overrides: effectiveOverrides,
        rawUtterance: rawText.trim(),
        ...(payoutRecipientInputs ? { payoutRecipients: payoutRecipientInputs } : {}),
        ...(supersedesTarget ? { supersedes: supersedesTarget.id } : {}),
        expectedPayablePaise: previewSettlement.lines.payable,
        approvedDraftVersion: draftVersion,
        operatorName: settings.proprietor,
      });
      onSettlementConfirmed(created);
      resetDraftForm();
      navigation.navigate('Slip', { settlementId: created.id });
    } catch (err) {
      setConfirmError(err instanceof ApiError ? err.message : String(err));
    } finally {
      setConfirmBusy(false);
    }
  }

  function handleConfirmClick() {
    if (!canConfirm) return;
    const needSheet =
      settings.confirmStep === 'always' ||
      (settings.confirmStep === 'risky' &&
        (sanityWarnings.length > 0 || guardReport.requiresOverride)) ||
      readBackVersion !== draftVersion;
    if (needSheet && !confirmSheetOpen) {
      setConfirmSheetOpen(true);
      return;
    }
    void executeConfirm();
  }

  async function handleCreateInlineFarmer() {
    if (!newFarmerHi.trim() && !newFarmerEn.trim()) return;
    const created = await api.createFarmer({
      nameHi: newFarmerHi.trim() || newFarmerEn.trim(),
      nameEn: newFarmerEn.trim() || newFarmerHi.trim(),
      village: newFarmerVillage.trim(),
      phone: newFarmerPhone.trim(),
      upiVpa: newFarmerVpa.trim(),
      aliases: newFarmerEn.trim() ? [newFarmerEn.trim().toLowerCase().split(' ')[0]!] : [],
    });
    onFarmerCreated(created);
    setManualFarmerId(created.id);
    setSources((s) => ({ ...s, farmer: 'manual' }));
    followUpPendingRef.current = Boolean(
      parsed?.missingRequired.some((field) => field !== 'farmer'),
    );
    setAddFarmerOpen(false);
    setNewFarmerHi('');
    setNewFarmerEn('');
    setNewFarmerVillage('');
    setNewFarmerPhone('');
    setNewFarmerVpa('');
  }

  async function handleConfirmNewCommodity() {
    const name = pendingNewCommodity;
    if (!name) return;
    const key = name.toLowerCase().replace(/\s+/g, '_').replace(/[^a-z0-9_]/g, '');
    if (!key) return;
    const commodity = { key, labelEn: name, labelHi: name };
    try {
      await api.addCommodity(commodity);
      onCommodityAdded({ ...commodity, aliases: [] });
      setManualCommodity(key);
      setSources((s) => ({ ...s, commodity: 'manual' }));
      console.info('[NewCommodity] Added and selected', { key, name });
    } catch (err) {
      console.warn('[NewCommodity] Failed to save', { err });
      showToast(settings.uiLang === 'hi' ? 'फसल जोड़ने में त्रुटि' : 'Failed to add crop');
    }
    setPendingNewCommodity(null);
  }

  async function handleRunAiAssist() {
    const text = rawText.trim();
    if (!text) return;
    const seq = ++sttAiSeqRef.current;
    lastGeminiMatchedTextRef.current = text;

    console.info('[STT→Gemini] Manual assist triggered', { textPreview: text.slice(0, 120) });

    setAiBusy(true);
    setAiError('');
    setAiStatusNote(adict.aiMatchingGemini);
    try {
      const currentValues = {
        bhavRupees: manualBhavPaise !== undefined ? manualBhavPaise / 100 : undefined,
        quintals: manualGrams !== undefined ? manualGrams / 100_000 : undefined,
        kilos: manualGrams !== undefined ? (manualGrams % 100_000) / 1_000 : undefined,
        bags: manualBags,
        cashAdvanceRupees: manualCashPaise !== undefined ? manualCashPaise / 100 : undefined,
        commodity: manualCommodity,
        farmerName: manualFarmerId
          ? farmers.find((f) => f.id === manualFarmerId)?.nameEn
          : undefined,
      };
      const res = await api.assistParse(text, currentValues);
      if (seq !== sttAiSeqRef.current) return;
      console.info('[STT→Gemini] Manual assist success', { model: res.model, suggestion: res.suggestion });
      setAiSuggestion(res.suggestion);
      applyAiSchemaSuggestion(res.suggestion, { clearPriorAiOnly: false });
      setAiStatusNote(adict.aiGeminiApplied);
    } catch (err) {
      if (seq !== sttAiSeqRef.current) return;
      console.warn('[STT→Gemini] Manual assist failed — running local parser', {
        error: err instanceof Error ? err.message : String(err),
      });
      const localParsed = parseDeal(text, parseCtx);
      const localFields: string[] = [];
      if (localParsed.farmer?.matchedFarmerId) {
        setManualFarmerId(localParsed.farmer.matchedFarmerId);
        localFields.push('farmer');
      }
      if (localParsed.commodity?.value) {
        setManualCommodity(localParsed.commodity.value);
        localFields.push('commodity');
      }
      if (localParsed.weightGrams?.value) {
        setManualGrams(localParsed.weightGrams.value);
        localFields.push('weight');
      }
      if (localParsed.bhavPaisePerQuintal?.value) {
        setManualBhavPaise(localParsed.bhavPaisePerQuintal.value);
        localFields.push('bhav');
      }
      console.info('[STT→Gemini] Manual fallback applied', { fields: localFields });
      setAiStatusNote('');
      setAiError(
        localFields.length > 0
          ? `${dict.aaj.aiUnavailable} (${localFields.length} fields parsed offline)`
          : dict.aaj.aiUnavailable,
      );
    } finally {
      if (seq === sttAiSeqRef.current) {
        setAiBusy(false);
      }
    }
  }

  // Follow-up missing field prompt (AA11) & 1-tap quick-select state
  const missingField = useMemo<'farmer' | 'commodity' | 'weight' | 'bhav' | null>(() => {
    if (!parsed && !hasDraftActivity) return null;
    if (!effectiveFarmerId) return 'farmer';
    if (!effectiveCommodity) return 'commodity';
    if (!effectiveGrams || effectiveGrams <= 0) return 'weight';
    if (!effectiveBhavPaise || effectiveBhavPaise <= 0) return 'bhav';
    return null;
  }, [parsed, hasDraftActivity, effectiveFarmerId, effectiveCommodity, effectiveGrams, effectiveBhavPaise]);

  const missingPrompt = useMemo(() => {
    if (!missingField) return null;
    if (missingField === 'farmer') {
      if (parsed?.farmer && parsed.farmer.candidates.length > 1) {
        return dict.aaj.missingFollowUp.farmerAmbiguous;
      }
      if (parsed?.farmer && parsed.farmer.candidates.length === 0) {
        return dict.aaj.missingFollowUp.newFarmer.replace('{name}', parsed.farmer.value);
      }
      return dict.aaj.missingFollowUp.farmer;
    }
    if (missingField === 'commodity') return dict.aaj.missingFollowUp.commodity;
    if (missingField === 'weight') return dict.aaj.missingFollowUp.weight;
    return dict.aaj.missingFollowUp.bhav;
  }, [missingField, parsed, dict]);

  const bhavQuickOptions = useMemo(() => {
    const avgPaise = effectiveCommodity ? bhavAverages[effectiveCommodity]?.avgPaise : undefined;
    const avgRupees = avgPaise && avgPaise > 0 ? Math.round(avgPaise / 100) : null;
    if (avgRupees) {
      return [
        { rupees: avgRupees, isAvg: true },
        ...(avgRupees > 200 ? [{ rupees: avgRupees - 100 }] : []),
        { rupees: avgRupees + 100 },
        { rupees: avgRupees + 200 },
      ];
    }
    const baseList =
      effectiveCommodity === 'soyabean'
        ? [4400, 4650, 4800, 5000]
        : effectiveCommodity === 'gehu' || effectiveCommodity === 'wheat'
          ? [2400, 2550, 2700, 2900]
          : effectiveCommodity === 'chana'
            ? [5500, 6000, 6400, 6800]
            : effectiveCommodity === 'lahsun' || effectiveCommodity === 'garlic'
              ? [8000, 10000, 12000, 15000]
              : [2500, 3500, 4500, 5500];
    return baseList.map((rupees) => ({ rupees, isAvg: false }));
  }, [effectiveCommodity, bhavAverages]);

  function handleFullReadBack() {
    if (readBackPlaying) {
      stopReadback();
      setReadBackPlaying(false);
      return;
    }
    if (!previewSettlement || !effectiveCommodity) return;
    const comm = commodities.find((c) => c.key === effectiveCommodity);
    const speech = buildFullReadBackSpeech({
      settlement: previewSettlement,
      farmer: effectiveFarmer,
      commodityLabelHi: comm?.labelHi ?? effectiveCommodity,
      commodityLabelEn: comm?.labelEn ?? effectiveCommodity,
      paymentChannel: defaultRecipientChannel,
    });
    const segmentsToSpeak = settings.speechLang === 'hi-IN' ? speech.hiSegments : speech.enSegments;
    const hinglishFallback = settings.speechLang === 'hi-IN' ? speech.hinglishSegments : undefined;
    const targetVersion = draftVersion;
    setReadBackPlaying(true);
    speakFullReadBack(
      segmentsToSpeak,
      settings.speechLang,
      {
        onDone: () => {
          setReadBackPlaying(false);
          setReadBackVersion(targetVersion);
        },
        onStopped: () => {
          setReadBackPlaying(false);
        },
      },
      hinglishFallback,
    );
    // Mark version synchronously if mock/silent engine doesn't invoke onDone
    setReadBackVersion(targetVersion);
  }

  function handleAppendTurn() {
    const t = turnInput.trim();
    if (!t) return;
    const next = rawText.trim() ? `${rawText.trim()}\n${t}` : t;
    rawTextRef.current = next;
    setRawText(next);
    setDebouncedText(next);
    setTurnInput('');
  }

  const micButtonTitle = indicBusy
    ? settings.uiLang === 'hi'
      ? 'लिख रहा है…'
      : 'Transcribing…'
    : listening
      ? micHeld
        ? settings.uiLang === 'hi'
          ? 'छोड़ते ही रुक जाएगा…'
          : 'Release to finish…'
        : settings.uiLang === 'hi'
          ? 'सुन रहा हूँ · टैप करें (8s ऑटो-स्टॉप)'
          : 'Listening · Tap to stop (8s silence)'
      : settings.uiLang === 'hi'
        ? 'बोलें · होल्ड / टैप'
        : 'Hold or Tap to Speak';

  const speakCard = (
    <Panel
      titleHi={dict.aaj.speakTitle}
      titleEn={
        supersedesTarget
          ? `${dict.aaj.reissuingNote} ${supersedesTarget.slipNo}`
          : settings.profile === 'demo'
            ? 'DEMO'
            : 'MP STRICT'
      }
      style={styles.compactCard}
      right={
        speechCap.available || indicReady ? (
          <View style={styles.headerPills}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Speech language"
              onPress={() =>
                void patchSettings({
                  speechLang: settings.speechLang === 'hi-IN' ? 'en-IN' : 'hi-IN',
                })
              }
              style={styles.compactPill}
            >
              <Text style={[textStyles.monoBold, styles.compactPillText]}>{settings.speechLang}</Text>
            </Pressable>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Offline or online mic"
              onPress={() => void patchAndroidSettings({ offlineMic: !androidSettings.offlineMic })}
              style={styles.compactPill}
            >
              <Text style={textStyles.labelEn}>
                {androidSettings.offlineMic ? adict.micModeOffline : adict.micModeOnline}
              </Text>
            </Pressable>
          </View>
        ) : undefined
      }
    >
      {/* Dedicated Voice-First Hero Mic Stage (merged with listening wave) */}
      {speechCap.available || indicReady ? (
        <View style={[styles.voiceHeroStage, listening && styles.voiceHeroStageActive]}>
          <Animated.View style={{ transform: [{ scale: micPulseAnim }] }}>
            <Pressable
              testID="mic-hero-btn"
              accessibilityRole="button"
              accessibilityLabel={micButtonTitle}
              accessibilityState={{ disabled: indicBusy }}
              disabled={indicBusy}
              onPressIn={handleMicPressIn}
              onPressOut={handleMicPressOut}
              onPress={handleMicPress}
              style={({ pressed }) => [
                styles.micOrbRing,
                listening && styles.micOrbRingActive,
                indicBusy && styles.micOrbDisabled,
                pressed && !indicBusy && styles.micOrbRingPressed,
              ]}
            >
              <View
                style={[
                  styles.micOrbCore,
                  listening && styles.micOrbCoreActive,
                ]}
              >
                <MicIcon size={22} color={colors.sheet} />
              </View>
            </Pressable>
          </Animated.View>
          {listening ? (
            <View style={styles.micCopyCol} accessibilityLiveRegion="polite">
              <View style={styles.listeningWaveRow}>
                <ListeningWave level={micLevel} active={listening} />
              </View>
              <Text style={[textStyles.okText, styles.listeningInlineLabel]}>
                {dict.aaj.listening}{' '}
                <Text style={styles.micHintText}>
                  {micHeld
                    ? settings.uiLang === 'hi'
                      ? '· छोड़ते ही रुक जाएगा'
                      : '· Release to stop'
                    : settings.uiLang === 'hi'
                      ? '· टैप कर रोकें (8s)'
                      : '· Tap to stop (8s)'}
                </Text>
              </Text>
            </View>
          ) : (
            <View style={styles.micCopyCol}>
              <Text style={[textStyles.bodyBold, styles.micHeroTextIdle]}>
                {micButtonTitle}
              </Text>
              <Text style={styles.micHintText}>
                {settings.uiLang === 'hi'
                  ? 'टैप करें या बोलते समय दबाए रखें'
                  : 'Tap to start · Hold for push-to-talk'}
              </Text>
            </View>
          )}
        </View>
      ) : null}

      {!speechCap.available && (
        <Banner variant="warn" style={styles.noteBox}>
          {adict.micUnavailableDevice}
        </Banner>
      )}

      {micPermissionDenied && (
        <Banner variant="stamp" style={styles.noteBox}>
          <View style={styles.noteActionWrap}>
            <Text style={textStyles.stampText}>{adict.micPermissionDenied}</Text>
            <Button
              title={adict.openAppSettings}
              variant="secondary"
              size="sm"
              onPress={() => void openAppPermissionSettings()}
            />
          </View>
        </Banner>
      )}

      {speechCap.available && androidSettings.offlineMic && !indicReady && (
        speechCap.onDeviceSupported && !speechCap.localeInstalledOffline ? (
          <Banner variant="warn" style={styles.noteBox}>
            <View style={styles.noteActionWrap}>
              <Text style={textStyles.warnText}>{adict.offlineModelMissing}</Text>
              <Button
                title={adict.downloadOfflineModel}
                variant="secondary"
                size="sm"
                onPress={() => void triggerOfflineHindiDownload(settings.speechLang)}
              />
            </View>
          </Banner>
        ) : null
      )}

      {indicBusy ? (
        <Banner variant="warn" style={styles.noteBox}>
          {adict.indicTranscribing}
        </Banner>
      ) : null}

      {micErrorNote ? (
        <Text style={[textStyles.stampText, styles.noteLine]}>{micErrorNote}</Text>
      ) : micStatusNote && !indicBusy ? (
        <Text style={[textStyles.labelEn, styles.noteLine]}>{micStatusNote}</Text>
      ) : null}

      <View style={styles.voiceActionsRow}>
        <Button
          title={
            settings.uiLang === 'hi'
              ? readBackPlaying
                ? 'रुकें'
                : 'हिसाब सुनें'
              : readBackPlaying
                ? 'Stop'
                : 'Read-Back'
          }
          variant="secondary"
          size="sm"
          disabled={!previewSettlement}
          onPress={handleFullReadBack}
          style={styles.voiceActionBtn}
          icon={
            <SpeakerIcon
              size={16}
              color={previewSettlement ? colors.ink : colors.ink3}
            />
          }
        />
        <Button
          title={`${dict.aaj.sampleBolis} ${samplesOpen ? '▾' : '▸'}`}
          variant="secondary"
          size="sm"
          onPress={() => setSamplesOpen((o) => !o)}
          style={styles.voiceActionBtn}
        />
      </View>

      {samplesOpen && (
        <View style={styles.sampleList}>
          {SAMPLE_BOLIS.map((sb, idx) => (
            <Pressable
              key={idx}
              accessibilityRole="button"
              onPress={() => {
                setAdditionalRecipients([]);
                setDefaultRecipientChannel('upi');
                setDefaultRecipientDestination(undefined);
                setManualFarmerId(undefined);
                setManualCommodity(undefined);
                setManualGrams(undefined);
                setManualBhavPaise(undefined);
                setManualBags(undefined);
                setManualCashPaise(undefined);
                setManualDeductions({});
                setSources({});
                setFromMic(false);
                setRawText(sb.text);
                setDebouncedText(sb.text);
              }}
              style={styles.sampleBtn}
            >
              <Text style={textStyles.bodyBold}>
                {settings.uiLang === 'hi' ? sb.labelHi : sb.labelEn}
              </Text>
              <Text style={textStyles.labelEn}>{sb.text}</Text>
            </Pressable>
          ))}
        </View>
      )}
    </Panel>
  );

  const liveTranscriptCard = (
    <Panel
      titleHi={settings.uiLang === 'hi' ? 'लाइव प्रतिलेख' : 'Live Transcript'}
      titleEn={settings.uiLang === 'hi' ? 'LIVE TRANSCRIPT · EDIT' : 'Voice & Text Input'}
      style={styles.compactCard}
      right={
        <Button
          title={dict.aaj.aiAsk}
          variant="secondary"
          size="sm"
          disabled={!rawText.trim() || aiBusy}
          onPress={() => void handleRunAiAssist()}
        />
      }
    >
      <View style={styles.transcriptStack}>
        {rawText.trim() ? (
          <TranscriptMirror rawText={rawText} parsed={parsed} dict={dict} />
        ) : (
          <View style={styles.transcriptEmptyBox}>
            <Text style={[textStyles.small, styles.muted]}>
              {settings.uiLang === 'hi'
                ? 'बोलें या नीचे लिखें — पहचाने गए शब्द यहाँ लाइव दिखेंगे।'
                : 'Speak or type below — recognized words appear live here.'}
            </Text>
          </View>
        )}

        <Field
          multiline
          autoCorrect={false}
          spellCheck={false}
          autoCapitalize="none"
          placeholder={dict.aaj.placeholder}
          accessibilityLabel={dict.aaj.speakTitle}
          value={rawText}
          onChangeText={(val) => {
            setFromMic(false);
            followUpPendingRef.current = false;
            sttAiSeqRef.current += 1;
            lastGeminiMatchedTextRef.current = '';
            setAiStatusNote('');
            setAiError('');
            rawTextRef.current = val;
            setRawText(val);
          }}
          style={styles.boliInput}
        />

        {/* Multi-turn spoken/typed correction bar */}
        {Boolean(rawText.trim()) && (
          <View style={styles.turnBar}>
            <Field
              containerStyle={styles.recipFlex}
              value={turnInput}
              onChangeText={setTurnInput}
              placeholder={
                settings.uiLang === 'hi'
                  ? 'सुधार जोड़ें (जैसे: bhav 4700)'
                  : 'Add correction (e.g. bhav 4700)'
              }
            />
            {turnInput.trim() ? (
              <Button
                title={settings.uiLang === 'hi' ? 'जोड़ें' : 'Add'}
                variant="secondary"
                size="sm"
                onPress={handleAppendTurn}
              />
            ) : (
              <Button
                title={
                  listening
                    ? settings.uiLang === 'hi' ? 'रोकें' : 'Stop'
                    : indicBusy
                      ? '…'
                      : settings.uiLang === 'hi' ? 'बोलें' : 'Speak'
                }
                variant={listening ? 'primary' : 'secondary'}
                size="sm"
                disabled={indicBusy && !listening}
                icon={
                  listening ? undefined : (
                    <MicIcon size={15} color={colors.ink} />
                  )
                }
                onPress={() => {
                  if (listening) {
                    stopNativeRecognition();
                    setListening(false);
                    setMicOwner(null);
                  } else {
                    followUpPendingRef.current = true;
                    void beginMicCapture();
                  }
                }}
              />
            )}
          </View>
        )}


        {aiError ? (
          <Text style={[textStyles.labelEn, styles.noteLine]}>{aiError}</Text>
        ) : aiStatusNote ? (
          <Text style={[textStyles.labelEn, styles.noteLine]}>{aiStatusNote}</Text>
        ) : null}

        {aiSuggestion && (
          <Banner variant="warn" style={styles.noteBox}>
            <View style={styles.disambigWrap}>
              <Text style={textStyles.labelEn}>{dict.aaj.aiTapToApply}</Text>
              <View style={styles.disambigBtns}>
                {aiSuggestion.commodity && (
                  <Button
                    title={`Maal: ${aiSuggestion.commodity} [${dict.aaj.srcAi}]`}
                    variant="secondary"
                    size="sm"
                    onPress={() => {
                      setManualCommodity(aiSuggestion.commodity);
                      setSources((s) => ({ ...s, commodity: 'ai' }));
                    }}
                  />
                )}
                {(aiSuggestion.quintals || aiSuggestion.kilos) && (
                  <Button
                    title={`Tol: ${aiSuggestion.quintals ?? 0}q ${aiSuggestion.kilos ?? 0}kg [${dict.aaj.srcAi}]`}
                    variant="secondary"
                    size="sm"
                    onPress={() => {
                      const g =
                        Math.round((aiSuggestion.quintals ?? 0) * 100_000) +
                        Math.round((aiSuggestion.kilos ?? 0) * 1_000);
                      setManualGrams(g);
                      setSources((s) => ({ ...s, weight: 'ai' }));
                    }}
                  />
                )}
                {aiSuggestion.bhavRupees && (
                  <Button
                    title={`Bhav: ₹${aiSuggestion.bhavRupees} [${dict.aaj.srcAi}]`}
                    variant="secondary"
                    size="sm"
                    onPress={() => {
                      setManualBhavPaise(Math.round(aiSuggestion.bhavRupees! * 100));
                      setSources((s) => ({ ...s, bhav: 'ai' }));
                    }}
                  />
                )}
                {aiSuggestion.cashAdvanceRupees != null && (
                  <Button
                    title={`Nagad: ₹${aiSuggestion.cashAdvanceRupees} [${dict.aaj.srcAi}]`}
                    variant="secondary"
                    size="sm"
                    onPress={() => {
                      setManualCashPaise(Math.round(aiSuggestion.cashAdvanceRupees! * 100));
                      setSources((s) => ({ ...s, cash: 'ai' }));
                    }}
                  />
                )}
                {aiSuggestion.removeCash && (
                  <Button
                    title={`-Nagad [${dict.aaj.srcAi}]`}
                    variant="secondary"
                    size="sm"
                    onPress={() => {
                      setManualCashPaise(0);
                      setSources((s) => ({ ...s, cash: 'ai' }));
                    }}
                  />
                )}
                {aiSuggestion.deductions?.map((d) => (
                  <Button
                    key={`ai_ded_${d.key}`}
                    title={
                      d.action === 'remove'
                        ? `-${d.key} [${dict.aaj.srcAi}]`
                        : `${d.key}${d.rate !== undefined ? `: ${d.rate}` : ''} [${dict.aaj.srcAi}]`
                    }
                    variant="secondary"
                    size="sm"
                    onPress={() => applyAiSchemaSuggestion({ deductions: [d] })}
                  />
                ))}
              </View>
            </View>
          </Banner>
        )}
      </View>
    </Panel>
  );

  const speakPanel = (
    <View style={isTablet ? [styles.tabletCol, styles.speakColumn] : styles.speakColumn}>
      {speakCard}
      {liveTranscriptCard}
    </View>
  );

  const settlementPanel = (
    <Panel
      titleHi={dict.aaj.settlementTitle}
      titleEn={dict.aaj.settlementSub}
      style={isTablet ? styles.tabletCol : undefined}
    >
      <CheckStrip
        dict={dict}
        grams={effectiveGrams}
        bhavPaise={effectiveBhavPaise}
        payablePaise={previewSettlement?.lines.payable}
        isTablet={isTablet}
        ttsSupported={ttsSupported}
        onSunao={() => {
          if (effectiveGrams && effectiveBhavPaise && previewSettlement) {
            speakCheckFigures(
              effectiveGrams,
              effectiveBhavPaise,
              previewSettlement.lines.payable,
              settings.speechLang,
            );
          }
        }}
      />

      {missingPrompt && missingField && (
        <Banner variant="warn" style={styles.missingPromptBanner}>
          <View style={styles.disambigWrap}>
            <Text style={textStyles.bodyBold}>{missingPrompt}</Text>
            <View style={styles.disambigBtns} testID="missing-quick-chips">
              {missingField === 'farmer' && (
                <>
                  {(parsed?.farmer && parsed.farmer.candidates.length > 1
                    ? parsed.farmer.candidates.map((c) => c.farmer)
                    : farmers.slice(0, 4)
                  ).map((f) => (
                    <Button
                      key={f.id}
                      title={`${settings.uiLang === 'hi' ? f.nameHi || f.nameEn : f.nameEn || f.nameHi}${f.village ? ` (${f.village})` : ''}`}
                      variant="secondary"
                      size="sm"
                      onPress={() => {
                        setManualFarmerId(f.id);
                        setSources((s) => ({
                          ...s,
                          farmer:
                            parsed?.farmer && parsed.farmer.candidates.length > 1
                              ? 'voice'
                              : 'manual',
                        }));
                      }}
                    />
                  ))}
                  <Button
                    title={`+ ${dict.aaj.addFarmer}`}
                    variant="ghost"
                    size="sm"
                    onPress={() => {
                      setNewFarmerEn(parsed?.farmer?.value ?? '');
                      setAddFarmerOpen((v) => !v);
                    }}
                  />
                </>
              )}

              {missingField === 'commodity' &&
                commodities.slice(0, 6).map((c) => (
                  <Button
                    key={c.key}
                    title={settings.uiLang === 'hi' ? c.labelHi : c.labelEn}
                    variant="secondary"
                    size="sm"
                    onPress={() => {
                      setManualCommodity(c.key);
                      setSources((s) => ({ ...s, commodity: 'manual' }));
                    }}
                  />
                ))}

              {missingField === 'weight' &&
                [2, 5, 10, 20, 50].map((q) => (
                  <Button
                    key={q}
                    title={`${q} q`}
                    variant="secondary"
                    size="sm"
                    onPress={() => {
                      setManualGrams(q * 100_000);
                      setSources((s) => ({ ...s, weight: 'manual' }));
                    }}
                  />
                ))}

              {missingField === 'bhav' &&
                bhavQuickOptions.map((opt) => (
                  <Button
                    key={opt.rupees}
                    title={
                      opt.isAvg
                        ? `₹${opt.rupees} (${settings.uiLang === 'hi' ? 'औसत' : 'Avg'})`
                        : `₹${opt.rupees}`
                    }
                    variant="secondary"
                    size="sm"
                    onPress={() => {
                      setManualBhavPaise(opt.rupees * 100);
                      setSources((s) => ({ ...s, bhav: 'manual' }));
                    }}
                  />
                ))}
            </View>
          </View>
        </Banner>
      )}

      {addFarmerOpen && (
        <View style={styles.inlineForm}>
          <Field placeholder={dict.aaj.nameHiPh} value={newFarmerHi} onChangeText={setNewFarmerHi} />
          <Field placeholder={dict.aaj.nameEnPh} value={newFarmerEn} onChangeText={setNewFarmerEn} />
          <Field placeholder={dict.aaj.villagePh} value={newFarmerVillage} onChangeText={setNewFarmerVillage} />
          <Field placeholder={dict.aaj.phonePh} value={newFarmerPhone} onChangeText={setNewFarmerPhone} keyboardType="phone-pad" />
          <Field placeholder={dict.aaj.vpaPh} value={newFarmerVpa} onChangeText={setNewFarmerVpa} autoCapitalize="none" />
          <Button
            title={dict.aaj.saveFarmer}
            variant="primary"
            size="sm"
            onPress={() => void handleCreateInlineFarmer()}
          />
        </View>
      )}

      {pendingNewCommodity && (
        <Banner variant="warn" style={styles.noteBox}>
          <View style={{ gap: 8 }}>
            <Text style={textStyles.body}>
              {settings.uiLang === 'hi'
                ? `"${pendingNewCommodity}" — यह फसल सूची में नहीं है। जोड़ें?`
                : `"${pendingNewCommodity}" is not in your crop list. Add it?`}
            </Text>
            <View style={{ flexDirection: 'row', gap: 8 }}>
              <Button
                title={settings.uiLang === 'hi' ? 'हाँ, जोड़ें' : 'Add crop'}
                variant="primary"
                size="sm"
                onPress={() => void handleConfirmNewCommodity()}
              />
              <Button
                title={settings.uiLang === 'hi' ? 'नहीं' : 'Dismiss'}
                variant="ghost"
                size="sm"
                onPress={() => setPendingNewCommodity(null)}
              />
            </View>
          </View>
        </Banner>
      )}

      <ReviewTable
        dict={dict}
        uiLang={settings.uiLang}
        profile={settings.profile}
        parsed={parsed}
        settlement={previewSettlement}
        farmers={farmers}
        commodities={commodities}
        selectedFarmer={effectiveFarmer}
        commodityKey={effectiveCommodity}
        grams={effectiveGrams}
        bhavPaise={effectiveBhavPaise}
        bags={effectiveBags}
        cashPaise={effectiveCashPaise}
        sources={effectiveSources}
        onEditFarmer={(fid) => {
          setManualFarmerId(fid);
          setSources((s) => ({ ...s, farmer: 'manual' }));
        }}
        onEditCommodity={(c) => {
          setManualCommodity(c);
          setSources((s) => ({ ...s, commodity: 'manual' }));
        }}
        onEditWeight={(g) => {
          setManualGrams(g);
          setSources((s) => ({ ...s, weight: 'manual' }));
        }}
        onEditBhav={(b) => {
          setManualBhavPaise(b);
          setSources((s) => ({ ...s, bhav: 'manual' }));
        }}
        onEditBags={(bg) => setManualBags(bg)}
        onEditCash={(cp) => {
          setManualCashPaise(cp);
          setSources((s) => ({ ...s, cash: 'manual' }));
        }}
        onEditDeductionRate={(key, rate) =>
          setManualDeductions((prev) => ({
            ...prev,
            [key]: { ...(prev[key] ?? {}), rate, removed: false, source: 'manual' },
          }))
        }
        onToggleDeductionRemoved={(key, removed) =>
          setManualDeductions((prev) => ({
            ...prev,
            [key]: { ...(prev[key] ?? {}), removed, source: 'manual' },
          }))
        }
      />

      {/* Multi-recipient payout editor (collapsed by default unless split active) */}
      {previewBaseSettlement && effectiveFarmer && (
        <View style={styles.recipientsSection}>
          {additionalRecipients.length === 0 && !payoutSplitOpen ? (
            <>
              <View style={styles.recipHeader}>
                <Text style={textStyles.labelEn}>
                  {settings.uiLang === 'hi' ? 'भुगतान:' : 'Payout:'}{' '}
                  {defaultRecipientChannel.toUpperCase()} ({effectiveDefaultDestination || '—'})
                </Text>
                <View style={styles.rowGap}>
                  <Pressable
                    accessibilityRole="button"
                    onPress={() => {
                      setDefaultRecipientChannel((c) => (c === 'upi' ? 'bank' : 'upi'));
                      setDefaultRecipientDestination('');
                    }}
                    style={styles.compactPill}
                  >
                    <Text style={textStyles.monoBold}>{defaultRecipientChannel.toUpperCase()}</Text>
                  </Pressable>
                  <Button
                    title={settings.uiLang === 'hi' ? 'बँटवारा ▸' : 'Split ▸'}
                    variant="ghost"
                    size="sm"
                    onPress={() => setPayoutSplitOpen(true)}
                  />
                </View>
              </View>
              {defaultRecipientChannel === 'upi' && !effectiveDefaultDestination.trim() && (
                <Text testID="payout-destination-deferred" style={textStyles.labelEn}>
                  {dict.aaj.recipientDestinationDeferred}
                </Text>
              )}
            </>
          ) : (
            <>
              <View style={styles.recipHeader}>
                <Text style={textStyles.labelHi}>{dict.aaj.recipientTitle}</Text>
                <View style={styles.rowGap}>
                  {additionalRecipients.length === 0 && (
                    <Button
                      title="▾"
                      variant="ghost"
                      size="sm"
                      onPress={() => setPayoutSplitOpen(false)}
                    />
                  )}
                  <Button
                    title={dict.aaj.addRecipient}
                    variant="secondary"
                    size="sm"
                    onPress={() => {
                      recipientIdRef.current += 1;
                      setAdditionalRecipients((rows) => [
                        ...rows,
                        {
                          id: recipientIdRef.current,
                          name: '',
                          amountRupees: '',
                          channel: 'upi',
                          destination: '',
                        },
                      ]);
                    }}
                  />
                </View>
              </View>

              {/* Default farmer recipient */}
              <View style={styles.recipCard}>
                <View style={styles.recipRowTop}>
                  <View style={styles.recipFlex}>
                    <Text style={textStyles.labelEn}>{dict.aaj.defaultRecipient}</Text>
                    <Text style={textStyles.bodyBold}>
                      {effectiveFarmer.nameEn || effectiveFarmer.nameHi}
                    </Text>
                  </View>
                  <View style={styles.recipAmountCol}>
                    <Text style={textStyles.labelEn}>{dict.aaj.recipientAmount}</Text>
                    <Text style={textStyles.monoBold}>{formatINR(defaultRecipientAmountPaise)}</Text>
                  </View>
                </View>
                <View style={styles.recipRowBottom}>
                  <Pressable
                    accessibilityRole="button"
                    onPress={() => {
                      setDefaultRecipientChannel((c) => (c === 'upi' ? 'bank' : 'upi'));
                      setDefaultRecipientDestination('');
                    }}
                    style={styles.channelToggle}
                  >
                    <Text style={textStyles.monoBold}>{defaultRecipientChannel.toUpperCase()}</Text>
                  </Pressable>
                  <Field
                    containerStyle={styles.recipFlex}
                    value={effectiveDefaultDestination}
                    onChangeText={setDefaultRecipientDestination}
                    placeholder={
                      defaultRecipientChannel === 'upi'
                        ? dict.aaj.upiDestinationPh
                        : dict.aaj.bankDestinationPh
                    }
                    invalid={
                      additionalRecipients.length > 0 &&
                      defaultRecipientAmountPaise > 0 &&
                      !effectiveDefaultDestination.trim()
                    }
                    autoCapitalize="none"
                  />
                </View>
              </View>

              {additionalRecipients.map((r) => (
                <View key={r.id} style={styles.recipCard}>
                  <View style={styles.recipRowTop}>
                    <Field
                      containerStyle={styles.recipFlex}
                      label={dict.aaj.recipientName}
                      value={r.name}
                      onChangeText={(val) =>
                        setAdditionalRecipients((rows) =>
                          rows.map((x) => (x.id === r.id ? { ...x, name: val } : x)),
                        )
                      }
                    />
                    <Field
                      containerStyle={styles.recipAmtInput}
                      label={dict.aaj.recipientAmount}
                      keyboardType="decimal-pad"
                      mono
                      value={r.amountRupees}
                      onChangeText={(val) =>
                        setAdditionalRecipients((rows) =>
                          rows.map((x) => (x.id === r.id ? { ...x, amountRupees: val } : x)),
                        )
                      }
                    />
                  </View>
                  <View style={styles.recipRowBottom}>
                    <Pressable
                      accessibilityRole="button"
                      onPress={() =>
                        setAdditionalRecipients((rows) =>
                          rows.map((x) =>
                            x.id === r.id
                              ? { ...x, channel: x.channel === 'upi' ? 'bank' : 'upi', destination: '' }
                              : x,
                          ),
                        )
                      }
                      style={styles.channelToggle}
                    >
                      <Text style={textStyles.monoBold}>{r.channel.toUpperCase()}</Text>
                    </Pressable>
                    <Field
                      containerStyle={styles.recipFlex}
                      value={r.destination}
                      onChangeText={(val) =>
                        setAdditionalRecipients((rows) =>
                          rows.map((x) => (x.id === r.id ? { ...x, destination: val } : x)),
                        )
                      }
                      placeholder={
                        r.channel === 'upi' ? dict.aaj.upiDestinationPh : dict.aaj.bankDestinationPh
                      }
                      autoCapitalize="none"
                    />
                    <Button
                      title={dict.common.remove}
                      variant="ghost"
                      size="sm"
                      onPress={() =>
                        setAdditionalRecipients((rows) => rows.filter((x) => x.id !== r.id))
                      }
                    />
                  </View>
                </View>
              ))}

              <View style={styles.recipTotal}>
                <Text style={textStyles.labelEn}>
                  {dict.aaj.recipientTotal}:{' '}
                  {formatINR(defaultRecipientAmountPaise + additionalRecipientTotalPaise)} /{' '}
                  {formatINR(previewBaseSettlement.lines.payable)}
                </Text>
                {additionalRecipientTotalPaise > previewBaseSettlement.lines.payable && (
                  <Text style={textStyles.stampText}>{dict.aaj.recipientAllocationExceeded}</Text>
                )}
                {(additionalRecipients.length > 0 &&
                  (!additionalRecipientsValid ||
                    (defaultRecipientAmountPaise > 0 && !effectiveDefaultDestination.trim()))) && (
                  <Text style={textStyles.stampText}>{dict.aaj.recipientFieldsRequired}</Text>
                )}
              </View>
            </>
          )}
        </View>
      )}

      {confirmError ? (
        <Banner variant="stamp" style={styles.noteBox}>
          {confirmError}
        </Banner>
      ) : null}
    </Panel>
  );

  return (
    <View style={styles.root}>
      <KeyboardAwareScrollView
        style={styles.scroll}
        contentContainerStyle={styles.scrollContent}
      >
        {isTablet ? (
          <View style={styles.tabletGrid}>
            {speakPanel}
            {settlementPanel}
          </View>
        ) : (
          <View style={styles.phoneStack}>
            {speakPanel}
            {settlementPanel}
          </View>
        )}

        {/* Secondary widgets cleanly collapsed under concise toggles */}
        <View style={styles.secondaryStack}>
          <Pressable
            accessibilityRole="button"
            onPress={() => setSlipsOpen((o) => !o)}
            style={styles.sectionToggleBar}
          >
            <Text style={textStyles.bodyBold}>
              {dict.aaj.todaySlips} ({todaySettlements.length})
            </Text>
            <Text style={textStyles.monoBold}>{slipsOpen ? '▾' : '▸'}</Text>
          </Pressable>
          {slipsOpen && (
            <Panel titleHi={dict.aaj.todaySlips} style={styles.dayStrip}>
              {todaySettlements.length === 0 ? (
                <Pressable
                  accessibilityRole="button"
                  onPress={() => {
                    setRawText(SAMPLE_BOLIS[0]!.text);
                    setDebouncedText(SAMPLE_BOLIS[0]!.text);
                  }}
                  style={styles.emptyTap}
                >
                  <Text style={[textStyles.small, styles.muted]}>{dict.aaj.emptyDay}</Text>
                </Pressable>
              ) : (
                <FlatList
                  data={todaySettlements}
                  keyExtractor={(item) => item.id}
                  scrollEnabled={false}
                  initialNumToRender={50}
                  maxToRenderPerBatch={20}
                  renderItem={({ item }) => {
                    const f = farmers.find((x) => x.id === item.farmerId);
                    const fName =
                      (settings.uiLang === 'hi' ? f?.nameHi || f?.nameEn : f?.nameEn || f?.nameHi) ||
                      item.farmerId;
                    return (
                      <TodaySlipRow
                        item={item}
                        farmerName={fName}
                        dict={dict}
                        onPress={() => navigation.navigate('Slip', { settlementId: item.id })}
                      />
                    );
                  }}
                />
              )}
            </Panel>
          )}

          {paymentClock && (
            <>
              <Pressable
                accessibilityRole="button"
                onPress={() => setClockOpen((o) => !o)}
                style={styles.sectionToggleBar}
              >
                <Text style={textStyles.bodyBold}>
                  {settings.uiLang === 'hi'
                    ? `भुगतान घड़ी (${paymentClock.totalPendingSettlements} लंबित)`
                    : `Payment Clock (${paymentClock.totalPendingSettlements} pending)`}
                </Text>
                <Text style={textStyles.monoBold}>{clockOpen ? '▾' : '▸'}</Text>
              </Pressable>
              {clockOpen && (
                <PaymentClockCard
                  snapshot={paymentClock}
                  uiLang={settings.uiLang}
                  onOpenSettlement={(sid) => navigation.navigate('Slip', { settlementId: sid })}
                  onRemindFarmer={(slipNo, farmerName, amt) =>
                    showToast(`${slipNo} (${farmerName}): ${formatINR(amt)} due`)
                  }
                />
              )}
            </>
          )}

          <Pressable
            accessibilityRole="button"
            onPress={() => setKhataOpen((o) => !o)}
            style={styles.sectionToggleBar}
          >
            <Text style={textStyles.bodyBold}>
              {settings.uiLang === 'hi' ? 'खाता पूछें (Ask Khata)' : 'Ask Your Khata'}
            </Text>
            <Text style={textStyles.monoBold}>{khataOpen ? '▾' : '▸'}</Text>
          </Pressable>
          {khataOpen && (
            <AskKhataCard uiLang={settings.uiLang} speechLang={settings.speechLang} />
          )}
        </View>
      </KeyboardAwareScrollView>

      {/* Sticky action bar above keyboard and tab bar */}
      <View style={styles.stickyBar}>
        <Button
          title={confirmBusy ? '…' : dict.aaj.confirm}
          variant="primary"
          disabled={!canConfirm || confirmBusy}
          onPress={handleConfirmClick}
          style={styles.stickyBtn}
          testID="confirm-slip-btn"
        />
        <Button
          title={dict.aaj.clear}
          variant="secondary"
          onPress={resetDraftForm}
          style={styles.stickyBtn}
        />
      </View>

      {previewSettlement && effectiveGrams && effectiveBhavPaise && (
        <ConfirmSheet
          visible={confirmSheetOpen}
          dict={dict}
          grams={effectiveGrams}
          bhavPaise={effectiveBhavPaise}
          payablePaise={previewSettlement.lines.payable}
          busy={confirmBusy}
          onReadBack={handleFullReadBack}
          onConfirm={() => void executeConfirm()}
          onCancel={() => setConfirmSheetOpen(false)}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: colors.paper,
  },
  scroll: {
    flex: 1,
  },
  scrollContent: {
    padding: gap.g3,
    gap: gap.g3,
    paddingBottom: gap.g6,
  },
  phoneStack: {
    gap: gap.g3,
  },
  speakColumn: {
    gap: gap.g2,
  },
  compactCard: {
    padding: gap.g3,
  },
  tabletGrid: {
    flexDirection: 'row',
    gap: gap.g5,
    alignItems: 'flex-start',
  },
  tabletCol: {
    flex: 1,
  },
  headerPills: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: gap.g1,
  },
  compactPillText: {
    fontSize: 12,
    lineHeight: 16,
  },
  transcriptStack: {
    gap: gap.g2,
  },
  transcriptEmptyBox: {
    paddingVertical: gap.g2,
    paddingHorizontal: gap.g3,
    backgroundColor: colors.paper,
    borderWidth: 1,
    borderColor: colors.rule,
    borderRadius: radius.input,
  },
  boliInput: {
    minHeight: 56,
    paddingVertical: gap.g2,
    paddingHorizontal: gap.g3,
    lineHeight: 22,
    textAlignVertical: 'top',
  },
  samplesBar: {
    marginTop: gap.g2,
    alignItems: 'flex-start',
  },
  micRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: gap.g2,
    marginTop: gap.g2,
  },
  voiceHeroStage: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: gap.g2,
    paddingHorizontal: gap.g3,
    backgroundColor: colors.paper,
    borderWidth: 1,
    borderColor: colors.rule,
    borderRadius: radius.panel,
    gap: gap.g3,
  },
  voiceHeroStageActive: {
    backgroundColor: colors.warnSoft,
    borderColor: colors.ok,
  },
  micCopyCol: {
    flex: 1,
    minWidth: 0,
    gap: 4,
  },
  listeningWaveRow: {
    width: '100%',
    flexDirection: 'row',
    alignItems: 'center',
  },
  listeningInlineLabel: {
    fontSize: 13,
    lineHeight: 18,
  },
  micOrbRing: {
    width: 62,
    height: 62,
    borderRadius: 31,
    backgroundColor: colors.stampSoft,
    borderWidth: 2,
    borderColor: colors.stampRule,
    alignItems: 'center',
    justifyContent: 'center',
  },
  micOrbRingActive: {
    backgroundColor: colors.mark,
    borderColor: colors.ok,
  },
  micOrbRingPressed: {
    backgroundColor: colors.stampRule,
    borderColor: colors.stamp,
  },
  micOrbDisabled: {
    opacity: 0.65,
  },
  micOrbCore: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: colors.stamp,
    borderWidth: 1,
    borderBottomWidth: 3,
    borderColor: colors.stampHover,
    alignItems: 'center',
    justifyContent: 'center',
  },
  micOrbCoreActive: {
    backgroundColor: colors.ok,
    borderColor: colors.ink,
    borderBottomWidth: 2,
  },
  micHintText: {
    fontFamily: fonts.sans,
    fontSize: 12,
    lineHeight: 16,
    color: colors.ink3,
  },
  voiceActionsRow: {
    flexDirection: 'row',
    gap: gap.g2,
    marginTop: gap.g2,
  },
  voiceActionBtn: {
    flex: 1,
  },
  micHeroTextIdle: {
    color: colors.ink,
  },
  micHeroTextActive: {
    color: colors.stamp,
  },
  utilityRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: gap.g2,
    marginBottom: gap.g2,
  },
  compactPill: {
    minHeight: 36,
    minWidth: 48,
    borderWidth: 1,
    borderBottomWidth: 2,
    borderColor: colors.ruleStrong,
    borderRadius: radius.base,
    backgroundColor: colors.paper,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: gap.g2,
  },
  samplesRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: gap.g2,
    marginTop: gap.g2,
  },
  secondaryStack: {
    gap: gap.g2,
  },
  sectionToggleBar: {
    minHeight: 48,
    paddingHorizontal: gap.g4,
    paddingVertical: gap.g2,
    backgroundColor: colors.sheet,
    borderWidth: 1,
    borderColor: colors.rule,
    borderRadius: radius.panel,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  turnBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: gap.g2,
    marginTop: gap.g2,
  },
  langPill: {
    minHeight: 48,
    minWidth: 56,
    borderWidth: 1,
    borderColor: colors.ruleStrong,
    borderRadius: radius.input,
    backgroundColor: colors.sheet,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: gap.g3,
  },
  noteBox: {
    marginTop: gap.g2,
  },
  noteActionWrap: {
    gap: gap.g2,
  },
  noteLine: {
    marginTop: gap.g2,
  },
  disambigWrap: {
    gap: gap.g2,
  },
  disambigBtns: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: gap.g2,
  },
  inlineWrap: {
    marginTop: gap.g2,
    alignItems: 'flex-start',
  },
  inlineForm: {
    marginTop: gap.g2,
    padding: gap.g3,
    borderWidth: 1,
    borderColor: colors.rule,
    borderRadius: radius.base,
    backgroundColor: colors.paper,
    gap: gap.g2,
  },
  aiWrap: {
    marginTop: gap.g3,
    gap: gap.g2,
    alignItems: 'flex-start',
  },
  rowGap: {
    flexDirection: 'row',
    gap: gap.g2,
  },
  samplesWrap: {
    marginTop: gap.g3,
    borderTopWidth: 1,
    borderTopColor: colors.rule,
    paddingTop: gap.g2,
    alignItems: 'flex-start',
  },
  sampleList: {
    width: '100%',
    gap: gap.g2,
    marginTop: gap.g2,
  },
  sampleBtn: {
    padding: gap.g2,
    borderWidth: 1,
    borderColor: colors.rule,
    borderRadius: radius.base,
    backgroundColor: colors.paper,
    minHeight: 48,
  },
  missingPromptBanner: {
    marginBottom: gap.g2,
  },
  recipientsSection: {
    marginTop: gap.g4,
    paddingTop: gap.g3,
    borderTopWidth: 1,
    borderTopColor: colors.rule,
    gap: gap.g2,
  },
  recipHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: gap.g2,
  },
  recipCard: {
    padding: gap.g2,
    borderWidth: 1,
    borderColor: colors.rule,
    borderRadius: radius.base,
    backgroundColor: colors.paper,
    gap: gap.g2,
  },
  recipRowTop: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: gap.g2,
  },
  recipRowBottom: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: gap.g2,
  },
  recipFlex: {
    flex: 1,
  },
  recipAmountCol: {
    alignItems: 'flex-end',
  },
  recipAmtInput: {
    width: 110,
  },
  channelToggle: {
    minHeight: 48,
    minWidth: 64,
    borderWidth: 1,
    borderColor: colors.ruleStrong,
    borderRadius: radius.input,
    backgroundColor: colors.sheet,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: gap.g2,
  },
  recipTotal: {
    gap: gap.g1,
  },
  dayStrip: {
    marginTop: gap.g1,
  },
  emptyTap: {
    minHeight: 48,
    justifyContent: 'center',
  },
  muted: {
    color: colors.ink3,
  },
  dayColSlip: {
    flex: 1.2,
  },
  dayColFarmer: {
    flex: 1.2,
  },
  dayColPayable: {
    flex: 0.9,
    alignItems: 'flex-end',
  },
  dayColStatus: {
    flex: 0.9,
    alignItems: 'flex-end',
  },
  stampColor: {
    color: colors.stamp,
    textDecorationLine: 'underline',
  },
  statusRight: {
    textAlign: 'right',
    fontSize: 12,
  },
  stickyBar: {
    flexDirection: 'row',
    gap: gap.g2,
    backgroundColor: colors.sheet,
    borderTopWidth: 1,
    borderTopColor: colors.ruleStrong,
    paddingHorizontal: gap.g3,
    paddingVertical: gap.g2,
  },
  stickyBtn: {
    flex: 1,
  },
});
