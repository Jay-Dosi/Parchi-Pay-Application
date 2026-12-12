import { describe, expect, it } from 'vitest';
import { computeSettlement, DEFAULT_INDORE_RATE_CARD } from '@parchi/core';

function lcg(seed: number) {
  let state = seed >>> 0;
  return () => {
    state = (1664525 * state + 1013904223) >>> 0;
    return state / 0x100000000;
  };
}

describe('Settlement property tests (1,000 random deals)', () => {
  it('conserves paise: gross - sum(deductions) - cashPaid - payable + roundOff + carryForward == 0', () => {
    const rand = lcg(20261129);
    for (let i = 0; i < 1000; i++) {
      const grams = (Math.floor(rand() * 1000) + 1) * 1000; // 1 kg to 1000 kg (or up to 10q)
      const bhav = (Math.floor(rand() * 15000) + 500) * 100;
      const bags = Math.floor(rand() * 200);
      const cash = Math.floor(rand() * 25000) * 100;
      const profile = rand() > 0.5 ? 'demo' : 'mp';
      const rounding = rand() > 0.3 ? 'nearest_rupee' : 'none';
      const card = { ...DEFAULT_INDORE_RATE_CARD, rounding } as const;

      const s = computeSettlement(
        {
          farmerId: 'f_1',
          commodity: 'soyabean',
          grams,
          bhavPaisePerQuintal: bhav,
          bags,
          cashAdvancesPaise: cash > 0 ? [cash] : [],
          overrides: {
            bardana: { basis: 'per_bag', rate: Math.floor(rand() * 30) * 100, source: 'voice' },
          },
        },
        card,
        profile,
      );

      const sumDeductions = s.lines.deductions.reduce((acc, d) => acc + d.amount, 0);
      expect(sumDeductions).toBe(s.lines.totalDeductions);

      const residual =
        s.lines.gross -
        sumDeductions -
        s.lines.cashPaid -
        s.lines.payable +
        s.lines.roundOff +
        s.lines.carryForward;

      expect(residual).toBe(0);
      expect(Number.isInteger(s.lines.gross)).toBe(true);
      expect(Number.isInteger(s.lines.payable)).toBe(true);
      expect(Number.isInteger(s.lines.roundOff)).toBe(true);
      expect(Number.isInteger(s.lines.carryForward)).toBe(true);
    }
  });
});
