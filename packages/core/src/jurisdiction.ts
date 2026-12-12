import type { ChargeBearer, ProfileId, RateCard } from './types.js';

export type BusinessRole = 'arhtiya' | 'licensed_trader' | 'fpo' | 'processor';

export type ChargePolicy = 'buyer_commission_strict' | 'custom_editable';

export interface JurisdictionConfig {
  stateCode: string;
  stateName: string;
  mandiName: string;
  businessRole: BusinessRole;
  paymentDeadlineHours: number;
  applicableUnits: Array<'quintal' | 'kg' | 'bag'>;
  chargePolicy: ChargePolicy;
  rateCardVersionId: string;
  legalVerifiedByOperator: boolean;
  disclaimerAcceptedAt?: string;
}

export interface ConfigAuditEntry {
  id: string;
  at: string;
  actor: string;
  action: string;
  summary: string;
  beforeJson?: string;
  afterJson: string;
}

export const MP_LEGAL_GUIDANCE = {
  statuteEn: 'Madhya Pradesh Krishi Upaj Mandi Adhiniyam (Sections 32, 36, 37)',
  statuteHi: 'मध्य प्रदेश कृषि उपज मंडी अधिनियम (धारा 32, 36, 37)',
  summaryEn:
    'Do not assume an arhtiya or trader can deduct commission from farmer sale proceeds. Under MP rules, seller proceeds should be kept clear of unauthorized deductions and commission/mandi fee borne by the buyer unless confirmed by a qualified local lawyer or mandi committee.',
  summaryHi:
    'किसान की बिक्री राशि से आढ़त कटौती स्वतः लागू न मानें। म.प्र. मंडी नियमों के अंतर्गत वैध विधिक/मंडी समिति पुष्टि के बिना किसान पक्ष से आढ़त न काटें — इसे व्यापारी (Buyer) पक्ष पर रखें।',
  notLegalAdviceEn:
    'Software configuration is NOT legal compliance certification. Confirm applicable bye-laws with your mandi samiti or legal counsel.',
  notLegalAdviceHi:
    'यह सॉफ्टवेयर सेटिंग विधिक प्रमाणपत्र नहीं है। अपनी मंडी समिति या अधिवक्ता से नियमों की पुष्टि अवश्य करें।',
};

export function defaultJurisdictionConfig(profile: ProfileId, mandiName: string, rateCardId: string): JurisdictionConfig {
  return {
    stateCode: 'MP',
    stateName: 'Madhya Pradesh',
    mandiName,
    businessRole: profile === 'mp' ? 'licensed_trader' : 'arhtiya',
    paymentDeadlineHours: 24,
    applicableUnits: ['quintal', 'kg', 'bag'],
    chargePolicy: profile === 'mp' ? 'buyer_commission_strict' : 'custom_editable',
    rateCardVersionId: rateCardId,
    legalVerifiedByOperator: false,
  };
}

export interface JurisdictionAuditReport {
  hasFarmerCommissionWarning: boolean;
  hasUnverifiedConfigWarning: boolean;
  notices: Array<{ code: string; titleHi: string; titleEn: string; detailHi: string; detailEn: string }>;
  sellerSideHeads: Array<{ key: string; labelHi: string; labelEn: string; bearer: ChargeBearer }>;
  buyerSideHeads: Array<{ key: string; labelHi: string; labelEn: string; bearer: ChargeBearer }>;
}

/**
 * Evaluate active RateCard + JurisdictionConfig for statutory transparency.
 */
export function evaluateJurisdictionCompliance(
  config: JurisdictionConfig,
  card: RateCard,
  profile: ProfileId,
): JurisdictionAuditReport {
  const enabledHeads = card.heads.filter((h) => h.enabled);
  const sellerSideHeads = enabledHeads
    .filter((h) => !(profile === 'mp' && h.key === 'aadhat') && h.bearer === 'farmer')
    .map((h) => ({ key: h.key, labelHi: h.labelHi, labelEn: h.labelEn, bearer: h.bearer }));
  const buyerSideHeads = enabledHeads
    .filter((h) => (profile === 'mp' && h.key === 'aadhat') || h.bearer === 'buyer')
    .map((h) => ({
      key: h.key,
      labelHi: h.labelHi,
      labelEn: h.labelEn,
      bearer: (profile === 'mp' && h.key === 'aadhat' ? 'buyer' : h.bearer) as ChargeBearer,
    }));

  const hasFarmerCommission =
    config.stateCode === 'MP' &&
    profile !== 'mp' &&
    enabledHeads.some((h) => h.key === 'aadhat' && h.bearer === 'farmer' && h.rate > 0);

  const notices: JurisdictionAuditReport['notices'] = [];
  if (hasFarmerCommission) {
    notices.push({
      code: 'mp_farmer_commission_warning',
      titleHi: MP_LEGAL_GUIDANCE.statuteHi,
      titleEn: MP_LEGAL_GUIDANCE.statuteEn,
      detailHi: MP_LEGAL_GUIDANCE.summaryHi,
      detailEn: MP_LEGAL_GUIDANCE.summaryEn,
    });
  }
  if (!config.legalVerifiedByOperator) {
    notices.push({
      code: 'operator_verification_required',
      titleHi: 'कानूनी पुष्टि आवश्यक',
      titleEn: 'Local Mandi Rule Confirmation Required',
      detailHi: MP_LEGAL_GUIDANCE.notLegalAdviceHi,
      detailEn: MP_LEGAL_GUIDANCE.notLegalAdviceEn,
    });
  }

  return {
    hasFarmerCommissionWarning: hasFarmerCommission,
    hasUnverifiedConfigWarning: !config.legalVerifiedByOperator,
    notices,
    sellerSideHeads,
    buyerSideHeads,
  };
}
