import { DEFAULT_COMMODITIES } from '../ratecard.js';
import type { CommodityDef } from '../types.js';
import { buildDevaLooseMap, normaliseLatinSpelling, warmFuzzyIndex, type FuzzyLookupEntry } from './fuzzy.js';

export type CanonicalKeyword =
  | 'quintal'
  | 'kilo'
  | 'bhav'
  | 'hamali'
  | 'tulai'
  | 'aadhat'
  | 'bardana'
  | 'mandi_fee'
  | 'cash'
  | 'gave'
  | 'upi'
  | 'per'
  | 'rupee'
  | 'of'
  | 'remove'
  | 'kar'
  | 'set'
  | 'village'
  | 'percent'
  | 'gram_unit'
  | 'flat_unit'
  | 'bhada'
  | 'prev_balance';

export const KEYWORD_LEXICON: Record<CanonicalKeyword, string[]> = {
  quintal: ['quintal', 'kwintal', 'kwental', 'kvintal', 'kuntal', 'quental', 'kuintal', 'qtl', 'q', 'क्विंटल', 'क्वीन्टल', 'क्वंटल', 'कविंटल', 'कवंटल', 'कुंटल', 'कुवंटल', 'कुइंटल', 'किंटल', 'कंटल', 'क्वि.'],
  kilo: ['kilo', 'kg', 'kilogram', 'किलो', 'केजी', 'किग्रा', 'किलोग्राम'],
  bhav: ['bhav', 'bhaav', 'rate', 'dar', 'price', '@', 'ke bhav se', 'के भाव से', 'भाव', 'रेट', 'दर', 'प्राइस', 'दाम', 'कीमत', 'मोल'],
  hamali: ['hamali', 'hammali', 'हमाली', 'ह्माली', 'हम्माली'],
  tulai: ['tulai', 'tolai', 'taulai', 'तुलाई', 'तोलाई', 'तौलाई', 'तुलायी'],
  aadhat: ['aadhat', 'adhat', 'arhat', 'aarhat', 'commission', 'आढ़त', 'आढत', 'आढ़त', 'अढ़त', 'अढत', 'आड़त', 'आडत', 'कमीशन', 'कमिसन'],
  bardana: ['bardana', 'bardaana', 'bori', 'katta', 'khatta', 'bag', 'bags', 'बारदाना', 'बरदाना', 'बोरी', 'बोरे', 'बोरियां', 'बोरियाँ', 'कट्टा', 'कट्टे', 'बैग', 'बैग्स'],
  mandi_fee: ['mandi shulk', 'mandi fee', 'mandi tax', 'मंडी शुल्क'],
  cash: ['nagad', 'naqad', 'nakad', 'cash', 'advance', 'agrim', 'peshgi', 'नकद', 'नगद', 'नक़द', 'नगदी', 'नकदी', 'रोकड़', 'रोकड़ा', 'कैश', 'केश', 'अग्रिम', 'पेशगी', 'एडवांस', 'अडवांस'],
  gave: ['diya', 'de diya', 'diye', 'दिया', 'दिए', 'दी', 'दिये'],
  upi: ['upi', 'gpay', 'phonepe', 'paytm', 'online', 'यूपीआई', 'जीपे', 'फोनपे', 'फ़ोनपे', 'पेटीएम', 'ऑनलाइन'],
  per: ['per', 'prati', '/', 'ke hisaab se', 'प्रति'],
  rupee: ['rupaye', 'rupya', 'rupees', 'rs', '₹', 'रुपये', 'रुपया', 'रुपय', 'रुपए', 'रुपई'],
  of: ['ka', 'ki', 'ke', 'ko', 'ne', 'का', 'की', 'के', 'को', 'ने'],
  remove: ['nahi', 'mat', 'bina', 'ke bina', 'hata do', 'hatao', 'नहीं', 'मत', 'बिना', 'के बिना', 'हटा दो', 'नही', 'बगैर', 'छोड़ दो', 'माइनस'],
  kar: ['kar', 'कर'],
  set: ['kar do', 'kardo', 'rakh do', 'कर दो', 'रख दो'],
  village: ['gaon', 'gram', 'wale', 'गाँव', 'गांव', 'गाव', 'ग्राम', 'वाले', 'निवासी'],
  percent: ['pratishat', 'percent', 'pratisat', 'fisadi', '%', 'प्रतिशत', 'फीसदी', 'फ़ीसदी', 'पर्सेंट', 'परसेंट', 'परसंट', 'परसैन्ट'],
  gram_unit: ['grams', 'gm', 'g', 'ग्राम'],
  flat_unit: ['flat', 'fixed', 'फ्लैट'],
  bhada: ['bhada', 'bhaada', 'kiraya', 'kiraaya', 'freight', 'भाड़ा', 'भाडा', 'किराया', 'ट्रांसपोर्ट', 'फ़्रेट'],
  prev_balance: ['pichhla', 'pichla', 'purana', 'baaki', 'baki', 'पिछला', 'पुराना', 'बाकी', 'बकाया'],
};

export const MULTI_WORD_KEYWORDS: Array<{ words: string[]; canonical: CanonicalKeyword }> = [
  { words: ['mandi', 'shulk'], canonical: 'mandi_fee' },
  { words: ['mandi', 'fee'], canonical: 'mandi_fee' },
  { words: ['mandi', 'tax'], canonical: 'mandi_fee' },
  { words: ['मंडी', 'शुल्क'], canonical: 'mandi_fee' },
  { words: ['ke', 'bhav', 'se'], canonical: 'bhav' },
  { words: ['के', 'भाव', 'से'], canonical: 'bhav' },
  { words: ['के', 'दर', 'से'], canonical: 'bhav' },
  { words: ['के', 'भाव'], canonical: 'bhav' },
  { words: ['bhav', 'hai'], canonical: 'bhav' },
  { words: ['bhav', 'laga'], canonical: 'bhav' },
  { words: ['rate', 'hai'], canonical: 'bhav' },
  { words: ['भाव', 'है'], canonical: 'bhav' },
  { words: ['रेट', 'है'], canonical: 'bhav' },
  { words: ['ke', 'rate', 'se'], canonical: 'bhav' },
  { words: ['de', 'diya'], canonical: 'gave' },
  { words: ['ke', 'hisaab', 'se'], canonical: 'per' },
  { words: ['ke', 'bina'], canonical: 'remove' },
  { words: ['के', 'बिना'], canonical: 'remove' },
  { words: ['hata', 'do'], canonical: 'remove' },
  { words: ['हटा', 'दो'], canonical: 'remove' },
  { words: ['mat', 'lagao'], canonical: 'remove' },
  { words: ['मत', 'लगाओ'], canonical: 'remove' },
  { words: ['kar', 'do'], canonical: 'set' },
  { words: ['rakh', 'do'], canonical: 'set' },
  { words: ['कर', 'दो'], canonical: 'set' },
  { words: ['रख', 'दो'], canonical: 'set' },
];

export const MULTI_WORD_BY_FIRST_TOKEN: Map<
  string,
  Array<{ words: string[]; canonical: CanonicalKeyword }>
> = (() => {
  const index = new Map<string, Array<{ words: string[]; canonical: CanonicalKeyword }>>();
  for (const mw of MULTI_WORD_KEYWORDS) {
    const first = mw.words[0];
    if (!first) continue;
    const list = index.get(first);
    if (list) list.push(mw);
    else index.set(first, [mw]);
  }
  return index;
})();

export const FILLER_WORDS = new Set<string>([
  'um',
  'uh',
  'matlab',
  'ji',
  'jee',
  'munim',
  'munimji',
  'haan',
  'achha',
  'accha',
  'toh',
  'wo',
  'woh',
  'ye',
  'yeh',
  'aur',
  'and',
  'हाँ',
  'तो',
  'मतलब',
  'जी',
  'मुनीम',
  'मुनिम',
  'अच्छा',
  'वो',
  'यह',
  'और',
  'तथा',
  'फसल',
  'जिंस',
  'जींस',
  'है',
  'हैं',
]);

export const LATIN_KEYWORD_ENTRIES: FuzzyLookupEntry<CanonicalKeyword>[] = [];
export const DEVANAGARI_KEYWORD_MAP = new Map<string, CanonicalKeyword>();
export let DEVANAGARI_KEYWORD_LOOSE_MAP = new Map<string, CanonicalKeyword>();

for (const [canonical, variants] of Object.entries(KEYWORD_LEXICON) as Array<
  [CanonicalKeyword, string[]]
>) {
  for (const v of variants) {
    if (v.includes(' ')) continue;
    const nfc = v.normalize('NFC').toLowerCase();
    if (/^[a-z]+$/.test(nfc)) {
      LATIN_KEYWORD_ENTRIES.push({
        rawKey: nfc,
        normKey: normaliseLatinSpelling(nfc),
        value: canonical,
      });
    } else {
      DEVANAGARI_KEYWORD_MAP.set(nfc, canonical);
    }
  }
}

DEVANAGARI_KEYWORD_LOOSE_MAP = buildDevaLooseMap(DEVANAGARI_KEYWORD_MAP.entries(), (k) => k);

// Eagerly cached default commodity maps are built below at module load.

function buildCommodityMapsUncached(commodities: CommodityDef[]) {
  const latinEntries: FuzzyLookupEntry<string>[] = [];
  const devaMap = new Map<string, string>();
  const multiWordEntries: Array<{ words: string[]; value: string }> = [];

  for (const c of commodities) {
    const allTerms = [c.key, c.labelHi, c.labelEn, ...c.aliases];
    for (const term of allTerms) {
      const nfc = term.normalize('NFC').toLowerCase().trim();
      if (!nfc) continue;
      if (nfc.includes(' ')) {
        const words = nfc.split(/\s+/).filter(Boolean);
        if (words.length > 1) {
          multiWordEntries.push({ words, value: c.key });
        }
        continue;
      }
      if (/^[a-z]+$/.test(nfc)) {
        latinEntries.push({
          rawKey: nfc,
          normKey: normaliseLatinSpelling(nfc),
          value: c.key,
        });
      } else {
        devaMap.set(nfc, c.key);
      }
    }
  }

  const devaLooseMap = buildDevaLooseMap(devaMap.entries(), (c) => c);
  return { latinEntries, devaMap, devaLooseMap, multiWordEntries };
}

const DEFAULT_COMMODITY_MAPS = buildCommodityMapsUncached(DEFAULT_COMMODITIES);
warmFuzzyIndex(LATIN_KEYWORD_ENTRIES);
warmFuzzyIndex(DEFAULT_COMMODITY_MAPS.latinEntries);

export function buildCommodityMaps(commodities: CommodityDef[] = DEFAULT_COMMODITIES) {
  if (commodities === DEFAULT_COMMODITIES) {
    return DEFAULT_COMMODITY_MAPS;
  }
  return buildCommodityMapsUncached(commodities);
}
