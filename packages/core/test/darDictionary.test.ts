import { describe, expect, it } from 'vitest';
import {
  DAR_HEAD_DICTIONARY,
  DEFAULT_COMMODITIES,
  DEFAULT_INDORE_RATE_CARD,
  computeSettlement,
  parseDeal,
  type Farmer,
  type ParseContext,
  type RateCard,
} from '@parchi/core';

const TEST_FARMERS: Farmer[] = [
  {
    id: 'f_ramlal_dep',
    nameHi: 'रामलाल पाटीदार',
    nameEn: 'Ramlal Patidar',
    aliases: ['ramlal'],
    village: 'Depalpur',
    phone: '9826011111',
    upiVpa: 'ramlal@upi',
    createdAt: '2026-11-01T00:00:00Z',
  },
  {
    id: 'f_vikas_mhow',
    nameHi: 'विकास पाटीदार',
    nameEn: 'Vikas Patidar',
    aliases: ['vikas'],
    village: 'Mhow',
    phone: '9826099999',
    upiVpa: 'vikas@upi',
    createdAt: '2026-11-01T00:00:00Z',
  },
];

const CTX: ParseContext = {
  rateCard: DEFAULT_INDORE_RATE_CARD,
  profile: 'demo',
  farmers: TEST_FARMERS,
  commodities: DEFAULT_COMMODITIES,
};

describe('Offline Dar Dictionary & Full Rate Card Parser', () => {
  it('covers every seeded head in DEFAULT_INDORE_RATE_CARD', () => {
    const dictKeys = new Set(DAR_HEAD_DICTIONARY.map((d) => d.key));
    for (const head of DEFAULT_INDORE_RATE_CARD.heads) {
      expect(dictKeys.has(head.key)).toBe(true);
    }
  });

  it('parses all 29 seeded Dar heads offline in Hinglish & Devanagari (set and remove)', () => {
    const cases: Array<{ key: string; setText: string; expectedRate: number; expectedBasis: string; removeText: string }> = [
      { key: 'hamali', setText: 'hamali 9', expectedRate: 900, expectedBasis: 'per_quintal', removeText: 'bina hamali ke' },
      { key: 'tulai', setText: 'तुलाई 3', expectedRate: 300, expectedBasis: 'per_quintal', removeText: 'tulai nahi' },
      { key: 'aadhat', setText: 'आढ़त 1.5%', expectedRate: 150, expectedBasis: 'percent_of_gross', removeText: 'aadhat hata do' },
      { key: 'bardana', setText: '40 bori bardana 18 rupaye bori', expectedRate: 1800, expectedBasis: 'per_bag', removeText: 'bina bardana ke' },
      { key: 'mandi_fee', setText: 'mandi shulk 2%', expectedRate: 200, expectedBasis: 'percent_of_gross', removeText: 'mandi fee hata do' },
      { key: 'utarai', setText: 'उतराई 4', expectedRate: 400, expectedBasis: 'per_bag', removeText: 'bina utarai ke' },
      { key: 'chhanai', setText: 'chhanai 7', expectedRate: 700, expectedBasis: 'per_quintal', removeText: 'छनाई नहीं' },
      { key: 'bharai', setText: 'bharai 3 rupaye bori', expectedRate: 300, expectedBasis: 'per_bag', removeText: 'bharai hata do' },
      { key: 'warai', setText: 'वराई 2', expectedRate: 200, expectedBasis: 'per_quintal', removeText: 'bina warai ke' },
      { key: 'silai', setText: 'सिलाई 2.5', expectedRate: 250, expectedBasis: 'per_bag', removeText: 'silai nahi' },
      { key: 'ladai', setText: 'लदाई 5', expectedRate: 500, expectedBasis: 'per_bag', removeText: 'ladai hata do' },
      { key: 'thappi', setText: 'थप्पी 3', expectedRate: 300, expectedBasis: 'per_bag', removeText: 'bina thappi ke' },
      { key: 'dharmakanta', setText: 'धर्मकांटा 100', expectedRate: 10000, expectedBasis: 'flat', removeText: 'dharmakanta hata do' },
      { key: 'bora_wajan', setText: 'बोरा वजन 600 ग्राम', expectedRate: 600, expectedBasis: 'per_bag_weight', removeText: 'bina bora wajan ke' },
      { key: 'karda', setText: 'करदा 1.25%', expectedRate: 125, expectedBasis: 'percent_of_weight', removeText: 'karda nahi' },
      { key: 'nami_katoti', setText: 'नमी कटौती 2%', expectedRate: 200, expectedBasis: 'percent_of_weight', removeText: 'nami hata do' },
      { key: 'sookha', setText: 'सूखा 0.5%', expectedRate: 50, expectedBasis: 'percent_of_weight', removeText: 'bina sookha ke' },
      { key: 'namoona', setText: 'नमूना 250 ग्राम', expectedRate: 250, expectedBasis: 'flat_weight', removeText: 'namoona nahi' },
      { key: 'rdf', setText: 'rdf 2%', expectedRate: 200, expectedBasis: 'percent_of_gross', removeText: 'bina rdf ke' },
      { key: 'kkf', setText: 'कृषक कल्याण कोष 0.5%', expectedRate: 50, expectedBasis: 'percent_of_gross', removeText: 'kkf hata do' },
      { key: 'vikas', setText: 'विकास शुल्क 0.5%', expectedRate: 50, expectedBasis: 'percent_of_gross', removeText: 'bina vikas ke' },
      { key: 'cow_welfare', setText: 'गौशाला 0.2%', expectedRate: 20, expectedBasis: 'percent_of_gross', removeText: 'gaushala nahi' },
      { key: 'awaaz', setText: 'आवाज फंड 0.5%', expectedRate: 50, expectedBasis: 'percent_of_gross', removeText: 'awaaz hata do' },
      { key: 'kasar', setText: 'कसर 50', expectedRate: 5000, expectedBasis: 'flat', removeText: 'bina kasar ke' },
      { key: 'munimi', setText: 'मुनीमी 15', expectedRate: 1500, expectedBasis: 'flat', removeText: 'munimi hata do' },
      { key: 'dharmada', setText: 'धर्मादा 10', expectedRate: 1000, expectedBasis: 'flat', removeText: 'dharmada nahi' },
      { key: 'dalali', setText: 'दलाली 0.5%', expectedRate: 50, expectedBasis: 'percent_of_gross', removeText: 'bina dalali ke' },
      { key: 'peshgi', setText: 'peshgi katauti 200', expectedRate: 20000, expectedBasis: 'flat', removeText: 'peshgi katauti hata do' },
      { key: 'gst_rcm', setText: 'जीएसटी 5%', expectedRate: 500, expectedBasis: 'percent_of_gross', removeText: 'gst nahi' },
    ];

    expect(cases).toHaveLength(DEFAULT_INDORE_RATE_CARD.heads.length);

    for (const c of cases) {
      const res = parseDeal(`Ramlal Depalpur ka soyabean 10 quintal, bhav 4600, ${c.setText}`, CTX);
      const ded = res.deductions[c.key];
      expect(ded, `Missing head ${c.key} for "${c.setText}"`).toBeDefined();
      expect(ded?.basis).toBe(c.expectedBasis);
      expect(ded?.rate).toBe(c.expectedRate);

      const rem = parseDeal(`Ramlal Depalpur ka soyabean 10 quintal, bhav 4600, ${c.removeText}`, CTX);
      expect(rem.deductions[c.key]?.removed, `Failed removal for ${c.key}: "${c.removeText}"`).toBe(true);
    }
  });

  it('supports custom user-added Rate Card heads offline', () => {
    const customCard: RateCard = {
      ...DEFAULT_INDORE_RATE_CARD,
      heads: [
        ...DEFAULT_INDORE_RATE_CARD.heads,
        {
          key: 'custom_palai',
          labelHi: 'पलाई',
          labelEn: 'Palai',
          enabled: false,
          basis: 'per_bag',
          rate: 250,
          bearer: 'farmer',
          order: 31,
        },
      ],
    };

    const res = parseDeal(
      'Ramlal Depalpur ka soyabean 10 quintal, bhav 4600, 20 bori, पलाई 4',
      { ...CTX, rateCard: customCard },
    );
    expect(res.deductions.custom_palai?.rate).toBe(400);
    expect(res.deductions.custom_palai?.basis).toBe('per_bag');

    const settlement = computeSettlement(
      {
        farmerId: res.farmer!.matchedFarmerId!,
        commodity: res.commodity!.value,
        grams: res.weightGrams!.value,
        bhavPaisePerQuintal: res.bhavPaisePerQuintal!.value,
        bags: res.bags?.value,
        cashAdvancesPaise: [],
        overrides: {
          custom_palai: {
            enabled: true,
            basis: res.deductions.custom_palai!.basis,
            rate: res.deductions.custom_palai!.rate,
            source: 'voice',
          },
        },
      },
      customCard,
      'demo',
    );
    expect(settlement.lines.deductions.find((d) => d.key === 'custom_palai')?.amount).toBe(8000);
  });

  it('protects personal names like Vikas and cash advance phrases like peshgi diya', () => {
    const res = parseDeal('Vikas ka soyabean 15 quintal bhav 4600, 3000 peshgi diya', CTX);
    expect(res.farmer?.matchedFarmerId).toBe('f_vikas_mhow');
    expect(res.deductions.vikas).toBeUndefined();
    expect(res.cashAdvancesPaise[0]?.value).toBe(300_000);
    expect(res.deductions.peshgi).toBeUndefined();
  });

  it('handles multi-line voice corrections on extended Dar heads and weight deductions', () => {
    const res = parseDeal(
      'Ramlal Depalpur ka soyabean 10 quintal bhav 4600, dharmakanta 100, namoona 250 gram\ndharmakanta 150 kar do\nnamoona 1 kilo kar do',
      CTX,
    );
    expect(res.deductions.dharmakanta?.rate).toBe(15_000);
    expect(res.deductions.namoona?.basis).toBe('flat_weight');
    expect(res.deductions.namoona?.rate).toBe(1000);
  });
});
