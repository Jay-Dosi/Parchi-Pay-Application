import { describe, expect, it } from 'vitest';
import {
  numberToHindiWords,
  NUMBER_WORDS_0_99,
  parseNumberPhraseAt,
  tokeniseWithSpans,
} from '@parchi/core';

describe('Hindi & Hinglish number parsing and numberToHindiWords', () => {
  it('parses all 0-99 Latin and Devanagari words', () => {
    for (const entry of NUMBER_WORDS_0_99) {
      for (const word of [...entry.latin, ...entry.devanagari]) {
        const tokens = tokeniseWithSpans(word);
        const parsed = parseNumberPhraseAt(tokens, 0);
        expect(parsed?.value, `Failed on ${word}`).toBe(entry.value);
      }
    }
  });

  it('parses multipliers and composite phrases', () => {
    const cases: Array<[string, number]> = [
      ['chaar hazaar', 4000],
      ['4 hazaar', 4000],
      ['chaar hazaar chhe sau pachaas', 4650],
      ['ek lakh nabbe hazaar teen sau paanch', 190305],
      ['चार हजार छः सौ पचास', 4650],
      ['dedh hazaar', 1500],
      ['dhai lakh', 250000],
      ['saade teen hazaar', 3500],
      ['sava do', 2.25],
      ['paune paanch', 4.75],
      ['saade chaar', 4.5],
      ['डेढ़', 1.5],
      ['ढाई लाख', 250000],
      ['सवा सौ', 125],
      ['४,६५०', 4650],
      ['1,25,000', 125000],
    ];

    for (const [phrase, expected] of cases) {
      const tokens = tokeniseWithSpans(phrase);
      const parsed = parseNumberPhraseAt(tokens, 0);
      expect(parsed?.value, `Phrase: ${phrase}`).toBe(expected);
    }
  });

  it('fuzzy-matches unique Devanagari number and fraction spellings', () => {
    const cases: Array<[string, number]> = [
      ['साडे तिन', 3.5],
      ['पौने डो', 1.75],
      ['तेन क्विंटल', 3],
      ['पांच सो', 500],
    ];

    for (const [phrase, expected] of cases) {
      const parsed = parseNumberPhraseAt(tokeniseWithSpans(phrase), 0);
      expect(parsed?.value, `Phrase: ${phrase}`).toBe(expected);
      expect(parsed?.confidence).toBe('fuzzy');
      expect(parsed?.fuzzyTokens.length).toBeGreaterThan(0);
    }

    expect(parseNumberPhraseAt(tokeniseWithSpans('लाल'), 0)).toBeNull();
    expect(parseNumberPhraseAt(tokeniseWithSpans('में'), 0)).toBeNull();
  });

  it('round-trips numbers through numberToHindiWords -> parseNumberPhraseAt', () => {
    const samples = [0, 1, 8, 15, 42, 99, 100, 338, 1966, 4650, 34119, 190305, 1250000];
    for (const n of samples) {
      const words = numberToHindiWords(n);
      const tokens = tokeniseWithSpans(words);
      const parsed = parseNumberPhraseAt(tokens, 0);
      expect(parsed?.value, `Roundtrip ${n} -> "${words}"`).toBe(n);
    }
  });
});
