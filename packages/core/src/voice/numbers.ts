import type { Confidence } from '../types.js';
import {
  buildDevaLooseMap,
  lookupDevanagariWithFallback,
  lookupLatinExact,
  lookupLatinWithFuzzy,
  normaliseLatinSpelling,
  type FuzzyLookupEntry,
} from './fuzzy.js';
import type { RawToken } from './normalise.js';
import {
  CONFUSABLE_WORDS,
  ENGLISH_TENS_WORDS,
  ENGLISH_UNIT_WORDS,
  FRACTION_WORDS,
  MULTIPLIER_WORDS,
  NUMBER_WORDS_0_99,
  type FractionWordEntry,
} from './numberWords.js';

const LATIN_NUM_ENTRIES: FuzzyLookupEntry<number>[] = [];
const DEVA_NUM_MAP = new Map<string, number>();

for (const item of NUMBER_WORDS_0_99) {
  for (const w of item.latin) {
    LATIN_NUM_ENTRIES.push({
      rawKey: w,
      normKey: normaliseLatinSpelling(w),
      value: item.value,
    });
  }
  for (const d of item.devanagari) {
    DEVA_NUM_MAP.set(d.normalize('NFC'), item.value);
  }
}

const LATIN_MULT_ENTRIES: FuzzyLookupEntry<number>[] = [];
const DEVA_MULT_MAP = new Map<string, number>();

for (const m of MULTIPLIER_WORDS) {
  for (const w of m.latin) {
    LATIN_MULT_ENTRIES.push({
      rawKey: w,
      normKey: normaliseLatinSpelling(w),
      value: m.value,
    });
  }
  for (const d of m.devanagari) {
    DEVA_MULT_MAP.set(d.normalize('NFC'), m.value);
  }
}

const LATIN_FRAC_ENTRIES: FuzzyLookupEntry<FractionWordEntry>[] = [];
const DEVA_FRAC_MAP = new Map<string, FractionWordEntry>();

for (const f of FRACTION_WORDS) {
  for (const w of f.latin) {
    LATIN_FRAC_ENTRIES.push({
      rawKey: w,
      normKey: normaliseLatinSpelling(w),
      value: f,
    });
  }
  for (const d of f.devanagari) {
    DEVA_FRAC_MAP.set(d.normalize('NFC'), f);
  }
}

const DEVA_LOOSE_NUM_MAP = buildDevaLooseMap(DEVA_NUM_MAP.entries(), (v) => String(v));
const DEVA_LOOSE_MULT_MAP = buildDevaLooseMap(DEVA_MULT_MAP.entries(), (v) => String(v));
const DEVA_LOOSE_FRAC_MAP = buildDevaLooseMap(DEVA_FRAC_MAP.entries(), (f) => `${f.kind}:${f.delta}`);

type NumberAtom =
  | { kind: 'num'; value: number; confidence: Confidence; confusable?: string }
  | { kind: 'mult'; value: number; confidence: Confidence; confusable?: string }
  | { kind: 'frac'; entry: FractionWordEntry; confidence: Confidence };

const DEVA_NUMBER_FUZZY_BLOCKLIST = new Set(['में', 'मे', 'सो']);
const NUMBER_CONTEXT_AFTER = new Set([
  'quintal',
  'kwintal',
  'kilo',
  'kg',
  'rupaye',
  'rupya',
  'rupees',
  'nagad',
  'cash',
  'सौ',
  'हज़ार',
  'हजार',
  'लाख',
  'करोड़',
  'क्विंटल',
  'क्वीन्टल',
  'क्वंटल',
  'कुंटल',
  'किलो',
  'किलोग्राम',
  'किग्रा',
  'रुपये',
  'रुपया',
  'रुपए',
  'रुपय',
  'रुपई',
  'नगद',
  'नकद',
  'प्रतिशत',
  '%',
]);
const NUMBER_CONTEXT_BEFORE = new Set([
  'bhav',
  'rate',
  'hamali',
  'tulai',
  'aadhat',
  'cash',
  'नकद',
  'नगद',
  'भाव',
  'भाओ',
  'रेट',
  'दर',
  'हमाली',
  'हम्माली',
  'तुलाई',
  'तोलाई',
  'आढ़त',
  'आढत',
]);

function hasFuzzyNumberContext(tokens: RawToken[], idx: number): boolean {
  const word = tokens[idx]!.norm;
  if (DEVA_NUMBER_FUZZY_BLOCKLIST.has(word)) return false;
  return (
    NUMBER_CONTEXT_AFTER.has(tokens[idx + 1]?.norm ?? '') ||
    NUMBER_CONTEXT_BEFORE.has(tokens[idx - 1]?.norm ?? '')
  );
}

function classifyNumberToken(
  tok: RawToken,
  exactOnly = false,
  allowFuzzy = false,
): NumberAtom | null {
  if (tok.isNumeric && tok.numericValue !== undefined) {
    return { kind: 'num', value: tok.numericValue, confidence: 'exact' };
  }

  const w = tok.norm;
  if (/^[a-z]+$/.test(w)) {
    const confusable = CONFUSABLE_WORDS.has(w) ? w : undefined;

    // Pass 1: exact/normalised match across all number tables before fuzzy DL=1
    const fracExact = lookupLatinExact(w, LATIN_FRAC_ENTRIES, (e) => e.latin[0]!);
    if (fracExact) {
      return { kind: 'frac', entry: fracExact.value, confidence: fracExact.confidence };
    }
    const multExact = lookupLatinExact(w, LATIN_MULT_ENTRIES, (v) => String(v));
    if (multExact) {
      return { kind: 'mult', value: multExact.value, confidence: multExact.confidence, confusable };
    }
    const numExact = lookupLatinExact(w, LATIN_NUM_ENTRIES, (v) => String(v));
    if (numExact) {
      return { kind: 'num', value: numExact.value, confidence: numExact.confidence, confusable };
    }

    if (exactOnly) return null;

    // Pass 2: fuzzy DL=1 fallback
    const frac = lookupLatinWithFuzzy(w, LATIN_FRAC_ENTRIES, (e) => e.latin[0]!);
    if (frac) {
      return { kind: 'frac', entry: frac.value, confidence: frac.confidence };
    }
    const mult = lookupLatinWithFuzzy(w, LATIN_MULT_ENTRIES, (v) => String(v));
    if (mult) {
      return { kind: 'mult', value: mult.value, confidence: mult.confidence, confusable };
    }
    const num = lookupLatinWithFuzzy(w, LATIN_NUM_ENTRIES, (v) => String(v));
    if (num) {
      return { kind: 'num', value: num.value, confidence: num.confidence, confusable };
    }
    return null;
  }

  const devaFrac = lookupDevanagariWithFallback(
    w,
    DEVA_FRAC_MAP,
    exactOnly ? undefined : DEVA_LOOSE_FRAC_MAP,
  );
  if (devaFrac) return { kind: 'frac', entry: devaFrac.value, confidence: devaFrac.confidence };

  const devaMult = lookupDevanagariWithFallback(
    w,
    DEVA_MULT_MAP,
    exactOnly ? undefined : DEVA_LOOSE_MULT_MAP,
  );
  if (devaMult) return { kind: 'mult', value: devaMult.value, confidence: devaMult.confidence };

  const devaNum = lookupDevanagariWithFallback(
    w,
    DEVA_NUM_MAP,
    exactOnly ? undefined : DEVA_LOOSE_NUM_MAP,
  );
  if (devaNum) return { kind: 'num', value: devaNum.value, confidence: devaNum.confidence };

  if (!exactOnly && allowFuzzy && !DEVA_NUMBER_FUZZY_BLOCKLIST.has(w)) {
    const fuzzyMatches: NumberAtom[] = [];
    const fuzzyFrac = lookupDevanagariWithFallback(
      w,
      DEVA_FRAC_MAP,
      DEVA_LOOSE_FRAC_MAP,
      (entry) => `${entry.kind}:${entry.delta}`,
      true,
      3,
    );
    if (fuzzyFrac?.confidence === 'fuzzy') {
      fuzzyMatches.push({ kind: 'frac', entry: fuzzyFrac.value, confidence: 'fuzzy' });
    }

    const fuzzyMult = lookupDevanagariWithFallback(
      w,
      DEVA_MULT_MAP,
      DEVA_LOOSE_MULT_MAP,
      String,
      true,
      3,
    );
    if (fuzzyMult?.confidence === 'fuzzy') {
      fuzzyMatches.push({ kind: 'mult', value: fuzzyMult.value, confidence: 'fuzzy' });
    }

    const fuzzyNum = lookupDevanagariWithFallback(
      w,
      DEVA_NUM_MAP,
      DEVA_LOOSE_NUM_MAP,
      String,
      true,
      2,
    );
    if (fuzzyNum?.confidence === 'fuzzy') {
      fuzzyMatches.push({ kind: 'num', value: fuzzyNum.value, confidence: 'fuzzy' });
    }

    if (fuzzyMatches.length === 1) return fuzzyMatches[0]!;
  }

  return null;
}

export interface ParsedNumberPhrase {
  value: number;
  consumed: number;
  confidence: Confidence;
  fuzzyTokens: string[];
  confusableTokens: string[];
}

/**
 * Parse a Hindi/Hinglish/numeric number phrase starting at token index `startIdx`.
 * Supports:
 * - digits & Indian numbers 0-99
 * - multipliers: sau (100), hazaar (1,000), lakh (1,00,000), crore (1,00,00,000)
 * - fractions: dedh (1.5), dhai (2.5), aadha (0.5), sava X (X+0.25), saade X (X+0.5), paune X (X-0.25)
 * - mixed: "4 hazaar", "chaar hazaar chhe sau pachaas", "saade teen hazaar", "ek lakh nabbe hazaar teen sau paanch"
 */
const DECIMAL_WORDS = new Set(['point', 'decimal', 'पॉइंट', 'पॉइन्ट', 'दशमलव']);

export function parseNumberPhraseAt(
  tokens: RawToken[],
  startIdx: number,
  exactOnly = false,
): ParsedNumberPhrase | null {
  let i = startIdx;
  let total = 0;
  let current: number | null = null;
  let lastWasEnglishTens = false;
  let consumed = 0;
  let confidence: Confidence = 'exact';
  const fuzzyTokens: string[] = [];
  const confusableTokens: string[] = [];

  while (i < tokens.length) {
    const tok = tokens[i]!;
    // Spoken decimals: "42 point 5" or "बयालीस पॉइंट पाँच" -> 42.5
    if (
      current !== null &&
      Number.isInteger(current) &&
      DECIMAL_WORDS.has(tok.norm) &&
      i + 1 < tokens.length
    ) {
      const fracTok = tokens[i + 1]!;
      const fracAtom = classifyNumberToken(fracTok, exactOnly, true);
      if (fracAtom && fracAtom.kind === 'num' && fracAtom.value >= 0 && fracAtom.value <= 99) {
        const div = fracAtom.value >= 10 ? 100 : 10;
        current = current + fracAtom.value / div;
        lastWasEnglishTens = false;
        if (fracAtom.confidence === 'fuzzy') {
          confidence = 'fuzzy';
          fuzzyTokens.push(fracTok.raw);
        }
        i += 2;
        consumed += 2;
        continue;
      }
    }

    let atom = classifyNumberToken(tok, exactOnly, current !== null || hasFuzzyNumberContext(tokens, i));
    // ASR homophone: "पांच सो" / "चार सो" where "सो" immediately follows a number
    if (!atom && current !== null && tok.norm === 'सो') {
      atom = { kind: 'mult', value: 100, confidence: 'fuzzy' };
    }
    if (!atom) break;

    if (atom.kind === 'frac') {
      // Do not glue a new fraction onto an already-started standalone current unless current is null
      if (current !== null) break;

      if (atom.confidence === 'fuzzy') {
        confidence = 'fuzzy';
        fuzzyTokens.push(tok.raw);
      }

      if (atom.entry.kind === 'standalone') {
        current = atom.entry.delta;
        i += 1;
        consumed += 1;
      } else {
        // prefix_add or prefix_sub: must be followed by a base number or multiplier
        const nextTok = tokens[i + 1];
        const nextAtom = nextTok ? classifyNumberToken(nextTok, exactOnly, true) : null;
        if (!nextAtom) break;

        if (nextAtom.kind === 'num') {
          current = nextAtom.value + atom.entry.delta;
          if (nextAtom.confidence === 'fuzzy') {
            confidence = 'fuzzy';
            fuzzyTokens.push(nextTok!.raw);
          }
          if (nextAtom.confusable) confusableTokens.push(nextAtom.confusable);
          i += 2;
          consumed += 2;
        } else if (nextAtom.kind === 'mult') {
          // e.g. "sava sau" = 125, "paune sau" = 75, "saade sau" = 150
          const base = 1 + atom.entry.delta;
          total += Math.round(base * nextAtom.value);
          if (nextAtom.confidence === 'fuzzy') {
            confidence = 'fuzzy';
            fuzzyTokens.push(nextTok!.raw);
          }
          i += 2;
          consumed += 2;
        } else {
          break;
        }
      }
      continue;
    }

    if (atom.kind === 'num') {
      // Combine compound English tens + units (e.g. "forty two" -> 42), never digits like "42 30"
      if (current !== null) {
        if (lastWasEnglishTens && !tok.isNumeric && ENGLISH_UNIT_WORDS.has(tok.norm)) {
          current += atom.value;
          lastWasEnglishTens = false;
          i += 1;
          consumed += 1;
          continue;
        }
        break;
      }
      current = atom.value;
      lastWasEnglishTens = !tok.isNumeric && ENGLISH_TENS_WORDS.has(tok.norm);
      if (atom.confidence === 'fuzzy') {
        confidence = 'fuzzy';
        fuzzyTokens.push(tok.raw);
      }
      if (atom.confusable) confusableTokens.push(atom.confusable);
      i += 1;
      consumed += 1;
      continue;
    }

    if (atom.kind === 'mult') {
      lastWasEnglishTens = false;
      const base = current !== null ? current : 1;
      // Only allow standalone multiplier at start if total === 0 (e.g. "sau rupaye", "hazaar")
      if (current === null && total > 0) break;
      total += Math.round(base * atom.value);
      current = null;
      if (atom.confidence === 'fuzzy') {
        confidence = 'fuzzy';
        fuzzyTokens.push(tok.raw);
      }
      if (atom.confusable) confusableTokens.push(atom.confusable);
      i += 1;
      consumed += 1;
      continue;
    }
  }

  if (consumed === 0) return null;

  return {
    value: total + (current ?? 0),
    consumed,
    confidence,
    fuzzyTokens,
    confusableTokens,
  };
}
