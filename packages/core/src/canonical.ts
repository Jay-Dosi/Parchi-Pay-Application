import type { Settlement } from './types.js';

function sortValue(val: unknown): unknown {
  if (val === null || typeof val !== 'object') {
    return val;
  }
  if (Array.isArray(val)) {
    return val.map(sortValue);
  }
  const obj = val as Record<string, unknown>;
  const sorted: Record<string, unknown> = {};
  for (const key of Object.keys(obj).sort()) {
    const v = obj[key];
    if (v !== undefined) {
      sorted[key] = sortValue(v);
    }
  }
  return sorted;
}

/**
 * Deterministic key-sorted JSON serialization.
 */
export function canonicalJson(value: unknown): string {
  return JSON.stringify(sortValue(value));
}

/**
 * Extract ONLY the immutable fields of a confirmed settlement for verification hashing.
 * Excludes status, voidReason, supersededBy, verifyCode, and mutable chunk status/paid fields.
 * Includes slipNo, createdAt, mandiDate, farmerId, commodity, profile, inputs, rateCardSnapshot, lines, chunk amounts, and recipient allocations.
 */
export function settlementVerifyPayload(settlement: Settlement): Record<string, unknown> {
  return {
    id: settlement.id,
    slipNo: settlement.slipNo,
    createdAt: settlement.createdAt,
    mandiDate: settlement.mandiDate,
    farmerId: settlement.farmerId,
    commodity: settlement.commodity,
    rawUtterance: settlement.rawUtterance,
    profile: settlement.profile,
    inputs: settlement.inputs,
    rateCardSnapshot: settlement.rateCardSnapshot,
    lines: settlement.lines,
    payoutAmounts: settlement.payout.chunks.map((c) => ({
      seq: c.seq,
      amountPaise: c.amountPaise,
      ...(c.recipientId ? { recipientId: c.recipientId } : {}),
    })),
    ...(settlement.payout.recipients
      ? {
          payoutRecipients: settlement.payout.recipients.map(
            ({ id, name, amountPaise, channel, destination }) => ({
              id,
              name,
              amountPaise,
              channel,
              destination,
            }),
          ),
        }
      : {}),
    ...(settlement.supersedes ? { supersedes: settlement.supersedes } : {}),
  };
}
