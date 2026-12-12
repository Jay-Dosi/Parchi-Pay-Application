import { describe, expect, it } from 'vitest';
import {
  computeSettlement,
  DEFAULT_INDORE_RATE_CARD,
  formatINR,
} from '@parchi/core';

describe('Settlement engine - Golden Test Cases (PRD 8.4)', () => {
  it('Golden Case 1: 42 q 30 kg @ 4,650, cash 4,000 (demo profile)', () => {
    const s = computeSettlement(
      {
        farmerId: 'f_ramlal',
        commodity: 'soyabean',
        grams: 4_230_000,
        bhavPaisePerQuintal: 465_000,
        cashAdvancesPaise: [400_000],
        overrides: {},
      },
      DEFAULT_INDORE_RATE_CARD,
      'demo',
      { upiCapPaise: 10_000_000, upiSplit: 'greedy' },
    );

    expect(s.lines.gross).toBe(19_669_500);
    expect(s.lines.deductions.find((d) => d.key === 'hamali')?.amount).toBe(33_840);
    expect(s.lines.deductions.find((d) => d.key === 'tulai')?.amount).toBe(8_460);
    expect(s.lines.deductions.find((d) => d.key === 'aadhat')?.amount).toBe(196_695);
    expect(s.lines.totalDeductions).toBe(238_995);
    expect(s.lines.net).toBe(19_430_505);
    expect(s.lines.cashPaid).toBe(400_000);
    expect(s.lines.balance).toBe(19_030_505);
    expect(s.lines.payable).toBe(19_030_500);
    expect(s.lines.roundOff).toBe(-5);
    expect(s.lines.carryForward).toBe(0);
    expect(s.payout.chunks.map((c) => c.amountPaise)).toEqual([10_000_000, 9_030_500]);
    expect(formatINR(s.lines.net)).toBe('₹1,94,305.05');
  });

  it('Golden Case 2: 18 q @ 2,500, 40 bags x ₹18, no cash', () => {
    const s = computeSettlement(
      {
        farmerId: 'f_kailash',
        commodity: 'gehu',
        grams: 1_800_000,
        bhavPaisePerQuintal: 250_000,
        bags: 40,
        cashAdvancesPaise: [],
        overrides: {
          bardana: { basis: 'per_bag', rate: 1_800, source: 'voice' },
        },
      },
      DEFAULT_INDORE_RATE_CARD,
      'demo',
    );

    expect(s.lines.gross).toBe(4_500_000);
    expect(s.lines.deductions.find((d) => d.key === 'hamali')?.amount).toBe(14_400);
    expect(s.lines.deductions.find((d) => d.key === 'tulai')?.amount).toBe(3_600);
    expect(s.lines.deductions.find((d) => d.key === 'aadhat')?.amount).toBe(45_000);
    expect(s.lines.deductions.find((d) => d.key === 'bardana')?.amount).toBe(72_000);
    expect(s.lines.totalDeductions).toBe(135_000);
    expect(s.lines.net).toBe(4_365_000);
    expect(s.lines.payable).toBe(4_365_000);
    expect(s.lines.roundOff).toBe(0);
  });

  it('Golden Case 3: 7 q 5 kg @ 5,400, cash 3,500 (round-off goes up)', () => {
    const s = computeSettlement(
      {
        farmerId: 'f_mohan',
        commodity: 'chana',
        grams: 705_000,
        bhavPaisePerQuintal: 540_000,
        cashAdvancesPaise: [350_000],
        overrides: {},
      },
      DEFAULT_INDORE_RATE_CARD,
      'demo',
    );

    expect(s.lines.gross).toBe(3_807_000);
    expect(s.lines.deductions.find((d) => d.key === 'hamali')?.amount).toBe(5_640);
    expect(s.lines.deductions.find((d) => d.key === 'tulai')?.amount).toBe(1_410);
    expect(s.lines.deductions.find((d) => d.key === 'aadhat')?.amount).toBe(38_070);
    expect(s.lines.totalDeductions).toBe(45_120);
    expect(s.lines.net).toBe(3_761_880);
    expect(s.lines.balance).toBe(3_411_880);
    expect(s.lines.payable).toBe(3_411_900);
    expect(s.lines.roundOff).toBe(20);
  });

  it('Golden Case 4: 1 q @ 4,000, cash 5,000 (carry-forward ₹1,050)', () => {
    const s = computeSettlement(
      {
        farmerId: 'f_ramlal',
        commodity: 'soyabean',
        grams: 100_000,
        bhavPaisePerQuintal: 400_000,
        cashAdvancesPaise: [500_000],
        overrides: {},
      },
      DEFAULT_INDORE_RATE_CARD,
      'demo',
    );

    expect(s.lines.gross).toBe(400_000);
    expect(s.lines.deductions.find((d) => d.key === 'hamali')?.amount).toBe(800);
    expect(s.lines.deductions.find((d) => d.key === 'tulai')?.amount).toBe(200);
    expect(s.lines.deductions.find((d) => d.key === 'aadhat')?.amount).toBe(4_000);
    expect(s.lines.totalDeductions).toBe(5_000);
    expect(s.lines.net).toBe(395_000);
    expect(s.lines.balance).toBe(-105_000);
    expect(s.lines.payable).toBe(0);
    expect(s.lines.roundOff).toBe(0);
    expect(s.lines.carryForward).toBe(105_000);
    expect(s.payout.chunks).toEqual([]);
  });

  it('Golden Case 5: 3 q 7 kg @ 4,333, aadhat 1.5% (half-up on paise)', () => {
    const s = computeSettlement(
      {
        farmerId: 'f_ramlal',
        commodity: 'soyabean',
        grams: 307_000,
        bhavPaisePerQuintal: 433_300,
        cashAdvancesPaise: [],
        overrides: {
          aadhat: { basis: 'percent_of_gross', rate: 150, source: 'voice' },
        },
      },
      DEFAULT_INDORE_RATE_CARD,
      'demo',
    );

    expect(s.lines.gross).toBe(1_330_231);
    expect(s.lines.deductions.find((d) => d.key === 'hamali')?.amount).toBe(2_456);
    expect(s.lines.deductions.find((d) => d.key === 'tulai')?.amount).toBe(614);
    expect(s.lines.deductions.find((d) => d.key === 'aadhat')?.amount).toBe(19_953);
    expect(s.lines.totalDeductions).toBe(23_023);
    expect(s.lines.net).toBe(1_307_208);
    expect(s.lines.payable).toBe(1_307_200);
    expect(s.lines.roundOff).toBe(-8);
  });

  it('Golden Case 6: Case 1 under profile mp (aadhat buyer-borne)', () => {
    const s = computeSettlement(
      {
        farmerId: 'f_ramlal',
        commodity: 'soyabean',
        grams: 4_230_000,
        bhavPaisePerQuintal: 465_000,
        cashAdvancesPaise: [400_000],
        overrides: {},
      },
      DEFAULT_INDORE_RATE_CARD,
      'mp',
      { upiCapPaise: 10_000_000, upiSplit: 'greedy' },
    );

    expect(s.lines.gross).toBe(19_669_500);
    expect(s.lines.deductions.find((d) => d.key === 'aadhat')).toBeUndefined();
    expect(s.lines.buyerCharges.find((c) => c.key === 'aadhat')?.amount).toBe(196_695);
    expect(s.lines.totalDeductions).toBe(42_300);
    expect(s.lines.net).toBe(19_627_200);
    expect(s.lines.payable).toBe(19_227_200);
    expect(s.lines.roundOff).toBe(0);
    expect(s.payout.chunks.map((c) => c.amountPaise)).toEqual([10_000_000, 9_227_200]);
  });

  it('Weight cuts reduce chargeable weight before valuation', () => {
    const s = computeSettlement(
      {
        farmerId: 'f_weight',
        commodity: 'gehu',
        grams: 1_000_000,
        bhavPaisePerQuintal: 250_000,
        bags: 40,
        cashAdvancesPaise: [],
        overrides: {
          bora_wajan: { enabled: true, basis: 'per_bag_weight', rate: 600 },
          karda: { enabled: true, basis: 'percent_of_weight', rate: 100 },
        },
      },
      DEFAULT_INDORE_RATE_CARD,
      'demo',
    );

    expect(s.lines.weightDeductionGrams).toBe(34_000);
    expect(s.lines.gross).toBe(2_415_000);
  });
});
