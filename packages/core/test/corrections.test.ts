import { describe, expect, it } from 'vitest';
import {
  applyCorrection,
  DEFAULT_COMMODITIES,
  DEFAULT_INDORE_RATE_CARD,
  isCorrectionUtterance,
  type DraftDealState,
  type ParseContext,
} from '@parchi/core';

const CTX: ParseContext = {
  rateCard: DEFAULT_INDORE_RATE_CARD,
  profile: 'demo',
  farmers: [],
  commodities: DEFAULT_COMMODITIES,
};

const BASE_DRAFT: DraftDealState = {
  farmerId: 'f_ramlal',
  commodity: 'soyabean',
  grams: 4_230_000,
  bhavPaisePerQuintal: 465_000,
  cashAdvancesPaise: [400_000],
  overrides: {},
  cashAtSettlementPaise: 0,
};

describe('Voice corrections (Flow B)', () => {
  it('updates bhav: "bhav 4,700 kar do"', () => {
    expect(isCorrectionUtterance('bhav 4,700 kar do')).toBe(true);
    const res = applyCorrection(BASE_DRAFT, 'bhav 4,700 kar do', CTX);
    expect(res.applied).toBe(true);
    expect(res.draft.bhavPaisePerQuintal).toBe(470_000);
  });

  it('removes deduction: "hamali hata do"', () => {
    expect(isCorrectionUtterance('hamali hata do')).toBe(true);
    const res = applyCorrection(BASE_DRAFT, 'hamali hata do', CTX);
    expect(res.applied).toBe(true);
    expect(res.draft.overrides.hamali?.removed).toBe(true);
  });

  it('updates cash: "nagad 5000 kar do"', () => {
    const res = applyCorrection(BASE_DRAFT, 'nagad 5000 kar do', CTX);
    expect(res.applied).toBe(true);
    expect(res.draft.cashAdvancesPaise).toEqual([500_000]);
  });

  it('sets village: "gaon Depalpur"', () => {
    expect(isCorrectionUtterance('gaon Depalpur')).toBe(true);
    const res = applyCorrection(BASE_DRAFT, 'gaon Depalpur', CTX);
    expect(res.applied).toBe(true);
    expect(res.draft.village).toBe('Depalpur');
  });

  it('updates deduction rate: "aadhat dedh pratishat kar do"', () => {
    const res = applyCorrection(BASE_DRAFT, 'aadhat dedh pratishat kar do', CTX);
    expect(res.applied).toBe(true);
    expect(res.draft.overrides.aadhat?.rate).toBe(150);
    expect(res.draft.overrides.aadhat?.basis).toBe('percent_of_gross');
  });

  it('asks "Kya badalna hai?" when correction has no target', () => {
    const res = applyCorrection(BASE_DRAFT, 'kar do', CTX);
    expect(res.applied).toBe(false);
    expect(res.needsClarification).toBe('Kya badalna hai?');
  });
});
