import { describe, expect, it } from 'vitest';
import {
  buildPakkiParchiPayload,
  computeSettlement,
  decodePakkiParchiQrUrl,
  decryptBackupJson,
  DEFAULT_INDORE_RATE_CARD,
  encodePakkiParchiQrUrl,
  encryptBackupJson,
  generateFirmSigningKeypair,
  signPakkiParchi,
  verifyPakkiParchi,
  type RegisteredIssuerKey,
} from '@parchi/core';

describe('Phase 7 Pakki Parchi Ed25519 trust pass', () => {
  const keys = generateFirmSigningKeypair(new Uint8Array(32).fill(7));
  const otherKeys = generateFirmSigningKeypair(new Uint8Array(32).fill(9));

  const trusted: RegisteredIssuerKey[] = [
    {
      keyId: keys.keyId,
      firmNameEn: 'Sri Ganesh Aadhat',
      licenceNo: 'MP-IND-0421',
      publicKeyB64Url: keys.publicKeyB64Url,
      status: 'active',
      createdAt: '2026-12-08T00:00:00Z',
    },
  ];

  const settlement = computeSettlement(
    {
      farmerId: 'f_01_ramlal_dep',
      commodity: 'soyabean',
      grams: 4_230_000,
      bhavPaisePerQuintal: 465_000,
      cashAdvancesPaise: [400_000],
      overrides: {},
    },
    DEFAULT_INDORE_RATE_CARD,
    'mp',
    {
      id: 'set_01',
      slipNo: 'PP-261208-001',
      createdAt: '2026-12-08T02:00:00Z',
      mandiDate: '2026-12-08',
    },
  );

  const payload = buildPakkiParchiPayload({
    settlement,
    farmerDisplay: 'रामलाल पाटीदार, Depalpur',
    firmNameHi: 'श्री गणेश आढ़त',
    firmNameEn: 'Sri Ganesh Aadhat',
    licenceNo: 'MP-IND-0421',
    mandiNameEn: 'Indore Mandi',
    stateCode: 'MP',
    keyId: keys.keyId,
    publicKeyB64Url: keys.publicKeyB64Url,
    paymentStatusSummary: 'PENDING',
  });

  it('verifies valid signature, encodes/decodes QR URL cleanly, and hides phone/VPA', () => {
    const signed = signPakkiParchi(payload, keys.privateKeyHex);
    const qrUrl = encodePakkiParchiQrUrl(signed);
    expect(qrUrl).not.toContain('98260');
    expect(qrUrl).not.toContain('@upi');

    const decoded = decodePakkiParchiQrUrl(qrUrl);
    expect(decoded).not.toBeNull();
    const res = verifyPakkiParchi(decoded!.payload, decoded!.signatureB64Url, trusted);
    expect(res.valid).toBe(true);
    expect(res.keyStatus).toBe('active');
  });

  it('rejects altered amount, altered farmer, altered settlementId, and unregistered/revoked keys', () => {
    const signed = signPakkiParchi(payload, keys.privateKeyHex);

    expect(verifyPakkiParchi({ ...signed.payload, payablePaise: signed.payload.payablePaise + 100 }, signed.signatureB64Url, trusted).valid).toBe(false);
    expect(verifyPakkiParchi({ ...signed.payload, farmerDisplay: 'Fake Farmer' }, signed.signatureB64Url, trusted).valid).toBe(false);
    expect(verifyPakkiParchi({ ...signed.payload, settlementId: 'set_99' }, signed.signatureB64Url, trusted).valid).toBe(false);

    const unknownRes = verifyPakkiParchi(signed.payload, signed.signatureB64Url, [
      {
        keyId: otherKeys.keyId,
        firmNameEn: 'Other Firm',
        licenceNo: 'X',
        publicKeyB64Url: otherKeys.publicKeyB64Url,
        status: 'active',
        createdAt: '2026-12-08T00:00:00Z',
      },
    ]);
    expect(unknownRes.valid).toBe(false);
    expect(unknownRes.reason).toBe('unregistered_issuer');

    const revokedRes = verifyPakkiParchi(signed.payload, signed.signatureB64Url, [
      { ...trusted[0]!, status: 'revoked' },
    ]);
    expect(revokedRes.valid).toBe(false);
    expect(revokedRes.reason).toBe('revoked_key');
  });

  it('verifies voided and reissued records accurately under canonical signature', () => {
    const voidedPayload = { ...payload, status: 'void' as const, supersededBy: 'PP-261208-002' };
    const signedVoid = signPakkiParchi(voidedPayload, keys.privateKeyHex);
    const res = verifyPakkiParchi(signedVoid.payload, signedVoid.signatureB64Url, trusted);
    expect(res.valid).toBe(true);
    expect(res.payload?.status).toBe('void');
    expect(res.payload?.supersededBy).toBe('PP-261208-002');
  });

  it('encrypts and decrypts backups with real AES-256-GCM + PBKDF2 and rejects wrong passphrase/tampering', () => {
    const sample = JSON.stringify({ version: 1, farmers: [{ id: 'f1', phone: '9999999999' }] });
    const env = encryptBackupJson(sample, 'mandi-secret-2026', { iterations: 1000 });
    expect(env.ciphertextB64Url).not.toContain('9999999999');
    expect(decryptBackupJson(env, 'mandi-secret-2026')).toBe(sample);
    expect(() => decryptBackupJson(env, 'wrong-passphrase')).toThrow();
    expect(() =>
      decryptBackupJson({ ...env, ciphertextB64Url: env.ciphertextB64Url.slice(0, -2) + 'AA' }, 'mandi-secret-2026'),
    ).toThrow();
  });
});
