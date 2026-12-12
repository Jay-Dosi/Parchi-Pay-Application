import type { PayoutChannel, PayoutChunk } from './types.js';

export type DetailedPaymentStatus =
  | 'PENDING'
  | 'INITIATED'
  | 'MANUALLY_MARKED_PAID'
  | 'UTR_RECORDED'
  | 'RECONCILED'
  | 'FAILED'
  | 'PARTIALLY_PAID';

export type ExtendedPayoutChannel = PayoutChannel | 'neft' | 'rtgs' | 'other';

export interface BankBeneficiaryDetails {
  accountName: string;
  accountLast4: string;
  ifsc: string;
  bankName?: string;
}

export interface CashPaymentReceipt {
  amountPaise: number;
  paidAt: string;
  operator: string;
  acknowledgementNote: string;
}

export const PAYMENT_SAFETY_DISCLOSURES = {
  upiOpenNotPaidHi: 'UPI ऐप खुलने का अर्थ भुगतान सफल होना नहीं है — पुष्टि के बाद ही UTR दर्ज करें।',
  upiOpenNotPaidEn: 'Opening a UPI app does NOT confirm payment — only mark paid after verifying transfer.',
  manualUtrNotProofHi: 'हाथ से दर्ज UTR बैंक सेटलमेंट का स्वचालित प्रमाण नहीं है; बैंक स्टेटमेंट से मिलान (Reconcile) करें।',
  manualUtrNotProofEn: 'Manually entered UTR is not automated bank proof — reconcile against your bank statement.',
  noSplitBypassHi: 'UPI टुकड़ों में बाँटना केवल सुविधा के लिए है; यह बैंक की प्रति-दिन या प्रति-लेनदेन सीमा को पार नहीं करता।',
  noSplitBypassEn: 'Splitting UPI transfers does not bypass payer bank or daily NPCI limits.',
};

export const IFSC_RE = /^[A-Z]{4}0[A-Z0-9]{6}$/;

export function maskAccountNumber(accountNumber: string): string {
  const digits = accountNumber.replace(/\s+/g, '');
  if (digits.length <= 4) return digits;
  return `${'X'.repeat(digits.length - 4)}${digits.slice(-4)}`;
}

export function validateBankBeneficiary(input: {
  accountName: string;
  accountNumber: string;
  ifsc: string;
}): { ok: true; masked: string; details: BankBeneficiaryDetails } | { ok: false; error: string } {
  const name = input.accountName.trim();
  const acct = input.accountNumber.replace(/\s+/g, '');
  const ifsc = input.ifsc.trim().toUpperCase();

  if (!name) return { ok: false, error: 'Beneficiary account name is required' };
  if (!/^\d{9,18}$/.test(acct)) {
    return { ok: false, error: 'Account number must be 9 to 18 digits' };
  }
  if (!IFSC_RE.test(ifsc)) {
    return { ok: false, error: 'Valid 11-character IFSC code (e.g. SBIN0001234) is required' };
  }
  return {
    ok: true,
    masked: maskAccountNumber(acct),
    details: {
      accountName: name,
      accountLast4: acct.slice(-4),
      ifsc,
    },
  };
}

export function isSettledDetailedStatus(status: DetailedPaymentStatus): boolean {
  return (
    status === 'MANUALLY_MARKED_PAID' ||
    status === 'UTR_RECORDED' ||
    status === 'RECONCILED'
  );
}

export interface ChunkExtendedMeta {
  detailedStatus: DetailedPaymentStatus;
  extendedChannel?: ExtendedPayoutChannel;
  operator?: string;
  initiatedAt?: string;
  reconciledAt?: string;
  failedReason?: string;
  bankBeneficiary?: BankBeneficiaryDetails;
  cashReceipt?: CashPaymentReceipt;
}

/**
 * Derive aggregate settlement-level payment status across chunks + counter cash.
 */
export function deriveSettlementPaymentState(
  chunks: Array<PayoutChunk & { detailedStatus?: DetailedPaymentStatus }>,
  cashAtSettlementPaise: number,
  payablePaise: number,
): DetailedPaymentStatus {
  if (payablePaise <= 0 || cashAtSettlementPaise >= payablePaise) {
    return cashAtSettlementPaise > 0 ? 'RECONCILED' : 'MANUALLY_MARKED_PAID';
  }

  if (chunks.length === 0) {
    return 'PENDING';
  }

  const statuses = chunks.map((c) => {
    if (c.detailedStatus) return c.detailedStatus;
    if (c.status === 'paid') return c.utr ? 'UTR_RECORDED' : 'MANUALLY_MARKED_PAID';
    return 'PENDING';
  });

  if (statuses.every((s) => s === 'RECONCILED')) return 'RECONCILED';
  if (statuses.every((s) => s === 'UTR_RECORDED' || s === 'RECONCILED')) return 'UTR_RECORDED';
  if (statuses.every((s) => isSettledDetailedStatus(s))) return 'MANUALLY_MARKED_PAID';

  const hasSettled = statuses.some((s) => isSettledDetailedStatus(s)) || cashAtSettlementPaise > 0;
  if (hasSettled) return 'PARTIALLY_PAID';

  if (statuses.every((s) => s === 'FAILED')) return 'FAILED';
  if (statuses.some((s) => s === 'INITIATED')) return 'INITIATED';
  return 'PENDING';
}
