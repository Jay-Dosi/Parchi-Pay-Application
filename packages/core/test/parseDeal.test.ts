import { describe, expect, it } from 'vitest';
import {
  computeSettlement,
  DEFAULT_COMMODITIES,
  DEFAULT_INDORE_RATE_CARD,
  parseDeal,
  type Farmer,
  type ParseContext,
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
    id: 'f_ramlal_san',
    nameHi: 'रामलाल वर्मा',
    nameEn: 'Ramlal Verma',
    aliases: ['ramlal'],
    village: 'Sanwer',
    phone: '9826022222',
    upiVpa: 'ramlalv@upi',
    createdAt: '2026-11-01T00:00:00Z',
  },
  {
    id: 'f_kailash',
    nameHi: 'कैलाश माली',
    nameEn: 'Kailash Mali',
    aliases: ['kailash'],
    village: 'Mhow',
    phone: '9826033333',
    upiVpa: 'kailash@upi',
    createdAt: '2026-11-01T00:00:00Z',
  },
  {
    id: 'f_mohan',
    nameHi: 'मोहन चौधरी',
    nameEn: 'Mohan Choudhary',
    aliases: ['mohan'],
    village: 'Hatod',
    phone: '9826044444',
    upiVpa: 'mohan@upi',
    createdAt: '2026-11-01T00:00:00Z',
  },
];

const SINGLE_RAMLAL_CTX: ParseContext = {
  rateCard: DEFAULT_INDORE_RATE_CARD,
  profile: 'demo',
  farmers: TEST_FARMERS.filter((f) => f.id !== 'f_ramlal_san'),
  commodities: DEFAULT_COMMODITIES,
};

const MULTI_RAMLAL_CTX: ParseContext = {
  ...SINGLE_RAMLAL_CTX,
  farmers: TEST_FARMERS,
};

describe('parseDeal (30+ utterances and performance budget)', () => {
  it('1. Headline utterance -> Golden Case 1', () => {
    const text =
      'Ramlal ka soyabean 42 quintal 30 kilo, bhav 4,650, hamali 8 rupaye quintal, tulai 2, aadhat ek pratishat, chaar hazaar nagad diya.';
    const t0 = performance.now();
    const parsed = parseDeal(text, SINGLE_RAMLAL_CTX);
    const dt = performance.now() - t0;
    expect(dt).toBeLessThan(50);

    expect(parsed.farmer?.matchedFarmerId).toBe('f_ramlal_dep');
    expect(parsed.commodity?.value).toBe('soyabean');
    expect(parsed.weightGrams?.value).toBe(4_230_000);
    expect(parsed.bhavPaisePerQuintal?.value).toBe(465_000);
    expect(parsed.deductions.hamali?.rate).toBe(800);
    expect(parsed.deductions.tulai?.rate).toBe(200);
    expect(parsed.deductions.aadhat?.rate).toBe(100);
    expect(parsed.cashAdvancesPaise.map((c) => c.value)).toEqual([400_000]);
    expect(parsed.missingRequired).toEqual([]);

    const s = computeSettlement(
      {
        farmerId: parsed.farmer!.matchedFarmerId!,
        commodity: parsed.commodity!.value,
        grams: parsed.weightGrams!.value,
        bhavPaisePerQuintal: parsed.bhavPaisePerQuintal!.value,
        cashAdvancesPaise: parsed.cashAdvancesPaise.map((c) => c.value),
        overrides: parsed.deductions,
      },
      DEFAULT_INDORE_RATE_CARD,
      'demo',
    );
    expect(s.lines.payable).toBe(19_030_500);
  });

  it('2. Headline utterance in Devanagari -> identical settlement', () => {
    const text =
      'रामलाल का सोयाबीन ४२ क्विंटल ३० किलो, भाव ४,६५०, हमाली ८ रुपये क्विंटल, तुलाई २, आढ़त १ प्रतिशत, चार हजार नकद दिया।';
    const parsed = parseDeal(text, SINGLE_RAMLAL_CTX);
    expect(parsed.farmer?.matchedFarmerId).toBe('f_ramlal_dep');
    expect(parsed.commodity?.value).toBe('soyabean');
    expect(parsed.weightGrams?.value).toBe(4_230_000);
    expect(parsed.bhavPaisePerQuintal?.value).toBe(465_000);
    expect(parsed.cashAdvancesPaise[0]?.value).toBe(400_000);
  });

  it('3. Fully Hinglish number words', () => {
    const text = 'Ramlal ka soyabean bayalis quintal tees kilo, bhav chaar hazaar chhe sau pachaas';
    const parsed = parseDeal(text, SINGLE_RAMLAL_CTX);
    expect(parsed.weightGrams?.value).toBe(4_230_000);
    expect(parsed.bhavPaisePerQuintal?.value).toBe(465_000);
  });

  it('4. Saade teen hazaar nagad', () => {
    const parsed = parseDeal('Mohan ka chana 7 quintal 5 kilo, bhav 5400, saade teen hazaar nagad diya', SINGLE_RAMLAL_CTX);
    expect(parsed.cashAdvancesPaise[0]?.value).toBe(350_000);
  });

  it('5. Dedh pratishat aadhat', () => {
    const parsed = parseDeal('Ramlal ka soyabean 3 quintal 7 kilo, bhav 4333, aadhat dedh pratishat', SINGLE_RAMLAL_CTX);
    expect(parsed.deductions.aadhat?.rate).toBe(150);
    expect(parsed.deductions.aadhat?.basis).toBe('percent_of_gross');
  });

  it('6. Bardana with count and rate (Golden Case 2 as speech)', () => {
    const parsed = parseDeal('Kailash ka gehu 18 quintal, bhav 2500, bardana 40 bori 18 rupaye bori', SINGLE_RAMLAL_CTX);
    expect(parsed.farmer?.matchedFarmerId).toBe('f_kailash');
    expect(parsed.commodity?.value).toBe('gehu');
    expect(parsed.weightGrams?.value).toBe(1_800_000);
    expect(parsed.bags?.value).toBe(40);
    expect(parsed.deductions.bardana?.rate).toBe(1_800);
    const s = computeSettlement(
      {
        farmerId: parsed.farmer!.matchedFarmerId!,
        commodity: parsed.commodity!.value,
        grams: parsed.weightGrams!.value,
        bhavPaisePerQuintal: parsed.bhavPaisePerQuintal!.value,
        bags: parsed.bags?.value,
        cashAdvancesPaise: [],
        overrides: parsed.deductions,
      },
      DEFAULT_INDORE_RATE_CARD,
      'demo',
    );
    expect(s.lines.payable).toBe(4_365_000);
  });

  it('7. Golden Case 3 as speech', () => {
    const parsed = parseDeal('Mohan ka chana 7 quintal 5 kilo, bhav 5400, 3500 nagad diya', SINGLE_RAMLAL_CTX);
    const s = computeSettlement(
      {
        farmerId: parsed.farmer!.matchedFarmerId!,
        commodity: parsed.commodity!.value,
        grams: parsed.weightGrams!.value,
        bhavPaisePerQuintal: parsed.bhavPaisePerQuintal!.value,
        cashAdvancesPaise: parsed.cashAdvancesPaise.map((c) => c.value),
        overrides: parsed.deductions,
      },
      DEFAULT_INDORE_RATE_CARD,
      'demo',
    );
    expect(s.lines.payable).toBe(3_411_900);
    expect(s.lines.roundOff).toBe(20);
  });

  it('8. Golden Case 4 as speech', () => {
    const parsed = parseDeal('Ramlal ka soyabean 1 quintal, bhav 4000, paanch hazaar nagad diya', SINGLE_RAMLAL_CTX);
    const s = computeSettlement(
      {
        farmerId: parsed.farmer!.matchedFarmerId!,
        commodity: parsed.commodity!.value,
        grams: parsed.weightGrams!.value,
        bhavPaisePerQuintal: parsed.bhavPaisePerQuintal!.value,
        cashAdvancesPaise: parsed.cashAdvancesPaise.map((c) => c.value),
        overrides: parsed.deductions,
      },
      DEFAULT_INDORE_RATE_CARD,
      'demo',
    );
    expect(s.lines.payable).toBe(0);
    expect(s.lines.carryForward).toBe(105_000);
  });

  it('9. Golden Case 5 as speech', () => {
    const parsed = parseDeal('Ramlal ka soyabean 3 quintal 7 kilo, bhav 4333, aadhat 1.5 percent', SINGLE_RAMLAL_CTX);
    const s = computeSettlement(
      {
        farmerId: parsed.farmer!.matchedFarmerId!,
        commodity: parsed.commodity!.value,
        grams: parsed.weightGrams!.value,
        bhavPaisePerQuintal: parsed.bhavPaisePerQuintal!.value,
        cashAdvancesPaise: [],
        overrides: parsed.deductions,
      },
      DEFAULT_INDORE_RATE_CARD,
      'demo',
    );
    expect(s.lines.payable).toBe(1_307_200);
  });

  it('10. Golden Case 6 as speech under mp profile', () => {
    const parsed = parseDeal(
      'Ramlal ka soyabean 42 quintal 30 kilo, bhav 4650, hamali 8, tulai 2, aadhat 1 pratishat, 4000 nagad diya',
      SINGLE_RAMLAL_CTX,
    );
    const s = computeSettlement(
      {
        farmerId: parsed.farmer!.matchedFarmerId!,
        commodity: parsed.commodity!.value,
        grams: parsed.weightGrams!.value,
        bhavPaisePerQuintal: parsed.bhavPaisePerQuintal!.value,
        cashAdvancesPaise: parsed.cashAdvancesPaise.map((c) => c.value),
        overrides: parsed.deductions,
      },
      DEFAULT_INDORE_RATE_CARD,
      'mp',
    );
    expect(s.lines.payable).toBe(19_227_200);
  });

  it('11. Removed deduction (hamali nahi / mat lagao)', () => {
    const p1 = parseDeal('Ramlal ka soyabean 10 quintal, bhav 4500, hamali nahi', SINGLE_RAMLAL_CTX);
    expect(p1.deductions.hamali?.removed).toBe(true);
    const p2 = parseDeal('Ramlal ka soyabean 10 quintal, bhav 4500, tulai mat lagao', SINGLE_RAMLAL_CTX);
    expect(p2.deductions.tulai?.removed).toBe(true);
  });

  it('12. Two cash advances add up', () => {
    const parsed = parseDeal(
      'Ramlal ka soyabean 10 quintal, bhav 4500, do hazaar nagad diya, 1500 advance diya',
      SINGLE_RAMLAL_CTX,
    );
    expect(parsed.cashAdvancesPaise.map((c) => c.value)).toEqual([200_000, 150_000]);
  });

  it('13. UPI hint', () => {
    const parsed = parseDeal('Ramlal ka soyabean 10 quintal, bhav 4500, phonepe se dena', SINGLE_RAMLAL_CTX);
    expect(parsed.upiHint).toBe(true);
  });

  it('14. Missing bhav flags and never guesses', () => {
    const parsed = parseDeal('Ramlal ka soyabean 10 quintal', SINGLE_RAMLAL_CTX);
    expect(parsed.bhavPaisePerQuintal).toBeUndefined();
    expect(parsed.missingRequired).toContain('bhav');
  });

  it('15. Unknown words produce unparsed tokens/chips', () => {
    const parsed = parseDeal('Ramlal ka soyabean 10 quintal, bhav 4500, tractor kharab', SINGLE_RAMLAL_CTX);
    expect(parsed.unparsedTokens.map((t) => t.text)).toEqual(['tractor', 'kharab']);
  });

  it('16. Filler-heavy speech', () => {
    const parsed = parseDeal('haan toh, um, achha, Ramlal ka matlab soyabean 10 quintal, bhav 4500', SINGLE_RAMLAL_CTX);
    expect(parsed.farmer?.matchedFarmerId).toBe('f_ramlal_dep');
    expect(parsed.commodity?.value).toBe('soyabean');
    expect(parsed.weightGrams?.value).toBe(1_000_000);
  });

  it('17. Bare number with no unit after commodity flags ambiguous', () => {
    const parsed = parseDeal('Ramlal ka soyabean 42, bhav 4650', SINGLE_RAMLAL_CTX);
    expect(parsed.weightGrams).toBeUndefined();
    expect(parsed.ambiguities.some((a) => a.field === 'weight')).toBe(true);
  });

  it('18. Fuzzy spellings ("hammaali", "kwintal", "quintol")', () => {
    const parsed = parseDeal('Ramlal ka soyabean 10 kwintal, bhav 4500, hammaali 8', SINGLE_RAMLAL_CTX);
    expect(parsed.weightGrams?.value).toBe(1_000_000);
    expect(parsed.deductions.hamali?.rate).toBe(800);
    expect(parsed.fuzzyTokens).toContain('hammaali');

    const dl1 = parseDeal('Ramlal ka soyabean 10 quintol, bhav 4500', SINGLE_RAMLAL_CTX);
    expect(dl1.weightGrams?.value).toBe(1_000_000);
    expect(dl1.fuzzyTokens).toContain('quintol');
  });

  it('matches unique fuzzy Devanagari commodity, keyword, and number spellings', () => {
    const context: ParseContext = {
      ...SINGLE_RAMLAL_CTX,
      farmers: TEST_FARMERS.filter((farmer) => farmer.id === 'f_mohan'),
    };
    const parsed = parseDeal(
      'मोहन का सोयबीन तेन क्विंटल भाव 5500 हमली 8 मंडी शुलक 10',
      context,
    );

    expect(parsed.farmer?.matchedFarmerId).toBe('f_mohan');
    expect(parsed.commodity?.value).toBe('soyabean');
    expect(parsed.weightGrams?.value).toBe(300_000);
    expect(parsed.deductions.hamali?.rate).toBe(800);
    expect(parsed.fuzzyTokens).toEqual(expect.arrayContaining(['सोयबीन', 'तेन', 'हमली', 'शुलक']));
  });

  it('parses fuzzy Hindi fractional weights end to end', () => {
    const context: ParseContext = {
      ...SINGLE_RAMLAL_CTX,
      farmers: TEST_FARMERS.filter((farmer) => farmer.id === 'f_mohan'),
    };
    const saade = parseDeal('मोहन का चना साडे तिन क्विंटल भाव 5500', context);
    expect(saade.weightGrams?.value).toBe(350_000);
    expect(saade.fuzzyTokens).toContain('तिन');

    const paune = parseDeal('मोहन का चना पौने डो क्विंटल भाव 5500', context);
    expect(paune.weightGrams?.value).toBe(175_000);
    expect(paune.fuzzyTokens).toContain('डो');
  });

  it('19. Two-Ramlal ambiguity & village disambiguation', () => {
    const ambig = parseDeal('Ramlal ka soyabean 10 quintal, bhav 4500', MULTI_RAMLAL_CTX);
    expect(ambig.farmer?.matchedFarmerId).toBeUndefined();
    expect(ambig.farmer?.candidates.length).toBe(2);
    expect(ambig.ambiguities.some((a) => a.field === 'farmer')).toBe(true);

    const resolved = parseDeal('Ramlal Depalpur wale ka soyabean 10 quintal, bhav 4500', MULTI_RAMLAL_CTX);
    expect(resolved.farmer?.matchedFarmerId).toBe('f_ramlal_dep');
  });

  it('20-32. Additional commodities, fractions, orders, and scripts', () => {
    const cases: Array<[string, Partial<{ comm: string; grams: number; bhav: number; cash: number }>]> = [
      ['Kailash ka wheat 25 quintal, rate 2500', { comm: 'gehu', grams: 2_500_000, bhav: 250_000 }],
      ['Mohan ka maize 12.5 quintal, dar 2200', { comm: 'makka', grams: 1_250_000, bhav: 220_000 }],
      ['Ramlal ka lehsun 500 kilo, bhav 9500', { comm: 'lehsun', grams: 500_000, bhav: 950_000 }],
      ['Ramlal ka pyaz 30 kilo 8 quintal, bhav 2400', { comm: 'pyaz', grams: 830_000, bhav: 240_000 }],
      ['Ramlal ka masoor saade chaar quintal, bhav 6200', { comm: 'masoor', grams: 450_000, bhav: 620_000 }],
      ['Ramlal ka sarson sava do quintal, bhav 5400', { comm: 'sarson', grams: 225_000, bhav: 540_000 }],
      ['Ramlal ka tuar paune paanch quintal, bhav 7800', { comm: 'tuar', grams: 475_000, bhav: 780_000 }],
      ['Ramlal ka moong dedh quintal, bhav 7400, 1000 peshgi diya', { comm: 'moong', grams: 150_000, bhav: 740_000, cash: 100_000 }],
      ['Ramlal ka urad dhai quintal, bhav 7100, ₹2,000 nagad', { comm: 'urad', grams: 250_000, bhav: 710_000, cash: 200_000 }],
      ['Kailash ka gram 15 q 50 kg, rate 5800', { comm: 'chana', grams: 1_550_000, bhav: 580_000 }],
      ['कैलाश का गेहूं २० क्विंटल, भाव २६००, नकद ५००० दिया', { comm: 'gehu', grams: 2_000_000, bhav: 260_000, cash: 500_000 }],
      ['मोहन का चना १० क्विंटल २५ किलो, रेट ५५००, यूपीआई', { comm: 'chana', grams: 1_025_000, bhav: 550_000 }],
      ['Ramlal ka soyabean aadha quintal, bhav 4600', { comm: 'soyabean', grams: 50_000, bhav: 460_000 }],
    ];

    for (const [text, exp] of cases) {
      const p = parseDeal(text, SINGLE_RAMLAL_CTX);
      if (exp.comm) expect(p.commodity?.value, text).toBe(exp.comm);
      if (exp.grams) expect(p.weightGrams?.value, text).toBe(exp.grams);
      if (exp.bhav) expect(p.bhavPaisePerQuintal?.value, text).toBe(exp.bhav);
      if (exp.cash) expect(p.cashAdvancesPaise[0]?.value, text).toBe(exp.cash);
    }
  });
});
