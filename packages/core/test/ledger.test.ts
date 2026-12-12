import { describe, expect, it } from 'vitest';
import {
  computeSettlement,
  DEFAULT_INDORE_RATE_CARD,
  postChunkPaidLedger,
  postLedger,
  reverseLedgerEntries,
} from '@parchi/core';

describe('Ledger invariants', () => {
  it('balances farmer book to 0 after full payment and reconciles day book to gross (Golden Case 1)', () => {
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
      { id: 'set_1', slipNo: 'PP-261129-001', createdAt: '2026-11-29T10:00:00Z', mandiDate: '2026-11-29' },
    );

    const entries = postLedger(s, (i) => `le_${i}`);
    for (const chunk of s.payout.chunks) {
      entries.push(
        ...postChunkPaidLedger(s, chunk, '2026-11-29T10:05:00Z', (i) => `le_c_${chunk.seq}_${i}`),
      );
    }

    const farmerEntries = entries.filter((e) => e.book === 'farmer');
    const farmerDr = farmerEntries.reduce((a, e) => a + e.dr, 0);
    const farmerCr = farmerEntries.reduce((a, e) => a + e.cr, 0);
    expect(farmerCr - farmerDr).toBe(0);

    const dayEntries = entries.filter((e) => e.book === 'day');
    const sumAcc = (acc: string) =>
      dayEntries.filter((e) => e.account === acc).reduce((s2, e) => s2 + e.cr + e.dr, 0);
    const totalDayReconcile =
      sumAcc('cash') +
      sumAcc('upi_out') +
      sumAcc('aadhat_income') +
      sumAcc('hamali_payable') +
      sumAcc('tulai_payable') +
      sumAcc('kasar');
    expect(totalDayReconcile).toBe(s.lines.gross);
  });

  it('balances farmer book to carryForward on Golden Case 4 and zeroes out on void', () => {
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
      { id: 'set_4', slipNo: 'PP-261129-004', createdAt: '2026-11-29T10:00:00Z', mandiDate: '2026-11-29' },
    );

    const entries = postLedger(s, (i) => `le_${i}`);
    const farmerCr = entries.filter((e) => e.book === 'farmer').reduce((a, e) => a + e.cr, 0);
    const farmerDr = entries.filter((e) => e.book === 'farmer').reduce((a, e) => a + e.dr, 0);
    expect(farmerCr - farmerDr).toBe(-105_000);

    const reversals = reverseLedgerEntries(entries, '2026-11-29T11:00:00Z', '2026-11-29', 'mistake', (i) => `rev_${i}`);
    const all = [...entries, ...reversals];
    const netDr = all.reduce((a, e) => a + e.dr, 0);
    const netCr = all.reduce((a, e) => a + e.cr, 0);
    expect(netDr - netCr).toBe(0);

    for (const acc of new Set(all.map((e) => `${e.book}:${e.account}`))) {
      const [book, account] = acc.split(':');
      const net = all
        .filter((e) => e.book === book && e.account === account)
        .reduce((a, e) => a + e.cr - e.dr, 0);
      expect(net).toBe(0);
    }
  });

  it('posts buyer_receivable pair for mp profile and excludes it from farmer book', () => {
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
      { id: 'set_6', slipNo: 'PP-261129-006', createdAt: '2026-11-29T10:00:00Z', mandiDate: '2026-11-29' },
    );

    const entries = postLedger(s, (i) => `le_${i}`);
    const buyerDr = entries
      .filter((e) => e.book === 'day' && e.account === 'buyer_receivable')
      .reduce((a, e) => a + e.dr, 0);
    const aadhatCr = entries
      .filter((e) => e.book === 'day' && e.account === 'aadhat_income')
      .reduce((a, e) => a + e.cr, 0);
    expect(buyerDr).toBe(196_695);
    expect(aadhatCr).toBe(196_695);

    for (const chunk of s.payout.chunks) {
      entries.push(...postChunkPaidLedger(s, chunk, '2026-11-29T10:05:00Z', (i) => `le_c_${chunk.seq}_${i}`));
    }
    const fNet = entries
      .filter((e) => e.book === 'farmer')
      .reduce((a, e) => a + e.cr - e.dr, 0);
    expect(fNet).toBe(0);
  });
});
