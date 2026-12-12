import { describe, expect, it } from 'vitest';
import {
  buildWhisperPrompt,
  DEFAULT_COMMODITIES,
  DEFAULT_INDORE_RATE_CARD,
  parseDeal,
  refineMandiTranscript,
  selectBestAsrHypothesis,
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
    id: 'f_03_kailash_mhow',
    nameHi: 'कैलाश माली',
    nameEn: 'Kailash Mali',
    aliases: ['kailash'],
    village: 'Mhow',
    phone: '9826011003',
    upiVpa: 'kailash@upi',
    createdAt: '2026-11-01T00:00:00Z',
  },
];

const CTX: ParseContext = {
  rateCard: DEFAULT_INDORE_RATE_CARD,
  profile: 'demo',
  farmers: FARMERS,
  commodities: DEFAULT_COMMODITIES,
};

describe('ASR transcript refinement & N-best selection', () => {
  it('corrects common Hindi speech recognition homophones only in mandi context', () => {
    const raw = 'रामलाल देपालपुर वाले को सोया बिन 42 कुंतल 30 किलो, भाव 4650, हमारी 8 रुपये, दुलाई 2, आदत 1 प्रतिशत, पांच सो नक़द दिया';
    const refined = refineMandiTranscript(raw);

    expect(refined).toContain('सोयाबीन');
    expect(refined).toContain('क्विंटल');
    expect(refined).toContain('हमाली 8 रुपये');
    expect(refined).toContain('तुलाई 2');
    expect(refined).toContain('आढ़त 1 प्रतिशत');
    expect(refined).toContain('पांच सौ नकद');

    const parsed = parseDeal(refined, CTX);
    expect(parsed.farmer?.matchedFarmerId).toBe('f_01_ramlal_dep');
    expect(parsed.commodity?.value).toBe('soyabean');
    expect(parsed.weightGrams?.value).toBe(4_230_000);
    expect(parsed.bhavPaisePerQuintal?.value).toBe(465_000);
    expect(parsed.deductions.hamali?.rate).toBe(800);
    expect(parsed.deductions.tulai?.rate).toBe(200);
    expect(parsed.deductions.aadhat?.rate).toBe(100);
    expect(parsed.cashAdvancesPaise.map((c) => c.value)).toEqual([50_000]);
  });

  it('picks the best mandi-structured hypothesis from N-best ASR alternatives', () => {
    const alts = [
      'राम नल को सो या तीन 42 पिंटल भाव 4650',
      'रामलाल को सोयाबीन 42 क्विंटल भाव 4650',
    ];
    const picked = selectBestAsrHypothesis(alts, CTX);
    expect(picked.index).toBe(1);
    expect(picked.transcript).toBe('रामलाल को सोयाबीन 42 क्विंटल भाव 4650');
  });

  it('finds the farmer and weight in a noisy, out-of-order spoken transcript', () => {
    const raw = 'पुनम जी कैलाश मालिक यहाँ से सोयाबीन है वजन 35 क्वीन्टल ये अपने खास हैं फटाफट पर्ची बना लो';
    const parsed = parseDeal(raw, CTX);

    expect(parsed.weightGrams?.value).toBe(3_500_000);
    expect(parsed.farmer?.matchedFarmerId).toBe('f_03_kailash_mhow');
    expect(parsed.farmer?.value).toBe('कैलाश मालिक');
    expect(parsed.unparsedTokens.map((token) => token.text)).not.toContain('मालिक');
    expect(parsed.commodity?.value).toBe('soyabean');
  });

  it('does not treat "पर्ची बना दो" as an unresolved amount', () => {
    const parsed = parseDeal(
      'कैलाश का सरसों वजन 30 क्विंटल 50 किलो भाव 5600 इसकी पक्की पर्ची बना दो',
      CTX,
    );

    expect(parsed.weightGrams?.value).toBe(3_050_000);
    expect(parsed.ambiguities.filter((ambiguity) => ambiguity.field === 'unresolved_amount')).toEqual([]);
    expect(parsed.unparsedTokens.map((token) => token.text)).not.toContain('दो');
  });

  it('builds a domain-specific Whisper initial prompt from farmers and rate card', () => {
    const prompt = buildWhisperPrompt(FARMERS, DEFAULT_COMMODITIES, DEFAULT_INDORE_RATE_CARD);
    expect(prompt).toContain('रामलाल पाटीदार');
    expect(prompt).toContain('Depalpur');
    expect(prompt).toContain('सोयाबीन');
    expect(prompt).toContain('हमाली');
  });
});
