import { formatINR } from '../money.js';
import type { ComputedChargeLine, Farmer, PayoutChannel, Settlement } from '../types.js';
import { devanagariToLatin } from './farmerMatch.js';
import { MULTIPLIER_WORDS, NUMBER_WORDS_0_99 } from './numberWords.js';

type SpeechScriptMode = 'hi' | 'hinglish';

interface SpeechLexicon {
  words: Map<number, string>;
  sau: string;
  hazaar: string;
  lakh: string;
  crore: string;
  neg: string;
  rupee: string;
  paisa: string;
  quintal: string;
  kilo: string;
  pratishat: string;
  dashamlav: string;
  andWord: string;
  half: string;
  threeQuarter: string;
  oneQuarter: string;
  oneHalf: string;
  twoQuarter: string;
  twoHalf: string;
}

const DEVA_WORDS = new Map<number, string>();
const LATIN_WORDS = new Map<number, string>();
for (const entry of NUMBER_WORDS_0_99) {
  DEVA_WORDS.set(entry.value, entry.devanagari[0] ?? entry.latin[0]!);
  LATIN_WORDS.set(entry.value, entry.latin[0] ?? entry.devanagari[0]!);
}

const DEVA_LEX: SpeechLexicon = {
  words: DEVA_WORDS,
  sau: MULTIPLIER_WORDS.find((m) => m.value === 100)!.devanagari[0]!,
  hazaar: MULTIPLIER_WORDS.find((m) => m.value === 1_000)!.devanagari[0]!,
  lakh: MULTIPLIER_WORDS.find((m) => m.value === 100_000)!.devanagari[0]!,
  crore: MULTIPLIER_WORDS.find((m) => m.value === 10_000_000)!.devanagari[0]!,
  neg: 'ऋण ',
  rupee: 'रुपये',
  paisa: 'पैसे',
  quintal: 'क्विंटल',
  kilo: 'किलो',
  pratishat: 'प्रतिशत',
  dashamlav: 'दशमलव',
  andWord: 'और',
  half: 'आधा प्रतिशत',
  threeQuarter: 'पौन प्रतिशत',
  oneQuarter: 'सवा प्रतिशत',
  oneHalf: 'डेढ़ प्रतिशत',
  twoQuarter: 'सवा दो प्रतिशत',
  twoHalf: 'ढाई प्रतिशत',
};

const HINGLISH_LEX: SpeechLexicon = {
  words: LATIN_WORDS,
  sau: 'sau',
  hazaar: 'hazaar',
  lakh: 'lakh',
  crore: 'crore',
  neg: 'minus ',
  rupee: 'rupaye',
  paisa: 'paise',
  quintal: 'quintal',
  kilo: 'kilo',
  pratishat: 'pratishat',
  dashamlav: 'dashamlav',
  andWord: 'aur',
  half: 'aadha pratishat',
  threeQuarter: 'pauna pratishat',
  oneQuarter: 'sava pratishat',
  oneHalf: 'dedh pratishat',
  twoQuarter: 'sava do pratishat',
  twoHalf: 'dhai pratishat',
};

function intToSpeechWords(n: number, lex: SpeechLexicon): string {
  const val = Math.trunc(Math.abs(n));
  if (val === 0) return lex.words.get(0)!;

  const parts: string[] = [];

  const crore = Math.floor(val / 10_000_000);
  let rem = val % 10_000_000;
  if (crore > 0) {
    parts.push(`${intToSpeechWords(crore, lex)} ${lex.crore}`);
  }

  const lakh = Math.floor(rem / 100_000);
  rem %= 100_000;
  if (lakh > 0) {
    parts.push(`${lex.words.get(lakh) ?? intToSpeechWords(lakh, lex)} ${lex.lakh}`);
  }

  const hazaar = Math.floor(rem / 1_000);
  rem %= 1_000;
  if (hazaar > 0) {
    parts.push(`${lex.words.get(hazaar) ?? intToSpeechWords(hazaar, lex)} ${lex.hazaar}`);
  }

  const sau = Math.floor(rem / 100);
  rem %= 100;
  if (sau > 0) {
    parts.push(`${lex.words.get(sau)!} ${lex.sau}`);
  }

  if (rem > 0) {
    parts.push(lex.words.get(rem)!);
  }

  return (n < 0 ? lex.neg : '') + parts.join(' ');
}

/**
 * Convert an integer (0 .. 99,99,99,999) into Hindi words using the same
 * number table as the parser (for Sunao read-back).
 */
export function numberToHindiWords(n: number): string {
  return intToSpeechWords(n, DEVA_LEX);
}

export function numberToHinglishWords(n: number): string {
  return intToSpeechWords(n, HINGLISH_LEX);
}

function paiseToSpeechWords(paise: number, lex: SpeechLexicon): string {
  const abs = Math.abs(Math.round(paise));
  const wholeRs = Math.floor(abs / 100);
  const fracPs = abs % 100;
  const prefix = paise < 0 ? lex.neg : '';

  if (wholeRs === 0 && fracPs === 0) {
    return `${lex.words.get(0)!} ${lex.rupee}`;
  }
  if (wholeRs > 0 && fracPs > 0) {
    return `${prefix}${intToSpeechWords(wholeRs, lex)} ${lex.rupee} ${intToSpeechWords(fracPs, lex)} ${lex.paisa}`;
  }
  if (wholeRs > 0) {
    return `${prefix}${intToSpeechWords(wholeRs, lex)} ${lex.rupee}`;
  }
  return `${prefix}${intToSpeechWords(fracPs, lex)} ${lex.paisa}`;
}

/**
 * Convert integer paise into natural spoken Hindi currency words
 * using Indian grouping (हज़ार, लाख, करोड़, रुपये, पैसे).
 */
export function paiseToHindiWords(paise: number): string {
  return paiseToSpeechWords(paise, DEVA_LEX);
}

export function paiseToHinglishWords(paise: number): string {
  return paiseToSpeechWords(paise, HINGLISH_LEX);
}

export function gramsToHindiWords(grams: number, mode: SpeechScriptMode = 'hi'): string {
  const lex = mode === 'hi' ? DEVA_LEX : HINGLISH_LEX;
  const q = Math.floor(grams / 100_000);
  const kg = Math.round((grams % 100_000) / 1_000);
  if (q > 0 && kg > 0) {
    return `${intToSpeechWords(q, lex)} ${lex.quintal} ${intToSpeechWords(kg, lex)} ${lex.kilo}`;
  }
  if (q > 0) {
    return `${intToSpeechWords(q, lex)} ${lex.quintal}`;
  }
  return `${intToSpeechWords(kg, lex)} ${lex.kilo}`;
}

export function bpsToHindiWords(bps: number, mode: SpeechScriptMode = 'hi'): string {
  const lex = mode === 'hi' ? DEVA_LEX : HINGLISH_LEX;
  const val = Math.round(Math.abs(bps));
  if (val === 50) return lex.half;
  if (val === 75) return lex.threeQuarter;
  if (val === 125) return lex.oneQuarter;
  if (val === 150) return lex.oneHalf;
  if (val === 225) return lex.twoQuarter;
  if (val === 250) return lex.twoHalf;
  const whole = Math.floor(val / 100);
  const rem = val % 100;
  if (rem === 0) {
    return `${intToSpeechWords(whole, lex)} ${lex.pratishat}`;
  }
  return `${intToSpeechWords(whole, lex)} ${lex.dashamlav} ${intToSpeechWords(rem, lex)} ${lex.pratishat}`;
}

function formatSpeechList(items: string[], andWord: string): string {
  if (items.length === 0) return '';
  if (items.length === 1) return items[0]!;
  if (items.length === 2) return `${items[0]} ${andWord} ${items[1]}`;
  return `${items.slice(0, -1).join(', ')}, ${andWord} ${items[items.length - 1]}`;
}

function ensureLatinLabel(primary: string, fallbackHi: string): string {
  const trimmed = primary.trim();
  if (trimmed && !/[\u0900-\u097F]/.test(trimmed)) return trimmed;
  return devanagariToLatin(fallbackHi || trimmed) || trimmed;
}

function deductionToHindiSpeech(d: ComputedChargeLine, mode: SpeechScriptMode = 'hi'): string {
  const lex = mode === 'hi' ? DEVA_LEX : HINGLISH_LEX;
  const label = mode === 'hi' ? d.labelHi : ensureLatinLabel(d.labelEn, d.labelHi);
  const amtWords = paiseToSpeechWords(d.amount, lex);
  const perQ = mode === 'hi' ? 'प्रति क्विंटल के हिसाब से' : 'prati quintal ke hisaab se';
  const perBag = mode === 'hi' ? 'प्रति बोरी के हिसाब से' : 'prati bori ke hisaab se';
  const keHisaab = mode === 'hi' ? 'के हिसाब से' : 'ke hisaab se';
  const fixedWord = mode === 'hi' ? 'तय खर्च' : 'tay kharch';

  if (d.basis === 'per_quintal') {
    return `${label} ${paiseToSpeechWords(d.rate, lex)} ${perQ} ${amtWords}`;
  }
  if (d.basis === 'per_bag') {
    return `${label} ${paiseToSpeechWords(d.rate, lex)} ${perBag} ${amtWords}`;
  }
  if (d.basis === 'percent_of_gross') {
    return `${label} ${bpsToHindiWords(d.rate, mode)} ${keHisaab} ${amtWords}`;
  }
  if (d.basis === 'flat') {
    return `${label} ${fixedWord} ${amtWords}`;
  }
  return `${label} ${amtWords}`;
}

function deductionToEnglishSpeech(d: ComputedChargeLine): string {
  const amt = formatINR(d.amount, { showSymbol: false, showDecimals: false });
  if (d.basis === 'per_quintal') {
    return `${d.labelEn} at ${formatINR(d.rate, { showSymbol: false, showDecimals: false })} rupees per quintal, ${amt} rupees`;
  }
  if (d.basis === 'per_bag') {
    return `${d.labelEn} at ${formatINR(d.rate, { showSymbol: false, showDecimals: false })} rupees per bag, ${amt} rupees`;
  }
  if (d.basis === 'percent_of_gross') {
    return `${d.labelEn} at ${(d.rate / 100).toString()} percent, ${amt} rupees`;
  }
  return `${d.labelEn} ${amt} rupees`;
}

/**
 * Build the Sunao read-back sentence in natural mandi Hindi, Hinglish, or English
 * for weight, bhav, and payable rupees.
 */
export function buildSunaoSpeech(
  grams: number,
  bhavPaise: number,
  payablePaise: number,
  lang: 'hi' | 'en' | 'hinglish' = 'hi',
): string {
  if (lang === 'en') {
    const q = Math.floor(grams / 100_000);
    const kg = Math.round((grams % 100_000) / 1_000);
    const weightEn = q > 0 && kg > 0 ? `${q} quintal ${kg} kilo` : q > 0 ? `${q} quintal` : `${kg} kilo`;
    const bhavEn = formatINR(bhavPaise, { showSymbol: false, showDecimals: false });
    const payEn = formatINR(payablePaise, { showSymbol: false, showDecimals: false });
    return `Weight ${weightEn}, rate ${bhavEn} rupees per quintal, net payable to farmer ${payEn} rupees.`;
  }
  if (lang === 'hinglish') {
    const weightH = gramsToHindiWords(grams, 'hinglish');
    const bhavH = `${paiseToHinglishWords(bhavPaise)} prati quintal`;
    const payH = paiseToHinglishWords(payablePaise);
    return `${weightH} maal, bhaav ${bhavH} se, kul kaat koot kar kisan ko ${payH} milne hain.`;
  }
  const weightText = gramsToHindiWords(grams, 'hi');
  const bhavText = `${paiseToHindiWords(bhavPaise)} प्रति क्विंटल`;
  const payText = paiseToHindiWords(payablePaise);
  return `${weightText} माल, भाव ${bhavText} से, कुल काट-कूट कर किसान को ${payText} मिलने हैं।`;
}

export interface FullReadBackInput {
  settlement: Settlement;
  farmer?: Farmer;
  commodityLabelHi: string;
  commodityLabelEn: string;
  paymentChannel: PayoutChannel | 'neft' | 'rtgs' | 'other';
  previousAdvancePaise?: number;
  remainingOutstandingPaise?: number;
  lang?: 'hi' | 'en';
}

function channelNameHi(ch: FullReadBackInput['paymentChannel'], mode: SpeechScriptMode = 'hi'): string {
  if (mode === 'hinglish') {
    switch (ch) {
      case 'upi':
        return 'UPI';
      case 'bank':
      case 'neft':
      case 'rtgs':
        return 'bank transfer';
      case 'cash':
        return 'nagad';
      default:
        return 'anya madhyam';
    }
  }
  switch (ch) {
    case 'upi':
      return 'यूपीआई';
    case 'bank':
    case 'neft':
    case 'rtgs':
      return 'बैंक ट्रांसफर';
    case 'cash':
      return 'नकद';
    default:
      return 'अन्य माध्यम';
  }
}

const VILLAGE_DEVA_MAP: Record<string, string> = {
  depalpur: 'देपालपुर',
  hatod: 'हातोद',
  sanwer: 'सांवेर',
  mhow: 'महू',
  gautampura: 'गौतमपुरा',
  betma: 'बेटमा',
  kampel: 'कंपेल',
  indore: 'इंदौर',
  ujjain: 'उज्जैन',
  dewas: 'देवास',
};

function toDevaVillage(village: string): string {
  const clean = village.trim();
  if (!clean) return '';
  return VILLAGE_DEVA_MAP[clean.toLowerCase()] ?? clean;
}

/**
 * Complete spoken read-back before settlement confirmation (Section 8).
 * Returns pure Devanagari (`hiSegments`), phonetic Hinglish (`hinglishSegments` for Android
 * devices lacking a Hindi TTS pack so it still speaks Hindi naturally via `en-IN`),
 * and Indian English (`enSegments`).
 */
export function buildFullReadBackSpeech(input: FullReadBackInput): {
  hi: string;
  hinglish: string;
  en: string;
  hiSegments: string[];
  hinglishSegments: string[];
  enSegments: string[];
} {
  const { settlement, farmer, commodityLabelHi, commodityLabelEn, paymentChannel } = input;
  const q = Math.floor(settlement.inputs.grams / 100_000);
  const kg = Math.round((settlement.inputs.grams % 100_000) / 1_000);
  const weightHi = gramsToHindiWords(settlement.inputs.grams, 'hi');
  const weightHinglish = gramsToHindiWords(settlement.inputs.grams, 'hinglish');
  const weightEn = q > 0 && kg > 0 ? `${q} quintal ${kg} kilo` : q > 0 ? `${q} quintal` : `${kg} kilo`;

  const farmerHi = farmer?.nameHi || farmer?.nameEn || settlement.farmerId;
  const farmerEn = ensureLatinLabel(farmer?.nameEn || '', farmerHi) || settlement.farmerId;
  const villageHi = farmer?.village ? `, गाँव ${toDevaVillage(farmer.village)}` : '';
  const villageLatin = farmer?.village ? ensureLatinLabel(farmer.village, farmer.village) : '';
  const villageHinglish = villageLatin ? `, gaon ${villageLatin}` : '';
  const villageEn = villageLatin ? ` from ${villageLatin}` : '';
  const commHinglish = ensureLatinLabel(commodityLabelEn, commodityLabelHi);

  const dedHiClause =
    settlement.lines.deductions.length > 0
      ? `अब इसमें से मंडी खर्च काटते हैं — ${formatSpeechList(
          settlement.lines.deductions.map((d) => deductionToHindiSpeech(d, 'hi')),
          DEVA_LEX.andWord,
        )}। कुल कटौती हुई ${paiseToHindiWords(settlement.lines.totalDeductions)}।`
      : 'इस पर्ची में किसान की तरफ से कोई कटौती नहीं कटी है।';

  const dedHinglishClause =
    settlement.lines.deductions.length > 0
      ? `Ab ismein se mandi kharch kaat-te hain: ${formatSpeechList(
          settlement.lines.deductions.map((d) => deductionToHindiSpeech(d, 'hinglish')),
          HINGLISH_LEX.andWord,
        )}. Kul katauti hui ${paiseToHinglishWords(settlement.lines.totalDeductions)}.`
      : 'Is parchi mein kisan ki taraf se koi katauti nahi kati hai.';

  const dedEn =
    settlement.lines.deductions.length > 0
      ? settlement.lines.deductions.map(deductionToEnglishSpeech).join('; ')
      : 'no farmer-side deductions';

  const buyerHi =
    settlement.lines.buyerCharges.length > 0
      ? `व्यापारी का अलग खर्च, ${formatSpeechList(
          settlement.lines.buyerCharges.map((d) => deductionToHindiSpeech(d, 'hi')),
          DEVA_LEX.andWord,
        )}, आपकी पर्ची से नहीं कटा है।`
      : '';
  const buyerHinglish =
    settlement.lines.buyerCharges.length > 0
      ? `Vyapari ka alag kharch, ${formatSpeechList(
          settlement.lines.buyerCharges.map((d) => deductionToHindiSpeech(d, 'hinglish')),
          HINGLISH_LEX.andWord,
        )}, aapki parchi se nahi kata hai.`
      : '';
  const buyerEn =
    settlement.lines.buyerCharges.length > 0
      ? `Buyer-borne charges separate from your slip: ${settlement.lines.buyerCharges
          .map(deductionToEnglishSpeech)
          .join('; ')}.`
      : '';

  const prevAdv = input.previousAdvancePaise ?? settlement.lines.cashPaid;
  const remaining = input.remainingOutstandingPaise ?? settlement.lines.payable;

  const settlementLineHi =
    prevAdv > 0
      ? `खर्च काटकर शुद्ध रकम ${paiseToHindiWords(settlement.lines.net)} बनी, और पहले से मिले ${paiseToHindiWords(
          prevAdv,
        )} नकद घटाकर, अब आपको कुल ${paiseToHindiWords(settlement.lines.payable)} ${channelNameHi(
          paymentChannel,
          'hi',
        )} से मिलेंगे।`
      : `खर्च काटकर अब आपको कुल ${paiseToHindiWords(settlement.lines.payable)} ${channelNameHi(
          paymentChannel,
          'hi',
        )} से मिलेंगे।`;

  const settlementLineHinglish =
    prevAdv > 0
      ? `Kharch kaatkar shuddh rakam ${paiseToHinglishWords(settlement.lines.net)} bani, aur pehle se mile ${paiseToHinglishWords(
          prevAdv,
        )} nagad ghatakar, ab aapko kul ${paiseToHinglishWords(settlement.lines.payable)} ${channelNameHi(
          paymentChannel,
          'hinglish',
        )} se milenge.`
      : `Kharch kaatkar ab aapko kul ${paiseToHinglishWords(settlement.lines.payable)} ${channelNameHi(
          paymentChannel,
          'hinglish',
        )} se milenge.`;

  const remainingLineHi =
    remaining !== settlement.lines.payable
      ? `कुल बाकी शेष ${paiseToHindiWords(remaining)} है।`
      : '';
  const remainingLineHinglish =
    remaining !== settlement.lines.payable
      ? `Kul baaki shesh ${paiseToHinglishWords(remaining)} hai.`
      : '';

  const hiSegments = [
    `${farmerHi} जी${villageHi}, आपकी पर्ची का हिसाब सुनिए।`,
    `आपका माल ${commodityLabelHi} है, और पक्का तौल ${weightHi} निकला है।`,
    `भाव ${paiseToHindiWords(
      settlement.inputs.bhavPaisePerQuintal,
    )} प्रति क्विंटल लगा, जिससे माल की कुल रकम ${paiseToHindiWords(settlement.lines.gross)} बनी।`,
    dedHiClause,
    buyerHi,
    settlementLineHi,
    remainingLineHi,
    'बताइए, पर्ची का यह पूरा हिसाब बिल्कुल ठीक है?',
  ].filter(Boolean);

  const hinglishSegments = [
    `${farmerEn} ji${villageHinglish}, aapki parchi ka hisaab suniye.`,
    `Aapka maal ${commHinglish} hai, aur pakka taul ${weightHinglish} nikla hai.`,
    `Bhaav ${paiseToHinglishWords(
      settlement.inputs.bhavPaisePerQuintal,
    )} prati quintal laga, jisse maal ki kul rakam ${paiseToHinglishWords(settlement.lines.gross)} bani.`,
    dedHinglishClause,
    buyerHinglish,
    settlementLineHinglish,
    remainingLineHinglish,
    'Bataiye, parchi ka yeh poora hisaab bilkul theek hai?',
  ].filter(Boolean);

  const enSegments = [
    `Here is the parchi calculation for ${farmerEn}${villageEn}.`,
    `Commodity is ${commodityLabelEn}, net weight ${weightEn}.`,
    `At ${formatINR(settlement.inputs.bhavPaisePerQuintal, {
      showSymbol: false,
      showDecimals: false,
    })} rupees per quintal, Gross amount is ${formatINR(settlement.lines.gross, {
      showSymbol: false,
      showDecimals: false,
    })} rupees.`,
    `Deductions: ${dedEn}.`,
    buyerEn,
    prevAdv > 0
      ? `After ${formatINR(prevAdv, {
          showSymbol: false,
          showDecimals: false,
        })} rupees advance, Net payable to you is ${formatINR(settlement.lines.payable, {
          showSymbol: false,
          showDecimals: false,
        })} rupees via ${paymentChannel.toUpperCase()}.`
      : `Net payable to you is ${formatINR(settlement.lines.payable, {
          showSymbol: false,
          showDecimals: false,
        })} rupees via ${paymentChannel.toUpperCase()}.`,
    remaining !== settlement.lines.payable
      ? `Remaining outstanding is ${formatINR(remaining, {
          showSymbol: false,
          showDecimals: false,
        })} rupees.`
      : '',
    'Please confirm, is this completely correct?',
  ].filter(Boolean);

  return {
    hi: hiSegments.join(' '),
    hinglish: hinglishSegments.join(' '),
    en: enSegments.join(' '),
    hiSegments,
    hinglishSegments,
    enSegments,
  };
}
