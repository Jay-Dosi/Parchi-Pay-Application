import { formatUpiAmount } from './money.js';
import type {
  PayoutChunk,
  PayoutRecipient,
  PayoutRecipientInput,
  UpiSplitStrategy,
} from './types.js';

export function buildUpiLink(
  vpa: string,
  payeeName: string,
  amountPaise: number,
  slipNo: string,
): string {
  const pa = encodeURIComponent(vpa.trim());
  const pn = encodeURIComponent(payeeName.trim() || 'Farmer');
  const am = formatUpiAmount(amountPaise);
  const tn = encodeURIComponent(slipNo);
  return `upi://pay?pa=${pa}&pn=${pn}&am=${am}&cu=INR&tn=${tn}`;
}

/**
 * Split payable paise into chunks <= capPaise using greedy or equal strategy.
 * Invariant: sum(chunks) === amountPaise, and every chunk <= capPaise.
 * UPI chunk amounts are whole rupees whenever amountPaise is a multiple of 100.
 */
export function splitPayout(
  amountPaise: number,
  capPaise: number,
  strategy: UpiSplitStrategy = 'greedy',
): number[] {
  if (!Number.isInteger(amountPaise) || !Number.isInteger(capPaise)) {
    throw new Error('splitPayout requires integer paise');
  }
  if (capPaise <= 0) {
    throw new Error('splitPayout capPaise must be positive');
  }
  if (amountPaise <= 0) {
    return [];
  }
  if (amountPaise <= capPaise) {
    return [amountPaise];
  }

  if (strategy === 'greedy') {
    const chunks: number[] = [];
    let remaining = amountPaise;
    // Align cap to whole rupees if amountPaise is whole rupees and cap >= 100
    const wholeCap = amountPaise % 100 === 0 && capPaise >= 100 ? Math.floor(capPaise / 100) * 100 : capPaise;
    while (remaining > wholeCap) {
      chunks.push(wholeCap);
      remaining -= wholeCap;
    }
    if (remaining > 0) {
      chunks.push(remaining);
    }
    return chunks;
  }

  // Equal strategy: keep chunks in whole rupees when amount is whole rupees
  if (amountPaise % 100 === 0 && capPaise >= 100) {
    const totalRupees = amountPaise / 100;
    const capRupees = Math.floor(capPaise / 100);
    const count = Math.ceil(totalRupees / capRupees);
    const baseRupees = Math.floor(totalRupees / count);
    const extraRupees = totalRupees % count;
    const chunks: number[] = [];
    for (let i = 0; i < count; i++) {
      const r = baseRupees + (i < extraRupees ? 1 : 0);
      chunks.push(r * 100);
    }
    return chunks;
  }

  // Fallback for non-whole-rupee amount (when rounding='none')
  const count = Math.ceil(amountPaise / capPaise);
  const basePaise = Math.floor(amountPaise / count);
  const extraPaise = amountPaise % count;
  const chunks: number[] = [];
  for (let i = 0; i < count; i++) {
    chunks.push(basePaise + (i < extraPaise ? 1 : 0));
  }
  return chunks;
}

export function buildPayoutChunks(
  upiPayablePaise: number,
  capPaise: number,
  strategy: UpiSplitStrategy,
  options: {
    idGenerator: (seq: number) => string;
    vpa?: string;
    payeeName?: string;
    slipNo?: string;
  },
): PayoutChunk[] {
  const amounts = splitPayout(upiPayablePaise, capPaise, strategy);
  return amounts.map((amountPaise, idx) => {
    const seq = idx + 1;
    const upiLink =
      options.vpa && options.slipNo
        ? buildUpiLink(options.vpa, options.payeeName ?? 'Farmer', amountPaise, options.slipNo)
        : undefined;
    return {
      id: options.idGenerator(seq),
      seq,
      amountPaise,
      channel: 'upi',
      status: 'pending',
      ...(upiLink ? { upiLink } : {}),
    };
  });
}

export function buildRecipientPayoutPlan(
  recipients: PayoutRecipientInput[],
  payablePaise: number,
  cashAtSettlementPaise: number,
  capPaise: number,
  strategy: UpiSplitStrategy,
  options: {
    chunkIdGenerator: (seq: number) => string;
    slipNo: string;
  },
): { recipients: PayoutRecipient[]; chunks: PayoutChunk[] } {
  if (
    !Number.isInteger(cashAtSettlementPaise) ||
    cashAtSettlementPaise < 0 ||
    cashAtSettlementPaise > payablePaise
  ) {
    throw new Error('Cash at settlement must be within the payable amount');
  }
  if (
    recipients.some(
      (recipient) =>
        !Number.isInteger(recipient.amountPaise) ||
        recipient.amountPaise < 0 ||
        !recipient.name.trim(),
    )
  ) {
    throw new Error('Recipient name and non-negative integer amount are required');
  }
  if (recipients.reduce((sum, recipient) => sum + recipient.amountPaise, 0) !== payablePaise) {
    throw new Error('Recipient amounts must equal payable');
  }

  const payoutRecipients = recipients.map((recipient, index) => ({
    ...recipient,
    id: `recipient_${index + 1}`,
    name: recipient.name.trim(),
    destination: recipient.destination.trim(),
  }));
  let cashRemaining = cashAtSettlementPaise;
  let seq = 0;
  const chunks: PayoutChunk[] = [];

  for (const recipient of payoutRecipients) {
    const cashPaid = Math.min(cashRemaining, recipient.amountPaise);
    cashRemaining -= cashPaid;
    const transferAmount = recipient.amountPaise - cashPaid;
    if (transferAmount > 0 && recipient.channel !== 'cash' && !recipient.destination) {
      throw new Error('UPI or bank recipient destination is required');
    }
    const amounts =
      recipient.channel === 'upi'
        ? splitPayout(transferAmount, capPaise, strategy)
        : transferAmount > 0
          ? [transferAmount]
          : [];

    for (const amountPaise of amounts) {
      seq += 1;
      const upiLink =
        recipient.channel === 'upi' && recipient.destination
          ? buildUpiLink(recipient.destination, recipient.name, amountPaise, options.slipNo)
          : undefined;
      chunks.push({
        id: options.chunkIdGenerator(seq),
        seq,
        amountPaise,
        channel: recipient.channel,
        recipientId: recipient.id,
        status: 'pending',
        ...(upiLink ? { upiLink } : {}),
      });
    }
  }

  if (cashRemaining > 0) {
    throw new Error('Cash at settlement exceeds recipient allocations');
  }

  return { recipients: payoutRecipients, chunks };
}
