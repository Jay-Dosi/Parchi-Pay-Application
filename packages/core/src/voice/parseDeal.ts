import { DEFAULT_COMMODITIES } from '../ratecard.js';
import type {
  Confidence,
  DeductionBasis,
  ParseContext,
  ParsedDeal,
  ParsedDeduction,
  TextSpan,
} from '../types.js';
import { applyCorrection, isCorrectionUtterance, type DraftDealState } from './corrections.js';
import { matchDarHeadAt } from './darDictionary.js';
import { matchFarmer } from './farmerMatch.js';
import {
  damerauLevenshtein,
  lookupDevanagariWithFallback,
  lookupLatinExact,
  lookupLatinWithFuzzy,
  normaliseDevanagariSpelling,
} from './fuzzy.js';
import {
  buildCommodityMaps,
  DEVANAGARI_KEYWORD_LOOSE_MAP,
  DEVANAGARI_KEYWORD_MAP,
  FILLER_WORDS,
  LATIN_KEYWORD_ENTRIES,
  MULTI_WORD_BY_FIRST_TOKEN,
  type CanonicalKeyword,
} from './lexicon.js';
import { normaliseText, tokeniseWithSpans, type RawToken } from './normalise.js';
import { parseNumberPhraseAt } from './numbers.js';

interface TaggedSegment {
  startToken: number;
  endToken: number; // exclusive
  start: number;
  end: number;
  rawText: string;
  kind: 'keyword' | 'dar_head' | 'commodity' | 'number' | 'filler' | 'word';
  keyword?: CanonicalKeyword;
  darHeadKey?: string;
  commodity?: string;
  numberValue?: number;
  confidence: Confidence;
  fuzzyTokens: string[];
  confusableTokens: string[];
}

const PARCHI_COMMAND_FILLER_PHRASES = [
  ['पक्की', 'पर्ची', 'बना', 'दो'],
  ['पक्की', 'पर्ची', 'बना', 'लो'],
  ['पर्ची', 'बना', 'दो'],
  ['पर्ची', 'बना', 'लो'],
  ['बना', 'दो'],
  ['बना', 'लो'],
  ['pakki', 'parchi', 'bana', 'do'],
  ['pakki', 'parchi', 'bana', 'lo'],
  ['parchi', 'bana', 'do'],
  ['parchi', 'bana', 'lo'],
  ['bana', 'do'],
  ['bana', 'lo'],
];
const PARCHI_COMMAND_FILLER_BY_FIRST = new Map<string, string[][]>();
for (const phrase of PARCHI_COMMAND_FILLER_PHRASES) {
  const firstWord = phrase[0]!;
  const phrases = PARCHI_COMMAND_FILLER_BY_FIRST.get(firstWord) ?? [];
  phrases.push(phrase);
  PARCHI_COMMAND_FILLER_BY_FIRST.set(firstWord, phrases);
}

const MISHEARD_MUNIM_ADDRESS = new Set(['पुनम', 'पूनम', 'punam', 'poonam']);

function commandFillerLength(tokens: RawToken[], idx: number): number {
  for (const phrase of PARCHI_COMMAND_FILLER_BY_FIRST.get(tokens[idx]?.norm ?? '') ?? []) {
    if (phrase.every((word, offset) => tokens[idx + offset]?.norm === word)) {
      return phrase.length;
    }
  }
  return 0;
}

function isMisheardMunimAddress(tokens: RawToken[], idx: number, ctx: ParseContext): boolean {
  const first = tokens[idx];
  const honorific = tokens[idx + 1]?.norm;
  if (
    !first ||
    !MISHEARD_MUNIM_ADDRESS.has(first.norm) ||
    (honorific !== 'जी' && honorific !== 'ji' && honorific !== 'jee')
  ) {
    return false;
  }

  const directFarmerMatch = matchFarmer(first.raw, ctx.farmers);
  if (directFarmerMatch.matchedFarmerId || directFarmerMatch.candidates.length > 0) return false;

  const nameParts: string[] = [];
  for (let j = idx + 2; j < Math.min(tokens.length, idx + 5); j++) {
    const token = tokens[j]!;
    if (!/^[a-z\u0900-\u097f]+$/i.test(token.norm)) break;
    nameParts.push(token.raw);
    const followingFarmerMatch = matchFarmer(nameParts.join(' '), ctx.farmers);
    if (
      followingFarmerMatch.matchedFarmerId ||
      followingFarmerMatch.candidates.some((candidate) => candidate.matchType === 'exact')
    ) {
      return true;
    }
  }
  return false;
}

function hasExactFarmerEvidence(match: ReturnType<typeof matchFarmer>): boolean {
  return Boolean(match.matchedFarmerId) || match.candidates.some((candidate) => candidate.matchType === 'exact');
}

function matchMultiWordKeyword(
  tokens: RawToken[],
  idx: number,
  exactOnly = false,
): {
  canonical: CanonicalKeyword;
  consumed: number;
  confidence: Confidence;
  fuzzyTokens: string[];
} | null {
  const firstTok = tokens[idx];
  if (!firstTok) return null;
  const candidates = MULTI_WORD_BY_FIRST_TOKEN.get(firstTok.norm);
  if (!candidates) return null;

  let fuzzyMatch:
    | {
        canonical: CanonicalKeyword;
        consumed: number;
        fuzzyTokens: string[];
      }
    | undefined;
  let fuzzyAmbiguous = false;
  for (const mw of candidates) {
    if (idx + mw.words.length <= tokens.length) {
      let ok = true;
      let fuzzyToken: string | undefined;
      for (let j = 0; j < mw.words.length; j++) {
        const token = tokens[idx + j]!;
        if (token.norm === mw.words[j]) continue;

        const actual = normaliseDevanagariSpelling(token.norm);
        const expected = normaliseDevanagariSpelling(mw.words[j]!);
        const actualLength = Array.from(actual).length;
        const expectedLength = Array.from(expected).length;
        if (
          exactOnly ||
          fuzzyToken ||
          !/[\u0900-\u097F]/.test(token.norm) ||
          actualLength < 3 ||
          expectedLength < 3 ||
          Math.abs(actualLength - expectedLength) > 1 ||
          (actual !== expected && damerauLevenshtein(actual, expected) !== 1)
        ) {
          ok = false;
          break;
        }
        fuzzyToken = token.raw;
      }
      if (ok) {
        if (!fuzzyToken) {
          return {
            canonical: mw.canonical,
            consumed: mw.words.length,
            confidence: 'exact',
            fuzzyTokens: [],
          };
        }
        if (fuzzyMatch && fuzzyMatch.canonical !== mw.canonical) {
          fuzzyAmbiguous = true;
        } else {
          fuzzyMatch = {
            canonical: mw.canonical,
            consumed: mw.words.length,
            fuzzyTokens: [fuzzyToken],
          };
        }
      }
    }
  }
  return fuzzyMatch && !fuzzyAmbiguous
    ? { ...fuzzyMatch, confidence: 'fuzzy' }
    : null;
}

function matchKeywordAt(
  tokens: RawToken[],
  idx: number,
  exactOnly = false,
): { canonical: CanonicalKeyword; consumed: number; confidence: Confidence; fuzzyTokens: string[] } | null {
  // Check multi-word keywords first
  const mw = matchMultiWordKeyword(tokens, idx, exactOnly);
  if (mw) {
    return {
      canonical: mw.canonical,
      consumed: mw.consumed,
      confidence: mw.confidence,
      fuzzyTokens: mw.fuzzyTokens,
    };
  }

  const tok = tokens[idx]!;
  if (/^[a-z]+$/.test(tok.norm)) {
    const hit = exactOnly
      ? lookupLatinExact(tok.norm, LATIN_KEYWORD_ENTRIES, (k) => k)
      : lookupLatinWithFuzzy(tok.norm, LATIN_KEYWORD_ENTRIES, (k) => k);
    if (hit) {
      return {
        canonical: hit.value,
        consumed: 1,
        confidence: hit.confidence,
        fuzzyTokens: hit.confidence === 'fuzzy' ? [tok.raw] : [],
      };
    }
  } else {
    const devaHit = lookupDevanagariWithFallback(
      tok.norm,
      DEVANAGARI_KEYWORD_MAP,
      exactOnly ? undefined : DEVANAGARI_KEYWORD_LOOSE_MAP,
      (k) => k,
      !exactOnly,
      4,
    );
    if (devaHit) {
      return {
        canonical: devaHit.value,
        consumed: 1,
        confidence: devaHit.confidence,
        fuzzyTokens: devaHit.confidence === 'fuzzy' ? [tok.raw] : [],
      };
    }
  }
  return null;
}

function matchCommodityAt(
  tokens: RawToken[],
  idx: number,
  commodityMaps: ReturnType<typeof buildCommodityMaps>,
  exactOnly = false,
): { commodity: string; consumed: number; confidence: Confidence } | null {
  for (const mw of commodityMaps.multiWordEntries) {
    if (idx + mw.words.length <= tokens.length) {
      let ok = true;
      for (let j = 0; j < mw.words.length; j++) {
        if (tokens[idx + j]!.norm !== mw.words[j]) {
          ok = false;
          break;
        }
      }
      if (ok) {
        return { commodity: mw.value, consumed: mw.words.length, confidence: 'exact' };
      }
    }
  }

  const tok = tokens[idx]!;
  if (/^[a-z]+$/.test(tok.norm)) {
    const hit = exactOnly
      ? lookupLatinExact(tok.norm, commodityMaps.latinEntries, (c) => c)
      : lookupLatinWithFuzzy(tok.norm, commodityMaps.latinEntries, (c) => c);
    if (hit) return { commodity: hit.value, consumed: 1, confidence: hit.confidence };
  } else {
    const deva = lookupDevanagariWithFallback(
      tok.norm,
      commodityMaps.devaMap,
      exactOnly ? undefined : commodityMaps.devaLooseMap,
      (c) => c,
      !exactOnly,
      4,
    );
    if (deva) return { commodity: deva.value, consumed: 1, confidence: deva.confidence };
  }
  return null;
}

const SLOT_CONNECTOR_WORDS = new Set<string>([
  'hai',
  'laga',
  'hua',
  'ke',
  'ka',
  'ki',
  'ko',
  'mein',
  'me',
  'se',
  'है',
  'लगा',
  'हुआ',
  'के',
  'का',
  'की',
  'को',
  'में',
  'से',
]);

function isConnectorSegment(seg: TaggedSegment | undefined): boolean {
  if (!seg) return false;
  if (seg.kind === 'word') return SLOT_CONNECTOR_WORDS.has(seg.rawText.normalize('NFC').toLowerCase());
  if (seg.kind === 'keyword') return seg.keyword === 'of';
  return false;
}

function matchContextualAsrKeywordAt(tokens: RawToken[], idx: number): CanonicalKeyword | null {
  const cur = tokens[idx]?.norm;
  if (!cur) return null;
  const nextTok = tokens[idx + 1];
  if ((cur === 'भाओ' || cur === 'बाव') && nextTok && Boolean(parseNumberPhraseAt(tokens, idx + 1, true))) return 'bhav';
  return null;
}

function computeDeductionRate(numVal: number, basis: DeductionBasis): number {
  if (basis === 'percent_of_gross' || basis === 'percent_of_weight') {
    return Math.round(numVal * 100);
  }
  if (basis === 'per_bag_weight' || basis === 'flat_weight') {
    return Math.round(numVal);
  }
  return rupeesToPaise(numVal);
}

const WEIGHT_DEDUCTION_BASES = new Set<DeductionBasis>([
  'per_bag_weight',
  'percent_of_weight',
  'flat_weight',
]);

function rupeesToPaise(rupees: number): number {
  return Math.round(rupees * 100);
}

/**
 * Deterministic Hindi/Hinglish deal parser.
 * Pipeline: raw text -> normalise -> tokenise -> segment tagging -> slot filling -> farmer match -> ParsedDeal
 */
function parseSingleDeal(rawText: string, ctx: ParseContext): ParsedDeal {
  const normalisedText = normaliseText(rawText);
  const tokens = tokeniseWithSpans(rawText);
  const commodityMaps = buildCommodityMaps(ctx.commodities ?? DEFAULT_COMMODITIES);

  // Step 1: Segment tokens into keywords, dar heads, commodities, numbers, fillers, or plain words
  const segments: TaggedSegment[] = [];
  let seenCommodity = false;
  let i = 0;
  while (i < tokens.length) {
    const tok = tokens[i]!;
    const prevSeg = segments[segments.length - 1];

    if (MISHEARD_MUNIM_ADDRESS.has(tok.norm) && isMisheardMunimAddress(tokens, i, ctx)) {
      const endTok = tokens[i + 1]!;
      segments.push({
        startToken: i,
        endToken: i + 2,
        start: tok.start,
        end: endTok.end,
        rawText: rawText.slice(tok.start, endTok.end),
        kind: 'filler',
        confidence: 'fuzzy',
        fuzzyTokens: [],
        confusableTokens: [],
      });
      i += 2;
      continue;
    }

    const commandLength = commandFillerLength(tokens, i);
    if (commandLength > 0) {
      const endTok = tokens[i + commandLength - 1]!;
      segments.push({
        startToken: i,
        endToken: i + commandLength,
        start: tok.start,
        end: endTok.end,
        rawText: rawText.slice(tok.start, endTok.end),
        kind: 'filler',
        confidence: 'exact',
        fuzzyTokens: [],
        confusableTokens: [],
      });
      i += commandLength;
      continue;
    }

    // "<number> gram" / "<number> ग्राम" is a weight unit (for weight deductions like namoona/bora_wajan)
    if (prevSeg?.kind === 'number' && (tok.norm === 'gram' || tok.norm === 'ग्राम')) {
      segments.push({
        startToken: i,
        endToken: i + 1,
        start: tok.start,
        end: tok.end,
        rawText: tok.raw,
        kind: 'keyword',
        keyword: 'gram_unit',
        confidence: 'exact',
        fuzzyTokens: [],
        confusableTokens: [],
      });
      i += 1;
      continue;
    }

    // Check multi-word Dar phrases (e.g. "mandi shulk", "gramin vikas shulk", "bora wajan") first
    const exactDar = tok.isNumeric ? null : matchDarHeadAt(tokens, i, ctx.rateCard, true);
    if (exactDar && exactDar.consumed > 1) {
      const endTok = tokens[i + exactDar.consumed - 1]!;
      segments.push({
        startToken: i,
        endToken: i + exactDar.consumed,
        start: tok.start,
        end: endTok.end,
        rawText: rawText.slice(tok.start, endTok.end),
        kind: 'dar_head',
        darHeadKey: exactDar.headKey,
        confidence: exactDar.confidence,
        fuzzyTokens: exactDar.fuzzyTokens,
        confusableTokens: [],
      });
      i += exactDar.consumed;
      continue;
    }

    // Check multi-word keywords (e.g. "भाव है", "के भाव से") before global single-word filler check
    const mwMatch = matchMultiWordKeyword(tokens, i);
    if (mwMatch) {
      const endTok = tokens[i + mwMatch.consumed - 1]!;
      if (mwMatch.canonical === 'mandi_fee') {
        segments.push({
          startToken: i,
          endToken: i + mwMatch.consumed,
          start: tok.start,
          end: endTok.end,
          rawText: rawText.slice(tok.start, endTok.end),
          kind: 'dar_head',
          darHeadKey: 'mandi_fee',
          confidence: mwMatch.confidence,
          fuzzyTokens: mwMatch.fuzzyTokens,
          confusableTokens: [],
        });
      } else {
        segments.push({
          startToken: i,
          endToken: i + mwMatch.consumed,
          start: tok.start,
          end: endTok.end,
          rawText: rawText.slice(tok.start, endTok.end),
          kind: 'keyword',
          keyword: mwMatch.canonical,
          confidence: mwMatch.confidence,
          fuzzyTokens: mwMatch.fuzzyTokens,
          confusableTokens: [],
        });
      }
      i += mwMatch.consumed;
      continue;
    }

    // Filler?
    if (FILLER_WORDS.has(tok.norm)) {
      segments.push({
        startToken: i,
        endToken: i + 1,
        start: tok.start,
        end: tok.end,
        rawText: tok.raw,
        kind: 'filler',
        confidence: 'exact',
        fuzzyTokens: [],
        confusableTokens: [],
      });
      i += 1;
      continue;
    }

    // Commodity vs 'gram' village keyword disambiguation:
    // "gram" followed by a non-numeric word (e.g. "gram Depalpur") is village;
    // "gram" followed by number/end/unit (e.g. "Kailash ka gram 15 q") is commodity 'chana'.
    if (tok.norm === 'gram') {
      const nextTok = tokens[i + 1];
      const nextIsVillageName =
        nextTok && !nextTok.isNumeric && /^[a-z\u0900-\u097F]+$/i.test(nextTok.norm) && !matchKeywordAt(tokens, i + 1);
      if (!nextIsVillageName) {
        const commHit = matchCommodityAt(tokens, i, commodityMaps);
        if (commHit) {
          seenCommodity = true;
          const endTok = tokens[i + commHit.consumed - 1]!;
          segments.push({
            startToken: i,
            endToken: i + commHit.consumed,
            start: tok.start,
            end: endTok.end,
            rawText: rawText.slice(tok.start, endTok.end),
            kind: 'commodity',
            commodity: commHit.commodity,
            confidence: commHit.confidence,
            fuzzyTokens: commHit.confidence === 'fuzzy' ? [tok.raw] : [],
            confusableTokens: [],
          });
          i += commHit.consumed;
          continue;
        }
      }
    }

    // Contextual Devanagari ASR homophones (e.g. "भाओ 4650")
    const asrKw = matchContextualAsrKeywordAt(tokens, i);
    if (asrKw) {
      segments.push({
        startToken: i,
        endToken: i + 1,
        start: tok.start,
        end: tok.end,
        rawText: tok.raw,
        kind: 'keyword',
        keyword: asrKw,
        confidence: 'fuzzy',
        fuzzyTokens: [tok.raw],
        confusableTokens: [],
      });
      i += 1;
      continue;
    }

    // Exact pass: Dar head (exact/contextual) -> Keyword (exact) -> Commodity (exact) -> Fuzzy fallbacks
    if (exactDar) {
      const endTok = tokens[i + exactDar.consumed - 1]!;
      segments.push({
        startToken: i,
        endToken: i + exactDar.consumed,
        start: tok.start,
        end: endTok.end,
        rawText: rawText.slice(tok.start, endTok.end),
        kind: 'dar_head',
        darHeadKey: exactDar.headKey,
        confidence: exactDar.confidence,
        fuzzyTokens: exactDar.fuzzyTokens,
        confusableTokens: [],
      });
      i += exactDar.consumed;
      continue;
    }

    const exactKw = matchKeywordAt(tokens, i, true);
    if (exactKw) {
      const endTok = tokens[i + exactKw.consumed - 1]!;
      segments.push({
        startToken: i,
        endToken: i + exactKw.consumed,
        start: tok.start,
        end: endTok.end,
        rawText: rawText.slice(tok.start, endTok.end),
        kind: 'keyword',
        keyword: exactKw.canonical,
        confidence: exactKw.confidence,
        fuzzyTokens: exactKw.fuzzyTokens,
        confusableTokens: [],
      });
      i += exactKw.consumed;
      continue;
    }

    const exactComm = matchCommodityAt(tokens, i, commodityMaps, true);
    if (exactComm) {
      seenCommodity = true;
      const endTok = tokens[i + exactComm.consumed - 1]!;
      segments.push({
        startToken: i,
        endToken: i + exactComm.consumed,
        start: tok.start,
        end: endTok.end,
        rawText: rawText.slice(tok.start, endTok.end),
        kind: 'commodity',
        commodity: exactComm.commodity,
        confidence: exactComm.confidence,
        fuzzyTokens: [],
        confusableTokens: [],
      });
      i += exactComm.consumed;
      continue;
    }

    // Only attempt fuzzy keyword / Dar head when token is not a number phrase
    if (!parseNumberPhraseAt(tokens, i, true)) {
      const nextTok = tokens[i + 1];
      const prevNorm = i > 0 ? tokens[i - 1]!.norm : '';
      const allowFuzzyDar =
        seenCommodity ||
        ['bina', 'nahi', 'mat', 'बिना', 'नहीं', 'मत', '%', 'rupaye', 'रुपये'].includes(prevNorm) ||
        Boolean(nextTok && (Boolean(parseNumberPhraseAt(tokens, i + 1, true)) || ['nahi', 'mat', 'hata', 'नहीं', 'मत', 'हटा'].includes(nextTok.norm)));
      const fuzzyDar = allowFuzzyDar ? matchDarHeadAt(tokens, i, ctx.rateCard, false) : null;
      if (fuzzyDar) {
        const endTok = tokens[i + fuzzyDar.consumed - 1]!;
        segments.push({
          startToken: i,
          endToken: i + fuzzyDar.consumed,
          start: tok.start,
          end: endTok.end,
          rawText: rawText.slice(tok.start, endTok.end),
          kind: 'dar_head',
          darHeadKey: fuzzyDar.headKey,
          confidence: fuzzyDar.confidence,
          fuzzyTokens: fuzzyDar.fuzzyTokens,
          confusableTokens: [],
        });
        i += fuzzyDar.consumed;
        continue;
      }

      const fuzzyKw = matchKeywordAt(tokens, i, false);
      if (fuzzyKw) {
        const endTok = tokens[i + fuzzyKw.consumed - 1]!;
        segments.push({
          startToken: i,
          endToken: i + fuzzyKw.consumed,
          start: tok.start,
          end: endTok.end,
          rawText: rawText.slice(tok.start, endTok.end),
          kind: 'keyword',
          keyword: fuzzyKw.canonical,
          confidence: fuzzyKw.confidence,
          fuzzyTokens: fuzzyKw.fuzzyTokens,
          confusableTokens: [],
        });
        i += fuzzyKw.consumed;
        continue;
      }

      const fuzzyComm = matchCommodityAt(tokens, i, commodityMaps, false);
      if (fuzzyComm) {
        seenCommodity = true;
        const endTok = tokens[i + fuzzyComm.consumed - 1]!;
        segments.push({
          startToken: i,
          endToken: i + fuzzyComm.consumed,
          start: tok.start,
          end: endTok.end,
          rawText: rawText.slice(tok.start, endTok.end),
          kind: 'commodity',
          commodity: fuzzyComm.commodity,
          confidence: fuzzyComm.confidence,
          fuzzyTokens: [tok.raw],
          confusableTokens: [],
        });
        i += fuzzyComm.consumed;
        continue;
      }
    }

    // Number phrase?
    const num = parseNumberPhraseAt(tokens, i, false);
    if (num) {
      const endTok = tokens[i + num.consumed - 1]!;
      segments.push({
        startToken: i,
        endToken: i + num.consumed,
        start: tok.start,
        end: endTok.end,
        rawText: rawText.slice(tok.start, endTok.end),
        kind: 'number',
        numberValue: num.value,
        confidence: num.confidence,
        fuzzyTokens: num.fuzzyTokens,
        confusableTokens: num.confusableTokens,
      });
      i += num.consumed;
      continue;
    }

    segments.push({
      startToken: i,
      endToken: i + 1,
      start: tok.start,
      end: tok.end,
      rawText: tok.raw,
      kind: 'word',
      confidence: 'exact',
      fuzzyTokens: [],
      confusableTokens: [],
    });
    i += 1;
  }

  const consumedSegs = new Set<number>();
  const villageSegs = new Set<number>();
  const spans: TextSpan[] = [];
  const fuzzyTokens: string[] = [];
  const confusableWarnings: string[] = [];
  const ambiguities: ParsedDeal['ambiguities'] = [];
  const matchedCategories = new Set<string>();

  const markSeg = (idx: number, slot: string) => {
    const seg = segments[idx];
    if (!seg) return;
    consumedSegs.add(idx);
    if (slot === 'village') villageSegs.add(idx);
    const kind = seg.confidence === 'fuzzy' ? 'fuzzy' : 'matched';
    spans.push({ start: seg.start, end: seg.end, text: seg.rawText, kind, slot });
    for (const ft of seg.fuzzyTokens) fuzzyTokens.push(ft);
    if (ctx.fromMic) {
      for (const cw of seg.confusableTokens) confusableWarnings.push(cw);
    }
  };

  // Mark fillers as consumed (non-unparsed)
  segments.forEach((s, idx) => {
    if (s.kind === 'filler') consumedSegs.add(idx);
  });

  // Step 2: Commodity
  let commoditySlot: ParsedDeal['commodity'];
  const commIdx = segments.findIndex((s) => s.kind === 'commodity');
  if (commIdx !== -1) {
    const seg = segments[commIdx]!;
    markSeg(commIdx, 'commodity');
    matchedCategories.add('maal');
    commoditySlot = {
      value: seg.commodity!,
      source: 'voice',
      confidence: seg.confidence,
      spans: [{ start: seg.start, end: seg.end, text: seg.rawText, kind: seg.confidence === 'fuzzy' ? 'fuzzy' : 'matched', slot: 'commodity' }],
    };
  }

  // Step 3: Farmer name (phrase before first possessive `of` or first commodity)
  const firstPossessiveIdx = segments.findIndex((s) => s.kind === 'keyword' && s.keyword === 'of');
  const boundaryIdx =
    firstPossessiveIdx !== -1 && (commIdx === -1 || firstPossessiveIdx < commIdx)
      ? firstPossessiveIdx
      : commIdx;

  let farmerText = '';
  let farmerMatchResult: ReturnType<typeof matchFarmer> | undefined;
  let unmatchedFarmerSelection: {
    text: string;
    indices: number[];
    match: ReturnType<typeof matchFarmer>;
  } | undefined;
  let villageHint: string | undefined;
  const farmerSpans: TextSpan[] = [];

  if (boundaryIdx > 0) {
    const nameParts: string[] = [];
    const nameIndices: number[] = [];
    let j = 0;
    while (j < boundaryIdx) {
      const seg = segments[j]!;
      if (seg.kind === 'filler') {
        j += 1;
        continue;
      }
      if (seg.kind === 'keyword' && seg.keyword === 'village') {
        markSeg(j, 'village');
        const isTrailingWale = seg.rawText.toLowerCase() === 'wale' || seg.rawText === 'वाले';
        const prevWord = j > 0 && segments[j - 1]!.kind === 'word' && isTrailingWale ? segments[j - 1] : null;
        const nextWord = j + 1 < boundaryIdx && segments[j + 1]!.kind === 'word' ? segments[j + 1] : null;
        if (isTrailingWale) {
          if (prevWord) {
            villageHint = prevWord.rawText;
            nameParts.pop();
            nameIndices.pop();
            markSeg(j - 1, 'village');
          }
        } else if (nextWord) {
          villageHint = nextWord.rawText;
          markSeg(j + 1, 'village');
          j += 2;
          continue;
        }
        j += 1;
        continue;
      }
      if (seg.kind === 'word') {
        if (seg.rawText.endsWith('वाले') && seg.rawText.length > 4) {
          villageHint = seg.rawText.slice(0, -4);
          markSeg(j, 'village');
        } else {
          nameParts.push(seg.rawText);
          nameIndices.push(j);
        }
      } else {
        break;
      }
      j += 1;
    }
    if (firstPossessiveIdx === boundaryIdx) {
      markSeg(firstPossessiveIdx, 'farmer');
    }
    const candidateText = nameParts.join(' ').trim();
    const candidateMatch = candidateText
      ? matchFarmer(candidateText, ctx.farmers, villageHint)
      : undefined;
    if (candidateText && candidateMatch && hasExactFarmerEvidence(candidateMatch)) {
      farmerText = candidateText;
      farmerMatchResult = candidateMatch;
      for (const idx of nameIndices) {
        const seg = segments[idx]!;
        markSeg(idx, 'farmer');
        farmerSpans.push({ start: seg.start, end: seg.end, text: seg.rawText, kind: 'matched', slot: 'farmer' });
      }
    } else if (candidateText && candidateMatch) {
      unmatchedFarmerSelection = {
        text: candidateText,
        indices: nameIndices,
        match: candidateMatch,
      };
    }
  }

  // Also check explicit `gaon <name>` or `<name> wale/वाले` anywhere in the text before matching farmer
  for (let sIdx = 0; sIdx < segments.length; sIdx++) {
    if (consumedSegs.has(sIdx)) continue;
    const seg = segments[sIdx]!;
    if (seg.kind === 'keyword' && seg.keyword === 'village') {
      markSeg(sIdx, 'village');
      const isTrailingWale = seg.rawText.toLowerCase() === 'wale' || seg.rawText === 'वाले';
      if (isTrailingWale) {
        const prev = sIdx > 0 ? segments[sIdx - 1] : undefined;
        if (prev && prev.kind === 'word' && !consumedSegs.has(sIdx - 1)) {
          villageHint = prev.rawText;
          markSeg(sIdx - 1, 'village');
        }
      } else {
        const next = segments[sIdx + 1];
        if (next && next.kind === 'word' && !consumedSegs.has(sIdx + 1)) {
          villageHint = next.rawText;
          markSeg(sIdx + 1, 'village');
        }
      }
    } else if (seg.kind === 'word' && seg.rawText.endsWith('वाले') && seg.rawText.length > 4) {
      villageHint = seg.rawText.slice(0, -4);
      markSeg(sIdx, 'village');
    }
  }

  // Step 3b: Order-independent farmer fallback (when farmer appears after weight/commodity/bhav)
  if (!farmerText) {
    for (let sIdx = 1; sIdx < segments.length; sIdx++) {
      if (consumedSegs.has(sIdx)) continue;
      const seg = segments[sIdx]!;
      if (seg.kind === 'keyword' && seg.keyword === 'of') {
        const collected: number[] = [];
        let k = sIdx - 1;
        while (k >= 0) {
          const prev = segments[k]!;
          if (villageSegs.has(k) || prev.kind === 'filler') {
            k -= 1;
            continue;
          }
          if (consumedSegs.has(k)) break;
          if (prev.kind === 'word') {
            collected.unshift(k);
            k -= 1;
            continue;
          }
          break;
        }
        if (collected.length > 0 && collected.length <= 3) {
          const candidateText = collected.map((idx) => segments[idx]!.rawText).join(' ').trim();
          const candidateMatch = matchFarmer(candidateText, ctx.farmers, villageHint);
          if (hasExactFarmerEvidence(candidateMatch)) {
            markSeg(sIdx, 'farmer');
            for (const idx of collected) {
              const wSeg = segments[idx]!;
              markSeg(idx, 'farmer');
              farmerSpans.push({ start: wSeg.start, end: wSeg.end, text: wSeg.rawText, kind: 'matched', slot: 'farmer' });
            }
            farmerText = candidateText;
            farmerMatchResult = candidateMatch;
            break;
          }
        }
      }
    }
  }

  if (!farmerText) {
    let exactSelection: {
      text: string;
      indices: number[];
      match: ReturnType<typeof matchFarmer>;
    } | undefined;
    let fuzzySelection: {
      text: string;
      indices: number[];
      match: ReturnType<typeof matchFarmer>;
    } | undefined;
    for (let r = 0; r < segments.length && !exactSelection; r++) {
      if (consumedSegs.has(r) || segments[r]!.kind !== 'word') {
        continue;
      }
      const wordIndices: number[] = [];
      let end = r;
      while (end < segments.length && wordIndices.length < 3) {
        if (consumedSegs.has(end)) break;
        const cur = segments[end]!;
        if (cur.kind === 'filler') {
          end += 1;
          continue;
        }
        if (cur.kind !== 'word') break;
        wordIndices.push(end);
        end += 1;
      }
      for (let len = wordIndices.length; len >= 1; len--) {
        const slice = wordIndices.slice(0, len);
        const candidate = slice.map((idx) => segments[idx]!.rawText).join(' ').trim();
        const probe = matchFarmer(candidate, ctx.farmers, villageHint);
        if (hasExactFarmerEvidence(probe)) {
          exactSelection = { text: candidate, indices: slice, match: probe };
          break;
        }
        if (!fuzzySelection && probe.candidates.length > 0) {
          fuzzySelection = { text: candidate, indices: slice, match: probe };
        }
      }
    }

    let selection = exactSelection ?? fuzzySelection ?? unmatchedFarmerSelection;
    if (exactSelection && selection === exactSelection && exactSelection.match.matchedFarmerId) {
      let nextIdx = exactSelection.indices[exactSelection.indices.length - 1]! + 1;
      while (segments[nextIdx]?.kind === 'filler') nextIdx += 1;
      const next = segments[nextIdx];
      if (next?.kind === 'word' && !consumedSegs.has(nextIdx)) {
        const extendedMatch = matchFarmer(
          `${exactSelection.text} ${next.rawText}`,
          ctx.farmers,
          villageHint,
        );
        if (
          extendedMatch.candidates.length === 1 &&
          extendedMatch.candidates[0]!.farmer.id === exactSelection.match.matchedFarmerId
        ) {
          segments[nextIdx] = { ...next, confidence: 'fuzzy', fuzzyTokens: [next.rawText] };
          selection = {
            ...exactSelection,
            text: `${exactSelection.text} ${next.rawText}`,
            indices: [...exactSelection.indices, nextIdx],
          };
        }
      }
    }
    if (selection) {
      farmerText = selection.text;
      farmerMatchResult = selection.match;
      for (const idx of selection.indices) {
        const seg = segments[idx]!;
        markSeg(idx, 'farmer');
        farmerSpans.push({ start: seg.start, end: seg.end, text: seg.rawText, kind: 'matched', slot: 'farmer' });
      }
    }
  }

  let farmerSlot: ParsedDeal['farmer'];
  if (farmerText) {
    const matchRes = farmerMatchResult ?? matchFarmer(farmerText, ctx.farmers, villageHint);
    matchedCategories.add('kisan');
    farmerSlot = {
      value: farmerText,
      source: 'voice',
      confidence: 'exact',
      spans: farmerSpans,
      matchedFarmerId: matchRes.matchedFarmerId,
      candidates: matchRes.candidates,
      ...(villageHint ? { villageHint } : {}),
    };
    if (matchRes.candidates.length > 1 && !matchRes.matchedFarmerId) {
      ambiguities.push({
        field: 'farmer',
        messageHi: `"${farmerText}" नाम के ${matchRes.candidates.length} किसान मिले; गाँव चुनें।`,
        messageEn: `Multiple farmers named "${farmerText}"; choose village.`,
      });
    }
  }

  // Step 4: Weight (<n> quintal and/or <m> kilo)
  let totalGrams = 0;
  let weightFound = false;
  let weightConf: Confidence = 'exact';
  const weightSpans: TextSpan[] = [];

  for (let sIdx = 0; sIdx < segments.length; sIdx++) {
    if (consumedSegs.has(sIdx)) continue;
    const seg = segments[sIdx]!;
    if (seg.kind === 'number' && sIdx + 1 < segments.length) {
      const next = segments[sIdx + 1]!;
      if (next.kind === 'keyword' && (next.keyword === 'quintal' || next.keyword === 'kilo')) {
        // Avoid consuming "8 rupaye quintal", "bhav 4650 quintal", or "bhav hai 4650 quintal" as weight
        const prev = sIdx > 0 ? segments[sIdx - 1] : null;
        const prev2 = sIdx > 1 ? segments[sIdx - 2] : null;
        if (
          (prev && (prev.kind === 'dar_head' || (prev.kind === 'keyword' && prev.keyword === 'bhav'))) ||
          (isConnectorSegment(prev ?? undefined) &&
            prev2 &&
            (prev2.kind === 'dar_head' || (prev2.kind === 'keyword' && prev2.keyword === 'bhav')))
        ) {
          continue;
        }
        const grams =
          next.keyword === 'quintal'
            ? Math.round(seg.numberValue! * 100_000)
            : Math.round(seg.numberValue! * 1_000);
        totalGrams += grams;
        weightFound = true;
        if (seg.confidence === 'fuzzy' || next.confidence === 'fuzzy') weightConf = 'fuzzy';
        markSeg(sIdx, 'weight');
        markSeg(sIdx + 1, 'weight');
        weightSpans.push({ start: seg.start, end: next.end, text: rawText.slice(seg.start, next.end), kind: weightConf === 'fuzzy' ? 'fuzzy' : 'matched', slot: 'weight' });
      }
    }
  }

  const weightGrams = weightFound
    ? {
        value: totalGrams,
        source: 'voice' as const,
        confidence: weightConf,
        spans: weightSpans,
      }
    : undefined;
  if (weightFound) matchedCategories.add('tol');

  // Step 5: Bhav (<bhav> [conn] <number> [nahi <number>] [rupaye] [per] [quintal], "<num> [rupaye] ke bhav se", or "rate chhiyalis pachaas")
  let bhavPaisePerQuintal: ParsedDeal['bhavPaisePerQuintal'];
  for (let sIdx = 0; sIdx < segments.length; sIdx++) {
    if (consumedSegs.has(sIdx)) continue;
    const seg = segments[sIdx]!;
    if (seg.kind === 'keyword' && seg.keyword === 'bhav') {
      markSeg(sIdx, 'bhav');
      let numStartIdx = sIdx + 1;
      while (
        numStartIdx < segments.length &&
        (isConnectorSegment(segments[numStartIdx]) || segments[numStartIdx]!.kind === 'filler')
      ) {
        if (!consumedSegs.has(numStartIdx)) markSeg(numStartIdx, 'bhav');
        numStartIdx += 1;
      }
      const next = segments[numStartIdx];
      if (next && next.kind === 'number' && !consumedSegs.has(numStartIdx)) {
        let rateNum = next.numberValue!;
        let rateConf: Confidence = seg.confidence === 'fuzzy' || next.confidence === 'fuzzy' ? 'fuzzy' : 'exact';
        let endIdx = numStartIdx;
        markSeg(numStartIdx, 'bhav');

        // Spoken 2-digit shorthand for 4-digit bhav, e.g. "rate chhiyalis pachaas" -> 4650
        const pairNext = segments[numStartIdx + 1];
        const afterPair = segments[numStartIdx + 2];
        if (
          Number.isInteger(rateNum) &&
          rateNum >= 10 &&
          rateNum <= 99 &&
          pairNext &&
          pairNext.kind === 'number' &&
          !consumedSegs.has(numStartIdx + 1) &&
          Number.isInteger(pairNext.numberValue) &&
          pairNext.numberValue! >= 0 &&
          pairNext.numberValue! <= 99 &&
          !(afterPair && ((afterPair.kind === 'keyword' && (afterPair.keyword === 'quintal' || afterPair.keyword === 'kilo')) || afterPair.darHeadKey === 'bardana'))
        ) {
          rateNum = rateNum * 100 + pairNext.numberValue!;
          rateConf = 'fuzzy';
          endIdx = numStartIdx + 1;
          markSeg(numStartIdx + 1, 'bhav');
        }

        // Consume optional trailing "rupaye", "per", "quintal"
        let k = endIdx + 1;
        while (k < segments.length && !consumedSegs.has(k)) {
          const tail = segments[k]!;
          if (tail.kind === 'keyword' && (tail.keyword === 'rupee' || tail.keyword === 'per' || tail.keyword === 'quintal')) {
            markSeg(k, 'bhav');
            k += 1;
          } else {
            break;
          }
        }

        // Self-correction: "bhav 4650 nahi 4700"
        const maybeRemove = segments[k];
        const maybeReplacement = segments[k + 1];
        if (
          maybeRemove &&
          maybeRemove.kind === 'keyword' &&
          maybeRemove.keyword === 'remove' &&
          !consumedSegs.has(k) &&
          maybeReplacement &&
          maybeReplacement.kind === 'number' &&
          !consumedSegs.has(k + 1)
        ) {
          markSeg(k, 'bhav');
          markSeg(k + 1, 'bhav');
          rateNum = maybeReplacement.numberValue!;
          rateConf = maybeReplacement.confidence;
          endIdx = k + 1;
        }

        const endTok = segments[endIdx]!;
        bhavPaisePerQuintal = {
          value: rupeesToPaise(rateNum),
          source: 'voice',
          confidence: rateConf,
          spans: [{ start: seg.start, end: endTok.end, text: rawText.slice(seg.start, endTok.end), kind: rateConf === 'fuzzy' ? 'fuzzy' : 'matched', slot: 'bhav' }],
        };
        matchedCategories.add('bhav');
      } else {
        // "<num> [rupaye] [per] [of] bhav" (e.g. "4650 rupaye ke bhav se", "4650 ka bhav")
        let rev = sIdx - 1;
        const skippedRev: number[] = [];
        while (rev >= 0 && skippedRev.length < 3 && !consumedSegs.has(rev)) {
          const cand = segments[rev]!;
          if (cand.kind === 'keyword' && (cand.keyword === 'rupee' || cand.keyword === 'per' || cand.keyword === 'of' || cand.keyword === 'quintal')) {
            skippedRev.push(rev);
            rev -= 1;
          } else {
            break;
          }
        }
        const revNum = rev >= 0 && !consumedSegs.has(rev) ? segments[rev] : undefined;
        if (revNum && revNum.kind === 'number') {
          for (const idx of skippedRev) markSeg(idx, 'bhav');
          markSeg(rev, 'bhav');
          const rateConf: Confidence = seg.confidence === 'fuzzy' || revNum.confidence === 'fuzzy' ? 'fuzzy' : 'exact';
          bhavPaisePerQuintal = {
            value: rupeesToPaise(revNum.numberValue!),
            source: 'voice',
            confidence: rateConf,
            spans: [{ start: revNum.start, end: seg.end, text: rawText.slice(revNum.start, seg.end), kind: rateConf === 'fuzzy' ? 'fuzzy' : 'matched', slot: 'bhav' }],
          };
          matchedCategories.add('bhav');
        }
      }
    }
  }

  // Step 6: Deductions (all 29+ Dar heads & custom heads) & bags + flagged non-rate-card charges (bhada)
  const deductions: Record<string, ParsedDeduction> = {};
  const unresolvedCharges: NonNullable<ParsedDeal['unresolvedCharges']> = [];
  let bagsSlot: ParsedDeal['bags'];

  for (let sIdx = 0; sIdx < segments.length; sIdx++) {
    if (consumedSegs.has(sIdx)) continue;
    const seg = segments[sIdx]!;
    if (seg.kind === 'keyword' && seg.keyword === 'bhada') {
      markSeg(sIdx, 'bhada');
      let amtNumSeg: TaggedSegment | undefined;
      if (segments[sIdx + 1] && !consumedSegs.has(sIdx + 1) && segments[sIdx + 1]!.kind === 'number') {
        amtNumSeg = segments[sIdx + 1]!;
        markSeg(sIdx + 1, 'bhada');
      } else if (sIdx > 0 && !consumedSegs.has(sIdx - 1) && segments[sIdx - 1]!.kind === 'number') {
        amtNumSeg = segments[sIdx - 1]!;
        markSeg(sIdx - 1, 'bhada');
      }
      const amtPaise = amtNumSeg ? rupeesToPaise(amtNumSeg.numberValue!) : undefined;
      const textSpan = amtNumSeg
        ? rawText.slice(Math.min(seg.start, amtNumSeg.start), Math.max(seg.end, amtNumSeg.end))
        : seg.rawText;
      unresolvedCharges.push({
        label: 'bhada',
        ...(amtPaise !== undefined ? { amountPaise: amtPaise } : {}),
        text: textSpan,
      });
      ambiguities.push({
        field: 'bhada',
        messageHi: amtNumSeg
          ? `भाड़ा ₹${amtNumSeg.numberValue} अलग खर्च है — पुष्टि से पहले तय करें या दर-पत्र में जोड़ें।`
          : 'भाड़ा का उल्लेख है — राशि स्पष्ट करें।',
        messageEn: amtNumSeg
          ? `Freight/bhada ₹${amtNumSeg.numberValue} is not in the active rate card — review or add before confirming.`
          : 'Freight/bhada mentioned without clear amount.',
      });
      continue;
    }

    if (seg.kind !== 'dar_head' || !seg.darHeadKey) continue;

    const headKey = seg.darHeadKey;
    const cardHead = ctx.rateCard.heads.find((h) => h.key === headKey);
    markSeg(sIdx, headKey);
    matchedCategories.add(headKey);

    const headSpans: TextSpan[] = [
      { start: seg.start, end: seg.end, text: seg.rawText, kind: seg.confidence === 'fuzzy' ? 'fuzzy' : 'matched', slot: headKey },
    ];

    // Check removal before or after: "bina hamali ke", "hamali nahi", "hamali hata do", "hamali mat lagao"
    const prev1 = sIdx > 0 ? segments[sIdx - 1] : undefined;
    const next1 = segments[sIdx + 1];
    if (prev1 && prev1.kind === 'keyword' && prev1.keyword === 'remove' && !consumedSegs.has(sIdx - 1)) {
      markSeg(sIdx - 1, headKey);
      if (next1 && next1.kind === 'keyword' && next1.keyword === 'of' && !consumedSegs.has(sIdx + 1)) {
        markSeg(sIdx + 1, headKey);
      }
      deductions[headKey] = {
        key: headKey,
        removed: true,
        source: 'voice',
        confidence: seg.confidence,
        spans: headSpans,
      };
      continue;
    }
    if (next1 && next1.kind === 'keyword' && next1.keyword === 'remove' && !consumedSegs.has(sIdx + 1)) {
      markSeg(sIdx + 1, headKey);
      deductions[headKey] = {
        key: headKey,
        removed: true,
        source: 'voice',
        confidence: seg.confidence,
        spans: headSpans,
      };
      continue;
    }

    // Special case: bardana / bori:
    // Could be "bardana 40 bori 18 rupaye bori" OR "40 bori 18 rupaye bori" OR "bardana 18 rupaye bori"
    if (headKey === 'bardana') {
      let bagCount: number | undefined;
      let ratePaise: number | undefined;
      let conf: Confidence = seg.confidence;

      if (sIdx > 0 && !consumedSegs.has(sIdx - 1) && segments[sIdx - 1]!.kind === 'number') {
        const prevNum = segments[sIdx - 1]!;
        bagCount = Math.round(prevNum.numberValue!);
        markSeg(sIdx - 1, 'bardana');
        if (prevNum.confidence === 'fuzzy') conf = 'fuzzy';
      }

      let cursor = sIdx + 1;
      while (cursor < segments.length && !consumedSegs.has(cursor)) {
        const cur = segments[cursor]!;
        if (cur.kind === 'number') {
          const after = segments[cursor + 1];
          if (after && after.darHeadKey === 'bardana') {
            bagCount = Math.round(cur.numberValue!);
            markSeg(cursor, 'bardana');
            markSeg(cursor + 1, 'bardana');
            cursor += 2;
            continue;
          }
          if (after && after.kind === 'keyword' && (after.keyword === 'rupee' || after.keyword === 'per')) {
            ratePaise = rupeesToPaise(cur.numberValue!);
            markSeg(cursor, 'bardana');
            markSeg(cursor + 1, 'bardana');
            cursor += 2;
            while (cursor < segments.length && !consumedSegs.has(cursor)) {
              const t = segments[cursor]!;
              if (t.darHeadKey === 'bardana' || (t.kind === 'keyword' && (t.keyword === 'per' || t.keyword === 'rupee'))) {
                markSeg(cursor, 'bardana');
                cursor += 1;
              } else {
                break;
              }
            }
            continue;
          }
          if (ratePaise === undefined && bagCount !== undefined) {
            ratePaise = rupeesToPaise(cur.numberValue!);
            markSeg(cursor, 'bardana');
            cursor += 1;
            continue;
          }
          if (bagCount === undefined) {
            bagCount = Math.round(cur.numberValue!);
            markSeg(cursor, 'bardana');
            cursor += 1;
            continue;
          }
        }
        break;
      }

      if (bagCount !== undefined) {
        bagsSlot = { value: bagCount, source: 'voice', confidence: conf, spans: headSpans };
      }
      deductions.bardana = {
        key: 'bardana',
        basis: 'per_bag',
        ...(ratePaise !== undefined ? { rate: ratePaise } : {}),
        ...(bagCount !== undefined ? { bags: bagCount } : {}),
        source: 'voice',
        confidence: conf,
        spans: headSpans,
      };
      continue;
    }

    // Standard / extended Dar head: forward or reverse rate + basis extraction
    let fwdNumIdx: number | null = null;
    if (next1 && next1.kind === 'number' && !consumedSegs.has(sIdx + 1)) {
      fwdNumIdx = sIdx + 1;
    } else if (
      next1 &&
      !consumedSegs.has(sIdx + 1) &&
      isConnectorSegment(next1) &&
      segments[sIdx + 2]?.kind === 'number' &&
      !consumedSegs.has(sIdx + 2)
    ) {
      markSeg(sIdx + 1, headKey);
      fwdNumIdx = sIdx + 2;
    }

    if (fwdNumIdx !== null) {
      let numSeg = segments[fwdNumIdx]!;
      markSeg(fwdNumIdx, headKey);
      let conf: Confidence = seg.confidence === 'fuzzy' || numSeg.confidence === 'fuzzy' ? 'fuzzy' : 'exact';
      let basis: DeductionBasis = cardHead?.basis ?? 'per_quintal';
      let numVal = numSeg.numberValue!;
      let explicitWeightUnit: 'kilo' | 'gram_unit' | null = null;
      let sawPerOrRupee = false;

      let cursor = fwdNumIdx + 1;
      // Support self-correction: "hamali 8 nahi 10"
      if (
        segments[cursor]?.kind === 'keyword' &&
        segments[cursor]?.keyword === 'remove' &&
        !consumedSegs.has(cursor) &&
        segments[cursor + 1]?.kind === 'number' &&
        !consumedSegs.has(cursor + 1)
      ) {
        markSeg(cursor, headKey);
        numSeg = segments[cursor + 1]!;
        numVal = numSeg.numberValue!;
        if (numSeg.confidence === 'fuzzy') conf = 'fuzzy';
        markSeg(cursor + 1, headKey);
        cursor += 2;
      }

      while (cursor < segments.length && !consumedSegs.has(cursor)) {
        const t = segments[cursor]!;
        if (t.kind === 'keyword' && t.keyword === 'percent') {
          basis = basis === 'percent_of_weight' ? 'percent_of_weight' : 'percent_of_gross';
          if (t.confidence === 'fuzzy') conf = 'fuzzy';
          markSeg(cursor, headKey);
          cursor += 1;
        } else if (t.kind === 'keyword' && (t.keyword === 'rupee' || t.keyword === 'per')) {
          sawPerOrRupee = true;
          markSeg(cursor, headKey);
          cursor += 1;
        } else if (t.kind === 'keyword' && t.keyword === 'quintal') {
          basis = 'per_quintal';
          if (t.confidence === 'fuzzy') conf = 'fuzzy';
          markSeg(cursor, headKey);
          cursor += 1;
        } else if (t.kind === 'keyword' && t.keyword === 'flat_unit') {
          basis = 'flat';
          markSeg(cursor, headKey);
          cursor += 1;
        } else if (t.kind === 'keyword' && t.keyword === 'gram_unit') {
          explicitWeightUnit = 'gram_unit';
          basis = cardHead?.basis === 'per_bag_weight' ? 'per_bag_weight' : 'flat_weight';
          markSeg(cursor, headKey);
          cursor += 1;
        } else if (t.kind === 'keyword' && t.keyword === 'kilo' && cardHead && WEIGHT_DEDUCTION_BASES.has(cardHead.basis)) {
          explicitWeightUnit = 'kilo';
          basis = cardHead.basis === 'per_bag_weight' ? 'per_bag_weight' : 'flat_weight';
          markSeg(cursor, headKey);
          cursor += 1;
        } else if (t.darHeadKey === 'bardana' && (sawPerOrRupee || cardHead?.basis === 'per_bag' || cardHead?.basis === 'per_bag_weight')) {
          basis = explicitWeightUnit || cardHead?.basis === 'per_bag_weight' ? 'per_bag_weight' : 'per_bag';
          markSeg(cursor, headKey);
          cursor += 1;
        } else {
          break;
        }
      }

      const effectiveNum = explicitWeightUnit === 'kilo' ? numVal * 1000 : numVal;
      const rate = computeDeductionRate(effectiveNum, basis);

      deductions[headKey] = {
        key: headKey,
        enabled: true,
        basis,
        rate,
        source: 'voice',
        confidence: conf,
        spans: headSpans,
      };
    } else {
      // Reverse head: e.g. "8 rupaye hamali", "8 rupaye quintal hamali", "1% aadhat", "250 gram namoona", "3 rupaye bori utarai"
      let rev = sIdx - 1;
      const revTrail: number[] = [];
      let revHasPercent = false;
      let revHasQuintal = false;
      let revHasGram = false;
      let revHasKilo = false;
      let revHasFlat = false;
      let revHasBagUnit = false;
      let revHasRupeeOrPer = false;
      while (rev >= 0 && !consumedSegs.has(rev) && revTrail.length < 4) {
        const t = segments[rev]!;
        if (
          t.kind === 'keyword' &&
          (t.keyword === 'percent' ||
            t.keyword === 'quintal' ||
            t.keyword === 'per' ||
            t.keyword === 'rupee' ||
            t.keyword === 'gram_unit' ||
            t.keyword === 'flat_unit' ||
            (t.keyword === 'kilo' && cardHead && WEIGHT_DEDUCTION_BASES.has(cardHead.basis)))
        ) {
          if (t.keyword === 'percent') revHasPercent = true;
          if (t.keyword === 'quintal') revHasQuintal = true;
          if (t.keyword === 'gram_unit') revHasGram = true;
          if (t.keyword === 'kilo') revHasKilo = true;
          if (t.keyword === 'flat_unit') revHasFlat = true;
          if (t.keyword === 'rupee' || t.keyword === 'per') revHasRupeeOrPer = true;
          revTrail.push(rev);
          rev -= 1;
        } else if (
          t.darHeadKey === 'bardana' &&
          segments[rev - 1]?.kind === 'keyword' &&
          (segments[rev - 1]?.keyword === 'per' || segments[rev - 1]?.keyword === 'rupee')
        ) {
          revHasBagUnit = true;
          revTrail.push(rev);
          rev -= 1;
        } else {
          break;
        }
      }
      const revNum = rev >= 0 && !consumedSegs.has(rev) ? segments[rev] : undefined;
      if (revNum && revNum.kind === 'number') {
        markSeg(rev, headKey);
        for (const idx of revTrail) markSeg(idx, headKey);
        const conf: Confidence = seg.confidence === 'fuzzy' || revNum.confidence === 'fuzzy' ? 'fuzzy' : 'exact';
        let basis: DeductionBasis = cardHead?.basis ?? 'per_quintal';
        if (revHasPercent) {
          basis = basis === 'percent_of_weight' ? 'percent_of_weight' : 'percent_of_gross';
        } else if (revHasQuintal) {
          basis = 'per_quintal';
        } else if (revHasFlat) {
          basis = 'flat';
        } else if (revHasGram || revHasKilo) {
          basis = revHasBagUnit || cardHead?.basis === 'per_bag_weight' ? 'per_bag_weight' : 'flat_weight';
        } else if (revHasBagUnit || (revHasRupeeOrPer && cardHead?.basis === 'per_bag')) {
          basis = 'per_bag';
        }
        const effectiveNum = revHasKilo ? revNum.numberValue! * 1000 : revNum.numberValue!;
        const rate = computeDeductionRate(effectiveNum, basis);
        deductions[headKey] = {
          key: headKey,
          enabled: true,
          basis,
          rate,
          source: 'voice',
          confidence: conf,
          spans: [{ start: revNum.start, end: seg.end, text: rawText.slice(revNum.start, seg.end), kind: conf === 'fuzzy' ? 'fuzzy' : 'matched', slot: headKey }],
        };
      }
    }
  }

  // Also detect standalone "<number> bori" for bags
  for (let sIdx = 0; sIdx < segments.length; sIdx++) {
    if (consumedSegs.has(sIdx)) continue;
    const seg = segments[sIdx]!;
    if (seg.kind === 'number' && sIdx + 1 < segments.length && !consumedSegs.has(sIdx + 1)) {
      const next = segments[sIdx + 1]!;
      if (next.darHeadKey === 'bardana') {
        const bagCount = Math.round(seg.numberValue!);
        markSeg(sIdx, 'bardana');
        markSeg(sIdx + 1, 'bardana');
        bagsSlot = { value: bagCount, source: 'voice', confidence: seg.confidence, spans: [] };
        matchedCategories.add('bardana');
        if (!deductions.bardana) {
          deductions.bardana = {
            key: 'bardana',
            basis: 'per_bag',
            bags: bagCount,
            source: 'voice',
            confidence: seg.confidence,
            spans: [],
          };
        } else {
          deductions.bardana.bags = bagCount;
        }
      }
    }
  }

  // Step 7: Cash advances ("chaar hazaar nagad diya", "nagad 3500", "nagad 3000 nahi 4000", "nagad hata do")
  const cashAdvancesPaise: ParsedDeal['cashAdvancesPaise'] = [];
  for (let sIdx = 0; sIdx < segments.length; sIdx++) {
    if (consumedSegs.has(sIdx)) continue;
    const seg = segments[sIdx]!;
    if (seg.kind === 'keyword' && (seg.keyword === 'cash' || seg.keyword === 'gave')) {
      markSeg(sIdx, 'cash');

      // Check removal before or right after cash: "bina nagad", "nagad hata do", "nagad nahi"
      const prevCash = sIdx > 0 ? segments[sIdx - 1] : undefined;
      const nextCash = segments[sIdx + 1];
      if (
        prevCash &&
        prevCash.kind === 'keyword' &&
        prevCash.keyword === 'remove' &&
        !consumedSegs.has(sIdx - 1)
      ) {
        markSeg(sIdx - 1, 'cash');
        cashAdvancesPaise.length = 0;
        continue;
      }
      if (
        nextCash &&
        nextCash.kind === 'keyword' &&
        nextCash.keyword === 'remove' &&
        !consumedSegs.has(sIdx + 1)
      ) {
        const afterRemove = segments[sIdx + 2];
        markSeg(sIdx + 1, 'cash');
        if (!afterRemove || afterRemove.kind !== 'number') {
          cashAdvancesPaise.length = 0;
          continue;
        }
      }

      let numSegIdx: number | null = null;
      // Check immediately before
      if (sIdx > 0 && !consumedSegs.has(sIdx - 1) && segments[sIdx - 1]!.kind === 'number') {
        numSegIdx = sIdx - 1;
      } else if (
        sIdx > 1 &&
        !consumedSegs.has(sIdx - 2) &&
        segments[sIdx - 2]!.kind === 'number' &&
        segments[sIdx - 1]!.kind === 'keyword' &&
        segments[sIdx - 1]!.keyword === 'rupee'
      ) {
        markSeg(sIdx - 1, 'cash');
        numSegIdx = sIdx - 2;
      } else {
        // Check forward
        let k = sIdx + 1;
        while (k < segments.length && !consumedSegs.has(k)) {
          const t = segments[k]!;
          if (
            (t.kind === 'keyword' && (t.keyword === 'cash' || t.keyword === 'gave' || t.keyword === 'rupee')) ||
            isConnectorSegment(t)
          ) {
            markSeg(k, 'cash');
            k += 1;
          } else if (t.kind === 'number') {
            numSegIdx = k;
            break;
          } else {
            break;
          }
        }
      }

      // Consume any trailing `gave` / `rupee` right after cash (never swallow a subsequent `cash` clause like ", nagad hata do")
      let tIdx = (numSegIdx !== null && numSegIdx > sIdx ? numSegIdx : sIdx) + 1;
      while (tIdx < segments.length && !consumedSegs.has(tIdx)) {
        const t = segments[tIdx]!;
        if (t.kind === 'keyword' && (t.keyword === 'gave' || t.keyword === 'rupee')) {
          markSeg(tIdx, 'cash');
          tIdx += 1;
        } else {
          break;
        }
      }

      // Self-correction: "nagad 3000 nahi 4000" replaces 3000 with 4000
      if (numSegIdx !== null) {
        const maybeNahi = segments[tIdx];
        const maybeNewNum = segments[tIdx + 1];
        if (
          maybeNahi &&
          maybeNahi.kind === 'keyword' &&
          maybeNahi.keyword === 'remove' &&
          !consumedSegs.has(tIdx) &&
          maybeNewNum &&
          maybeNewNum.kind === 'number' &&
          !consumedSegs.has(tIdx + 1)
        ) {
          markSeg(numSegIdx, 'cash');
          markSeg(tIdx, 'cash');
          numSegIdx = tIdx + 1;
        }
      }

      if (numSegIdx !== null) {
        const numSeg = segments[numSegIdx]!;
        markSeg(numSegIdx, 'cash');
        cashAdvancesPaise.push({
          value: rupeesToPaise(numSeg.numberValue!),
          source: 'voice',
          confidence: numSeg.confidence,
          spans: [{ start: numSeg.start, end: numSeg.end, text: numSeg.rawText, kind: numSeg.confidence === 'fuzzy' ? 'fuzzy' : 'matched', slot: 'cash' }],
        });
        matchedCategories.add('nagad');
      }
    }
  }

  // Step 7.5: Inferred bhav when explicit `bhav` keyword was omitted: e.g. "4650 rupaye quintal" or "4650/q"
  if (!bhavPaisePerQuintal) {
    for (let sIdx = 0; sIdx < segments.length; sIdx++) {
      if (consumedSegs.has(sIdx)) continue;
      const seg = segments[sIdx]!;
      const minRate = weightFound ? 100 : 500;
      if (seg.kind === 'number' && (seg.numberValue ?? 0) >= minRate) {
        let k = sIdx + 1;
        let sawUnitConnector = false;
        let sawQuintal = false;
        while (k < segments.length && !consumedSegs.has(k)) {
          const t = segments[k]!;
          if (t.kind === 'keyword' && (t.keyword === 'rupee' || t.keyword === 'per')) {
            sawUnitConnector = true;
            k += 1;
          } else if (t.kind === 'keyword' && t.keyword === 'quintal' && sawUnitConnector) {
            sawQuintal = true;
            k += 1;
            break;
          } else {
            break;
          }
        }
        if (sawQuintal) {
          for (let m = sIdx; m < k; m++) markSeg(m, 'bhav');
          const endSeg = segments[k - 1]!;
          bhavPaisePerQuintal = {
            value: rupeesToPaise(seg.numberValue!),
            source: 'voice',
            confidence: seg.confidence,
            spans: [{ start: seg.start, end: endSeg.end, text: rawText.slice(seg.start, endSeg.end), kind: seg.confidence === 'fuzzy' ? 'fuzzy' : 'matched', slot: 'bhav' }],
          };
          matchedCategories.add('bhav');
          break;
        }
      }
    }
  }

  // Step 8: UPI hint
  let upiHint = false;
  for (let sIdx = 0; sIdx < segments.length; sIdx++) {
    if (consumedSegs.has(sIdx)) continue;
    const seg = segments[sIdx]!;
    if (seg.kind === 'keyword' && seg.keyword === 'upi') {
      upiHint = true;
      markSeg(sIdx, 'upi');
      matchedCategories.add('upi');
    }
  }

  // Step 8.5: Previous balance / arrears ("pichhla 5000 baaki")
  let previousBalancePaise: ParsedDeal['previousBalancePaise'];
  for (let sIdx = 0; sIdx < segments.length; sIdx++) {
    if (consumedSegs.has(sIdx)) continue;
    const seg = segments[sIdx]!;
    if (seg.kind === 'keyword' && seg.keyword === 'prev_balance') {
      markSeg(sIdx, 'previous_balance');
      let numSeg: TaggedSegment | undefined;
      if (segments[sIdx + 1] && !consumedSegs.has(sIdx + 1) && segments[sIdx + 1]!.kind === 'number') {
        numSeg = segments[sIdx + 1]!;
        markSeg(sIdx + 1, 'previous_balance');
        if (segments[sIdx + 2] && !consumedSegs.has(sIdx + 2) && segments[sIdx + 2]!.kind === 'keyword' && segments[sIdx + 2]!.keyword === 'prev_balance') {
          markSeg(sIdx + 2, 'previous_balance');
        }
      } else if (sIdx > 0 && !consumedSegs.has(sIdx - 1) && segments[sIdx - 1]!.kind === 'number') {
        numSeg = segments[sIdx - 1]!;
        markSeg(sIdx - 1, 'previous_balance');
      }
      if (numSeg) {
        previousBalancePaise = {
          value: rupeesToPaise(numSeg.numberValue!),
          source: 'voice',
          confidence: numSeg.confidence,
          spans: [{ start: seg.start, end: numSeg.end, text: rawText.slice(Math.min(seg.start, numSeg.start), Math.max(seg.end, numSeg.end)), kind: 'matched', slot: 'previous_balance' }],
        };
        ambiguities.push({
          field: 'previous_balance',
          messageHi: `पिछला बाकी ₹${numSeg.numberValue} बोला गया है — खातों से मिलान कर नकद/बकाया में दर्ज करें।`,
          messageEn: `Previous balance ₹${numSeg.numberValue} mentioned — verify against Khata before settling.`,
        });
      }
    }
  }

  // Step 9: Ambiguous bare number following commodity (when weight not found)
  if (!weightGrams && commIdx !== -1) {
    for (let sIdx = commIdx + 1; sIdx < segments.length; sIdx++) {
      if (consumedSegs.has(sIdx)) continue;
      const seg = segments[sIdx]!;
      if (seg.kind === 'number') {
        ambiguities.push({
          field: 'weight',
          messageHi: `"${seg.rawText}" क्विंटल है या किलो? इकाई बोलिए।`,
          messageEn: `Is "${seg.rawText}" quintals or kilos? Specify the unit.`,
        });
        break;
      }
      if (seg.kind === 'keyword') break;
    }
  }

  // Step 10: Missing required fields
  const missingRequired: ParsedDeal['missingRequired'] = [];
  if (!farmerSlot) missingRequired.push('farmer');
  if (!commoditySlot) missingRequired.push('commodity');
  if (!weightGrams) missingRequired.push('weight');
  if (!bhavPaisePerQuintal) missingRequired.push('bhav');

  // Step 11: Unparsed tokens & unresolved numeric token blocking
  const unparsedTokens: ParsedDeal['unparsedTokens'] = [];
  let hasUnresolvedNumericTokens = false;
  for (let sIdx = 0; sIdx < segments.length; sIdx++) {
    if (consumedSegs.has(sIdx)) continue;
    const seg = segments[sIdx]!;
    if (seg.kind === 'number') {
      hasUnresolvedNumericTokens = true;
      ambiguities.push({
        field: 'unresolved_amount',
        messageHi: `अस्पष्ट संख्या "${seg.rawText}" का उद्देश्य स्पष्ट नहीं है — जाँच करें।`,
        messageEn: `Unresolved numerical token "${seg.rawText}" could affect settlement — resolve before confirming.`,
      });
    }
    unparsedTokens.push({ text: seg.rawText, start: seg.start, end: seg.end });
    spans.push({ start: seg.start, end: seg.end, text: seg.rawText, kind: 'unparsed' });
  }

  spans.sort((a, b) => a.start - b.start);

  return {
    rawText,
    normalisedText,
    ...(farmerSlot ? { farmer: farmerSlot } : {}),
    ...(commoditySlot ? { commodity: commoditySlot } : {}),
    ...(weightGrams ? { weightGrams } : {}),
    ...(bhavPaisePerQuintal ? { bhavPaisePerQuintal } : {}),
    ...(bagsSlot ? { bags: bagsSlot } : {}),
    deductions,
    cashAdvancesPaise,
    ...(previousBalancePaise ? { previousBalancePaise } : {}),
    ...(unresolvedCharges.length > 0 ? { unresolvedCharges } : {}),
    ...(hasUnresolvedNumericTokens ? { hasUnresolvedNumericTokens } : {}),
    upiHint,
    ...(villageHint ? { village: { value: villageHint, source: 'voice', confidence: 'exact', spans: [] } } : {}),
    confusableWarnings: [...new Set(confusableWarnings)],
    fuzzyTokens: [...new Set(fuzzyTokens)],
    ambiguities,
    missingRequired,
    spans,
    unparsedTokens,
    matchedCategories: [...matchedCategories],
  };
}

/**
 * Deterministic Hindi/Hinglish deal parser supporting multi-line utterances and inline corrections.
 */
export function parseDeal(rawText: string, ctx: ParseContext): ParsedDeal {
  const lines = rawText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  if (lines.length <= 1) {
    return parseSingleDeal(rawText, ctx);
  }

  const acc = parseSingleDeal(lines[0]!, ctx);
  let draft: DraftDealState = {
    farmerId: acc.farmer?.matchedFarmerId,
    commodity: acc.commodity?.value,
    grams: acc.weightGrams?.value,
    bhavPaisePerQuintal: acc.bhavPaisePerQuintal?.value,
    bags: acc.bags?.value,
    cashAdvancesPaise: acc.cashAdvancesPaise.map((c) => c.value),
    overrides: { ...acc.deductions },
    cashAtSettlementPaise: 0,
  };

  for (let idx = 1; idx < lines.length; idx++) {
    const line = lines[idx]!;
    if (isCorrectionUtterance(line)) {
      const res = applyCorrection(draft, line, ctx);
      if (res.applied) {
        draft = res.draft;
        if (draft.village && acc.farmer) {
          const reMatch = matchFarmer(acc.farmer.value, ctx.farmers, draft.village);
          acc.village = { value: draft.village, source: 'voice', confidence: 'exact', spans: [] };
          acc.farmer = {
            ...acc.farmer,
            matchedFarmerId: reMatch.matchedFarmerId,
            candidates: reMatch.candidates,
            villageHint: draft.village,
          };
          if (reMatch.matchedFarmerId) {
            acc.ambiguities = acc.ambiguities.filter((a) => a.field !== 'farmer');
          }
        }
        if (draft.bhavPaisePerQuintal !== undefined) {
          acc.bhavPaisePerQuintal = {
            value: draft.bhavPaisePerQuintal,
            source: 'voice',
            confidence: 'exact',
            spans: acc.bhavPaisePerQuintal?.spans ?? [],
          };
        }
        if (draft.grams !== undefined) {
          acc.weightGrams = {
            value: draft.grams,
            source: 'voice',
            confidence: 'exact',
            spans: acc.weightGrams?.spans ?? [],
          };
        }
        acc.cashAdvancesPaise = draft.cashAdvancesPaise.map((v) => ({
          value: v,
          source: 'voice',
          confidence: 'exact',
          spans: [],
        }));
        const nextDeductions: Record<string, ParsedDeduction> = {};
        for (const [k, ov] of Object.entries(draft.overrides)) {
          const existing = acc.deductions[k];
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
        acc.deductions = nextDeductions;
        continue;
      }
    }

    const lineParsed = parseSingleDeal(line, ctx);
    if (lineParsed.farmer && !acc.farmer) acc.farmer = lineParsed.farmer;
    if (lineParsed.village) {
      acc.village = lineParsed.village;
      if (acc.farmer) {
        const reMatch = matchFarmer(acc.farmer.value, ctx.farmers, lineParsed.village.value);
        acc.farmer = {
          ...acc.farmer,
          matchedFarmerId: reMatch.matchedFarmerId,
          candidates: reMatch.candidates,
          villageHint: lineParsed.village.value,
        };
        if (reMatch.matchedFarmerId) {
          acc.ambiguities = acc.ambiguities.filter((a) => a.field !== 'farmer');
        }
      }
    }
    if (lineParsed.commodity) acc.commodity = lineParsed.commodity;
    if (lineParsed.weightGrams) acc.weightGrams = lineParsed.weightGrams;
    if (lineParsed.bhavPaisePerQuintal) acc.bhavPaisePerQuintal = lineParsed.bhavPaisePerQuintal;
    if (lineParsed.bags) acc.bags = lineParsed.bags;
    if (lineParsed.cashAdvancesPaise.length > 0) {
      acc.cashAdvancesPaise = [...acc.cashAdvancesPaise, ...lineParsed.cashAdvancesPaise];
    }
    if (lineParsed.previousBalancePaise) acc.previousBalancePaise = lineParsed.previousBalancePaise;
    if (lineParsed.unresolvedCharges) {
      acc.unresolvedCharges = [...(acc.unresolvedCharges ?? []), ...lineParsed.unresolvedCharges];
    }
    if (lineParsed.hasUnresolvedNumericTokens) acc.hasUnresolvedNumericTokens = true;
    acc.deductions = { ...acc.deductions, ...lineParsed.deductions };
    acc.upiHint = acc.upiHint || lineParsed.upiHint;
    acc.ambiguities = [...acc.ambiguities, ...lineParsed.ambiguities];
    acc.unparsedTokens = [...acc.unparsedTokens, ...lineParsed.unparsedTokens];
    acc.fuzzyTokens = [...new Set([...acc.fuzzyTokens, ...lineParsed.fuzzyTokens])];
    acc.confusableWarnings = [...new Set([...acc.confusableWarnings, ...lineParsed.confusableWarnings])];
    acc.matchedCategories = [...new Set([...acc.matchedCategories, ...lineParsed.matchedCategories])];

    draft = {
      farmerId: acc.farmer?.matchedFarmerId,
      commodity: acc.commodity?.value,
      grams: acc.weightGrams?.value,
      bhavPaisePerQuintal: acc.bhavPaisePerQuintal?.value,
      bags: acc.bags?.value,
      cashAdvancesPaise: acc.cashAdvancesPaise.map((c) => c.value),
      overrides: { ...acc.deductions },
      cashAtSettlementPaise: 0,
    };
  }

  const missing: ParsedDeal['missingRequired'] = [];
  if (!acc.farmer) missing.push('farmer');
  if (!acc.commodity) missing.push('commodity');
  if (!acc.weightGrams) missing.push('weight');
  if (!acc.bhavPaisePerQuintal) missing.push('bhav');
  acc.missingRequired = missing;
  acc.rawText = rawText;
  acc.normalisedText = normaliseText(rawText);
  return acc;
}
