import { formatINR, lineAmount, percentAmount, roundNearestRupee } from './money.js';
import { buildPayoutChunks, buildRecipientPayoutPlan } from './payout.js';
import { applyProfileToRateCard, getLockedBearer } from './profiles.js';
import { resolveHeadForCommodity } from './ratecard.js';
import type {
  ComputedChargeLine,
  DeductionBasis,
  DeductionHead,
  ProfileId,
  PayoutRecipientInput,
  RateCard,
  Settlement,
  SettlementInputs,
  UpiSplitStrategy,
  ValueSource,
} from './types.js';

export interface ComputeSettlementOptions {
  upiCapPaise?: number;
  upiSplit?: UpiSplitStrategy;
  rawUtterance?: string;
  slipNo?: string;
  id?: string;
  createdAt?: string;
  mandiDate?: string;
  farmerName?: string;
  farmerVpa?: string;
  payoutRecipients?: PayoutRecipientInput[];
  chunkIdGenerator?: (seq: number) => string;
}

export function formatBasisText(basis: DeductionBasis, rate: number): string {
  switch (basis) {
    case 'per_quintal':
      return `${formatINR(rate, { showDecimals: rate % 100 !== 0 })}/q`;
    case 'per_bag':
      return `${formatINR(rate, { showDecimals: rate % 100 !== 0 })}/bag`;
    case 'flat':
      return `${formatINR(rate, { showDecimals: rate % 100 !== 0 })} flat`;
    case 'per_bag_weight':
      return `${rate} g/bag`;
    case 'percent_of_weight':
      return `${rate / 100}% of weight`;
    case 'flat_weight':
      return `${rate} g flat`;
    case 'percent_of_gross': {
      const whole = Math.floor(rate / 100);
      const frac = rate % 100;
      if (frac === 0) return `${whole}%`;
      const fracStr = String(frac).padStart(2, '0').replace(/0+$/, '');
      return `${whole}.${fracStr}%`;
    }
  }
}

function computeHeadAmount(
  basis: DeductionBasis,
  rate: number,
  grams: number,
  gross: number,
  bags: number | undefined,
  flags: string[],
  headKey: string,
): number {
  switch (basis) {
    case 'per_quintal':
      return lineAmount(rate, grams);
    case 'percent_of_gross':
      return percentAmount(gross, rate);
    case 'per_bag':
      if (bags === undefined) {
        if (rate > 0) {
          flags.push(`bag_count_needed:${headKey}`);
        }
        return 0;
      }
      return Math.round(bags * rate);
    case 'flat':
      return rate;
    case 'per_bag_weight':
    case 'percent_of_weight':
    case 'flat_weight':
      return 0;
  }
}

/**
 * Pure, deterministic settlement engine.
 * Sign convention for roundOff:
 *   roundOff = payable - balance
 *   (negative when rounded down, e.g. -5 paise; positive when rounded up, e.g. +20 paise)
 * Conservation identity (verified by property tests):
 *   gross - totalDeductions - cashPaid - payable + roundOff + carryForward === 0
 */
export function computeSettlement(
  inputs: SettlementInputs,
  rateCard: RateCard,
  profile: ProfileId,
  options: ComputeSettlementOptions = {},
): Settlement {
  const effectiveCard = applyProfileToRateCard(rateCard, profile);
  const flags: string[] = [];

  const sortedHeads = [...effectiveCard.heads].sort((a, b) => a.order - b.order);
  let weightDeductionGrams = 0;

  for (const baseHead of sortedHeads) {
    const head = resolveHeadForCommodity(baseHead, inputs.commodity, effectiveCard);
    const override = inputs.overrides?.[head.key];
    if (override?.removed) continue;
    const enabled = override?.enabled ?? head.enabled;
    if (!enabled) continue;
    const basis = override?.basis ?? head.basis;
    const rate = override?.rate ?? head.rate;
    if (basis === 'per_bag_weight') {
      if (inputs.bags === undefined) {
        flags.push(`bag_count_needed:${head.key}`);
      } else {
        weightDeductionGrams += inputs.bags * rate;
      }
    } else if (basis === 'percent_of_weight') {
      weightDeductionGrams += Math.round((inputs.grams * rate) / 10000);
    } else if (basis === 'flat_weight') {
      weightDeductionGrams += rate;
    }
  }

  const chargeableGrams = Math.max(0, inputs.grams - weightDeductionGrams);
  const gross = lineAmount(inputs.bhavPaisePerQuintal, chargeableGrams);

  const deductions: ComputedChargeLine[] = [];
  const buyerCharges: ComputedChargeLine[] = [];

  for (const baseHead of sortedHeads) {
    const head: DeductionHead = resolveHeadForCommodity(baseHead, inputs.commodity, effectiveCard);
    const override = inputs.overrides?.[head.key];

    if (override?.removed) {
      continue;
    }

    const enabled = override?.enabled ?? head.enabled;
    if (!enabled) {
      continue;
    }

    const basis = override?.basis ?? head.basis;
    const rate = override?.rate ?? head.rate;
    const source: ValueSource = override?.source ?? 'rate_card';

    // Profile lock always wins over rate card or voice
    const lock = getLockedBearer(profile, head.key);
    const bearer = lock ? lock.bearer : head.bearer;
    const bearerLocked = Boolean(lock);

    // Note: bardana with rate 0 and no bags stays 0 without flagging unless explicitly enabled with rate > 0
    if (basis === 'per_bag' && rate === 0 && inputs.bags === undefined && !override) {
      continue;
    }

    const amount = computeHeadAmount(
      basis,
      rate,
      inputs.grams,
      gross,
      inputs.bags,
      flags,
      head.key,
    );

    const line: ComputedChargeLine = {
      key: head.key,
      labelHi: head.labelHi,
      labelEn: head.labelEn,
      basis,
      rate,
      basisText: formatBasisText(basis, rate),
      amount,
      source,
      bearer,
      bearerLocked,
    };

    if (bearer === 'farmer') {
      deductions.push(line);
    } else {
      buyerCharges.push(line);
    }
  }

  const totalDeductions = deductions.reduce((sum, d) => sum + d.amount, 0);
  const net = gross - totalDeductions;
  const cashPaid = inputs.cashAdvancesPaise.reduce((sum, c) => sum + c, 0);
  const balance = net - cashPaid;

  let payable = 0;
  let roundOff = 0;
  let carryForward = 0;

  if (balance >= 0) {
    payable = effectiveCard.rounding === 'nearest_rupee' ? roundNearestRupee(balance) : balance;
    roundOff = payable - balance;
    carryForward = 0;
  } else {
    payable = 0;
    roundOff = 0;
    carryForward = -balance;
  }

  const cashAtSettlement = inputs.cashAtSettlementPaise ?? 0;
  const upiPayable = Math.max(0, payable - cashAtSettlement);
  const upiCapPaise = options.upiCapPaise ?? 10_000_000;
  const upiSplit = options.upiSplit ?? 'greedy';

  const payoutPlan = options.payoutRecipients
    ? buildRecipientPayoutPlan(
        options.payoutRecipients,
        payable,
        cashAtSettlement,
        upiCapPaise,
        upiSplit,
        {
          chunkIdGenerator: options.chunkIdGenerator ?? ((seq) => `chunk_${seq}`),
          slipNo: options.slipNo ?? 'DRAFT',
        },
      )
    : undefined;
  const chunks =
    payoutPlan?.chunks ??
    buildPayoutChunks(upiPayable, upiCapPaise, upiSplit, {
      idGenerator: options.chunkIdGenerator ?? ((seq) => `chunk_${seq}`),
      vpa: options.farmerVpa,
      payeeName: options.farmerName,
      slipNo: options.slipNo,
    });

  return {
    id: options.id ?? 'draft',
    slipNo: options.slipNo ?? 'DRAFT',
    createdAt: options.createdAt ?? '',
    mandiDate: options.mandiDate ?? '',
    farmerId: inputs.farmerId,
    commodity: inputs.commodity,
    rawUtterance: options.rawUtterance ?? '',
    profile,
    inputs: {
      grams: inputs.grams,
      bhavPaisePerQuintal: inputs.bhavPaisePerQuintal,
      ...(inputs.bags !== undefined ? { bags: inputs.bags } : {}),
      cashAdvancesPaise: [...inputs.cashAdvancesPaise],
      overrides: inputs.overrides ? { ...inputs.overrides } : {},
      cashAtSettlementPaise: cashAtSettlement,
    },
    rateCardSnapshot: effectiveCard,
    lines: {
      gross,
      ...(weightDeductionGrams > 0 ? { weightDeductionGrams } : {}),
      deductions,
      buyerCharges,
      totalDeductions,
      net,
      cashPaid,
      balance,
      roundOff,
      payable,
      carryForward,
    },
    payout: {
      chunks,
      ...(payoutPlan ? { recipients: payoutPlan.recipients } : {}),
    },
    verifyCode: '',
    status: 'confirmed',
    ...(flags.length > 0 ? { flags } : {}),
  };
}
