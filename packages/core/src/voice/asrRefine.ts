import { DEFAULT_COMMODITIES } from '../ratecard.js';
import type { CommodityDef, Farmer, ParseContext, RateCard } from '../types.js';
import { parseDeal } from './parseDeal.js';

const UNIT_CORRECTIONS: Array<[RegExp, string]> = [
  [/(^|[\s,;।])(?:कुंतल|कुंटल|कुवंटल|कुइंटल|कविंटल|कवंटल|क्वंटल|किंटल|कंटल)(?=[\s,;।]|$)/gu, '$1क्विंटल'],
  [/\b(?:quental|quintol|kwental)\b/gi, 'quintal'],
  [/(^|[\s,;।])(?:रुपय|रुपए|रुपई)(?=[\s,;।]|$)/gu, '$1रुपये'],
  [/(^|[\s,;।])हम्माली(?=[\s,;।]|$)/gu, '$1हमाली'],
  [/(^|[\s,;।])पाच(?=[\s,;।]|$)/gu, '$1पाँच'],
  [/(^|[\s,;।])(?:पर्सेंट|परसेंट|परसंट|परसैन्ट|फ़ीसदी)(?=[\s,;।]|$)/gu, '$1प्रतिशत'],
  [/(^|[\s,;।])देपाल\s+पुरवाले(?=[\s,;।]|$)/gu, '$1देपालपुर वाले'],
  [/(^|[\s,;।])देपाल\s+पुर(?=[\s,;।]|$)/gu, '$1देपालपुर'],
  [/(^|[\s,;।])([\u0900-\u097F]*पुर)वाले(?=[\s,;।]|$)/gu, '$1$2 वाले'],
  [/(^|[\s,;।])(?:सोया\s+बिन|सोयाबिन|स्वायबीन)(?=[\s,;।]|$)/gu, '$1सोयाबीन'],
  [/\b(?:swabean|soyabin)\b/gi, 'soyabean'],
  [/(^|[\s,;।])(?:गेंहू|गेंहूं|गेहू|गेहु)(?=[\s,;।]|$)/gu, '$1गेहूं'],
  [/(^|[\s,;।])लहसून(?=[\s,;।]|$)/gu, '$1लहसुन'],
  [/(^|[\s,;।])बरदाना(?=[\s,;।]|$)/gu, '$1बारदाना'],
  [/(^|[\s,;।])नक़द(?=[\s,;।]|$)/gu, '$1नकद'],
  [/(^|[\s,;।])(?:धरम\s*कांटा|धरमकांटा|धर्म\s+कांटा)(?=[\s,;।]|$)/gu, '$1धर्मकांटा'],
  [/(^|[\s,;।])गोशाला(?=[\s,;।]|$)/gu, '$1गौशाला'],
  [/(^|[\s,;।])छनाइ(?=[\s,;।]|$)/gu, '$1छनाई'],
  [/(^|[\s,;।])उतराइ(?=[\s,;।]|$)/gu, '$1उतराई'],
  [/(^|[\s,;।])भराइ(?=[\s,;।]|$)/gu, '$1भराई'],
  [/(^|[\s,;।])सिलाइ(?=[\s,;।]|$)/gu, '$1सिलाई'],
  [/(^|[\s,;।])बरोकरेज(?=[\s,;।]|$)/gu, '$1ब्रोकरेज'],
  [
    /(^|[\s,;।])(एक|दो|तीन|चार|पाँच|पांच|पाच|छह|छः|छे|सात|आठ|नौ|सवा|साढ़े|साढे|डेढ़|ढाई)\s+सो(?=[\s,;।]|$)/gu,
    '$1$2 सौ',
  ],
];

const CONTEXTUAL_HEAD_CORRECTIONS: Array<[RegExp, string]> = [
  // "हमारी 8 रुपये" / "हमारी 8" / "बिना हमारी" -> "हमाली ..."
  [
    /(^|[\s,;।])हमारी(?=\s+(?:\d+|[०-९]+|रुपये|रुपया|क्विंटल|किलो|नहीं|मत|हटा))/gu,
    '$1हमाली',
  ],
  [/((?:बिना|के\s+बिना)\s+)हमारी(?=[\s,;।]|$)/gu, '$1हमाली'],
  // "दुलाई 2" / "तुलाय 2" -> "तुलाई 2"
  [
    /(^|[\s,;।])(?:दुलाई|तुलाय)(?=\s+(?:\d+|[०-९]+|रुपये|रुपया|क्विंटल|नहीं|मत|हटा))/gu,
    '$1तुलाई',
  ],
  [/((?:बिना|के\s+बिना)\s+)(?:दुलाई|तुलाय)(?=[\s,;।]|$)/gu, '$1तुलाई'],
  // "आदत 1 प्रतिशत" / "अदालत 1" / "आढ़त" -> "आढ़त"
  [
    /(^|[\s,;।])(?:आदत|अदालत|आढ़त)(?=\s+(?:\d+|[०-९]+|एक|डेढ़|दो|प्रतिशत|%|नहीं|मत|हटा))/gu,
    '$1आढ़त',
  ],
  [/((?:बिना|के\s+बिना)\s+)(?:आदत|अदालत|आढ़त)(?=[\s,;।]|$)/gu, '$1आढ़त'],
  // "भाओ 4650" / "बाव 4650" -> "भाव 4650"
  [/(^|[\s,;।])(?:भाओ|बाव)(?=\s+(?:\d+|[०-९]+))/gu, '$1भाव'],
];

/**
 * Normalise common Hindi/Hinglish speech-recognition slips into clean mandi terms
 * without touching unrelated words or uncertain personal names.
 */
export function refineMandiTranscript(raw: string): string {
  let out = raw.normalize('NFC').replace(/\s+/g, ' ').trim();
  if (!out) return '';
  const _rawForLog = out;

  // ASR frequently outputs Hindi fraction words as clock notation.
  // "साढ़े 4 क्विंटल" → "4:30 क्विंटल", "सवा 4" → "4:15", "पौने 5" → "4:45"
  // Also handles spaced colons ("4 : 15") and full-width/ratio colons (U+FF1A, U+2236).
  // Normalise all colon-like characters to ASCII colon first.
  out = out.replace(/[：∶﹕︓]/g, ':');
  // Collapse spaced clock notation: "4 : 15" → "4:15"
  out = out.replace(/\b(\d+)\s+:\s+(15|30|45)\b/g, '$1:$2');
  // Fix special standalone cases first (1:30=डेढ़, 2:30=ढाई), then general patterns.
  out = out.replace(/\b1:30\b/g, 'डेढ़');
  out = out.replace(/\b2:30\b/g, 'ढाई');
  out = out.replace(/\b(\d+):30\b/g, 'साढ़े $1');
  out = out.replace(/\b(\d+):15\b/g, 'सवा $1');
  // 4:45 → पौने 5  (45 minutes before the next whole hour)
  out = out.replace(/\b(\d+):45\b/g, (_, n) => `पौने ${parseInt(n, 10) + 1}`);

  for (const [pattern, replacement] of UNIT_CORRECTIONS) {
    out = out.replace(pattern, replacement);
  }
  for (const [pattern, replacement] of CONTEXTUAL_HEAD_CORRECTIONS) {
    out = out.replace(pattern, replacement);
  }

  out = out.replace(/\s+/g, ' ').trim();
  if (out !== _rawForLog) {
    console.debug('[ASR] refined', { raw: _rawForLog, out });
  }
  return out;
}

export function scoreMandiTranscript(transcript: string, ctx: ParseContext): number {
  const refined = refineMandiTranscript(transcript);
  if (!refined) return -Infinity;
  const parsed = parseDeal(refined, { ...ctx, fromMic: true });
  let score = 0;

  if (parsed.farmer?.matchedFarmerId) score += 45;
  else if (parsed.farmer && parsed.farmer.candidates.length > 0) score += 25;
  else if (parsed.farmer?.value) score += 10;

  if (parsed.commodity) score += 30;
  if (parsed.weightGrams) score += 25;
  if (parsed.bhavPaisePerQuintal) score += 25;
  if (parsed.cashAdvancesPaise.length > 0) score += 10;
  score += Object.keys(parsed.deductions).length * 8;
  score -= parsed.unparsedTokens.length * 3;
  return score;
}

/**
 * Given N-best transcripts returned by Android SpeechRecognizer (maxAlternatives),
 * refine each hypothesis and select the one that parses the most valid mandi structure.
 * On ties, index 0 (the recognizer's primary acoustic candidate) is preserved.
 */
export function selectBestAsrHypothesis(
  alternatives: string[],
  ctx: ParseContext,
): { transcript: string; index: number } {
  const cleaned = alternatives.map((a) => refineMandiTranscript(a)).filter(Boolean);
  if (cleaned.length === 0) return { transcript: '', index: -1 };
  if (cleaned.length === 1) return { transcript: cleaned[0]!, index: 0 };

  let bestIdx = 0;
  let bestScore = scoreMandiTranscript(cleaned[0]!, ctx);
  for (let i = 1; i < cleaned.length; i++) {
    const candidateScore = scoreMandiTranscript(cleaned[i]!, ctx);
    if (candidateScore > bestScore) {
      bestScore = candidateScore;
      bestIdx = i;
    }
  }
  return { transcript: cleaned[bestIdx]!, index: bestIdx };
}

/**
 * Build an initial context prompt (~150-200 tokens) to bias offline Whisper decoding
 * toward the trader's registered farmers, villages, commodities, and mandi units.
 */
export function buildWhisperPrompt(
  farmers: Farmer[],
  commodities: CommodityDef[] = DEFAULT_COMMODITIES,
  rateCard?: RateCard,
): string {
  const farmerTerms = farmers
    .slice(0, 12)
    .flatMap((f) => [f.nameHi, f.village].filter(Boolean));
  const commodityTerms = commodities.slice(0, 12).map((c) => c.labelHi);
  const headTerms = rateCard
    ? [
        ...rateCard.heads.filter((h) => h.enabled).map((h) => h.labelHi.split('/')[0]!.trim()),
        ...rateCard.heads
          .filter((h) => !h.enabled)
          .slice(0, 12)
          .map((h) => h.labelHi.split('/')[0]!.trim()),
      ]
    : ['हमाली', 'तुलाई', 'आढ़त', 'बारदाना', 'धर्मकांटा', 'छनाई', 'उतराई', 'करदा', 'नमी कटौती', 'मुनीमी', 'दलाली'];
  const coreVocabulary = [
    'क्विंटल',
    'किलो',
    'बोरी',
    'कट्टा',
    'भाव',
    'नकद',
    'दिया',
    'रुपये',
    'प्रतिशत',
    'एक',
    'दो',
    'तीन',
    'चार',
    'पांच',
    'दस',
    'बीस',
    'तीस',
    'चालीस',
    'पचास',
    'सौ',
    'हजार',
    'साढ़े',
    'पौने',
    'सवा',
    'डेढ़',
    'ढाई',
    'सोयाबीन',
    'गेहूं',
    'चना',
    'मंडी',
  ];

  const unique = Array.from(
    new Set([...farmerTerms, ...commodityTerms, ...headTerms, ...coreVocabulary].filter(Boolean)),
  );
  return `${unique.join(', ')}।`;
}
