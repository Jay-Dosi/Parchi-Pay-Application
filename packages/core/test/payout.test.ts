import { describe, expect, it } from 'vitest';
import { buildRecipientPayoutPlan, buildUpiLink, splitPayout } from '@parchi/core';

describe('Payout split', () => {
  it('splits Golden Case 1 greedily at ₹1,00,000 cap', () => {
    expect(splitPayout(19_030_500, 10_000_000, 'greedy')).toEqual([10_000_000, 9_030_500]);
  });

  it('splits equally while keeping whole rupees and respecting cap', () => {
    const chunks = splitPayout(25_000_000, 10_000_000, 'equal');
    expect(chunks.length).toBe(3);
    expect(chunks.reduce((a, b) => a + b, 0)).toBe(25_000_000);
    for (const c of chunks) {
      expect(c).toBeLessThanOrEqual(10_000_000);
      expect(c % 100).toBe(0);
    }
  });

  it('satisfies sum == payable and chunk <= cap across 500 random cases for both strategies', () => {
    let seed = 42;
    const next = () => {
      seed = (1664525 * seed + 1013904223) >>> 0;
      return seed / 0x100000000;
    };

    for (let i = 0; i < 500; i++) {
      const payableRupees = Math.floor(next() * 500_000);
      const payable = payableRupees * 100;
      const cap = (Math.floor(next() * 100_000) + 100) * 100;
      for (const strategy of ['greedy', 'equal'] as const) {
        const chunks = splitPayout(payable, cap, strategy);
        const sum = chunks.reduce((a, b) => a + b, 0);
        expect(sum).toBe(payable);
        for (const c of chunks) {
          expect(c).toBeGreaterThan(0);
          expect(c).toBeLessThanOrEqual(cap);
        }
      }
    }
  });

  it('builds valid UPI deep link', () => {
    const url = buildUpiLink('ramlal@upi', 'Ramlal Patidar', 10_000_000, 'PP-261129-001');
    expect(url).toBe('upi://pay?pa=ramlal%40upi&pn=Ramlal%20Patidar&am=100000.00&cu=INR&tn=PP-261129-001');
  });

  it('creates per-recipient payment chunks while including counter cash in the allocation', () => {
    const plan = buildRecipientPayoutPlan(
      [
        {
          name: 'Ramlal Patidar',
          amountPaise: 150_000,
          channel: 'upi',
          destination: 'ramlal@upi',
        },
        {
          name: 'Family account',
          amountPaise: 100_000,
          channel: 'bank',
          destination: '123456789 / IFSC0001',
        },
      ],
      250_000,
      50_000,
      100_000,
      'greedy',
      { chunkIdGenerator: (seq) => `chunk_${seq}`, slipNo: 'PP-261129-001' },
    );

    expect(plan.recipients.map((recipient) => recipient.amountPaise)).toEqual([150_000, 100_000]);
    expect(plan.chunks.map((chunk) => [chunk.recipientId, chunk.channel, chunk.amountPaise])).toEqual([
      ['recipient_1', 'upi', 100_000],
      ['recipient_2', 'bank', 100_000],
    ]);
    expect(plan.chunks[0]?.upiLink).toContain('pa=ramlal%40upi');
    expect(plan.chunks.reduce((sum, chunk) => sum + chunk.amountPaise, 0)).toBe(200_000);
  });
});
