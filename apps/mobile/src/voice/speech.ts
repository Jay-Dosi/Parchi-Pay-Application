import { useEffect, useRef } from 'react';
import { Linking, Platform } from 'react-native';
import { activateKeepAwakeAsync, deactivateKeepAwake } from 'expo-keep-awake';
import {
  ExpoSpeechRecognitionModule,
  useSpeechRecognitionEvent,
} from 'expo-speech-recognition';
import {
  refineMandiTranscript,
  selectBestAsrHypothesis,
  type ParseContext,
} from '@parchi/core';

const KEEP_AWAKE_TAG = 'parchi_mic_listening';
let lastNativeStopRequestedAt = 0;

export const MANDI_CONTEXTUAL_STRINGS = [
  'hamali',
  'tulai',
  'aadhat',
  'bardana',
  'chhanai',
  'utarai',
  'bharai',
  'silai',
  'ladai',
  'thappi',
  'dharmakanta',
  'karda',
  'nami',
  'munimi',
  'dharmada',
  'dalali',
  'kasar',
  'gaushala',
  'bhav',
  'nagad',
  'quintal',
  'kilo',
  'bori',
  'soyabean',
  'soya bean',
  'gehu',
  'chana',
  'makka',
  'lehsun',
  'pyaz',
  'masoor',
  'sarson',
  'tuar',
  'moong',
  'urad',
  'हमाली',
  'तुलाई',
  'आढ़त',
  'बारदाना',
  'छनाई',
  'उतराई',
  'भराई',
  'सिलाई',
  'लदाई',
  'थप्पी',
  'धर्मकांटा',
  'बोरा वजन',
  'करदा',
  'नमी',
  'नमूना',
  'मुनीमी',
  'धर्मादा',
  'दलाली',
  'कसर',
  'गौशाला',
  'भाव',
  'नकद',
  'क्विंटल',
  'किलो',
  'बोरी',
  'सोयाबीन',
  'सोया बीन',
];

export interface SpeechCapability {
  available: boolean;
  onDeviceSupported: boolean;
  localeInstalledOffline: boolean;
}

export async function checkSpeechCapability(locale: 'hi-IN' | 'en-IN'): Promise<SpeechCapability> {
  try {
    const available = ExpoSpeechRecognitionModule.isRecognitionAvailable();
    if (!available) {
      return { available: false, onDeviceSupported: false, localeInstalledOffline: false };
    }
    const onDeviceSupported = ExpoSpeechRecognitionModule.supportsOnDeviceRecognition();
    let localeInstalledOffline = false;
    if (onDeviceSupported) {
      try {
        const res = await ExpoSpeechRecognitionModule.getSupportedLocales({});
        const norm = locale.toLowerCase();
        localeInstalledOffline = res.installedLocales.some(
          (l) => l.toLowerCase() === norm || l.toLowerCase().startsWith(norm.split('-')[0]!),
        );
      } catch {
        localeInstalledOffline = false;
      }
    }
    return { available, onDeviceSupported, localeInstalledOffline };
  } catch {
    return { available: false, onDeviceSupported: false, localeInstalledOffline: false };
  }
}

export async function triggerOfflineHindiDownload(locale: 'hi-IN' | 'en-IN'): Promise<'started' | 'settings' | 'failed'> {
  try {
    const res = await ExpoSpeechRecognitionModule.androidTriggerOfflineModelDownload({ locale });
    if (res.status === 'download_success' || res.status === 'opened_dialog' || res.status === 'download_scheduled') {
      return 'started';
    }
  } catch {
    // Fallback to system settings
  }
  try {
    await Linking.openSettings();
    return 'settings';
  } catch {
    return 'failed';
  }
}

export async function openAppPermissionSettings(): Promise<void> {
  try {
    await Linking.openSettings();
  } catch {
    // ignore
  }
}

export async function ensureMicPermission(): Promise<{
  granted: boolean;
  canAskAgain: boolean;
}> {
  try {
    const current = await ExpoSpeechRecognitionModule.getPermissionsAsync();
    if (current.granted) {
      return { granted: true, canAskAgain: current.canAskAgain };
    }
    const requested = await ExpoSpeechRecognitionModule.requestPermissionsAsync();
    return { granted: requested.granted, canAskAgain: requested.canAskAgain };
  } catch {
    return { granted: false, canAskAgain: false };
  }
}

export interface UseNativeSpeechOptions {
  activeOwnerId: string;
  currentOwnerId: string | null;
  parseCtx?: ParseContext;
  onTranscript: (transcript: string, isFinal: boolean) => void;
  onEnd: () => void;
  onError: (code: string, message: string) => void;
  onLevelChange?: (normalized0to100: number) => void;
  onAudioEnded?: (uri: string) => void;
}

export const SILENCE_AUTO_STOP_MS = 5_000;
const IDLE_STOP_MS = SILENCE_AUTO_STOP_MS;
const VOICE_ACTIVITY_THRESHOLD = 35;

/**
 * Shared hook wrapping ExpoSpeechRecognitionModule events with:
 * - N-best mandi hypothesis reranking + ASR domain refinement
 * - 5s continuous silence watchdog (auto-stops only after 5 full seconds of silence)
 * - Screen keep-awake while listening
 */
export function useNativeSpeechEvents(opts: UseNativeSpeechOptions) {
  const idleTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const nativeActiveRef = useRef(false);
  const hasSpeechInSessionRef = useRef(false);
  const speechActiveRef = useRef(false);
  const speechEndedRef = useRef(false);
  const lastResultRef = useRef('');
  const finalBufferRef = useRef('');
  const optsRef = useRef(opts);
  optsRef.current = opts;

  const isOwner = () => optsRef.current.currentOwnerId === optsRef.current.activeOwnerId;

  const clearIdleTimer = () => {
    if (idleTimerRef.current) {
      clearTimeout(idleTimerRef.current);
      idleTimerRef.current = null;
    }
  };

  const resetIdleTimer = () => {
    clearIdleTimer();
    idleTimerRef.current = setTimeout(() => {
      if (!nativeActiveRef.current) return;
      nativeActiveRef.current = false;
      speechActiveRef.current = false;
      speechEndedRef.current = true;
      lastNativeStopRequestedAt = Date.now();
      try {
        ExpoSpeechRecognitionModule.stop();
      } catch {
        // already stopped
      }
    }, IDLE_STOP_MS);
  };

  useSpeechRecognitionEvent('start', () => {
    if (!isOwner()) return;
    console.log('[VoiceRecognition] Native recognizer started');
    lastNativeStopRequestedAt = 0;
    hasSpeechInSessionRef.current = false;
    speechActiveRef.current = false;
    speechEndedRef.current = false;
    lastResultRef.current = '';
    nativeActiveRef.current = true;
    finalBufferRef.current = '';
    resetIdleTimer();
    void activateKeepAwakeAsync(KEEP_AWAKE_TAG).catch(() => {});
  });

  useSpeechRecognitionEvent('speechstart', () => {
    if (!isOwner()) return;
    hasSpeechInSessionRef.current = true;
    speechActiveRef.current = true;
    speechEndedRef.current = false;
    lastResultRef.current = '';
    resetIdleTimer();
  });

  useSpeechRecognitionEvent('speechend', () => {
    if (!isOwner()) return;
    speechActiveRef.current = false;
    speechEndedRef.current = true;
    resetIdleTimer();
  });

  useSpeechRecognitionEvent('result', (event) => {
    if (!isOwner()) return;
    const alternatives = event.results.map((r) => r.transcript).filter(Boolean);
    const primaryRaw = alternatives[0] ?? '';
    const transcript = primaryRaw.trim();
    if (transcript.length > 0) {
      hasSpeechInSessionRef.current = true;
      const transcriptChanged = transcript !== lastResultRef.current;
      lastResultRef.current = transcript;
      if (event.isFinal) {
        speechActiveRef.current = false;
        speechEndedRef.current = true;
        resetIdleTimer();
      } else if (transcriptChanged && !speechEndedRef.current) {
        speechActiveRef.current = true;
        resetIdleTimer();
      }
    }

    if (event.isFinal) {
      const chosen = optsRef.current.parseCtx
        ? selectBestAsrHypothesis(alternatives, optsRef.current.parseCtx).transcript
        : refineMandiTranscript(primaryRaw);
      finalBufferRef.current = `${finalBufferRef.current} ${chosen}`.trim();
      optsRef.current.onTranscript(finalBufferRef.current, true);
    } else {
      const partial = refineMandiTranscript(primaryRaw);
      const combined = `${finalBufferRef.current} ${partial}`.trim();
      optsRef.current.onTranscript(combined, false);
    }
  });

  useSpeechRecognitionEvent('volumechange', (event) => {
    if (!isOwner()) return;
    // volumechange.value ranges -2..10
    const clamped = Math.max(0, Math.min(10, event.value + 2));
    const normalized = Math.round((clamped / 10) * 100);
    if (normalized >= VOICE_ACTIVITY_THRESHOLD) {
      if (speechActiveRef.current) resetIdleTimer();
    } else if (speechActiveRef.current) {
      speechActiveRef.current = false;
      speechEndedRef.current = true;
      resetIdleTimer();
    }
    optsRef.current.onLevelChange?.(normalized);
  });

  useSpeechRecognitionEvent('audioend', (event) => {
    if (!isOwner()) return;
    if (event.uri && optsRef.current.onAudioEnded) {
      optsRef.current.onAudioEnded(event.uri);
    }
  });

  useSpeechRecognitionEvent('error', (event) => {
    if (!isOwner()) return;
    const stoppedRecently =
      lastNativeStopRequestedAt > 0 && Date.now() - lastNativeStopRequestedAt < 2500;
    const isHarmlessTeardownClientError =
      event.error === 'client' && (stoppedRecently || hasSpeechInSessionRef.current);
    console.warn('[VoiceRecognition] Native recognizer error', {
      code: event.error,
      message: event.message,
      suppressedTeardown: isHarmlessTeardownClientError,
    });
    nativeActiveRef.current = false;
    speechActiveRef.current = false;
    speechEndedRef.current = true;
    clearIdleTimer();
    deactivateKeepAwake(KEEP_AWAKE_TAG);
    if (isHarmlessTeardownClientError) {
      lastNativeStopRequestedAt = 0;
      optsRef.current.onEnd();
      return;
    }
    optsRef.current.onError(event.error, event.message);
  });

  useSpeechRecognitionEvent('end', () => {
    if (!isOwner()) return;
    lastNativeStopRequestedAt = 0;
    nativeActiveRef.current = false;
    speechActiveRef.current = false;
    speechEndedRef.current = true;
    clearIdleTimer();
    deactivateKeepAwake(KEEP_AWAKE_TAG);
    optsRef.current.onEnd();
  });

  useEffect(() => {
    return () => {
      clearIdleTimer();
      deactivateKeepAwake(KEEP_AWAKE_TAG);
    };
  }, []);
}

export function startNativeRecognition(opts: {
  lang: 'hi-IN' | 'en-IN';
  requiresOnDevice: boolean;
  contextualStrings?: string[];
  continuous?: boolean;
  includeContextualStrings?: boolean;
}): void {
  const isAndroid13Plus = Platform.OS === 'android' && Number(Platform.Version) >= 33;
  const supportsContinuous = opts.continuous ?? (Platform.OS !== 'android' || isAndroid13Plus);
  const useContextual = opts.includeContextualStrings ?? true;
  console.log('[VoiceRecognition] Starting native recognition', {
    engine: opts.requiresOnDevice ? 'android-offline-pack' : 'android-default',
    lang: opts.lang,
    requiresOnDevice: opts.requiresOnDevice,
    continuous: supportsContinuous,
    contextualBiasing: useContextual,
  });
  lastNativeStopRequestedAt = 0;
  ExpoSpeechRecognitionModule.start({
    lang: opts.lang,
    interimResults: true,
    continuous: supportsContinuous,
    maxAlternatives: 5,
    requiresOnDeviceRecognition: opts.requiresOnDevice,
    addsPunctuation: false,
    ...(useContextual
      ? { contextualStrings: opts.contextualStrings ?? MANDI_CONTEXTUAL_STRINGS }
      : {}),
    volumeChangeEventOptions: {
      enabled: true,
      intervalMillis: 120,
    },
  });
}

export function stopNativeRecognition(): void {
  lastNativeStopRequestedAt = Date.now();
  try {
    ExpoSpeechRecognitionModule.stop();
  } catch {
    // ignore
  }
}
