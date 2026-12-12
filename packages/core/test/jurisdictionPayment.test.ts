import { describe, expect, it } from 'vitest';
import {
  DEFAULT_INDORE_RATE_CARD,
  defaultJurisdictionConfig,
  deriveSettlementPaymentState,
  evaluateJurisdictionCompliance,
  maskAccountNumber,
  parseKhataQuery,
  validateBankBeneficiary,
  type Farmer,
} from '@parchi/core';

const FARMERS: Farmer[] = [
  {
    id: 'f_01_ramlal_dep',
    nameHi: 'रामलाल पाटीदार',
    nameEn: 'Ramlal Patidar',
    aliases: ['ramlal'],
    village: 'Depalpur',
    phone: '',
    upiVpa: '',
    createdAt: '',
  },
  {
    id: 'f_02_ramlal_san',
    nameHi: 'रामलाल वर्मा',
    nameEn: 'Ramlal Verma',
    aliases: ['ramlal'],
    village: 'Sanwer',
    phone: '',
    upiVpa: '',
    createdAt: '',
  },
  {
    id: 'f_04_mohan_hatod',
    nameHi: 'मोहन चौधरी',
    nameEn: 'Mohan Choudhary',
    aliases: ['mohan'],
    village: 'Hatod',
    phone: '',
    upiVpa: '',
    createdAt: '',
  },
];

describe('Phase 5-6 & Ask-Khata core suite', () => {
  it('flags MP farmer-side commission under demo profile and keeps aadhat buyer-borne under mp profile', () => {
    const cfg = defaultJurisdictionConfig('demo', 'Indore', DEFAULT_INDORE_RATE_CARD.id);
    const demoReport = evaluateJurisdictionCompliance(cfg, DEFAULT_INDORE_RATE_CARD, 'demo');
    expect(demoReport.hasFarmerCommissionWarning).toBe(true);
    expect(demoReport.hasUnverifiedConfigWarning).toBe(true);

    const mpCfg = { ...defaultJurisdictionConfig('mp', 'Indore', DEFAULT_INDORE_RATE_CARD.id), legalVerifiedByOperator: true };
    const mpReport = evaluateJurisdictionCompliance(mpCfg, DEFAULT_INDORE_RATE_CARD, 'mp');
    expect(mpReport.hasFarmerCommissionWarning).toBe(false);
    expect(mpReport.buyerSideHeads.some((h) => h.key === 'aadhat')).toBe(true);
    expect(mpReport.sellerSideHeads.some((h) => h.key === 'aadhat')).toBe(false);
  });

  it('validates bank beneficiaries, masks account numbers, and derives settlement payment states', () => {
    expect(maskAccountNumber('123456789012')).toBe('XXXXXXXX9012');
    expect(validateBankBeneficiary({ accountName: 'Mohan', accountNumber: '123456789012', ifsc: 'sbin0001234' }).ok).toBe(true);
    expect(validateBankBeneficiary({ accountName: 'Mohan', accountNumber: '123456789012', ifsc: 'BADIFSC' }).ok).toBe(false);

    expect(
      deriveSettlementPaymentState(
        [
          { id: 'c1', seq: 1, amountPaise: 100_000, channel: 'upi', status: 'pending', detailedStatus: 'INITIATED' },
        ],
        0,
        100_000,
      ),
    ).toBe('INITIATED');

    expect(
      deriveSettlementPaymentState(
        [
          { id: 'c1', seq: 1, amountPaise: 50_000, channel: 'upi', status: 'paid', detailedStatus: 'UTR_RECORDED' },
          { id: 'c2', seq: 2, amountPaise: 50_000, channel: 'upi', status: 'pending', detailedStatus: 'PENDING' },
        ],
        0,
        100_000,
      ),
    ).toBe('PARTIALLY_PAID');

    expect(
      deriveSettlementPaymentState(
        [{ id: 'c1', seq: 1, amountPaise: 100_000, channel: 'upi', status: 'paid', detailedStatus: 'RECONCILED' }],
        0,
        100_000,
      ),
    ).toBe('RECONCILED');
  });

  it('classifies all Ask Your Khata intents accurately without inventing balances', () => {
    expect(parseKhataQuery('Aaj kitni parchi bani?', FARMERS).intent).toBe('TODAY_COUNT');
    expect(parseKhataQuery('Kiski payment pending hai?', FARMERS).intent).toBe('PENDING_PAYMENTS');
    expect(parseKhataQuery('Aaj total kitna cash diya?', FARMERS).intent).toBe('TODAY_CASH_GIVEN');
    expect(parseKhataQuery('Is hafte kitni settlement hui?', FARMERS).intent).toBe('WEEKLY_SUMMARY');
    expect(parseKhataQuery('Kal ke mukable aaj kitna payment hua?', FARMERS).intent).toBe('TODAY_VS_YESTERDAY_PAYOUT');

    const mohanQ = parseKhataQuery('Mohan ka kitna baaki hai?', FARMERS);
    expect(mohanQ.intent).toBe('FARMER_BALANCE');
    expect(mohanQ.matchedFarmer?.id).toBe('f_04_mohan_hatod');

    const ambigRamlal = parseKhataQuery('Ramlal ka kitna baaki hai?', FARMERS);
    expect(ambigRamlal.intent).toBe('AMBIGUOUS');
    expect(ambigRamlal.ambiguousFarmers?.length).toBe(2);
  });
});
