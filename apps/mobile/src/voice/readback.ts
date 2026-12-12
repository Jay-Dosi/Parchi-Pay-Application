import { buildSunaoSpeech } from '@parchi/core';
import * as Speech from 'expo-speech';

let cachedBestVoiceByLang: Partial<Record<'hi-IN' | 'en-IN', string | null>> = {};
let activePlaybackToken = 0;
let runtimeHindiBlocked = false;
let lastVoicesSignature = '';

export function resetReadbackVoiceCache(): void {
  cachedBestVoiceByLang = {};
  runtimeHindiBlocked = false;
  lastVoicesSignature = '';
}

function syncEngineVoiceCache(voices: Speech.Voice[]): void {
  if (voices.length === 0) return;
  const sig = `${voices.length}:${voices.slice(0, 6).map((v) => v.identifier).join('|')}`;
  if (sig !== lastVoicesSignature) {
    lastVoicesSignature = sig;
    cachedBestVoiceByLang = {};
    runtimeHindiBlocked = false;
  }
}

function toExpoAndroidLanguage(lang: 'hi-IN' | 'en-IN'): 'hi' | 'en' {
  return lang === 'hi-IN' ? 'hi' : 'en';
}

function isHindiVoice(v: Speech.Voice): boolean {
  const langNorm = (v.language ?? '').replace('_', '-').toLowerCase();
  const id = `${v.identifier ?? ''} ${v.name ?? ''}`.toLowerCase();
  // Reject un-downloaded Samsung stubs (-null) and offline-failing -network stubs
  if (id.includes('-null') || id.includes('network')) {
    return false;
  }
  return (
    langNorm === 'hi' ||
    langNorm.startsWith('hi-') ||
    langNorm.startsWith('hin') ||
    id.includes('hi-in') ||
    id.includes('hin-ind')
  );
}

function countDevanagariChars(text: string): number {
  const matches = text.match(/[\u0900-\u097F]/g);
  return matches ? matches.length : 0;
}

function scoreVoice(v: Speech.Voice, targetPrefix: 'hi' | 'en', targetExact: string): number {
  const langNorm = (v.language ?? '').replace('_', '-').toLowerCase();
  const isIndAlt = targetPrefix === 'hi' && langNorm.startsWith('hin');
  if (
    langNorm !== targetExact.toLowerCase() &&
    !langNorm.startsWith(`${targetPrefix}-`) &&
    langNorm !== targetPrefix &&
    !isIndAlt
  ) {
    return -1;
  }
  const id = `${v.identifier ?? ''} ${v.name ?? ''}`.toLowerCase();
  if (id.includes('network') || id.includes('-null')) {
    return -1;
  }

  let score = langNorm === targetExact.toLowerCase() ? 80 : 25;
  if (targetPrefix === 'en' && (langNorm === 'en-in' || id.includes('en-in') || id.includes('eng-ind'))) {
    score += 70;
  }
  if (v.quality && v.quality === Speech.VoiceQuality?.Enhanced) score += 40;
  if (id.includes('-local') || id.includes('-default')) score += 35;
  if (id.includes('neural') || id.includes('natural')) score += 25;
  if (id.includes('hi-in-x-') || id.includes('en-in-x-')) score += 20;
  // Prefer Google's natural Hindi neural speakers (hie/hid male, hia female) over generic multi/cfn
  if (id.includes('hie')) score += 30;
  else if (id.includes('hid')) score += 26;
  else if (id.includes('hia')) score += 22;
  else if (id.includes('cfn')) score += 8;
  return score;
}

async function resolveBestLocalVoice(lang: 'hi-IN' | 'en-IN'): Promise<string | undefined> {
  try {
    const voices = await Speech.getAvailableVoicesAsync();
    syncEngineVoiceCache(voices);
    if (lang in cachedBestVoiceByLang) {
      return cachedBestVoiceByLang[lang] ?? undefined;
    }
    const targetPrefix = lang.startsWith('hi') ? 'hi' : 'en';
    let best: { identifier: string; score: number } | null = null;
    for (const v of voices) {
      const s = scoreVoice(v, targetPrefix, lang);
      if (s > 0 && (!best || s > best.score)) {
        best = { identifier: v.identifier, score: s };
      }
    }
    if (voices.length > 0) {
      cachedBestVoiceByLang[lang] = best?.identifier ?? null;
    }
    return best?.identifier;
  } catch {
    return undefined;
  }
}

export async function hasNativeHindiTtsVoice(): Promise<boolean> {
  try {
    const voices = await Speech.getAvailableVoicesAsync();
    syncEngineVoiceCache(voices);
    if (runtimeHindiBlocked) return false;
    if (!voices || voices.length === 0) {
      return true;
    }
    return voices.some(isHindiVoice);
  } catch {
    return !runtimeHindiBlocked;
  }
}

export async function isHindiReadbackSupported(): Promise<boolean> {
  try {
    const voices = await Speech.getAvailableVoicesAsync();
    if (!voices || voices.length === 0) {
      return true;
    }
    return voices.some(
      (v) => isHindiVoice(v) || v.language.toLowerCase().startsWith('en'),
    );
  } catch {
    return false;
  }
}

function splitIntoSpeechClauses(input: string | string[]): string[] {
  if (Array.isArray(input)) {
    return input.map((s) => s.trim()).filter(Boolean);
  }
  return input
    .split(/(?<=[।.?!])\s+/)
    .map((s) => s.trim())
    .filter(Boolean);
}

async function speakQueuedSegments(
  segments: string[],
  lang: 'hi-IN' | 'en-IN',
  callbacks?: { onDone?: () => void; onStopped?: () => void },
  forceOmitVoice = false,
  hinglishFallback?: string[],
): Promise<void> {
  const token = ++activePlaybackToken;
  try {
    await Speech.stop();
  } catch {
    // ignore stop failures on mocked/silent engines
  }
  if (token !== activePlaybackToken) return;

  if (segments.length === 0) {
    callbacks?.onDone?.();
    return;
  }

  const voice = forceOmitVoice ? undefined : await resolveBestLocalVoice(lang);
  if (token !== activePlaybackToken) return;

  const androidLang = toExpoAndroidLanguage(lang);
  const rate = lang === 'hi-IN' ? 0.96 : 0.96;
  const pitch = 1.0;

  if (typeof __DEV__ !== 'undefined' && __DEV__) {
    console.log('[ReadBack] Speaking', {
      lang,
      androidLang,
      voice: voice ?? 'system-default',
      clauses: segments.length,
    });
  }

  let settled = false;
  let retriedWithoutVoice = false;

  const finishOnce = (kind: 'done' | 'stopped') => {
    if (settled || token !== activePlaybackToken) return;
    settled = true;
    if (kind === 'done') callbacks?.onDone?.();
    else callbacks?.onStopped?.();
  };

  segments.forEach((phrase, index) => {
    const isLast = index === segments.length - 1;
    const devaCount = countDevanagariChars(phrase);
    let startedAt = Date.now();

    Speech.speak(phrase, {
      language: androidLang,
      ...(voice ? { voice } : {}),
      rate,
      pitch,
      onStart: () => {
        startedAt = Date.now();
      },
      onDone: () => {
        if (token !== activePlaybackToken || settled) return;
        // Runtime self-heal: if an Android TTS engine silently skipped Devanagari ([0b/0.00s] in <20ms/char),
        // cancel the Hindi queue and replay phonetic Hinglish via en-IN immediately.
        const elapsedMs = Date.now() - startedAt;
        if (
          lang === 'hi-IN' &&
          hinglishFallback &&
          hinglishFallback.length > 0 &&
          devaCount >= 8 &&
          elapsedMs < Math.max(150, devaCount * 20)
        ) {
          runtimeHindiBlocked = true;
          settled = true;
          void speakQueuedSegments(hinglishFallback, 'en-IN', callbacks, false, undefined);
          return;
        }
        if (isLast) finishOnce('done');
      },
      onStopped: () => {
        finishOnce('stopped');
      },
      onError: () => {
        if (token !== activePlaybackToken || settled) return;
        if (lang === 'hi-IN' && hinglishFallback && hinglishFallback.length > 0) {
          runtimeHindiBlocked = true;
          settled = true;
          void speakQueuedSegments(hinglishFallback, 'en-IN', callbacks, false, undefined);
          return;
        }
        if (voice && !forceOmitVoice && !retriedWithoutVoice) {
          retriedWithoutVoice = true;
          settled = true;
          cachedBestVoiceByLang[lang] = null;
          void speakQueuedSegments(segments, lang, callbacks, true, hinglishFallback);
          return;
        }
        if (isLast) finishOnce('done');
      },
    });
  });
}

async function resolveEffectivePlayback(
  lang: 'hi-IN' | 'en-IN',
  hiOrSingle: string | string[],
  hinglishFallback?: string | string[],
): Promise<{
  effectiveLang: 'hi-IN' | 'en-IN';
  segments: string[];
  runtimeFallback?: string[];
}> {
  if (lang === 'en-IN' || !hinglishFallback) {
    return { effectiveLang: lang, segments: splitIntoSpeechClauses(hiOrSingle) };
  }
  const hinglishClauses = splitIntoSpeechClauses(hinglishFallback);
  const hasHi = await hasNativeHindiTtsVoice();
  if (hasHi) {
    return {
      effectiveLang: 'hi-IN',
      segments: splitIntoSpeechClauses(hiOrSingle),
      runtimeFallback: hinglishClauses,
    };
  }
  return { effectiveLang: 'en-IN', segments: hinglishClauses };
}

export function speakCheckFigures(
  grams: number,
  bhavPaise: number,
  payablePaise: number,
  lang: 'hi-IN' | 'en-IN' = 'hi-IN',
): void {
  const primary = buildSunaoSpeech(grams, bhavPaise, payablePaise, lang === 'en-IN' ? 'en' : 'hi');
  const hinglish =
    lang === 'hi-IN' ? buildSunaoSpeech(grams, bhavPaise, payablePaise, 'hinglish') : undefined;
  void resolveEffectivePlayback(lang, primary, hinglish).then(
    ({ effectiveLang, segments, runtimeFallback }) =>
      speakQueuedSegments(segments, effectiveLang, undefined, false, runtimeFallback),
  );
}

export function speakPrompt(
  sentence: string,
  lang: 'hi-IN' | 'en-IN',
  englishFallback?: string,
): void {
  void resolveEffectivePlayback(lang, sentence, englishFallback).then(
    ({ effectiveLang, segments, runtimeFallback }) =>
      speakQueuedSegments(segments, effectiveLang, undefined, false, runtimeFallback),
  );
}

export function speakFullReadBack(
  sentenceOrSegments: string | string[],
  lang: 'hi-IN' | 'en-IN',
  callbacks?: { onDone?: () => void; onStopped?: () => void },
  hinglishFallback?: string | string[],
): void {
  void resolveEffectivePlayback(lang, sentenceOrSegments, hinglishFallback).then(
    ({ effectiveLang, segments, runtimeFallback }) =>
      speakQueuedSegments(segments, effectiveLang, callbacks, false, runtimeFallback),
  );
}

export function stopReadback(): void {
  activePlaybackToken += 1;
  void Speech.stop();
}
