import { gcm } from '@noble/ciphers/aes.js';
import { randomBytes } from '@noble/ciphers/utils.js';
import { pbkdf2 } from '@noble/hashes/pbkdf2.js';
import { sha256 } from '@noble/hashes/sha2.js';
import { base64UrlToBytes, bytesToBase64Url } from './pakkiParchi.js';

export interface EncryptedBackupEnvelope {
  format: 'parchi-encrypted-backup-v1';
  kdf: 'PBKDF2-SHA256';
  iterations: number;
  cipher: 'AES-256-GCM';
  saltB64Url: string;
  nonceB64Url: string;
  ciphertextB64Url: string;
}

const AAD_BYTES = new TextEncoder().encode('parchi-encrypted-backup-v1');
const DEFAULT_ITERATIONS = 100_000;

export function encryptBackupJson(
  plaintextJson: string,
  passphrase: string,
  opts: { salt?: Uint8Array; nonce?: Uint8Array; iterations?: number } = {},
): EncryptedBackupEnvelope {
  const pass = passphrase.normalize('NFC');
  if (pass.length < 6) {
    throw new Error('Backup passphrase must be at least 6 characters');
  }
  const iterations = opts.iterations ?? DEFAULT_ITERATIONS;
  const salt = opts.salt ?? randomBytes(16);
  const nonce = opts.nonce ?? randomBytes(12);
  const key = pbkdf2(sha256, new TextEncoder().encode(pass), salt, { c: iterations, dkLen: 32 });
  const cipher = gcm(key, nonce, AAD_BYTES);
  const ct = cipher.encrypt(new TextEncoder().encode(plaintextJson));
  return {
    format: 'parchi-encrypted-backup-v1',
    kdf: 'PBKDF2-SHA256',
    iterations,
    cipher: 'AES-256-GCM',
    saltB64Url: bytesToBase64Url(salt),
    nonceB64Url: bytesToBase64Url(nonce),
    ciphertextB64Url: bytesToBase64Url(ct),
  };
}

export function decryptBackupJson(envelope: EncryptedBackupEnvelope, passphrase: string): string {
  if (
    !envelope ||
    envelope.format !== 'parchi-encrypted-backup-v1' ||
    envelope.cipher !== 'AES-256-GCM' ||
    envelope.kdf !== 'PBKDF2-SHA256'
  ) {
    throw new Error('Unsupported encrypted backup format');
  }
  const pass = passphrase.normalize('NFC');
  const salt = base64UrlToBytes(envelope.saltB64Url);
  const nonce = base64UrlToBytes(envelope.nonceB64Url);
  const ct = base64UrlToBytes(envelope.ciphertextB64Url);
  const key = pbkdf2(sha256, new TextEncoder().encode(pass), salt, {
    c: envelope.iterations,
    dkLen: 32,
  });
  const cipher = gcm(key, nonce, AAD_BYTES);
  const pt = cipher.decrypt(ct);
  return new TextDecoder().decode(pt);
}

const ACCOUNT_HASH_ITERATIONS = 5_000;

/**
 * Derive a salted PBKDF2-SHA256 verifier for offline local trader login/sign-up.
 */
export function hashAccountSecret(
  secret: string,
  saltB64Url?: string,
): { saltB64Url: string; hashB64Url: string } {
  const clean = secret.normalize('NFC');
  if (clean.length < 4) {
    throw new Error('Password or PIN must be at least 4 characters');
  }
  const salt = saltB64Url ? base64UrlToBytes(saltB64Url) : randomBytes(16);
  const derived = pbkdf2(sha256, new TextEncoder().encode(clean), salt, {
    c: ACCOUNT_HASH_ITERATIONS,
    dkLen: 32,
  });
  return {
    saltB64Url: bytesToBase64Url(salt),
    hashB64Url: bytesToBase64Url(derived),
  };
}

/**
 * Verify a candidate login password/PIN against a stored salted PBKDF2-SHA256 hash.
 */
export function verifyAccountSecret(
  secret: string,
  saltB64Url: string,
  expectedHashB64Url: string,
): boolean {
  try {
    const { hashB64Url } = hashAccountSecret(secret, saltB64Url);
    const a = base64UrlToBytes(hashB64Url);
    const b = base64UrlToBytes(expectedHashB64Url);
    if (a.length !== b.length) return false;
    let diff = 0;
    for (let i = 0; i < a.length; i++) {
      diff |= a[i]! ^ b[i]!;
    }
    return diff === 0;
  } catch {
    return false;
  }
}
