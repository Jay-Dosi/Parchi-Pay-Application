import * as ed from '@noble/ed25519';
import { sha256, sha512 } from '@noble/hashes/sha2.js';
import { canonicalJson } from './canonical.js';
import type { Settlement } from './types.js';

// Configure synchronous SHA-512 for @noble/ed25519 v3 in Hermes, Node, and browser
ed.hashes.sha512 = sha512;

export interface RegisteredIssuerKey {
  keyId: string;
  firmNameEn: string;
  licenceNo: string;
  publicKeyB64Url: string;
  status: 'active' | 'rotated' | 'revoked';
  createdAt: string;
}

export interface PakkiParchiPayload {
  schemaVersion: 1;
  settlementId: string;
  slipNo: string;
  mandiDate: string;
  createdAt: string;
  issuer: {
    keyId: string;
    firmNameHi: string;
    firmNameEn: string;
    licenceNo: string;
    mandiNameEn: string;
    stateCode: string;
    publicKeyB64Url: string;
  };
  farmerDisplay: string;
  commodity: string;
  grams: number;
  bhavPaisePerQuintal: number;
  grossPaise: number;
  deductions: Array<{ labelEn: string; basisText: string; amountPaise: number }>;
  buyerCharges: Array<{ labelEn: string; basisText: string; amountPaise: number }>;
  totalDeductionsPaise: number;
  cashPaidPaise: number;
  payablePaise: number;
  roundOffPaise: number;
  carryForwardPaise: number;
  status: 'confirmed' | 'void';
  supersedes?: string;
  supersededBy?: string;
  paymentStatusSummary: string;
}

export interface SignedPakkiParchi {
  payload: PakkiParchiPayload;
  canonicalString: string;
  signatureB64Url: string;
  shortDigest8: string;
}

export const PAKKI_PARCHI_TRUST_BOUNDARIES = {
  provesEn: 'Proves this slip was digitally signed by the registered firm key and has not been altered.',
  provesHi: 'यह डिजिटल हस्ताक्षर प्रमाणित करता है कि यह पर्ची पंजीकृत फर्म द्वारा जारी की गई है और इसमें छेड़छाड़ नहीं हुई है।',
  doesNotProveEn: [
    'Does NOT prove physical weighbridge accuracy.',
    'Does NOT prove money was actually credited to the farmer.',
    'Does NOT prove statutory compliance under mandi bye-laws.',
  ],
  doesNotProveHi: [
    'यह भौतिक कांटा/तौल की सटीकता का प्रमाण नहीं है।',
    'यह वास्तविक पैसा बैंक/यूपीआई में पहुँचने का प्रमाण नहीं है।',
    'यह मंडी अधिनियम की कानूनी वैधता का प्रमाणपत्र नहीं है।',
  ],
};

const B64_CHARS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';

export function bytesToBase64Url(bytes: Uint8Array): string {
  let out = '';
  for (let i = 0; i < bytes.length; i += 3) {
    const b0 = bytes[i]!;
    const b1 = i + 1 < bytes.length ? bytes[i + 1]! : 0;
    const b2 = i + 2 < bytes.length ? bytes[i + 2]! : 0;
    out += B64_CHARS[b0 >> 2]!;
    out += B64_CHARS[((b0 & 3) << 4) | (b1 >> 4)]!;
    if (i + 1 < bytes.length) out += B64_CHARS[((b1 & 15) << 2) | (b2 >> 6)]!;
    if (i + 2 < bytes.length) out += B64_CHARS[b2 & 63]!;
  }
  return out.replace(/\+/g, '-').replace(/\//g, '_');
}

export function base64UrlToBytes(b64u: string): Uint8Array {
  const b64 = b64u.replace(/-/g, '+').replace(/_/g, '/');
  const pad = b64.length % 4 === 0 ? 0 : 4 - (b64.length % 4);
  const full = b64 + '='.repeat(pad);
  const out: number[] = [];
  for (let i = 0; i < full.length; i += 4) {
    const c0 = B64_CHARS.indexOf(full[i]!);
    const c1 = B64_CHARS.indexOf(full[i + 1]!);
    const c2 = full[i + 2] === '=' ? -1 : B64_CHARS.indexOf(full[i + 2]!);
    const c3 = full[i + 3] === '=' ? -1 : B64_CHARS.indexOf(full[i + 3]!);
    if (c0 < 0 || c1 < 0) throw new Error('Invalid base64url string');
    out.push((c0 << 2) | (c1 >> 4));
    if (c2 >= 0) out.push(((c1 & 15) << 4) | (c2 >> 2));
    if (c3 >= 0) out.push(((c2 & 3) << 6) | c3);
  }
  return new Uint8Array(out);
}

export function bytesToHex(bytes: Uint8Array): string {
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

export function hexToBytes(hex: string): Uint8Array {
  const clean = hex.trim();
  if (!/^[0-9a-fA-F]+$/.test(clean) || clean.length % 2 !== 0) {
    throw new Error('Invalid hex string');
  }
  const bytes = new Uint8Array(clean.length / 2);
  for (let i = 0; i < bytes.length; i++) {
    bytes[i] = parseInt(clean.slice(i * 2, i * 2 + 2), 16);
  }
  return bytes;
}

/**
 * Generate a new Ed25519 firm signing keypair (uses seed32 or CSPRNG).
 */
export function generateFirmSigningKeypair(seed32?: Uint8Array): {
  privateKeyHex: string;
  publicKeyB64Url: string;
  keyId: string;
} {
  const { secretKey, publicKey } = ed.keygen(seed32);
  const digest = sha256(publicKey);
  const keyId = `ppk_${bytesToHex(digest).slice(0, 8).toUpperCase()}`;
  return {
    privateKeyHex: bytesToHex(secretKey),
    publicKeyB64Url: bytesToBase64Url(publicKey),
    keyId,
  };
}

/**
 * Build a PII-minimised canonical Pakki Parchi payload (never includes farmer phone or UPI ID).
 */
export function buildPakkiParchiPayload(input: {
  settlement: Settlement;
  farmerDisplay: string;
  firmNameHi: string;
  firmNameEn: string;
  licenceNo: string;
  mandiNameEn: string;
  stateCode: string;
  keyId: string;
  publicKeyB64Url: string;
  paymentStatusSummary: string;
}): PakkiParchiPayload {
  const { settlement } = input;
  return {
    schemaVersion: 1,
    settlementId: settlement.id,
    slipNo: settlement.slipNo,
    mandiDate: settlement.mandiDate,
    createdAt: settlement.createdAt,
    issuer: {
      keyId: input.keyId,
      firmNameHi: input.firmNameHi,
      firmNameEn: input.firmNameEn,
      licenceNo: input.licenceNo,
      mandiNameEn: input.mandiNameEn,
      stateCode: input.stateCode,
      publicKeyB64Url: input.publicKeyB64Url,
    },
    farmerDisplay: input.farmerDisplay,
    commodity: settlement.commodity,
    grams: settlement.inputs.grams,
    bhavPaisePerQuintal: settlement.inputs.bhavPaisePerQuintal,
    grossPaise: settlement.lines.gross,
    deductions: settlement.lines.deductions.map((d) => ({
      labelEn: d.labelEn,
      basisText: d.basisText,
      amountPaise: d.amount,
    })),
    buyerCharges: settlement.lines.buyerCharges.map((b) => ({
      labelEn: b.labelEn,
      basisText: b.basisText,
      amountPaise: b.amount,
    })),
    totalDeductionsPaise: settlement.lines.totalDeductions,
    cashPaidPaise: settlement.lines.cashPaid,
    payablePaise: settlement.lines.payable,
    roundOffPaise: settlement.lines.roundOff,
    carryForwardPaise: settlement.lines.carryForward,
    status: settlement.status,
    ...(settlement.supersedes ? { supersedes: settlement.supersedes } : {}),
    ...(settlement.supersededBy ? { supersededBy: settlement.supersededBy } : {}),
    paymentStatusSummary: input.paymentStatusSummary,
  };
}

export function signPakkiParchi(
  payload: PakkiParchiPayload,
  privateKeyHex: string,
): SignedPakkiParchi {
  const canonicalString = canonicalJson(payload);
  const msgBytes = new TextEncoder().encode(canonicalString);
  const privBytes = hexToBytes(privateKeyHex);
  const pubBytes = ed.getPublicKey(privBytes);
  const derivedPubB64u = bytesToBase64Url(pubBytes);
  if (derivedPubB64u !== payload.issuer.publicKeyB64Url) {
    throw new Error('Signing private key does not match issuer publicKeyB64Url');
  }
  const sig = ed.sign(msgBytes, privBytes);
  const digest = sha256(msgBytes);
  return {
    payload,
    canonicalString,
    signatureB64Url: bytesToBase64Url(sig),
    shortDigest8: bytesToHex(digest).slice(0, 8).toUpperCase(),
  };
}

export interface PakkiParchiVerificationResult {
  valid: boolean;
  reason?:
    | 'invalid_signature'
    | 'malformed_payload'
    | 'unregistered_issuer'
    | 'revoked_key'
    | 'key_mismatch';
  keyStatus?: 'active' | 'rotated' | 'revoked';
  payload?: PakkiParchiPayload;
}

export function verifyPakkiParchi(
  payload: PakkiParchiPayload,
  signatureB64Url: string,
  trustedKeys?: RegisteredIssuerKey[],
): PakkiParchiVerificationResult {
  if (!payload || payload.schemaVersion !== 1 || !payload.issuer?.publicKeyB64Url) {
    return { valid: false, reason: 'malformed_payload' };
  }

  let keyStatus: 'active' | 'rotated' | 'revoked' | undefined;
  if (trustedKeys && trustedKeys.length > 0) {
    const reg = trustedKeys.find((k) => k.keyId === payload.issuer.keyId);
    if (!reg) {
      return { valid: false, reason: 'unregistered_issuer', payload };
    }
    if (reg.publicKeyB64Url !== payload.issuer.publicKeyB64Url) {
      return { valid: false, reason: 'key_mismatch', payload };
    }
    if (reg.status === 'revoked') {
      return { valid: false, reason: 'revoked_key', keyStatus: 'revoked', payload };
    }
    keyStatus = reg.status;
  }

  try {
    const canonicalString = canonicalJson(payload);
    const msgBytes = new TextEncoder().encode(canonicalString);
    const sigBytes = base64UrlToBytes(signatureB64Url);
    const pubBytes = base64UrlToBytes(payload.issuer.publicKeyB64Url);
    const ok = ed.verify(sigBytes, msgBytes, pubBytes);
    if (!ok) {
      return { valid: false, reason: 'invalid_signature', payload };
    }
    return { valid: true, ...(keyStatus ? { keyStatus } : {}), payload };
  } catch {
    return { valid: false, reason: 'malformed_payload' };
  }
}

export function encodePakkiParchiQrUrl(
  signed: SignedPakkiParchi,
  verifyBaseUrl = 'https://jay-dosi.github.io/Parchi-Pay-app/verify/',
): string {
  const payloadBytes = new TextEncoder().encode(signed.canonicalString);
  const p = bytesToBase64Url(payloadBytes);
  const s = signed.signatureB64Url;
  const sep = verifyBaseUrl.includes('?') ? '&' : '?';
  return `${verifyBaseUrl}${sep}p=${encodeURIComponent(p)}&s=${encodeURIComponent(s)}`;
}

export function decodePakkiParchiQrUrl(
  rawUrl: string,
): { payload: PakkiParchiPayload; signatureB64Url: string } | null {
  try {
    const trimmed = rawUrl.trim();
    const qIdx = trimmed.indexOf('?');
    if (qIdx === -1) return null;
    const params = new URLSearchParams(trimmed.slice(qIdx + 1));
    const p = params.get('p');
    const s = params.get('s');
    if (!p || !s) return null;
    const jsonStr = new TextDecoder().decode(base64UrlToBytes(p));
    const payload = JSON.parse(jsonStr) as PakkiParchiPayload;
    if (!payload || payload.schemaVersion !== 1 || !payload.slipNo) return null;
    return { payload, signatureB64Url: s };
  } catch {
    return null;
  }
}
