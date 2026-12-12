import type { DeductionBasis, DeductionOverrideInput, ParseContext, RateCard, SettlementInputs } from '../types.js';
import { DEFAULT_INDORE_RATE_CARD } from '../ratecard.js';
import { matchDarHeadAt } from './darDictionary.js';
import { lookupLatinWithFuzzy } from './fuzzy.js';
import { DEVANAGARI_KEYWORD_MAP, LATIN_KEYWORD_ENTRIES, type CanonicalKeyword } from './lexicon.js';
import { tokeniseWithSpans } from './normalise.js';
import { parseNumberPhraseAt } from './numbers.js';

export interface DraftDealState {
  farmerId?: string;
  farmerName?: string;
  village?: string;
  commodity?: string;
  grams?: number;
  bhavPaisePerQuintal?: number;
  bags?: number;
  cashAdvancesPaise: number[];
  overrides: Record<string, DeductionOverrideInput>;
  cashAtSettlementPaise: number;
}

export interface CorrectionResult {
  applied: boolean;
  draft: DraftDealState;
  messageHi?: string;
  messageEn?: string;
  needsClarification?: string;
}

const WEIGHT_DEDUCTION_BASES = new Set<DeductionBasis>([
  'per_bag_weight',
  'percent_of_weight',
  'flat_weight',
]);

/**
 * Detect whether an utterance is a voice correction (Flow B).
 */
export function isCorrectionUtterance(rawText: string): boolean {
  const tokens = tokeniseWithSpans(rawText);
  if (tokens.length === 0) return false;

  for (let i = 0; i < tokens.length; i++) {
    const t = tokens[i]!;
    if (t.norm === 'kardo' || t.norm === 'hatao') return true;
    if (
      i + 1 < tokens.length &&
      ((t.norm === 'kar' && tokens[i + 1]!.norm === 'do') ||
        (t.norm === 'rakh' && tokens[i + 1]!.norm === 'do') ||
        (t.norm === 'hata' && tokens[i + 1]!.norm === 'do') ||
        (t.norm === 'कर' && tokens[i + 1]!.norm === 'दो') ||
        (t.norm === 'रख' && tokens[i + 1]!.norm === 'दो') ||
        (t.norm === 'हटा' && tokens[i + 1]!.norm === 'दो'))
    ) {
      return true;
    }
    if (i === 0 && (t.norm === 'gaon' || t.norm === 'gram' || t.norm === 'गाँव' || t.norm === 'गांव' || t.norm === 'ग्राम')) {
      return true;
    }
  }
  return false;
}

function classifyKw(norm: string): CanonicalKeyword | null {
  if (/^[a-z]+$/.test(norm)) {
    const hit = lookupLatinWithFuzzy(norm, LATIN_KEYWORD_ENTRIES, (k) => k);
    return hit ? hit.value : null;
  }
  return DEVANAGARI_KEYWORD_MAP.get(norm) ?? null;
}

/**
 * Apply voice correction (Flow B):
 * - "bhav 4,700 kar do"
 * - "hamali hata do"
 * - "nagad 5000 kar do"
 * - "gaon Depalpur"
 * - "kar do" alone -> "Kya badalna hai?"
 */
export function applyCorrection(
  draft: DraftDealState,
  rawText: string,
  ctx: ParseContext,
): CorrectionResult {
  const tokens = tokeniseWithSpans(rawText);
  const nextDraft: DraftDealState = {
    ...draft,
    cashAdvancesPaise: [...draft.cashAdvancesPaise],
    overrides: { ...draft.overrides },
  };

  if (tokens.length === 0) {
    return { applied: false, draft: nextDraft, needsClarification: 'Kya badalna hai?' };
  }

  // Check `gaon <name>`
  const firstKw = classifyKw(tokens[0]!.norm);
  if (firstKw === 'village') {
    const rest = tokens
      .slice(1)
      .filter((t) => t.norm !== 'kar' && t.norm !== 'do' && t.norm !== 'kardo')
      .map((t) => t.raw)
      .join(' ')
      .trim();
    if (!rest) {
      return { applied: false, draft: nextDraft, needsClarification: 'Kya badalna hai?' };
    }
    nextDraft.village = rest;
    return {
      applied: true,
      draft: nextDraft,
      messageHi: `गाँव ${rest} सेट किया।`,
      messageEn: `Village set to ${rest}.`,
    };
  }

  // Scan for target field/head keyword
  let targetKw: CanonicalKeyword | null = null;
  let targetDarHead: string | null = null;
  let targetIdx = -1;
  let targetEndIdx = -1;
  let isRemove = false;

  const rateCard: RateCard = ctx.rateCard ?? DEFAULT_INDORE_RATE_CARD;
  for (let i = 0; i < tokens.length; i++) {
    const tok = tokens[i]!;
    if (
      tok.norm === 'hatao' ||
      tok.norm === 'mat' ||
      tok.norm === 'bina' ||
      tok.norm === 'बिना' ||
      (tok.norm === 'hata' && tokens[i + 1]?.norm === 'do') ||
      (tok.norm === 'हटा' && tokens[i + 1]?.norm === 'दो')
    ) {
      isRemove = true;
      continue;
    }
    if (tok.norm === 'nahi' || tok.norm === 'नहीं' || tok.norm === 'नही') {
      const hasReplacementNum = tokens.slice(i + 1).some((_, off) => Boolean(parseNumberPhraseAt(tokens, i + 1 + off)));
      if (!hasReplacementNum) {
        isRemove = true;
      }
      continue;
    }
    if (targetKw === null && targetDarHead === null) {
      const darHit = matchDarHeadAt(tokens, i, rateCard);
      if (darHit) {
        targetDarHead = darHit.headKey;
        targetIdx = i;
        targetEndIdx = i + darHit.consumed - 1;
        i += darHit.consumed - 1;
        continue;
      }
      const kw = classifyKw(tok.norm);
      if (kw && (kw === 'bhav' || kw === 'cash' || kw === 'quintal' || kw === 'kilo')) {
        targetKw = kw;
        targetIdx = i;
        targetEndIdx = i;
      }
    }
  }

  if (!targetKw && !targetDarHead) {
    return {
      applied: false,
      draft: nextDraft,
      needsClarification: 'Kya badalna hai?',
    };
  }

  // Handle explicit removal FIRST (before scanning numbers so words like "do" in "hata do" never parse as ₹2!)
  if (isRemove) {
    if (targetKw === 'cash') {
      nextDraft.cashAdvancesPaise = [];
      return {
        applied: true,
        draft: nextDraft,
        messageHi: 'नकद हटा दिया।',
        messageEn: 'Removed cash advance.',
      };
    }
    if (targetDarHead) {
      nextDraft.overrides[targetDarHead] = { removed: true, source: 'voice' };
      const headLabel = rateCard.heads.find((h) => h.key === targetDarHead)?.labelHi ?? targetDarHead;
      return {
        applied: true,
        draft: nextDraft,
        messageHi: `${headLabel} हटा दिया।`,
        messageEn: `Removed ${targetDarHead}.`,
      };
    }
  }

  // Handle multi-part weight corrections (e.g. "43 quintal 20 kilo kar do")
  if (targetKw === 'quintal' || targetKw === 'kilo') {
    let totalGrams = 0;
    let foundWeight = false;
    for (let i = 0; i + 1 < tokens.length; i++) {
      const parsed = parseNumberPhraseAt(tokens, i);
      if (!parsed) continue;
      const unitTok = tokens[i + parsed.consumed];
      if (!unitTok) continue;
      const unitKw = classifyKw(unitTok.norm);
      if (unitKw === 'quintal') {
        totalGrams += Math.round(parsed.value * 100_000);
        foundWeight = true;
        i += parsed.consumed;
      } else if (unitKw === 'kilo') {
        totalGrams += Math.round(parsed.value * 1_000);
        foundWeight = true;
        i += parsed.consumed;
      }
    }
    if (foundWeight && totalGrams > 0) {
      nextDraft.grams = totalGrams;
      const qDisplay = (totalGrams / 100_000).toFixed(2);
      return {
        applied: true,
        draft: nextDraft,
        messageHi: `तौल ${qDisplay} क्विंटल किया।`,
        messageEn: `Weight updated to ${qDisplay} q.`,
      };
    }
  }

  // Parse number in the utterance (preferring any replacement number after "nahi"/"नहीं" in self-corrections)
  let numVal: number | null = null;
  let hasPercent = false;
  let hasQuintal = false;
  let hasFlat = false;
  let hasGram = false;
  let hasKilo = false;
  let sawCorrectionPivot = false;
  for (let i = 0; i < tokens.length; i++) {
    const tNorm = tokens[i]!.norm;
    if (tNorm === 'nahi' || tNorm === 'नहीं' || tNorm === 'नही') {
      sawCorrectionPivot = true;
      continue;
    }
    if (i >= targetIdx && i <= targetEndIdx) continue;
    const parsed = parseNumberPhraseAt(tokens, i);
    if (parsed) {
      if (numVal === null || sawCorrectionPivot) {
        numVal = parsed.value;
        const after1 = tokens[i + parsed.consumed];
        const after2 = tokens[i + parsed.consumed + 1];
        const afterNorms = [after1?.norm, after2?.norm].filter(Boolean) as string[];
        hasPercent = afterNorms.some((n) => n === '%' || classifyKw(n) === 'percent');
        hasQuintal = afterNorms.some((n) => classifyKw(n) === 'quintal');
        hasFlat = afterNorms.some((n) => classifyKw(n) === 'flat_unit');
        hasGram = afterNorms.some((n) => n === 'gram' || n === 'ग्राम' || classifyKw(n) === 'gram_unit');
        hasKilo = afterNorms.some((n) => classifyKw(n) === 'kilo');
        if (sawCorrectionPivot) break;
      }
      i += parsed.consumed - 1;
    }
  }

  if (numVal === null) {
    return {
      applied: false,
      draft: nextDraft,
      needsClarification: 'Kya badalna hai?',
    };
  }

  if (targetKw === 'bhav') {
    nextDraft.bhavPaisePerQuintal = Math.round(numVal * 100);
    return {
      applied: true,
      draft: nextDraft,
      messageHi: `भाव ₹${numVal} किया।`,
      messageEn: `Bhav updated to ₹${numVal}.`,
    };
  }

  if (targetKw === 'cash') {
    nextDraft.cashAdvancesPaise = [Math.round(numVal * 100)];
    return {
      applied: true,
      draft: nextDraft,
      messageHi: `नकद ₹${numVal} किया।`,
      messageEn: `Cash updated to ₹${numVal}.`,
    };
  }

  if (targetKw === 'quintal') {
    nextDraft.grams = Math.round(numVal * 100_000);
    return {
      applied: true,
      draft: nextDraft,
      messageHi: `तौल ${numVal} क्विंटल किया।`,
      messageEn: `Weight updated to ${numVal} q.`,
    };
  }

  if (targetKw === 'kilo') {
    nextDraft.grams = Math.round(numVal * 1_000);
    return {
      applied: true,
      draft: nextDraft,
      messageHi: `तौल ${numVal} किलो किया।`,
      messageEn: `Weight updated to ${numVal} kg.`,
    };
  }

  if (targetDarHead) {
    const cardHead = rateCard.heads.find((h) => h.key === targetDarHead);
    let basis: DeductionBasis = cardHead?.basis ?? 'per_quintal';
    if (hasPercent) {
      basis = basis === 'percent_of_weight' ? 'percent_of_weight' : 'percent_of_gross';
    } else if (hasQuintal) {
      basis = 'per_quintal';
    } else if (hasFlat) {
      basis = 'flat';
    } else if (hasGram || (hasKilo && cardHead && WEIGHT_DEDUCTION_BASES.has(cardHead.basis))) {
      basis = cardHead?.basis === 'per_bag_weight' ? 'per_bag_weight' : 'flat_weight';
    }

    const rate =
      basis === 'per_bag_weight' || basis === 'flat_weight'
        ? Math.round(hasKilo ? numVal * 1000 : numVal)
        : Math.round(numVal * 100);

    nextDraft.overrides[targetDarHead] = {
      enabled: true,
      basis,
      rate,
      removed: false,
      source: 'voice',
    };
    const headLabel = cardHead?.labelHi ?? targetDarHead;
    return {
      applied: true,
      draft: nextDraft,
      messageHi: `${headLabel} बदला।`,
      messageEn: `Updated ${targetDarHead}.`,
    };
  }

  return {
    applied: false,
    draft: nextDraft,
    needsClarification: 'Kya badalna hai?',
  };
}

export function draftToSettlementInputs(draft: DraftDealState): SettlementInputs | null {
  if (!draft.farmerId || !draft.commodity || !draft.grams || !draft.bhavPaisePerQuintal) {
    return null;
  }
  return {
    farmerId: draft.farmerId,
    commodity: draft.commodity,
    grams: draft.grams,
    bhavPaisePerQuintal: draft.bhavPaisePerQuintal,
    ...(draft.bags !== undefined ? { bags: draft.bags } : {}),
    cashAdvancesPaise: draft.cashAdvancesPaise,
    overrides: draft.overrides,
    cashAtSettlementPaise: draft.cashAtSettlementPaise,
  };
}
