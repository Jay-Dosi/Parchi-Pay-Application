import { describe, expect, it } from 'vitest';
import {
  buildDevaLooseMap,
  damerauLevenshtein,
  lookupDevanagariWithFallback,
} from '../src/voice/fuzzy.js';

describe('Devanagari fuzzy matching', () => {
  it('calculates edit distance by Unicode code point', () => {
    expect(damerauLevenshtein('क😀', 'क')).toBe(1);
    expect(damerauLevenshtein('क😀', 'क😁')).toBe(1);
  });

  it('accepts a unique one-edit spelling and rejects competing matches', () => {
    const exact = new Map([['साढ़े', 0.5]]);
    const loose = buildDevaLooseMap(exact.entries(), String);
    expect(lookupDevanagariWithFallback('साडे', exact, loose, String, true, 3)).toEqual({
      value: 0.5,
      confidence: 'fuzzy',
    });

    const ambiguous = new Map([
      ['कमला', 'kamala'],
      ['कमरा', 'room'],
    ]);
    expect(
      lookupDevanagariWithFallback(
        'कमना',
        ambiguous,
        buildDevaLooseMap(ambiguous.entries(), String),
        String,
        true,
        3,
      ),
    ).toBeNull();
  });
});
