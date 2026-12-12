import { canonicalJson, settlementVerifyPayload, type Settlement } from '@parchi/core';
import * as Crypto from 'expo-crypto';

/**
 * Compute first 8 hex characters (uppercase) of SHA-256 over canonical JSON
 * of the settlement's immutable fields using expo-crypto on device
 * (with WebCrypto subtle fallback for Vitest in Node).
 */
export async function computeVerifyCode(settlement: Settlement): Promise<string> {
  const payload = canonicalJson(settlementVerifyPayload(settlement));
  try {
    const hex = await Crypto.digestStringAsync(
      Crypto.CryptoDigestAlgorithm.SHA256,
      payload,
      { encoding: Crypto.CryptoEncoding.HEX },
    );
    return hex.slice(0, 8).toUpperCase();
  } catch {
    if (typeof globalThis.crypto?.subtle?.digest === 'function') {
      const bytes = new TextEncoder().encode(payload);
      const buf = await globalThis.crypto.subtle.digest('SHA-256', bytes);
      const hex = Array.from(new Uint8Array(buf))
        .map((b) => b.toString(16).padStart(2, '0'))
        .join('');
      return hex.slice(0, 8).toUpperCase();
    }
    throw new Error('SHA-256 implementation unavailable');
  }
}
