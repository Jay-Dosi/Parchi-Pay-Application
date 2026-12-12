export type ProfileId = 'demo' | 'mp';

export type DeductionBasis =
  | 'per_quintal'
  | 'percent_of_gross'
  | 'per_bag'
  | 'flat'
  | 'per_bag_weight'
  | 'percent_of_weight'
  | 'flat_weight';

export type ChargeBearer = 'farmer' | 'buyer';

export type RoundingMode = 'none' | 'nearest_rupee';

export type PayoutChannel = 'upi' | 'bank' | 'cash';

export type UpiSplitStrategy = 'greedy' | 'equal';

export type ValueSource = 'voice' | 'rate_card' | 'manual' | 'ai';

export type Confidence = 'exact' | 'fuzzy';

export interface DeductionHead {
  key: string;
  labelHi: string;
  labelEn: string;
  enabled: boolean;
  basis: DeductionBasis;
  /** paise for per_quintal/per_bag/flat; basis points (100 = 1%) for percent_of_gross */
  rate: number;
  bearer: ChargeBearer;
  bearerLocked?: boolean;
  order: number;
}

export interface DeductionRateOverride {
  enabled?: boolean;
  basis?: DeductionBasis;
  rate?: number;
  bearer?: ChargeBearer;
}

export interface RateCard {
  id: string;
  mandiName: string;
  effectiveFrom: string;
  rounding: RoundingMode;
  heads: DeductionHead[];
  commodityOverrides?: Record<string, Partial<Record<string, DeductionRateOverride>>>;
}

export interface CommodityDef {
  key: string;
  labelHi: string;
  labelEn: string;
  aliases: string[];
  sampleBhavPaise?: number;
}

export interface Farmer {
  id: string;
  nameHi: string;
  nameEn: string;
  aliases: string[];
  village: string;
  phone: string;
  upiVpa: string;
  createdAt: string;
}

export interface ProfileRule {
  id: ProfileId;
  labelHi: string;
  labelEn: string;
  lockedHeads: Record<
    string,
    {
      bearer: ChargeBearer;
      reasonHi: string;
      reasonEn: string;
    }
  >;
  slipFooterNote?: string;
}

export interface DeductionOverrideInput {
  enabled?: boolean;
  basis?: DeductionBasis;
  rate?: number;
  removed?: boolean;
  source?: ValueSource;
}

export interface SettlementInputs {
  farmerId: string;
  commodity: string;
  grams: number;
  bhavPaisePerQuintal: number;
  bags?: number;
  cashAdvancesPaise: number[];
  overrides: Record<string, DeductionOverrideInput>;
  cashAtSettlementPaise?: number;
}

export interface ComputedChargeLine {
  key: string;
  labelHi: string;
  labelEn: string;
  basis: DeductionBasis;
  rate: number;
  basisText: string;
  amount: number;
  source: ValueSource;
  bearer: ChargeBearer;
  bearerLocked?: boolean;
}

export interface SettlementLines {
  gross: number;
  weightDeductionGrams?: number;
  deductions: ComputedChargeLine[];
  buyerCharges: ComputedChargeLine[];
  totalDeductions: number;
  net: number;
  cashPaid: number;
  balance: number;
  roundOff: number;
  payable: number;
  carryForward: number;
}

export interface PayoutChunk {
  id: string;
  seq: number;
  amountPaise: number;
  channel: PayoutChannel;
  recipientId?: string;
  status: 'pending' | 'paid';
  paidAt?: string;
  utr?: string;
  upiLink?: string;
}

export interface PayoutRecipientInput {
  name: string;
  amountPaise: number;
  channel: PayoutChannel;
  destination: string;
}

export interface PayoutRecipient extends PayoutRecipientInput {
  id: string;
}

export interface Settlement {
  id: string;
  slipNo: string;
  createdAt: string;
  mandiDate: string;
  farmerId: string;
  commodity: string;
  rawUtterance: string;
  profile: ProfileId;
  inputs: {
    grams: number;
    bhavPaisePerQuintal: number;
    bags?: number;
    cashAdvancesPaise: number[];
    overrides: Record<string, DeductionOverrideInput>;
    cashAtSettlementPaise: number;
  };
  rateCardSnapshot: RateCard;
  lines: SettlementLines;
  payout: {
    chunks: PayoutChunk[];
    recipients?: PayoutRecipient[];
  };
  verifyCode: string;
  status: 'confirmed' | 'void';
  voidReason?: string;
  supersedes?: string;
  supersededBy?: string;
  flags?: string[];
}

export interface Settings {
  firmNameHi: string;
  firmNameEn: string;
  proprietor: string;
  mandiNameHi: string;
  mandiNameEn: string;
  licenceNo: string;
  uiLang: 'hi' | 'en';
  slipSize: 'a5' | 'thermal58';
  upiCapPaise: number;
  dailyUpiCapPaise?: number;
  speechLang: 'hi-IN' | 'en-IN';
  confirmStep: 'off' | 'risky' | 'always';
  profile: ProfileId;
  upiSplit: UpiSplitStrategy;
}

export interface LedgerEntry {
  id: string;
  at: string;
  mandiDate: string;
  settlementId: string;
  book: 'farmer' | 'day';
  account: string;
  dr: number;
  cr: number;
  memo: string;
}

export interface TextSpan {
  start: number;
  end: number;
  text: string;
  kind: 'matched' | 'fuzzy' | 'unparsed';
  slot?: string;
}

export interface ExtractedSlot<T> {
  value: T;
  source: ValueSource;
  confidence: Confidence;
  spans: TextSpan[];
}

export interface FarmerCandidate {
  farmer: Farmer;
  score: number;
  matchType: 'exact' | 'fuzzy';
}

export interface ParsedDeduction {
  key: string;
  enabled?: boolean;
  basis?: DeductionBasis;
  rate?: number;
  removed?: boolean;
  bags?: number;
  source: ValueSource;
  confidence: Confidence;
  spans: TextSpan[];
}

export interface ParsedDeal {
  rawText: string;
  normalisedText: string;
  farmer?: ExtractedSlot<string> & {
    matchedFarmerId?: string;
    candidates: FarmerCandidate[];
    villageHint?: string;
  };
  commodity?: ExtractedSlot<string>;
  weightGrams?: ExtractedSlot<number>;
  bhavPaisePerQuintal?: ExtractedSlot<number>;
  bags?: ExtractedSlot<number>;
  deductions: Record<string, ParsedDeduction>;
  cashAdvancesPaise: Array<ExtractedSlot<number>>;
  previousBalancePaise?: ExtractedSlot<number>;
  unresolvedCharges?: Array<{ label: string; amountPaise?: number; text: string }>;
  hasUnresolvedNumericTokens?: boolean;
  upiHint: boolean;
  village?: ExtractedSlot<string>;
  confusableWarnings: string[];
  fuzzyTokens: string[];
  ambiguities: Array<{ field: string; messageHi: string; messageEn: string }>;
  missingRequired: Array<'farmer' | 'commodity' | 'weight' | 'bhav'>;
  spans: TextSpan[];
  unparsedTokens: Array<{ text: string; start: number; end: number }>;
  matchedCategories: string[];
}

export interface ParseContext {
  rateCard: RateCard;
  profile: ProfileId;
  farmers: Farmer[];
  commodities: CommodityDef[];
  fromMic?: boolean;
}
