import { DEFAULT_COMMODITIES, DEFAULT_INDORE_RATE_CARD } from '../ratecard.js';
import type { Confidence, DeductionHead, RateCard } from '../types.js';
import {
  buildDevaLooseMap,
  damerauLevenshtein,
  lookupDevanagariWithFallback,
  lookupLatinExact,
  lookupLatinWithFuzzy,
  normaliseDevanagariSpelling,
  normaliseLatinSpelling,
  warmFuzzyIndex,
  type FuzzyLookupEntry,
} from './fuzzy.js';
import type { RawToken } from './normalise.js';
import { parseNumberPhraseAt } from './numbers.js';

export interface DarHeadDictEntry {
  key: string;
  latinAliases: string[];
  devaAliases: string[];
  contextualLatin?: string[];
  contextualDeva?: string[];
}

/**
 * Offline dictionary covering every seeded Rate Card / Dar head in
 * DEFAULT_INDORE_RATE_CARD (29 heads) with Latin/Hinglish & Devanagari aliases
 * plus contextual ASR homophones. Custom user-added heads on the active RateCard
 * are indexed dynamically alongside this table.
 */
export const DAR_HEAD_DICTIONARY: ReadonlyArray<DarHeadDictEntry> = [
  {
    key: 'hamali',
    latinAliases: ['hamali', 'hammali', 'hamali charge'],
    devaAliases: ['हमाली', 'ह्माली', 'हम्माली'],
    contextualDeva: ['हमारी'],
  },
  {
    key: 'tulai',
    latinAliases: ['tulai', 'tolai', 'taulai', 'tulai charge'],
    devaAliases: ['तुलाई', 'तोलाई', 'तौलाई', 'तुलायी'],
    contextualDeva: ['दुलाई', 'तुलाय'],
  },
  {
    key: 'aadhat',
    latinAliases: ['aadhat', 'adhat', 'arhat', 'aarhat', 'commission'],
    devaAliases: ['आढ़त', 'आढत', 'आढ़त', 'अढ़त', 'अढत', 'आड़त', 'आडत', 'कमीशन', 'कमिसन'],
    contextualDeva: ['आदत', 'अदालत'],
  },
  {
    key: 'bardana',
    latinAliases: ['bardana', 'bardaana', 'bori', 'katta', 'khatta', 'bag', 'bags'],
    devaAliases: ['बारदाना', 'बरदाना', 'बोरी', 'बोरे', 'बोरियां', 'बोरियाँ', 'कट्टा', 'कट्टे', 'बैग', 'बैग्स'],
  },
  {
    key: 'mandi_fee',
    latinAliases: ['mandi shulk', 'mandi fee', 'mandi fees', 'mandi tax'],
    devaAliases: ['मंडी शुल्क', 'मंडी फीस', 'मंडी टैक्स'],
  },
  {
    key: 'utarai',
    latinAliases: ['utarai', 'utraai', 'utrai', 'unloading'],
    devaAliases: ['उतराई', 'उतरायी', 'उतराइ', 'उतरई'],
  },
  {
    key: 'chhanai',
    latinAliases: ['chhanai', 'chanaai', 'chhannai', 'safai', 'safaai', 'cleaning'],
    devaAliases: ['छनाई', 'छनायी', 'छनाइ', 'सफाई', 'सफ़ाई', 'सफाइ', 'छंटाई', 'छँटाई'],
  },
  {
    key: 'bharai',
    latinAliases: ['bharai', 'bharaai', 'bharayi', 'bagging'],
    devaAliases: ['भराई', 'भरायी', 'भराइ', 'बोरा भराई'],
  },
  {
    key: 'warai',
    latinAliases: ['warai', 'waraai', 'varai', 'varaai'],
    devaAliases: ['वराई', 'वरायी', 'वराइ', 'वाड़ाई'],
  },
  {
    key: 'silai',
    latinAliases: ['silai', 'silaai', 'silayi', 'stitching'],
    devaAliases: ['सिलाई', 'सिलायी', 'सिलाइ', 'बोरा सिलाई'],
  },
  {
    key: 'ladai',
    latinAliases: ['ladai', 'ladaai', 'ladayi', 'loading'],
    devaAliases: ['लदाई', 'लदायी', 'लदाइ'],
    contextualDeva: ['लड़ाई'],
  },
  {
    key: 'thappi',
    latinAliases: ['thappi', 'chattai', 'chatai', 'stacking'],
    devaAliases: ['थप्पी', 'थप्पि', 'चट्टाई', 'चटाई', 'थप्पी चट्टाई'],
  },
  {
    key: 'dharmakanta',
    latinAliases: [
      'dharmakanta',
      'dharamkanta',
      'dharam kanta',
      'dharm kanta',
      'weighbridge',
      'kanta',
      'kaanta',
      'kanta parchi',
    ],
    devaAliases: [
      'धर्मकांटा',
      'धर्मकाँटा',
      'धर्म कांटा',
      'धरम कांटा',
      'धरमकांटा',
      'कांटा',
      'काँटा',
      'कांटा पर्ची',
      'तौल कांटा',
    ],
  },
  {
    key: 'bora_wajan',
    latinAliases: ['bora wajan', 'bori wajan', 'bora vajan', 'bori vajan', 'tare', 'tare weight', 'bardana wajan'],
    devaAliases: ['बोरा वजन', 'बोरी वजन', 'बोरा वज़न', 'बोरी वज़न', 'बारदाना वजन', 'बोरा कांटा'],
  },
  {
    key: 'karda',
    latinAliases: ['karda', 'kardaa', 'batav', 'bataav', 'batta'],
    devaAliases: ['करदा', 'करड़ा', 'कड़दा', 'खड़दा', 'बटाव', 'बट्टा'],
  },
  {
    key: 'nami_katoti',
    latinAliases: ['nami', 'nami katoti', 'moisture', 'moisture cut', 'geela'],
    devaAliases: ['नमी', 'नमी कटौती', 'गीला', 'गीलापन', 'मॉइस्चर'],
  },
  {
    key: 'sookha',
    latinAliases: ['sookha', 'sukha', 'chheejan', 'chhijan', 'dryage', 'shrinkage'],
    devaAliases: ['सूखा', 'सुखा', 'छीजन', 'सूखा कटौती'],
  },
  {
    key: 'namoona',
    latinAliases: ['namoona', 'namuna', 'sample', 'sample cut', 'namoona katoti'],
    devaAliases: ['नमूना', 'नमुना', 'नमूना कटौती', 'सैंपल'],
  },
  {
    key: 'rdf',
    latinAliases: ['rdf', 'hrdf', 'gramin vikas', 'gramin vikas shulk'],
    devaAliases: ['आरडीएफ', 'एचआरडीएफ', 'ग्रामीण विकास', 'ग्रामीण विकास शुल्क'],
  },
  {
    key: 'kkf',
    latinAliases: ['kkf', 'krishak kalyan', 'krishak kalyan kosh', 'kisan kalyan'],
    devaAliases: ['केकेएफ', 'कृषक कल्याण', 'कृषक कल्याण कोष', 'कृषक कल्याण शुल्क'],
  },
  {
    key: 'vikas',
    latinAliases: ['vikas shulk', 'vikas cess', 'vikas fee'],
    devaAliases: ['विकास शुल्क', 'विकास सेस'],
    // "vikas" is also a personal name; only treat bare "vikas" as Dar head with deduction/number cues.
    contextualLatin: ['vikas'],
    contextualDeva: ['विकास'],
  },
  {
    key: 'cow_welfare',
    latinAliases: ['gaushala', 'goshala', 'cow welfare', 'cow cess', 'nirashrit', 'nirashrit shulk'],
    devaAliases: ['गौशाला', 'गोशाला', 'गौशाला शुल्क', 'निराश्रित', 'निराश्रित शुल्क'],
  },
  {
    key: 'awaaz',
    latinAliases: ['awaaz', 'awaz', 'awaaz fund', 'awaz fund'],
    devaAliases: ['आवाज', 'आवाज़', 'आवाज फंड', 'आवाज़ फंड'],
  },
  {
    key: 'kasar',
    latinAliases: ['kasar', 'kassar', 'cash discount', 'chhoot'],
    devaAliases: ['कसर', 'नकद छूट', 'छूट'],
  },
  {
    key: 'munimi',
    latinAliases: ['munimi', 'muneemi', 'tahrir', 'tehreer', 'tahreer', 'writing fee'],
    devaAliases: ['मुनीमी', 'मुनिमी', 'मुनीमि', 'तहरीर', 'तहरिर'],
  },
  {
    key: 'dharmada',
    latinAliases: ['dharmada', 'dharamada', 'dharmda', 'charity'],
    devaAliases: ['धर्मादा', 'धरमादा', 'धर्माधा'],
  },
  {
    key: 'dalali',
    latinAliases: ['dalali', 'dalaali', 'dalal', 'brokerage'],
    devaAliases: ['दलाली', 'दलाल', 'दलाल शुल्क', 'ब्रोकरेज'],
  },
  {
    key: 'peshgi',
    latinAliases: ['peshgi katauti', 'peshgi katoti', 'peshgi byaj', 'peshgi fee'],
    devaAliases: ['पेशगी कटौती', 'पेशगी ब्याज', 'अग्रिम कटौती'],
    // Bare "peshgi" is cash advance by default unless peshgi head is enabled on rate card without "diya".
    contextualLatin: ['peshgi'],
    contextualDeva: ['पेशगी'],
  },
  {
    key: 'gst_rcm',
    latinAliases: ['gst', 'gst rcm', 'rcm'],
    devaAliases: ['जीएसटी', 'जीएसटी आरसीएम', 'आरसीएम'],
  },
];

export const DAR_DICT_BY_KEY = new Map<string, DarHeadDictEntry>(
  DAR_HEAD_DICTIONARY.map((entry) => [entry.key, entry]),
);

const STOP_CUSTOM_LABEL_WORDS = new Set([
  'fee',
  'fees',
  'shulk',
  'tax',
  'cess',
  'fund',
  'charge',
  'charges',
  'cut',
  'deduction',
  'discount',
  'per',
  'of',
  'weight',
  'bag',
  'bags',
  'quintal',
  'flat',
  'sample',
  'cotton',
  'tobacco',
  'rcm',
  'writing',
  'and',
  'or',
  'शुल्क',
  'कटौती',
  'फंड',
  'सेस',
  'टैक्स',
  'फीस',
  'वजन',
  'प्रति',
  'ब्याज',
  'अग्रिम',
  'तथा',
  'और',
  'नकद',
  'छूट',
  'व',
]);

const COMMODITY_WORDS = new Set<string>(
  DEFAULT_COMMODITIES.flatMap((c) => [
    c.key,
    c.labelEn.toLowerCase(),
    c.labelHi.normalize('NFC'),
    ...c.aliases.map((a) => a.normalize('NFC').toLowerCase()),
  ]),
);

const CONTEXT_CTRL_TOKENS = new Set([
  'nahi',
  'mat',
  'hata',
  'hatao',
  'rupaye',
  'rupya',
  'rupees',
  'rs',
  'quintal',
  'kilo',
  'kg',
  'gram',
  'grams',
  'gm',
  'bori',
  'bag',
  'percent',
  'pratishat',
  'kar',
  'kardo',
  'rakh',
  '%',
  '₹',
  'नहीं',
  'नही',
  'मत',
  'हटा',
  'रुपये',
  'रुपया',
  'रुपए',
  'क्विंटल',
  'किलो',
  'ग्राम',
  'बोरी',
  'प्रतिशत',
  'कर',
  'रख',
]);

const REMOVE_BEFORE_TOKENS = new Set(['bina', 'nahi', 'mat', 'बिना', 'बगैर', 'नहीं', 'मत']);
const GAVE_TOKENS = new Set(['diya', 'diye', 'de', 'दिया', 'दिए', 'दी', 'दिये']);

export interface MultiWordDarEntry {
  words: string[];
  headKey: string;
}

export interface DarHeadIndex {
  allHeadKeys: Set<string>;
  multiWordByFirst: Map<string, MultiWordDarEntry[]>;
  latinEntries: FuzzyLookupEntry<string>[];
  latinExactMap: Map<string, string>;
  devaMap: Map<string, string>;
  devaLooseMap: Map<string, string>;
  contextualLatinMap: Map<string, string>;
  contextualDevaMap: Map<string, string>;
}

function addAliasTerm(
  term: string,
  headKey: string,
  multiWordList: MultiWordDarEntry[],
  latinEntries: FuzzyLookupEntry<string>[],
  latinExactMap: Map<string, string>,
  devaMap: Map<string, string>,
  seenTerms: Set<string>,
): void {
  const nfc = term.normalize('NFC').toLowerCase().trim();
  if (!nfc || seenTerms.has(`${headKey}:${nfc}`)) return;
  seenTerms.add(`${headKey}:${nfc}`);

  if (nfc.includes(' ')) {
    const words = nfc.split(/\s+/).filter(Boolean);
    if (words.length > 1) {
      multiWordList.push({ words, headKey });
    }
    return;
  }

  if (/^[a-z]+$/.test(nfc)) {
    if (!latinExactMap.has(nfc)) {
      latinExactMap.set(nfc, headKey);
    }
    latinEntries.push({
      rawKey: nfc,
      normKey: normaliseLatinSpelling(nfc),
      value: headKey,
    });
  } else {
    if (!devaMap.has(nfc)) {
      devaMap.set(nfc, headKey);
    }
  }
}

function buildDarHeadIndexUncached(heads: DeductionHead[]): DarHeadIndex {
  const allHeadKeys = new Set<string>();
  const multiWordList: MultiWordDarEntry[] = [];
  const latinEntries: FuzzyLookupEntry<string>[] = [];
  const latinExactMap = new Map<string, string>();
  const devaMap = new Map<string, string>();
  const contextualLatinMap = new Map<string, string>();
  const contextualDevaMap = new Map<string, string>();
  const seenTerms = new Set<string>();

  for (const entry of DAR_HEAD_DICTIONARY) {
    allHeadKeys.add(entry.key);
    for (const a of entry.latinAliases) {
      addAliasTerm(a, entry.key, multiWordList, latinEntries, latinExactMap, devaMap, seenTerms);
    }
    for (const a of entry.devaAliases) {
      addAliasTerm(a, entry.key, multiWordList, latinEntries, latinExactMap, devaMap, seenTerms);
    }
    for (const a of entry.contextualLatin ?? []) {
      contextualLatinMap.set(a.normalize('NFC').toLowerCase(), entry.key);
    }
    for (const a of entry.contextualDeva ?? []) {
      contextualDevaMap.set(a.normalize('NFC').toLowerCase(), entry.key);
    }
  }

  for (const h of heads) {
    allHeadKeys.add(h.key);
    if (DAR_DICT_BY_KEY.has(h.key)) continue;

    // Index custom user-added rate-card heads dynamically
    const cleanKey = h.key.replace(/^custom_/, '').replace(/_/g, ' ').trim();
    if (cleanKey.length >= 2 && !STOP_CUSTOM_LABEL_WORDS.has(cleanKey.toLowerCase())) {
      addAliasTerm(cleanKey, h.key, multiWordList, latinEntries, latinExactMap, devaMap, seenTerms);
    }
    for (const label of [h.labelEn, h.labelHi]) {
      const cleaned = label
        .replace(/\(.*?\)/g, ' ')
        .replace(/[—\-/,|]+/g, ' | ')
        .split('|')
        .map((part) => part.trim())
        .filter(Boolean);
      for (const phrase of cleaned) {
        const words = phrase
          .normalize('NFC')
          .toLowerCase()
          .split(/\s+/)
          .filter((w) => w.length >= 2 && !STOP_CUSTOM_LABEL_WORDS.has(w) && !COMMODITY_WORDS.has(w));
        if (words.length === 1) {
          addAliasTerm(words[0]!, h.key, multiWordList, latinEntries, latinExactMap, devaMap, seenTerms);
        } else if (words.length > 1 && words.length <= 4) {
          addAliasTerm(words.join(' '), h.key, multiWordList, latinEntries, latinExactMap, devaMap, seenTerms);
        }
      }
    }
  }

  // Sort multi-word patterns longest first so 3-word phrases win over 2-word prefixes
  multiWordList.sort((a, b) => b.words.length - a.words.length);
  const multiWordByFirst = new Map<string, MultiWordDarEntry[]>();
  for (const mw of multiWordList) {
    const first = mw.words[0];
    if (!first) continue;
    const arr = multiWordByFirst.get(first);
    if (arr) arr.push(mw);
    else multiWordByFirst.set(first, [mw]);
  }

  const devaLooseMap = buildDevaLooseMap(devaMap.entries(), (k) => k);
  warmFuzzyIndex(latinEntries);

  return {
    allHeadKeys,
    multiWordByFirst,
    latinEntries,
    latinExactMap,
    devaMap,
    devaLooseMap,
    contextualLatinMap,
    contextualDevaMap,
  };
}

const DEFAULT_DAR_INDEX = buildDarHeadIndexUncached(DEFAULT_INDORE_RATE_CARD.heads);
const CUSTOM_HEADS_CACHE = new WeakMap<DeductionHead[], DarHeadIndex>();

export function buildDarHeadIndex(rateCard: Pick<RateCard, 'heads'> = DEFAULT_INDORE_RATE_CARD): DarHeadIndex {
  if (rateCard.heads === DEFAULT_INDORE_RATE_CARD.heads) {
    return DEFAULT_DAR_INDEX;
  }
  const cached = CUSTOM_HEADS_CACHE.get(rateCard.heads);
  if (cached) return cached;
  const built = buildDarHeadIndexUncached(rateCard.heads);
  CUSTOM_HEADS_CACHE.set(rateCard.heads, built);
  return built;
}

export interface DarHeadMatchResult {
  headKey: string;
  consumed: number;
  confidence: Confidence;
  fuzzyTokens: string[];
}

function matchContextualDarAt(
  tokens: RawToken[],
  idx: number,
  index: DarHeadIndex,
  rateCard: RateCard,
): DarHeadMatchResult | null {
  const cur = tokens[idx];
  if (!cur) return null;

  const headKey =
    index.contextualLatinMap.get(cur.norm) ?? index.contextualDevaMap.get(cur.norm);
  if (!headKey) return null;

  const prevNorm = idx > 0 ? tokens[idx - 1]!.norm : '';
  const nextTok = tokens[idx + 1];
  const next2Tok = tokens[idx + 2];

  const prevIsRemove = REMOVE_BEFORE_TOKENS.has(prevNorm);
  const prevIsRateUnit = new Set([
    '%',
    'percent',
    'pratishat',
    'rupaye',
    'rupya',
    'rupees',
    'rs',
    'प्रतिशत',
    'रुपये',
    'रुपया',
    'रुपए',
  ]).has(prevNorm);
  const nextIsNum = Boolean(nextTok && parseNumberPhraseAt(tokens, idx + 1, true));
  const nextIsCtrl = Boolean(nextTok && CONTEXT_CTRL_TOKENS.has(nextTok.norm));
  const next2IsCtrlOrNum = Boolean(
    next2Tok &&
      (CONTEXT_CTRL_TOKENS.has(next2Tok.norm) || Boolean(parseNumberPhraseAt(tokens, idx + 2, true))),
  );

  // Special disambiguation for `peshgi`: cash advance unless peshgi head is enabled on rate card without "diya"
  if (headKey === 'peshgi') {
    const cardHead = rateCard.heads.find((h) => h.key === 'peshgi');
    const prevWasNum = idx > 0 && Boolean(parseNumberPhraseAt(tokens, idx - 1, true));
    const nearGave =
      GAVE_TOKENS.has(prevNorm) ||
      (nextTok && GAVE_TOKENS.has(nextTok.norm)) ||
      (next2Tok && GAVE_TOKENS.has(next2Tok.norm));
    if (!cardHead?.enabled || prevWasNum || nearGave) {
      return null;
    }
    if (prevIsRemove || nextIsNum || nextIsCtrl) {
      return {
        headKey: 'peshgi',
        consumed: 1,
        confidence: 'exact',
        fuzzyTokens: [],
      };
    }
    return null;
  }

  // `vikas` / ASR homophones (`हमारी`, `दुलाई`, `लड़ाई`, etc.): require deduction context
  if (
    prevIsRemove ||
    prevIsRateUnit ||
    nextIsNum ||
    nextIsCtrl ||
    (nextTok && ['ka', 'ki', 'ke', 'का', 'की', 'के'].includes(nextTok.norm) && next2IsCtrlOrNum)
  ) {
    const isExactTerm = headKey === 'vikas';
    return {
      headKey,
      consumed: 1,
      confidence: isExactTerm ? 'exact' : 'fuzzy',
      fuzzyTokens: isExactTerm ? [] : [cur.raw],
    };
  }
  return null;
}

/**
 * Match a Rate Card / Dar head at `tokens[idx]`, supporting all 29 seeded heads,
 * custom user-added heads in `rateCard.heads`, multi-word phrases, Devanagari/Latin
 * fuzzy spelling, and contextual ASR homophones.
 */
export function matchDarHeadAt(
  tokens: RawToken[],
  idx: number,
  rateCard: RateCard = DEFAULT_INDORE_RATE_CARD,
  exactOnly = false,
): DarHeadMatchResult | null {
  const index = buildDarHeadIndex(rateCard);
  const firstTok = tokens[idx];
  if (!firstTok || firstTok.isNumeric) return null;

  // 1. Multi-word phrase match first (e.g. "mandi shulk", "bora wajan", "gramin vikas shulk")
  const candidates = index.multiWordByFirst.get(firstTok.norm);
  if (candidates) {
    for (const mw of candidates) {
      if (idx + mw.words.length > tokens.length) continue;
      let ok = true;
      let fuzzyToken: string | undefined;
      for (let j = 0; j < mw.words.length; j++) {
        const tok = tokens[idx + j]!;
        if (tok.norm === mw.words[j]) continue;

        const actual = normaliseDevanagariSpelling(tok.norm);
        const expected = normaliseDevanagariSpelling(mw.words[j]!);
        const actualLen = Array.from(actual).length;
        const expectedLen = Array.from(expected).length;
        if (
          exactOnly ||
          fuzzyToken ||
          !/[\u0900-\u097F]/.test(tok.norm) ||
          actualLen < 3 ||
          expectedLen < 3 ||
          Math.abs(actualLen - expectedLen) > 1 ||
          (actual !== expected && damerauLevenshtein(actual, expected) !== 1)
        ) {
          ok = false;
          break;
        }
        fuzzyToken = tok.raw;
      }
      if (ok) {
        return {
          headKey: mw.headKey,
          consumed: mw.words.length,
          confidence: fuzzyToken ? 'fuzzy' : 'exact',
          fuzzyTokens: fuzzyToken ? [fuzzyToken] : [],
        };
      }
    }
  }

  // 2. Contextual disambiguation ("हमारी 8", "दुलाई 2", "vikas 1%", "bina peshgi ke")
  const ctxHit = matchContextualDarAt(tokens, idx, index, rateCard);
  if (ctxHit) return ctxHit;

  // 3. Single-token Latin / Devanagari lookup
  if (/^[a-z]+$/.test(firstTok.norm)) {
    const exactHitKey = index.latinExactMap.get(firstTok.norm);
    if (exactHitKey) {
      return {
        headKey: exactHitKey,
        consumed: 1,
        confidence: 'exact',
        fuzzyTokens: [],
      };
    }
    const hit = exactOnly
      ? lookupLatinExact(firstTok.norm, index.latinEntries, (k) => k)
      : lookupLatinWithFuzzy(firstTok.norm, index.latinEntries, (k) => k);
    if (hit) {
      return {
        headKey: hit.value,
        consumed: 1,
        confidence: hit.confidence,
        fuzzyTokens: hit.confidence === 'fuzzy' ? [firstTok.raw] : [],
      };
    }
  } else {
    const devaHit = lookupDevanagariWithFallback(
      firstTok.norm,
      index.devaMap,
      exactOnly ? undefined : index.devaLooseMap,
      (k) => k,
      !exactOnly,
      4,
    );
    if (devaHit) {
      return {
        headKey: devaHit.value,
        consumed: 1,
        confidence: devaHit.confidence,
        fuzzyTokens: devaHit.confidence === 'fuzzy' ? [firstTok.raw] : [],
      };
    }
  }

  return null;
}

/**
 * Convenience helper returning true if `headKey` belongs to the known offline Dar
 * dictionary or the provided RateCard's heads.
 */
export function isDarHeadKey(
  key: string | undefined,
  rateCard: Pick<RateCard, 'heads'> = DEFAULT_INDORE_RATE_CARD,
): boolean {
  if (!key) return false;
  return buildDarHeadIndex(rateCard).allHeadKeys.has(key);
}
