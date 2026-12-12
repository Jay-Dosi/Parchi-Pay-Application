export interface NumberWordEntry {
  value: number;
  latin: string[];
  devanagari: string[];
}

export const NUMBER_WORDS_0_99: NumberWordEntry[] = [
  { value: 0, latin: ['shunya', 'zero'], devanagari: ['शून्य'] },
  { value: 1, latin: ['ek', 'one'], devanagari: ['एक'] },
  { value: 2, latin: ['do', 'two'], devanagari: ['दो'] },
  { value: 3, latin: ['teen', 'three'], devanagari: ['तीन'] },
  { value: 4, latin: ['chaar', 'char', 'four'], devanagari: ['चार'] },
  { value: 5, latin: ['paanch', 'panch', 'five'], devanagari: ['पाँच', 'पांच', 'पाच'] },
  { value: 6, latin: ['chhe', 'chheh', 'chhah', 'six'], devanagari: ['छह', 'छः', 'छे', 'छ'] },
  { value: 7, latin: ['saat', 'seven'], devanagari: ['सात'] },
  { value: 8, latin: ['aath', 'eight'], devanagari: ['आठ'] },
  { value: 9, latin: ['nau', 'nine'], devanagari: ['नौ'] },
  { value: 10, latin: ['das', 'ten'], devanagari: ['दस'] },
  { value: 11, latin: ['gyarah', 'eleven'], devanagari: ['ग्यारह'] },
  { value: 12, latin: ['barah', 'twelve'], devanagari: ['बारह'] },
  { value: 13, latin: ['terah', 'thirteen'], devanagari: ['तेरह'] },
  { value: 14, latin: ['chaudah', 'fourteen'], devanagari: ['चौदह'] },
  { value: 15, latin: ['pandrah', 'fifteen'], devanagari: ['पंद्रह', 'पन्द्रह'] },
  { value: 16, latin: ['solah', 'sixteen'], devanagari: ['सोलह'] },
  { value: 17, latin: ['satrah', 'seventeen'], devanagari: ['सत्रह'] },
  { value: 18, latin: ['atharah', 'eighteen'], devanagari: ['अठारह'] },
  { value: 19, latin: ['unnis', 'nineteen'], devanagari: ['उन्नीस'] },
  { value: 20, latin: ['bees', 'twenty'], devanagari: ['बीस'] },
  { value: 21, latin: ['ikkis'], devanagari: ['इक्कीस'] },
  { value: 22, latin: ['baais'], devanagari: ['बाईस'] },
  { value: 23, latin: ['teis'], devanagari: ['तेईस'] },
  { value: 24, latin: ['chaubis'], devanagari: ['चौबीस'] },
  { value: 25, latin: ['pachchis', 'pachis'], devanagari: ['पच्चीस'] },
  { value: 26, latin: ['chhabbis'], devanagari: ['छब्बीस'] },
  { value: 27, latin: ['sattais'], devanagari: ['सत्ताईस'] },
  { value: 28, latin: ['atthais'], devanagari: ['अट्ठाईस', 'अठाईस'] },
  { value: 29, latin: ['untis'], devanagari: ['उनतीस'] },
  { value: 30, latin: ['tees', 'thirty'], devanagari: ['तीस'] },
  { value: 31, latin: ['ikattis'], devanagari: ['इकतीस'] },
  { value: 32, latin: ['battis'], devanagari: ['बत्तीस'] },
  { value: 33, latin: ['taintis'], devanagari: ['तैंतीस'] },
  { value: 34, latin: ['chauntis'], devanagari: ['चौंतीस'] },
  { value: 35, latin: ['paintis'], devanagari: ['पैंतीस'] },
  { value: 36, latin: ['chhattis'], devanagari: ['छत्तीस'] },
  { value: 37, latin: ['saintis'], devanagari: ['सैंतीस'] },
  { value: 38, latin: ['adtis'], devanagari: ['अड़तीस'] },
  { value: 39, latin: ['untalis'], devanagari: ['उनतालीस'] },
  { value: 40, latin: ['chalis', 'forty'], devanagari: ['चालीस'] },
  { value: 41, latin: ['iktalis'], devanagari: ['इकतालीस'] },
  { value: 42, latin: ['bayalis'], devanagari: ['बयालीस', 'बयालिस'] },
  { value: 43, latin: ['taintalis'], devanagari: ['तैंतालीस'] },
  { value: 44, latin: ['chauvalis'], devanagari: ['चौवालीस'] },
  { value: 45, latin: ['paintalis'], devanagari: ['पैंतालीस'] },
  { value: 46, latin: ['chhiyalis'], devanagari: ['छियालीस'] },
  { value: 47, latin: ['saintalis'], devanagari: ['सैंतालीस'] },
  { value: 48, latin: ['adtalis'], devanagari: ['अड़तालीस'] },
  { value: 49, latin: ['unchas'], devanagari: ['उनचास'] },
  { value: 50, latin: ['pachaas', 'pachas', 'fifty'], devanagari: ['पचास'] },
  { value: 51, latin: ['ikyavan'], devanagari: ['इक्यावन'] },
  { value: 52, latin: ['bavan'], devanagari: ['बावन'] },
  { value: 53, latin: ['tirpan'], devanagari: ['तिरपन', 'तिरेपन'] },
  { value: 54, latin: ['chauvan'], devanagari: ['चौवन'] },
  { value: 55, latin: ['pachpan'], devanagari: ['पचपन'] },
  { value: 56, latin: ['chhappan'], devanagari: ['छप्पन'] },
  { value: 57, latin: ['sattavan'], devanagari: ['सत्तावन'] },
  { value: 58, latin: ['atthavan'], devanagari: ['अट्ठावन'] },
  { value: 59, latin: ['unsath'], devanagari: ['उनसठ'] },
  { value: 60, latin: ['saath', 'sixty'], devanagari: ['साठ'] },
  { value: 61, latin: ['iksath'], devanagari: ['इकसठ'] },
  { value: 62, latin: ['basath'], devanagari: ['बासठ'] },
  { value: 63, latin: ['tirsath'], devanagari: ['तिरसठ'] },
  { value: 64, latin: ['chausath'], devanagari: ['चौंसठ'] },
  { value: 65, latin: ['painsath'], devanagari: ['पैंसठ'] },
  { value: 66, latin: ['chhiyasath'], devanagari: ['छियासठ'] },
  { value: 67, latin: ['adsath'], devanagari: ['सड़सठ'] },
  { value: 68, latin: ['athsath'], devanagari: ['अड़सठ'] },
  { value: 69, latin: ['unhattar'], devanagari: ['उनहत्तर'] },
  { value: 70, latin: ['sattar', 'seventy'], devanagari: ['सत्तर'] },
  { value: 71, latin: ['ikhattar'], devanagari: ['इकहत्तर'] },
  { value: 72, latin: ['bahattar'], devanagari: ['बहत्तर'] },
  { value: 73, latin: ['tihattar'], devanagari: ['तिहत्तर'] },
  { value: 74, latin: ['chauhattar'], devanagari: ['चौहत्तर'] },
  { value: 75, latin: ['pachhattar'], devanagari: ['पचहत्तर'] },
  { value: 76, latin: ['chhihattar'], devanagari: ['छिहत्तर'] },
  { value: 77, latin: ['satattar'], devanagari: ['सतहत्तर'] },
  { value: 78, latin: ['athattar'], devanagari: ['अठहत्तर'] },
  { value: 79, latin: ['unyasi'], devanagari: ['उन्यासी'] },
  { value: 80, latin: ['assi', 'eighty'], devanagari: ['अस्सी'] },
  { value: 81, latin: ['ikyasi'], devanagari: ['इक्यासी'] },
  { value: 82, latin: ['bayasi'], devanagari: ['बयासी'] },
  { value: 83, latin: ['tirasi'], devanagari: ['तिरासी'] },
  { value: 84, latin: ['chaurasi'], devanagari: ['चौरासी'] },
  { value: 85, latin: ['pachasi'], devanagari: ['पचासी'] },
  { value: 86, latin: ['chhiyasi'], devanagari: ['छियासी'] },
  { value: 87, latin: ['sattasi'], devanagari: ['सत्तासी'] },
  { value: 88, latin: ['atthasi'], devanagari: ['अट्ठासी'] },
  { value: 89, latin: ['navasi'], devanagari: ['नवासी'] },
  { value: 90, latin: ['nabbe', 'ninety'], devanagari: ['नब्बे'] },
  { value: 91, latin: ['ikyanave'], devanagari: ['इक्यानवे'] },
  { value: 92, latin: ['baanave'], devanagari: ['बानवे'] },
  { value: 93, latin: ['tiranave'], devanagari: ['तिरानवे'] },
  { value: 94, latin: ['chauranave'], devanagari: ['चौरानवे'] },
  { value: 95, latin: ['pachanave'], devanagari: ['पचानवे'] },
  { value: 96, latin: ['chhiyanave'], devanagari: ['छियानवे'] },
  { value: 97, latin: ['sattanave'], devanagari: ['सत्तानवे'] },
  { value: 98, latin: ['atthanave'], devanagari: ['अट्ठानवे'] },
  { value: 99, latin: ['ninyanave'], devanagari: ['निन्यानवे'] },
];

export const ENGLISH_TENS_WORDS = new Set<string>([
  'twenty',
  'thirty',
  'forty',
  'fifty',
  'sixty',
  'seventy',
  'eighty',
  'ninety',
]);

export const ENGLISH_UNIT_WORDS = new Set<string>([
  'one',
  'two',
  'three',
  'four',
  'five',
  'six',
  'seven',
  'eight',
  'nine',
]);

export const MULTIPLIER_WORDS: Array<{ value: number; latin: string[]; devanagari: string[] }> = [
  { value: 100, latin: ['sau', 'hundred'], devanagari: ['सौ'] },
  { value: 1_000, latin: ['hazaar', 'hazar', 'thousand'], devanagari: ['हज़ार', 'हजार'] },
  { value: 100_000, latin: ['lakh', 'laakh'], devanagari: ['लाख'] },
  { value: 10_000_000, latin: ['crore'], devanagari: ['करोड़'] },
];

export type FractionKind = 'standalone' | 'prefix_add' | 'prefix_sub';

export interface FractionWordEntry {
  delta: number;
  kind: FractionKind;
  latin: string[];
  devanagari: string[];
}

export const FRACTION_WORDS: FractionWordEntry[] = [
  // डेढ़ = 1.5 (standalone)
  { delta: 1.5, kind: 'standalone', latin: ['dedh', 'deddh'], devanagari: ['डेढ़', 'डेढ', 'डेड'] },
  // ढाई = 2.5 (standalone)
  { delta: 2.5, kind: 'standalone', latin: ['dhai', 'dhaai', 'dhaayi'], devanagari: ['ढाई', 'ढाइ', 'ढाय'] },
  // आधा = 0.5 (standalone, "half")
  { delta: 0.5, kind: 'standalone', latin: ['aadha', 'aadhi', 'adha', 'adhi'], devanagari: ['आधा', 'आधी', 'अधा'] },
  // सवा = X + 0.25 (prefix, "one quarter more")
  { delta: 0.25, kind: 'prefix_add', latin: ['sava', 'sawa', 'savaa'], devanagari: ['सवा', 'सवाँ'] },
  // साढ़े = X + 0.5 (prefix, "one half more")
  { delta: 0.5, kind: 'prefix_add', latin: ['saade', 'saadhe', 'sadhe', 'saada'], devanagari: ['साढ़े', 'साढे', 'साडे', 'साढ़ा'] },
  // पौने = X − 0.25 (prefix, "one quarter less than X")
  { delta: -0.25, kind: 'prefix_sub', latin: ['paune', 'paun', 'pauna', 'poun'], devanagari: ['पौने', 'पौन', 'पौना', 'पावने'] },
];

export const CONFUSABLE_PAIRS: Array<[string, string]> = [
  ['pandrah', 'pachaas'],
  ['chhe', 'chaar'],
  ['bees', 'tees'],
  ['sattar', 'saath'],
  ['nau', 'no'],
  ['saat', 'sau'],
];

export const CONFUSABLE_WORDS = new Set<string>(
  CONFUSABLE_PAIRS.flatMap(([a, b]) => [a, b]),
);
