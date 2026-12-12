import { describe, expect, it } from 'vitest';
import {
  applyCorrection,
  DEFAULT_COMMODITIES,
  DEFAULT_INDORE_RATE_CARD,
  evaluateMandiGuard,
  parseDeal,
  refineMandiTranscript,
  type DraftDealState,
  type Farmer,
  type ParseContext,
} from '@parchi/core';

const FARMERS: Farmer[] = [
  {
    id: 'f_01_ramlal_dep',
    nameHi: 'रामलाल पाटीदार',
    nameEn: 'Ramlal Patidar',
    aliases: ['ramlal'],
    village: 'Depalpur',
    phone: '9826011001',
    upiVpa: 'ramlal.patidar@upi',
    createdAt: '2026-11-01T00:00:00Z',
  },
  {
    id: 'f_02_ramlal_san',
    nameHi: 'रामलाल वर्मा',
    nameEn: 'Ramlal Verma',
    aliases: ['ramlal'],
    village: 'Sanwer',
    phone: '9826011002',
    upiVpa: 'ramlal.verma@upi',
    createdAt: '2026-11-01T00:00:00Z',
  },
  {
    id: 'f_04_mohan_hatod',
    nameHi: 'मोहन चौधरी',
    nameEn: 'Mohan Choudhary',
    aliases: ['mohan'],
    village: 'Hatod',
    phone: '9826011004',
    upiVpa: 'mohan@upi',
    createdAt: '2026-11-01T00:00:00Z',
  },
  {
    id: 'f_07_ramesh_kampel',
    nameHi: 'रमेश धाकड़',
    nameEn: 'Ramesh Dhakad',
    aliases: ['ramesh'],
    village: 'Kampel',
    phone: '9826011007',
    upiVpa: 'ramesh@upi',
    createdAt: '2026-11-01T00:00:00Z',
  },
];

const CTX: ParseContext = {
  rateCard: DEFAULT_INDORE_RATE_CARD,
  profile: 'demo',
  farmers: FARMERS,
  commodities: DEFAULT_COMMODITIES,
};

describe('Phase 2 mandatory parser & financial regression suite', () => {
  it('1. "paanch hazaar chaar sau" parses as ₹5,400 (540000 paise), never ₹8,900', () => {
    const p1 = parseDeal('Mohan ka soyabean 10 quintal, bhav paanch hazaar chaar sau', CTX);
    expect(p1.bhavPaisePerQuintal?.value).toBe(540_000);

    const p2 = parseDeal('मोहन का सोयाबीन १० क्विंटल, भाव पाँच हज़ार चार सौ', CTX);
    expect(p2.bhavPaisePerQuintal?.value).toBe(540_000);
  });

  it('2. "saade teen hazaar nagad diya" parses as ₹3,500 (350000 paise)', () => {
    const p1 = parseDeal('Mohan ka soyabean 10 quintal, bhav 4500, saade teen hazaar nagad diya', CTX);
    expect(p1.cashAdvancesPaise.map((c) => c.value)).toEqual([350_000]);

    const p2 = parseDeal('मोहन का सोयाबीन १० क्विंटल, भाव ४५००, साढ़े तीन हजार नकद दिया', CTX);
    expect(p2.cashAdvancesPaise.map((c) => c.value)).toEqual([350_000]);
  });

  it('3. Rajesh must never silently resolve to Ramesh', () => {
    const p = parseDeal('Rajesh ka soyabean 10 quintal, bhav 4500', CTX);
    expect(p.farmer?.matchedFarmerId).toBeUndefined();
  });

  it('4. Rakesh must never silently resolve to an unrelated farmer', () => {
    const p = parseDeal('Rakesh ka soyabean 10 quintal, bhav 4500', CTX);
    expect(p.farmer?.matchedFarmerId).toBeUndefined();
  });

  it('5. Rohan must never silently resolve to Mohan', () => {
    const p = parseDeal('Rohan ka soyabean 10 quintal, bhav 4500', CTX);
    expect(p.farmer?.matchedFarmerId).toBeUndefined();
  });

  it('6. "rate chhiyalis pachaas" resolves cleanly to ₹4,650 (465000 paise) or flags ambiguity, never ₹46', () => {
    const p = parseDeal('Mohan ka soyabean 10 quintal, rate chhiyalis pachaas', CTX);
    expect(p.bhavPaisePerQuintal?.value).not.toBe(4_600);
    if (p.bhavPaisePerQuintal) {
      expect(p.bhavPaisePerQuintal.value).toBe(465_000);
    } else {
      expect(p.ambiguities.some((a) => a.field === 'bhav')).toBe(true);
    }
    expect(p.unparsedTokens.some((t) => t.text.toLowerCase() === 'pachaas')).toBe(false);
  });

  it('7. "nagad hata do" removes cash advance and never interprets "do" as ₹2', () => {
    const draft: DraftDealState = {
      farmerId: 'f_04_mohan_hatod',
      commodity: 'soyabean',
      grams: 1_000_000,
      bhavPaisePerQuintal: 450_000,
      cashAdvancesPaise: [500_000],
      overrides: {},
      cashAtSettlementPaise: 0,
    };
    const res = applyCorrection(draft, 'nagad hata do', CTX);
    expect(res.applied).toBe(true);
    expect(res.draft.cashAdvancesPaise).toEqual([]);

    const p = parseDeal('Mohan ka soyabean 10 quintal, bhav 4500, 2000 nagad diya, nagad hata do', CTX);
    expect(p.cashAdvancesPaise).toEqual([]);
  });

  it('8. "43 quintal 20 kilo kar do" represents 43 quintals and 20 kilos (4,320,000 g)', () => {
    const draft: DraftDealState = {
      farmerId: 'f_04_mohan_hatod',
      commodity: 'soyabean',
      grams: 4_230_000,
      bhavPaisePerQuintal: 465_000,
      cashAdvancesPaise: [],
      overrides: {},
      cashAtSettlementPaise: 0,
    };
    const res = applyCorrection(draft, '43 quintal 20 kilo kar do', CTX);
    expect(res.applied).toBe(true);
    expect(res.draft.grams).toBe(4_320_000);
  });

  it('9. "bina hamali ke" removes hamali (Latin & Devanagari)', () => {
    const p1 = parseDeal('Mohan ka soyabean 10 quintal, bhav 4500, bina hamali ke', CTX);
    expect(p1.deductions.hamali?.removed).toBe(true);

    const p2 = parseDeal('मोहन का सोयाबीन १० क्विंटल, भाव ४५००, बिना हमाली के', CTX);
    expect(p2.deductions.hamali?.removed).toBe(true);
  });

  it('10. "bhav 4650 nahi 4700" replaces ₹4,650 with ₹4,700 (470000 paise)', () => {
    const p1 = parseDeal('Mohan ka soyabean 10 quintal, bhav 4650 nahi 4700', CTX);
    expect(p1.bhavPaisePerQuintal?.value).toBe(470_000);

    const p2 = parseDeal('मोहन का सोयाबीन १० क्विंटल, भाव ४६५० नहीं ४७००', CTX);
    expect(p2.bhavPaisePerQuintal?.value).toBe(470_000);
  });

  it('11. "bhada 500" must not silently disappear', () => {
    const p = parseDeal('Mohan ka soyabean 10 quintal, bhav 4500, bhada 500', CTX);
    const surfacedAsOverride = p.deductions.bhada?.rate === 50_000;
    const surfacedAsFlag = p.ambiguities.some((a) => a.field === 'bhada' || a.field === 'unresolved_amount');
    expect(surfacedAsOverride || surfacedAsFlag).toBe(true);
  });

  it('12. "pichhla 5000 baaki" must be interpreted or explicitly flagged', () => {
    const p = parseDeal('Mohan ka soyabean 10 quintal, bhav 4500, pichhla 5000 baaki', CTX);
    const hasPreviousBalance = p.previousBalancePaise?.value === 500_000;
    const hasFlag = p.ambiguities.some((a) => a.field === 'previous_balance' || a.field === 'unresolved_amount');
    expect(hasPreviousBalance || hasFlag).toBe(true);
  });

  it('13. Devanagari input behaves consistently with Latin transliteration', () => {
    const deva = parseDeal('मोहन जी का गेहूँ १० कुंटल, ४६५० के भाव से, बिना हमाली के', CTX);
    const latn = parseDeal('Mohan ji ka gehu 10 kuntal, 4650 ke bhav se, bina hamali ke', CTX);
    expect(deva.farmer?.matchedFarmerId).toBe(latn.farmer?.matchedFarmerId);
    expect(deva.commodity?.value).toBe('gehu');
    expect(latn.commodity?.value).toBe('gehu');
    expect(deva.weightGrams?.value).toBe(1_000_000);
    expect(latn.weightGrams?.value).toBe(1_000_000);
    expect(deva.bhavPaisePerQuintal?.value).toBe(465_000);
    expect(latn.bhavPaisePerQuintal?.value).toBe(465_000);
    expect(deva.deductions.hamali?.removed).toBe(true);
    expect(latn.deductions.hamali?.removed).toBe(true);
  });

  it('14. Multiple-line input parses correctly in parseDeal', () => {
    const p = parseDeal(
      'Mohan ka soyabean 42 quintal 30 kilo\nbhav 4650\nbhav 4700 kar do\nhamali hata do',
      CTX,
    );
    expect(p.farmer?.matchedFarmerId).toBe('f_04_mohan_hatod');
    expect(p.commodity?.value).toBe('soyabean');
    expect(p.weightGrams?.value).toBe(4_230_000);
    expect(p.bhavPaisePerQuintal?.value).toBe(470_000);
    expect(p.deductions.hamali?.removed).toBe(true);
  });

  it('15. Numbers without commas parse correctly', () => {
    const p = parseDeal('Mohan ka soyabean 12 quintal, bhav 4650, nagad 15000 diya', CTX);
    expect(p.bhavPaisePerQuintal?.value).toBe(465_000);
    expect(p.cashAdvancesPaise.map((c) => c.value)).toEqual([1_500_000]);
  });

  it('16. Self-corrections do not create duplicate amounts', () => {
    const p1 = parseDeal('Mohan ka soyabean 10 quintal, bhav 4650, nagad 3000 nahi 4000', CTX);
    expect(p1.cashAdvancesPaise.map((c) => c.value)).toEqual([400_000]);

    const p2 = parseDeal('Mohan ka soyabean 10 quintal, bhav 4650, bhav 4700', CTX);
    expect(p2.bhavPaisePerQuintal?.value).toBe(470_000);
  });

  it('17. New mandi vocabulary: katta, kuntal, mandi fee, and suffixes ji/bhai/seth', () => {
    const p = parseDeal('Mohan bhai ka gehu 10 katta, bhav 2500, mandi fee 375', CTX);
    expect(p.farmer?.matchedFarmerId).toBe('f_04_mohan_hatod');
    expect(p.commodity?.value).toBe('gehu');
    expect(p.bags?.value).toBe(10);
    expect(p.deductions.mandi_fee?.rate).toBe(37_500);
  });

  it('18. Speech ASR variants: "Ramlal ko soya bean", "रामलाल को सोया बीन", split "राम लाल", and "dollar chana"', () => {
    const hinglish = parseDeal('Ramlal ko soya bean 10 quintal, bhav 4650', CTX);
    expect(hinglish.farmer?.candidates.length).toBeGreaterThanOrEqual(2);
    expect(hinglish.commodity?.value).toBe('soyabean');
    expect(hinglish.weightGrams?.value).toBe(1_000_000);
    expect(hinglish.bhavPaisePerQuintal?.value).toBe(465_000);
    expect(hinglish.unparsedTokens).not.toContain('bean');

    const hindiSplit = parseDeal('राम लाल को सोया बीन १० क्विंटल, भाव ४६५०', CTX);
    expect(hindiSplit.farmer?.candidates.length).toBeGreaterThanOrEqual(2);
    expect(hindiSplit.commodity?.value).toBe('soyabean');
    expect(hindiSplit.weightGrams?.value).toBe(1_000_000);
    expect(hindiSplit.bhavPaisePerQuintal?.value).toBe(465_000);

    const dollarChana = parseDeal('Mohan ko dollar chana 5 quintal, bhav 5800', CTX);
    expect(dollarChana.farmer?.matchedFarmerId).toBe('f_04_mohan_hatod');
    expect(dollarChana.commodity?.value).toBe('chana');
  });

  it('19. Attached units/symbols, @rate, /q, %, and ₹.../- parse cleanly', () => {
    const p = parseDeal('Mohan ka soyabean 12kg, @4650/q, aadhat 1%, nagad ₹4,000/-', CTX);
    expect(p.farmer?.matchedFarmerId).toBe('f_04_mohan_hatod');
    expect(p.commodity?.value).toBe('soyabean');
    expect(p.weightGrams?.value).toBe(12_000);
    expect(p.bhavPaisePerQuintal?.value).toBe(465_000);
    expect(p.deductions.aadhat?.rate).toBe(100);
    expect(p.cashAdvancesPaise.map((c) => c.value)).toEqual([400_000]);
  });

  it('20. Order-independent farmer, reverse deductions, flexible connectors, and inferred bhav', () => {
    const p1 = parseDeal('42 quintal soyabean Ramlal Depalpur wale ka, 4650 rupaye quintal, 8 rupaye hamali, nagad mein 5000', CTX);
    expect(p1.farmer?.matchedFarmerId).toBe('f_01_ramlal_dep');
    expect(p1.commodity?.value).toBe('soyabean');
    expect(p1.weightGrams?.value).toBe(4_200_000);
    expect(p1.bhavPaisePerQuintal?.value).toBe(465_000);
    expect(p1.deductions.hamali?.rate).toBe(800);
    expect(p1.cashAdvancesPaise.map((c) => c.value)).toEqual([500_000]);

    const p2 = parseDeal('bhav hai 4700, 10 quintal gehu Mohan ka, 2 rupaye tulai', CTX);
    expect(p2.farmer?.matchedFarmerId).toBe('f_04_mohan_hatod');
    expect(p2.commodity?.value).toBe('gehu');
    expect(p2.weightGrams?.value).toBe(1_000_000);
    expect(p2.bhavPaisePerQuintal?.value).toBe(470_000);
    expect(p2.deductions.tulai?.rate).toBe(200);
  });

  it('21. English compound numbers, ASR "पांच सो", and contextual ASR homophones', () => {
    const eng = parseDeal('Mohan ka soyabean forty-two quintal, bhav four thousand six hundred fifty', CTX);
    expect(eng.weightGrams?.value).toBe(4_200_000);
    expect(eng.bhavPaisePerQuintal?.value).toBe(465_000);

    const asr = parseDeal('मोहन का सोयाबीन १० क्विंटल, भाओ ४६५०, हमारी ८, दुलाई २, आदत १%, नकद पांच सो', CTX);
    expect(asr.farmer?.matchedFarmerId).toBe('f_04_mohan_hatod');
    expect(asr.bhavPaisePerQuintal?.value).toBe(465_000);
    expect(asr.deductions.hamali?.rate).toBe(800);
    expect(asr.deductions.tulai?.rate).toBe(200);
    expect(asr.deductions.aadhat?.rate).toBe(100);
    expect(asr.cashAdvancesPaise.map((c) => c.value)).toEqual([50_000]);
  });

  it('22. Multi-line village clarification resolves farmer ambiguity', () => {
    const p = parseDeal('Ramlal ka soyabean 10 quintal, bhav 4650\ngaon Depalpur', CTX);
    expect(p.farmer?.matchedFarmerId).toBe('f_01_ramlal_dep');
    expect(p.ambiguities.some((a) => a.field === 'farmer')).toBe(false);
  });

  it('23. User phrase parses cleanly and evaluateMandiGuard generates unique alert IDs', () => {
    const p = parseDeal(
      '2 quintal soyabean Ramlal Depalpur wale ka, 4650 rupaye quintal, 8 rupaye hamali, nagad mein 5000',
      CTX,
    );
    expect(p.farmer?.matchedFarmerId).toBe('f_01_ramlal_dep');
    expect(p.commodity?.value).toBe('soyabean');
    expect(p.weightGrams?.value).toBe(200_000);
    expect(p.bhavPaisePerQuintal?.value).toBe(465_000);
    expect(p.deductions.hamali?.rate).toBe(800);
    expect(p.cashAdvancesPaise.map((c) => c.value)).toEqual([500_000]);
    expect(p.ambiguities).toEqual([]);

    // Partial/incomplete utterance with multiple unresolved numbers must emit unique alert keys
    const partial = parseDeal('Ramlal Depalpur wale ka soyabean 2 4650 8 5000', CTX);
    const guard = evaluateMandiGuard({
      parsed: partial,
      settlement: null,
      farmerId: partial.farmer?.matchedFarmerId,
      commodity: partial.commodity?.value,
      grams: partial.weightGrams?.value,
      bhavPaise: partial.bhavPaisePerQuintal?.value,
      profile: 'demo',
      mandiDate: '2026-12-08',
      fromMic: false,
      bhavAverages: {},
      existingDaySlips: [],
      acknowledgedAlertIds: new Set(),
    });
    const ids = guard.alerts.map((a) => a.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('24. Real AI4Bharat offline phone transcripts parse accurately', () => {
    const samples = [
      'बयालीस कुंटल सोयाबीन रामलाल देपालपुर वाले का चार हज़ार छः सौ पचास रुपय कवंटल आठ रुपये हम्माली नगद में पाँच हज़ार दिए',
      'बयालीस क्विंटल सोयाबीन रामलाल देपाल पुरवाले का चार हजार छः सौ पचास रुपये क्विंटल आठ रुपये हम्माली नगद में पाच हजार दिए',
      'बयालीस क्विंटल सोयाबीन रामलाल देपाल पुरवाले का चार हज़ार छः सौ पचास रुपय क्वंटल आठ रुपये हम्माली नगद में पाँच हज़ार दी',
    ];
    for (const raw of samples) {
      const p = parseDeal(refineMandiTranscript(raw), { ...CTX, fromMic: true });
      expect(p.farmer?.matchedFarmerId).toBe('f_01_ramlal_dep');
      expect(p.commodity?.value).toBe('soyabean');
      expect(p.weightGrams?.value).toBe(4_200_000);
      expect(p.bhavPaisePerQuintal?.value).toBe(465_000);
      expect(p.deductions.hamali?.rate).toBe(800);
      expect(p.cashAdvancesPaise.map((c) => c.value)).toEqual([500_000]);
      expect(p.ambiguities).toEqual([]);
    }

    const partialOffline = parseDeal(
      refineMandiTranscript('चार हजार छः सौ पचास रुपये कुवंटल और आठ रुपये हम्माली'),
      { ...CTX, fromMic: true },
    );
    expect(partialOffline.bhavPaisePerQuintal?.value).toBe(465_000);
    expect(partialOffline.deductions.hamali?.rate).toBe(800);
  });

  it('25. Mohan gehu without nasal mark, Persent in Devanagari, fasal hai gehu, and spoken decimals', () => {
    const gehuDeal = parseDeal('मोहन का गेहू दस क्विंटल भाव दो हज़ार पाँच सौ पचास बिना हमाली के', {
      ...CTX,
      fromMic: true,
    });
    expect(gehuDeal.farmer?.matchedFarmerId).toBe('f_04_mohan_hatod');
    expect(gehuDeal.commodity?.value).toBe('gehu');
    expect(gehuDeal.weightGrams?.value).toBe(1_000_000);
    expect(gehuDeal.bhavPaisePerQuintal?.value).toBe(255_000);
    expect(gehuDeal.deductions.hamali?.removed).toBe(true);
    expect(gehuDeal.ambiguities).toEqual([]);

    const persentDeal = parseDeal(
      'मोहन का सोयाबीन बारह किलो चार हज़ार छः सौ पचास रुपये क्विंटल आढ़त एक पर्सेंट और नगद चार हज़ार रुपये',
      { ...CTX, fromMic: true },
    );
    expect(persentDeal.farmer?.matchedFarmerId).toBe('f_04_mohan_hatod');
    expect(persentDeal.commodity?.value).toBe('soyabean');
    expect(persentDeal.weightGrams?.value).toBe(12_000);
    expect(persentDeal.bhavPaisePerQuintal?.value).toBe(465_000);
    expect(persentDeal.deductions.aadhat?.rate).toBe(100);
    expect(persentDeal.cashAdvancesPaise.map((c) => c.value)).toEqual([400_000]);

    const onlyCrop = parseDeal('फसल है गेहूं', { ...CTX, fromMic: true });
    expect(onlyCrop.commodity?.value).toBe('gehu');
    expect(onlyCrop.unparsedTokens).toEqual([]);

    const decimalAndJoinedVillage = parseDeal(
      'रामलाल देपालपुरवाले का गेहु बयालीस पॉइंट पाँच क्विंटल, रेट है तीन हजार पचास',
      { ...CTX, fromMic: true },
    );
    expect(decimalAndJoinedVillage.farmer?.matchedFarmerId).toBe('f_01_ramlal_dep');
    expect(decimalAndJoinedVillage.commodity?.value).toBe('gehu');
    expect(decimalAndJoinedVillage.weightGrams?.value).toBe(4_250_000);
    expect(decimalAndJoinedVillage.bhavPaisePerQuintal?.value).toBe(305_000);
  });
});
