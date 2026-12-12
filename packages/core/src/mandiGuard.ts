import { formatINR } from './money.js';
import { formatWeightQuintals } from './units.js';
import { getLockedBearer } from './profiles.js';
import type { ParsedDeal, ProfileId, Settlement } from './types.js';

export type GuardLayer = 'speech' | 'parse' | 'business';
export type GuardSeverity = 'block' | 'warn';

export interface GuardAlert {
  id: string;
  checkLayer: GuardLayer;
  severity: GuardSeverity;
  field: string;
  whatHi: string;
  whatEn: string;
  whyHi: string;
  whyEn: string;
  actionHi: string;
  actionEn: string;
  overridable: boolean;
}

export interface SpeechUnderstandingCheck {
  layer: 'speech';
  status: 'ok' | 'unverified';
  fromMic: boolean;
  /** We never fabricate acoustic confidence scores when the platform recognizer does not expose them. */
  acousticConfidenceAvailable: false;
  noteHi: string;
  noteEn: string;
}

export interface ParseConfidenceCheck {
  layer: 'parse';
  status: 'ok' | 'warn' | 'block';
  missingFields: string[];
  fuzzyTokens: string[];
  confusableWarnings: string[];
  ambiguities: Array<{ field: string; messageHi: string; messageEn: string }>;
}

export interface BusinessValidationCheck {
  layer: 'business';
  status: 'ok' | 'warn' | 'block';
  alertCount: number;
}

export interface MandiGuardReport {
  canProceed: boolean;
  requiresOverride: boolean;
  speechCheck: SpeechUnderstandingCheck;
  parseCheck: ParseConfidenceCheck;
  businessCheck: BusinessValidationCheck;
  alerts: GuardAlert[];
}

export interface GuardOverrideRecord {
  id: string;
  warningId: string;
  field: string;
  operator: string;
  reason: string;
  draftVersion: number;
  at: string;
}

export interface EvaluateMandiGuardInput {
  parsed: ParsedDeal | null;
  settlement: Settlement | null;
  farmerId?: string;
  commodity?: string;
  grams?: number;
  bhavPaise?: number;
  profile: ProfileId;
  mandiDate: string;
  fromMic: boolean;
  bhavAverages: Record<string, { avgPaise: number; count: number }>;
  existingDaySlips: Array<{
    id: string;
    slipNo: string;
    farmerId: string;
    commodity: string;
    grams: number;
    status: 'confirmed' | 'void';
  }>;
  acknowledgedAlertIds?: Set<string>;
}

/**
 * Mandi Guard: 3-layer transaction safety engine (Section 7).
 * Combines Speech understanding transparency, Parsing confidence, and Business-rule validation.
 */
export function evaluateMandiGuard(input: EvaluateMandiGuardInput): MandiGuardReport {
  const alerts: GuardAlert[] = [];
  const ack = input.acknowledgedAlertIds ?? new Set<string>();

  // Layer A: Speech Understanding (honest about lack of acoustic score)
  const speechCheck: SpeechUnderstandingCheck = {
    layer: 'speech',
    status: input.fromMic ? 'unverified' : 'ok',
    fromMic: input.fromMic,
    acousticConfidenceAvailable: false,
    noteHi: input.fromMic
      ? 'वॉइस पहचान पाठ में बदली गई है (Android ध्वनि स्कोर उपलब्ध नहीं देता — पढ़कर जाँचें)।'
      : 'टेक्स्ट/सैंपल इनपुट सक्रिय।',
    noteEn: input.fromMic
      ? 'Voice transcript captured (Android speech API does not expose acoustic confidence — verify visually and via read-back).'
      : 'Typed or sample input active.',
  };

  if (input.fromMic && input.parsed && input.parsed.confusableWarnings.length > 0) {
    alerts.push({
      id: 'speech_confusable_numbers',
      checkLayer: 'speech',
      severity: 'warn',
      field: 'numbers',
      whatHi: `बोलने में मिलती-जुलती संख्याएं: ${input.parsed.confusableWarnings.join(', ')}`,
      whatEn: `Phonetic confusable numbers heard: ${input.parsed.confusableWarnings.join(', ')}`,
      whyHi: 'माइक से 15/50, 6/4, 20/30, 70/60, 7/100 जैसे शब्द आपस में बदल सकते हैं।',
      whyEn: 'Voice recognition frequently confuses similar-sounding Hindi numbers.',
      actionHi: 'संख्या की जांच करें और पुष्टि करें या सुधारें।',
      actionEn: 'Verify the exact number visually or speak a correction.',
      overridable: true,
    });
  }

  // Layer B: Parsing Confidence
  const missingFields: string[] = [];
  if (!input.farmerId) missingFields.push('farmer');
  if (!input.commodity) missingFields.push('commodity');
  if (!input.grams || input.grams <= 0) missingFields.push('weight');
  if (!input.bhavPaise || input.bhavPaise <= 0) missingFields.push('bhav');

  for (const field of missingFields) {
    alerts.push({
      id: `parse_missing_${field}`,
      checkLayer: 'parse',
      severity: 'block',
      field,
      whatHi: `अनिवार्य जानकारी अधूरी है: ${field}`,
      whatEn: `Required field missing: ${field}`,
      whyHi: 'Parchi-Pay कभी अनुमान से राशि नहीं भरता।',
      whyEn: 'Parchi-Pay never guesses a missing farmer, commodity, weight, or bhav.',
      actionHi: 'बोलकर या हाथ से यह मान भरें।',
      actionEn: 'Speak or enter this missing field before confirming.',
      overridable: false,
    });
  }

  if (input.parsed?.farmer && !input.farmerId) {
    const cands = input.parsed.farmer.candidates;
    alerts.push({
      id: 'parse_uncertain_farmer',
      checkLayer: 'parse',
      severity: 'block',
      field: 'farmer',
      whatHi:
        cands.length > 1
          ? `किसान "${input.parsed.farmer.value}" एक से अधिक नामों से मिलता है।`
          : `किसान "${input.parsed.farmer.value}" पक्के तौर पर नहीं पहचाना गया।`,
      whatEn:
        cands.length > 1
          ? `Farmer "${input.parsed.farmer.value}" matches multiple records.`
          : `Farmer "${input.parsed.farmer.value}" could not be matched with certainty.`,
      whyHi: 'गलत किसान के खाते में जमा/नामे होने से भारी वित्तीय त्रुटि हो सकती है।',
      whyEn: 'Crediting or debiting the wrong farmer causes ledger errors.',
      actionHi: 'सही किसान चुनें या नया किसान जोड़ें।',
      actionEn: 'Select the exact farmer from the list or add a new farmer.',
      overridable: false,
    });
  }

  if (input.parsed) {
    const ambCounts = new Map<string, number>();
    for (const amb of input.parsed.ambiguities) {
      if (amb.field === 'farmer' && input.farmerId) continue;
      if (amb.field === 'weight' && input.grams && input.grams > 0) continue;
      // Suppress unresolved-amount noise when both weight and bhav are already resolved
      // (e.g. Gemini extracted bhavRupees from the number the local parser left unconsumed)
      if (
        amb.field === 'unresolved_amount' &&
        input.grams && input.grams > 0 &&
        input.bhavPaise && input.bhavPaise > 0
      ) continue;
      const count = (ambCounts.get(amb.field) ?? 0) + 1;
      ambCounts.set(amb.field, count);
      alerts.push({
        id: count === 1 ? `parse_ambig_${amb.field}` : `parse_ambig_${amb.field}_${count}`,
        checkLayer: 'parse',
        severity: 'block',
        field: amb.field,
        whatHi: amb.messageHi,
        whatEn: amb.messageEn,
        whyHi: 'अस्पष्ट संख्या या मद पक्की पर्ची के हिसाब को बदल सकता है।',
        whyEn: 'An unresolved number or extra charge can change settlement money.',
        actionHi: 'अस्पष्ट भाग को स्पष्ट करें या हटाएं।',
        actionEn: 'Resolve or clear the ambiguous token before confirming.',
        overridable: false,
      });
    }

    if (input.parsed.fuzzyTokens.length > 0) {
      alerts.push({
        id: 'parse_fuzzy_tokens',
        checkLayer: 'parse',
        severity: 'warn',
        field: 'transcript',
        whatHi: `अनुमानित वर्तनी मिलान: ${input.parsed.fuzzyTokens.join(', ')}`,
        whatEn: `Fuzzy spelling matched: ${input.parsed.fuzzyTokens.join(', ')}`,
        whyHi: 'बोलने की वर्तनी मानक शब्द से थोड़ी अलग थी।',
        whyEn: 'Spoken token differed slightly from canonical dictionary words.',
        actionHi: 'रिव्यू तालिका में सही मान की पुष्टि करें।',
        actionEn: 'Confirm the interpreted field in the review table.',
        overridable: true,
      });
    }
  }

  const parseBlocked = alerts.some((a) => a.checkLayer === 'parse' && a.severity === 'block');
  const parseWarned = alerts.some((a) => a.checkLayer === 'parse' && a.severity === 'warn');

  const parseCheck: ParseConfidenceCheck = {
    layer: 'parse',
    status: parseBlocked ? 'block' : parseWarned ? 'warn' : 'ok',
    missingFields,
    fuzzyTokens: input.parsed?.fuzzyTokens ?? [],
    confusableWarnings: input.parsed?.confusableWarnings ?? [],
    ambiguities: input.parsed?.ambiguities ?? [],
  };

  // Layer C: Business-Rule Validation
  if (input.grams && input.grams > 100_000_000) {
    alerts.push({
      id: 'biz_unusual_high_weight',
      checkLayer: 'business',
      severity: 'warn',
      field: 'weight',
      whatHi: `असामान्य अधिक तौल: ${formatWeightQuintals(input.grams)} क्विंटल`,
      whatEn: `Unusually high weight: ${formatWeightQuintals(input.grams)} quintals`,
      whyHi: '1,000 क्विंटल से अधिक तौल एक पर्ची में सामान्यतः तौल की गलती होती है।',
      whyEn: 'A single slip above 1,000 quintals often indicates an extra zero or unit confusion.',
      actionHi: 'कांटा पर्ची से तौल दोबारा मिलाएं।',
      actionEn: 'Verify weighbridge slip or correct the weight.',
      overridable: true,
    });
  } else if (input.grams && input.grams < 5_000) {
    alerts.push({
      id: 'biz_unusual_low_weight',
      checkLayer: 'business',
      severity: 'warn',
      field: 'weight',
      whatHi: `बहुत कम तौल (${input.grams / 1000} किलो)`,
      whatEn: `Very small weight (${input.grams / 1000} kg)`,
      whyHi: 'क्विंटल की जगह किलो में तौल दर्ज होने की संभावना हो सकती है।',
      whyEn: 'Weight under 5 kg may indicate unit confusion between quintals and kilos.',
      actionHi: 'जांचें कि इकाई किलो ही थी या क्विंटल।',
      actionEn: 'Confirm unit is kilograms and not quintals.',
      overridable: true,
    });
  }

  if (input.commodity && input.bhavPaise && input.bhavAverages[input.commodity]) {
    const avg = input.bhavAverages[input.commodity]!;
    if (avg.count >= 2 && avg.avgPaise > 0) {
      const diffRatio = Math.abs(input.bhavPaise - avg.avgPaise) / avg.avgPaise;
      if (diffRatio > 0.25) {
        alerts.push({
          id: 'biz_bhav_outlier',
          checkLayer: 'business',
          severity: 'warn',
          field: 'bhav',
          whatHi: `बोला गया भाव ${formatINR(input.bhavPaise, { showDecimals: false })} हाल के औसत ${formatINR(avg.avgPaise, { showDecimals: false })} से ${Math.round(diffRatio * 100)}% अलग है।`,
          whatEn: `The spoken bhav ${formatINR(input.bhavPaise, { showDecimals: false })} differs by ${Math.round(diffRatio * 100)}% from this firm's recent ${input.commodity} average (${formatINR(avg.avgPaise, { showDecimals: false })}).`,
          whyHi: 'गलत भाव से पूरी राशि बहुत अधिक या कम हो सकती है।',
          whyEn: 'An outlier rate can severely overpay or underpay the farmer.',
          actionHi: `भाव ${formatINR(input.bhavPaise, { showDecimals: false })} की पुष्टि करें या सही भाव बोलें।`,
          actionEn: `Confirm ${formatINR(input.bhavPaise, { showDecimals: false })} explicitly or correct the rate.`,
          overridable: true,
        });
      }
    }
  }

  if (input.farmerId && input.commodity && input.grams) {
    const dup = input.existingDaySlips.find(
      (s) =>
        s.status === 'confirmed' &&
        s.farmerId === input.farmerId &&
        s.commodity === input.commodity &&
        Math.abs(s.grams - input.grams!) <= 1000,
    );
    if (dup) {
      alerts.push({
        id: 'biz_possible_duplicate',
        checkLayer: 'business',
        severity: 'warn',
        field: 'farmer',
        whatHi: `आज पहले से समान पर्ची (${dup.slipNo}) मौजूद है।`,
        whatEn: `A similar confirmed slip (${dup.slipNo}) already exists today for this farmer and crop.`,
        whyHi: 'एक ही बोली दो बार पक्की होने पर दोहरा भुगतान हो सकता है।',
        whyEn: 'Confirming twice creates duplicate payable obligations.',
        actionHi: 'जांचें कि यह नया लॉट है या पुरानी पर्ची रद्द करनी है।',
        actionEn: 'Verify this is a distinct lot before proceeding.',
        overridable: true,
      });
    }
  }

  if (input.settlement) {
    if (input.settlement.flags?.some((f) => f.startsWith('bag_count_needed:'))) {
      alerts.push({
        id: 'biz_bag_count_needed',
        checkLayer: 'business',
        severity: 'block',
        field: 'bags',
        whatHi: 'प्रति बोरी खर्च के लिए बोरियों की गिनती आवश्यक है।',
        whatEn: 'Bag count is required for per-bag charge calculation.',
        whyHi: 'बोरी गिनती के बिना बारदाना/बोरी शुल्क सही नहीं जुड़ेगा।',
        whyEn: 'Per-bag charges cannot be computed without bag count.',
        actionHi: 'बोरियों की संख्या दर्ज करें।',
        actionEn: 'Enter the number of bags/kattas.',
        overridable: false,
      });
    }

    if (input.settlement.lines.gross > 0) {
      for (const d of input.settlement.lines.deductions) {
        if (d.amount * 10 > input.settlement.lines.gross) {
          alerts.push({
            id: `biz_excessive_ded_${d.key}`,
            checkLayer: 'business',
            severity: 'warn',
            field: d.key,
            whatHi: `${d.labelHi} (${formatINR(d.amount)}) कुल राशि के 10% से अधिक है।`,
            whatEn: `${d.labelEn} (${formatINR(d.amount)}) exceeds 10% of gross produce value.`,
            whyHi: 'असामान्य रूप से बड़ी कटौती किसान भुगतान को अनुचित रूप से घटा सकती है।',
            whyEn: 'Excessive deduction reduces net farmer proceeds unusually.',
            actionHi: 'दर या आधार (प्रति क्विंटल बनाम प्रतिशत) की जांच करें।',
            actionEn: 'Check rate/basis or remove deduction if unintentional.',
            overridable: true,
          });
        }
      }
      if (input.settlement.lines.totalDeductions * 5 > input.settlement.lines.gross) {
        alerts.push({
          id: 'biz_excessive_total_ded',
          checkLayer: 'business',
          severity: 'warn',
          field: 'deductions',
          whatHi: `कुल कटौती (${formatINR(input.settlement.lines.totalDeductions)}) सकल राशि के 20% से अधिक है।`,
          whatEn: `Total deductions (${formatINR(input.settlement.lines.totalDeductions)}) exceed 20% of gross value.`,
          whyHi: 'मंडी शुल्क/कटौती की जांच जरूरी है।',
          whyEn: 'Combined deductions exceed expected mandi benchmarks.',
          actionHi: 'सभी कटौती पंक्तियां जांचें और सहमति दर्ज करें।',
          actionEn: 'Review each deduction line and acknowledge before proceeding.',
          overridable: true,
        });
      }
    }

    if (input.settlement.lines.carryForward > 0) {
      alerts.push({
        id: 'biz_negative_payable_carry_forward',
        checkLayer: 'business',
        severity: 'warn',
        field: 'cashAdvancesPaise',
        whatHi: `नकद अग्रिम कुल शुद्ध राशि से ${formatINR(input.settlement.lines.carryForward)} अधिक है।`,
        whatEn: `Cash advance exceeds net proceeds by ${formatINR(input.settlement.lines.carryForward)} (carry-forward).`,
        whyHi: 'किसान को देय शून्य रहेगा और बकाया खाते में आगे जुड़ेगा।',
        whyEn: 'Payable becomes ₹0 and excess remains receivable in farmer Khata.',
        actionHi: 'जांचें कि अग्रिम सही है और किसान को बता दिया गया है।',
        actionEn: 'Confirm excess advance with the farmer before saving.',
        overridable: true,
      });
    }

    const farmerAadhat = input.settlement.lines.deductions.find((d) => d.key === 'aadhat');
    const mpLock = getLockedBearer('mp', 'aadhat');
    if (farmerAadhat && farmerAadhat.amount > 0 && mpLock) {
      alerts.push({
        id: 'biz_mp_farmer_aadhat_caution',
        checkLayer: 'business',
        severity: 'warn',
        field: 'aadhat',
        whatHi: 'आढ़त किसान के हिस्से से काटी जा रही है (केवल डेमो दर-पत्र)।',
        whatEn: 'Commission (Aadhat) is set as farmer-side deduction (Demo profile only).',
        whyHi: 'म.प्र. कृषि उपज मंडी अधिनियम (धारा 32, 36, 37) के तहत किसान आय से अनधिकृत कटौती वैधानिक जांच के अधीन है।',
        whyEn: 'Under MP Krishi Upaj Mandi Adhiniyam guidance (Sections 32, 36, 37), commission should not be assumed deductible from farmer proceeds without local legal confirmation.',
        actionHi: 'म.प्र. मोड में आढ़त व्यापारी-पक्ष पर रखें या विधिक सत्यापन करें।',
        actionEn: 'Switch to buyer-borne Aadhat / MP profile or confirm local statutory applicability.',
        overridable: true,
      });
    }
  }

  const businessAlerts = alerts.filter((a) => a.checkLayer === 'business');
  const businessBlocked = businessAlerts.some((a) => a.severity === 'block');
  const businessCheck: BusinessValidationCheck = {
    layer: 'business',
    status: businessBlocked ? 'block' : businessAlerts.length > 0 ? 'warn' : 'ok',
    alertCount: businessAlerts.length,
  };

  const hasHardBlock = alerts.some((a) => !a.overridable || a.severity === 'block');
  const unacknowledgedWarn = alerts.some((a) => a.severity === 'warn' && !ack.has(a.id));

  return {
    canProceed: !hasHardBlock,
    requiresOverride: unacknowledgedWarn,
    speechCheck,
    parseCheck,
    businessCheck,
    alerts,
  };
}

export function createGuardOverrideRecord(
  warningId: string,
  field: string,
  operator: string,
  reason: string,
  draftVersion: number,
  id: string,
): GuardOverrideRecord {
  return {
    id,
    warningId,
    field,
    operator: operator.trim() || 'Operator',
    reason: reason.trim() || 'Explicit operator acknowledgement',
    draftVersion,
    at: new Date().toISOString(),
  };
}
