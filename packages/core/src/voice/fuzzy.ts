import type { Confidence } from '../types.js';

const VOWEL_OR_SKIP = new Set(['a', 'e', 'i', 'o', 'u']);

/**
 * PRD 9.1 Latin spelling normalisation:
 * lowercase, aa->a, ee->i, oo->u, collapse doubled consonants, drop trailing h.
 */
export function normaliseLatinSpelling(word: string): string {
  let s = word.toLowerCase().trim();
  s = s.replace(/aa/g, 'a').replace(/ee/g, 'i').replace(/oo/g, 'u');
  // Collapse doubled consonants
  let out = '';
  for (let i = 0; i < s.length; i++) {
    const ch = s[i]!;
    const prev = out[out.length - 1];
    if (prev === ch && !VOWEL_OR_SKIP.has(ch)) {
      continue;
    }
    out += ch;
  }
  if (out.length > 1 && out.endsWith('h')) {
    out = out.slice(0, -1);
  }
  return out;
}

/**
 * Optimal string alignment / Damerau-Levenshtein distance (adjacent transpositions cost 1).
 */
export function damerauLevenshtein(a: string, b: string): number {
  const aChars = Array.from(a);
  const bChars = Array.from(b);
  const m = aChars.length;
  const n = bChars.length;
  if (m === 0) return n;
  if (n === 0) return m;

  const dp: number[][] = Array.from({ length: m + 1 }, () => new Array<number>(n + 1).fill(0));
  for (let i = 0; i <= m; i++) dp[i]![0] = i;
  for (let j = 0; j <= n; j++) dp[0]![j] = j;

  for (let i = 1; i <= m; i++) {
    for (let j = 1; j <= n; j++) {
      const cost = aChars[i - 1] === bChars[j - 1] ? 0 : 1;
      let val = Math.min(
        dp[i - 1]![j]! + 1,
        dp[i]![j - 1]! + 1,
        dp[i - 1]![j - 1]! + cost,
      );
      if (
        i > 1 &&
        j > 1 &&
        aChars[i - 1] === bChars[j - 2] &&
        aChars[i - 2] === bChars[j - 1]
      ) {
        val = Math.min(val, dp[i - 2]![j - 2]! + 1);
      }
      dp[i]![j] = val;
    }
  }
  return dp[m]![n]!;
}

export interface FuzzyLookupEntry<T> {
  rawKey: string;
  normKey: string;
  value: T;
}

interface FuzzyEntryIndex<T> {
  rawMap: Map<string, T>;
  normBuckets: Map<string, T[]>;
  byNormLength: Map<number, FuzzyLookupEntry<T>[]>;
}

const fuzzyIndexCache = new WeakMap<FuzzyLookupEntry<unknown>[], FuzzyEntryIndex<unknown>>();

function getFuzzyIndex<T>(entries: FuzzyLookupEntry<T>[]): FuzzyEntryIndex<T> {
  const cached = fuzzyIndexCache.get(entries as FuzzyLookupEntry<unknown>[]);
  if (cached) return cached as FuzzyEntryIndex<T>;

  const rawMap = new Map<string, T>();
  const normBuckets = new Map<string, T[]>();
  const byNormLength = new Map<number, FuzzyLookupEntry<T>[]>();

  for (const e of entries) {
    if (!rawMap.has(e.rawKey)) {
      rawMap.set(e.rawKey, e.value);
    }
    const nb = normBuckets.get(e.normKey);
    if (nb) nb.push(e.value);
    else normBuckets.set(e.normKey, [e.value]);

    const len = e.normKey.length;
    const lb = byNormLength.get(len);
    if (lb) lb.push(e);
    else byNormLength.set(len, [e]);
  }

  const index: FuzzyEntryIndex<T> = { rawMap, normBuckets, byNormLength };
  fuzzyIndexCache.set(entries as FuzzyLookupEntry<unknown>[], index as FuzzyEntryIndex<unknown>);
  return index;
}

export function warmFuzzyIndex<T>(entries: FuzzyLookupEntry<T>[]): void {
  getFuzzyIndex(entries);
}

/**
 * Match a Latin token against candidates:
 * 1) Exact raw match -> confidence 'exact'
 * 2) Exact normalised-spelling match -> confidence 'fuzzy'
 * 3) If raw word length >= 5, unique Damerau-Levenshtein distance 1 match on normKey -> confidence 'fuzzy'.
 * 4) Never fuzzy-match words <= 4 letters. If distinct values tie at DL=1, return null.
 */
export function lookupLatinExact<T>(
  rawWord: string,
  entries: FuzzyLookupEntry<T>[],
  valueKey: (v: T) => string,
): { value: T; confidence: Confidence } | null {
  const lower = rawWord.toLowerCase();
  if (!/^[a-z]+$/.test(lower)) return null;

  const index = getFuzzyIndex(entries);
  const exact = index.rawMap.get(lower);
  if (exact !== undefined) {
    return { value: exact, confidence: 'exact' };
  }

  const norm = normaliseLatinSpelling(lower);
  const bucket = index.normBuckets.get(norm);
  if (!bucket) return null;
  if (bucket.length === 1) {
    return { value: bucket[0]!, confidence: 'fuzzy' };
  }

  const normMatches = new Map<string, T>();
  for (const val of bucket) {
    normMatches.set(valueKey(val), val);
  }
  if (normMatches.size === 1) {
    const [val] = normMatches.values();
    return { value: val!, confidence: 'fuzzy' };
  }
  return null;
}

export function lookupLatinWithFuzzy<T>(
  rawWord: string,
  entries: FuzzyLookupEntry<T>[],
  valueKey: (v: T) => string,
): { value: T; confidence: Confidence } | null {
  const exactOrNorm = lookupLatinExact(rawWord, entries, valueKey);
  if (exactOrNorm) return exactOrNorm;

  const lower = rawWord.toLowerCase();
  if (!/^[a-z]+$/.test(lower) || lower.length < 5) {
    return null;
  }

  const index = getFuzzyIndex(entries);
  const norm = normaliseLatinSpelling(lower);
  const dlMatches = new Map<string, T>();
  for (const len of [norm.length - 1, norm.length, norm.length + 1]) {
    const bucket = index.byNormLength.get(len);
    if (!bucket) continue;
    for (const e of bucket) {
      if (damerauLevenshtein(norm, e.normKey) === 1) {
        dlMatches.set(valueKey(e.value), e.value);
      }
    }
  }
  if (dlMatches.size === 1) {
    const [val] = dlMatches.values();
    return { value: val!, confidence: 'fuzzy' };
  }

  return null;
}

/**
 * Indic-NLP style Devanagari normalisation for AI4Bharat / Hindi ASR output:
 * - NFC normalize
 * - Strip nukta (़), ZWJ/ZWNJ
 * - For words of length >= 3: strip chandrabindu/anusvara/visarga (ँ/ं/ः),
 *   collapse long/short vowels (ी->ि, ू->ु), and collapse doubled consonants (म्म->म).
 */
export function normaliseDevanagariSpelling(word: string): string {
  let s = word.normalize('NFC').trim().replace(/[\u093C\u200C\u200D]/g, '');
  if (Array.from(s).length >= 3) {
    s = s
      .replace(/[\u0901\u0902\u0903]/g, '')
      .replace(/ी/g, 'ि')
      .replace(/ू/g, 'ु')
      .replace(/([\u0915-\u0939])\u094D\1/g, '$1');
  }
  return s;
}

/**
 * Build a collision-safe normalised Devanagari lookup map (marks collisions null so ambiguous keys never guess).
 */
export function buildDevaLooseMap<T>(
  entries: Iterable<[string, T]>,
  valueKey: (v: T) => string,
): Map<string, T> {
  const bucket = new Map<string, { key: string; value: T } | 'COLLISION'>();
  for (const [raw, val] of entries) {
    const loose = normaliseDevanagariSpelling(raw);
    if (Array.from(loose).length < 2) continue;
    const vk = valueKey(val);
    const existing = bucket.get(loose);
    if (!existing) {
      bucket.set(loose, { key: vk, value: val });
    } else if (existing !== 'COLLISION' && existing.key !== vk) {
      bucket.set(loose, 'COLLISION');
    }
  }
  const out = new Map<string, T>();
  for (const [k, v] of bucket.entries()) {
    if (v !== 'COLLISION') out.set(k, v.value);
  }
  return out;
}

/**
 * Match a Devanagari token:
 * 1) Exact NFC map hit -> 'exact'
 * 2) Indic-NLP normalised Devanagari hit (nukta / chandrabindu / long-vowel / doubled consonant) -> 'fuzzy'
 * 3) Optional unique DL=1 on normalised Devanagari, using the configured code-point minimum -> 'fuzzy'
 */
export function lookupDevanagariWithFallback<T>(
  rawWord: string,
  exactMap: Map<string, T>,
  looseMap?: Map<string, T>,
  valueKey?: (v: T) => string,
  allowFuzzyDl1 = false,
  minimumFuzzyLength = 5,
): { value: T; confidence: Confidence } | null {
  const nfc = rawWord.normalize('NFC').toLowerCase();
  const exact = exactMap.get(nfc);
  if (exact !== undefined) {
    return { value: exact, confidence: 'exact' };
  }

  if (!looseMap || !/[\u0900-\u097F]/.test(nfc)) return null;

  const loose = normaliseDevanagariSpelling(nfc);
  const looseHit = looseMap.get(loose);
  if (looseHit !== undefined) {
    return { value: looseHit, confidence: 'fuzzy' };
  }

  if (!allowFuzzyDl1 || !valueKey) return null;

  const dlMatches = new Map<string, T>();
  const looseLength = Array.from(loose).length;
  if (looseLength < minimumFuzzyLength) return null;
  for (const [k, v] of looseMap.entries()) {
    const candidateLength = Array.from(k).length;
    if (Math.abs(candidateLength - looseLength) > 1) continue;
    if (damerauLevenshtein(loose, k) === 1) {
      dlMatches.set(valueKey(v), v);
    }
  }
  if (dlMatches.size === 1) {
    const [val] = dlMatches.values();
    return { value: val!, confidence: 'fuzzy' };
  }

  return null;
}
