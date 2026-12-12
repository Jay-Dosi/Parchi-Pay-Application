import { describe, expect, it } from 'vitest';
import {
  bpsToHindiWords,
  buildFullReadBackSpeech,
  buildSunaoSpeech,
  computeSettlement,
  createGuardOverrideRecord,
  DEFAULT_COMMODITIES,
  DEFAULT_INDORE_RATE_CARD,
  evaluateMandiGuard,
  paiseToHindiWords,
  parseDeal,
  type Farmer,
  type ParseContext,
} from '@parchi/core';

const FARMER: Farmer = {
  id: 'f_01_ramlal_dep',
  nameHi: 'रामलाल पाटीदार',
  nameEn: 'Ramlal Patidar',
  aliases: ['ramlal'],
  village: 'Depalpur',
  phone: '9826011001',
  upiVpa: 'ramlal.patidar@upi',
  createdAt: '2026-11-01T00:00:00Z',
};

const CTX: ParseContext = {
  rateCard: DEFAULT_INDORE_RATE_CARD,
  profile: 'demo',
  farmers: [FARMER],
  commodities: DEFAULT_COMMODITIES,
};

describe('Phase 4 Spoken Read-Back & Mandi Guard', () => {
  it('buildFullReadBackSpeech speaks all required settlement fields in Hindi and English', () => {
    const settlement = computeSettlement(
      {
        farmerId: FARMER.id,
        commodity: 'soyabean',
        grams: 4_230_000,
        bhavPaisePerQuintal: 465_000,
        cashAdvancesPaise: [400_000],
        overrides: {},
      },
      DEFAULT_INDORE_RATE_CARD,
      'demo',
      { farmerName: FARMER.nameEn, farmerVpa: FARMER.upiVpa },
    );
    const speech = buildFullReadBackSpeech({
      settlement,
      farmer: FARMER,
      commodityLabelHi: 'सोयाबीन',
      commodityLabelEn: 'Soyabean',
      paymentChannel: 'upi',
    });

    expect(speech.hi).toContain('रामलाल पाटीदार');
    expect(speech.hi).toContain('देपालपुर');
    expect(speech.hi).toContain('सोयाबीन');
    expect(speech.hi).toContain('हमाली');
    expect(speech.hi).toContain('एक लाख नब्बे हज़ार तीन सौ पाँच रुपये');
    expect(speech.hi).toContain('यूपीआई');
    expect(speech.hi).not.toContain('₹');
    expect(speech.hiSegments.length).toBeGreaterThanOrEqual(5);
    expect(speech.hinglish).toContain('ek lakh nabbe hazaar teen sau paanch rupaye');
    expect(speech.hinglishSegments.length).toBeGreaterThanOrEqual(5);
    expect(speech.en).toContain('Ramlal Patidar');
    expect(speech.en).toContain('Gross');
    expect(speech.en).toContain('Net payable');
  });

  it('evaluateMandiGuard executes all 3 checks, flags outliers & duplicates, and stays honest about speech confidence', () => {
    const parsed = parseDeal(
      'Ramlal ka soyabean 42 quintal 30 kilo, bhav 9000, pandrah hazaar nagad diya',
      { ...CTX, fromMic: true },
    );
    const settlement = computeSettlement(
      {
        farmerId: FARMER.id,
        commodity: 'soyabean',
        grams: 4_230_000,
        bhavPaisePerQuintal: 900_000,
        cashAdvancesPaise: [1_500_000],
        overrides: {},
      },
      DEFAULT_INDORE_RATE_CARD,
      'demo',
    );

    const guard = evaluateMandiGuard({
      parsed,
      settlement,
      farmerId: FARMER.id,
      commodity: 'soyabean',
      grams: 4_230_000,
      bhavPaise: 900_000,
      profile: 'demo',
      mandiDate: '2026-12-08',
      fromMic: true,
      bhavAverages: { soyabean: { avgPaise: 465_000, count: 5 } },
      existingDaySlips: [
        {
          id: 's_prev',
          slipNo: 'PP-261208-001',
          farmerId: FARMER.id,
          commodity: 'soyabean',
          grams: 4_230_000,
          status: 'confirmed',
        },
      ],
    });

    expect(guard.speechCheck.acousticConfidenceAvailable).toBe(false);
    expect(guard.alerts.some((a) => a.id === 'speech_confusable_numbers')).toBe(true);
    expect(guard.alerts.some((a) => a.id === 'biz_bhav_outlier')).toBe(true);
    expect(guard.alerts.some((a) => a.id === 'biz_possible_duplicate')).toBe(true);
    expect(guard.alerts.some((a) => a.id === 'biz_mp_farmer_aadhat_caution')).toBe(true);
    expect(guard.requiresOverride).toBe(true);

    const rec = createGuardOverrideRecord('biz_bhav_outlier', 'bhav', 'Munim', 'Verified auction slip', 1, 'ov_1');
    expect(rec.warningId).toBe('biz_bhav_outlier');
  });

  it('hard-blocks uncertain farmer or unresolved numerical tokens without allow-override', () => {
    const parsed = parseDeal('Rakesh ka soyabean 10 quintal, bhav 4500, bhada 500', CTX);
    const guard = evaluateMandiGuard({
      parsed,
      settlement: null,
      farmerId: parsed.farmer?.matchedFarmerId,
      commodity: 'soyabean',
      grams: 1_000_000,
      bhavPaise: 450_000,
      profile: 'mp',
      mandiDate: '2026-12-08',
      fromMic: false,
      bhavAverages: {},
      existingDaySlips: [],
    });

    expect(guard.canProceed).toBe(false);
    expect(guard.alerts.some((a) => a.field === 'farmer' && !a.overridable)).toBe(true);
    expect(guard.alerts.some((a) => a.field === 'bhada' && !a.overridable)).toBe(true);
  });

  it('speaks natural Hindi mandi amounts (hazaar, lakh, paise, fractions) cleanly', () => {
    expect(paiseToHindiWords(19_030_500)).toBe('एक लाख नब्बे हज़ार तीन सौ पाँच रुपये');
    expect(paiseToHindiWords(33_840)).toBe('तीन सौ अड़तीस रुपये चालीस पैसे');
    expect(bpsToHindiWords(150)).toBe('डेढ़ प्रतिशत');
    expect(bpsToHindiWords(250)).toBe('ढाई प्रतिशत');

    const sunao = buildSunaoSpeech(4_230_000, 465_000, 19_030_500);
    expect(sunao).toContain('बयालीस क्विंटल तीस किलो');
    expect(sunao).toContain('चार हज़ार छह सौ पचास रुपये प्रति क्विंटल');
    expect(sunao).toContain('एक लाख नब्बे हज़ार तीन सौ पाँच रुपये');
    expect(sunao).not.toContain('₹');

    const sunaoEn = buildSunaoSpeech(4_230_000, 465_000, 19_030_500, 'en');
    expect(sunaoEn).toContain('42 quintal 30 kilo');
    expect(sunaoEn).toContain('4,650 rupees per quintal');
    expect(sunaoEn).toContain('1,90,305 rupees');

    const sunaoHinglish = buildSunaoSpeech(4_230_000, 465_000, 19_030_500, 'hinglish');
    expect(sunaoHinglish).toContain('bayalis quintal tees kilo');
    expect(sunaoHinglish).toContain('ek lakh nabbe hazaar teen sau paanch rupaye');
  });
});
