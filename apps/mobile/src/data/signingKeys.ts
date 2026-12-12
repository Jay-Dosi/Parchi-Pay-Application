import { generateFirmSigningKeypair, type RegisteredIssuerKey } from '@parchi/core';
import * as SecureStore from 'expo-secure-store';
import type { DbExecutor } from './db';

const SIGNING_KEY_STORAGE = 'parchi_firm_ed25519_sk_v1';

// In-memory fallback ONLY used in non-Expo Node Vitest tests when SecureStore is unavailable.
let nodeTestMemorySk = '';
let nodeTestMemoryKeyId = '';
let nodeTestMemoryPub = '';

export async function ensureFirmSigningKey(
  db: DbExecutor,
  firmMeta: { firmNameEn: string; licenceNo: string },
): Promise<{
  keyId: string;
  publicKeyB64Url: string;
  privateKeyHex: string;
}> {
  let storedJson = '';
  try {
    storedJson = (await SecureStore.getItemAsync(SIGNING_KEY_STORAGE)) ?? '';
  } catch {
    storedJson =
      nodeTestMemorySk && nodeTestMemoryKeyId && nodeTestMemoryPub
        ? JSON.stringify({
            privateKeyHex: nodeTestMemorySk,
            keyId: nodeTestMemoryKeyId,
            publicKeyB64Url: nodeTestMemoryPub,
          })
        : '';
  }

  let keyId = '';
  let publicKeyB64Url = '';
  let privateKeyHex = '';

  if (storedJson) {
    try {
      const parsed = JSON.parse(storedJson) as {
        privateKeyHex: string;
        keyId: string;
        publicKeyB64Url: string;
      };
      if (parsed.privateKeyHex && parsed.keyId && parsed.publicKeyB64Url) {
        keyId = parsed.keyId;
        publicKeyB64Url = parsed.publicKeyB64Url;
        privateKeyHex = parsed.privateKeyHex;
      }
    } catch {
      // Regenerate below if malformed
    }
  }

  if (!privateKeyHex) {
    const generated = generateFirmSigningKeypair();
    keyId = generated.keyId;
    publicKeyB64Url = generated.publicKeyB64Url;
    privateKeyHex = generated.privateKeyHex;
    const serialized = JSON.stringify({ privateKeyHex, keyId, publicKeyB64Url });
    nodeTestMemorySk = privateKeyHex;
    nodeTestMemoryKeyId = keyId;
    nodeTestMemoryPub = publicKeyB64Url;
    try {
      await SecureStore.setItemAsync(SIGNING_KEY_STORAGE, serialized);
    } catch {
      // Node Vitest fallback already populated above
    }
  }

  const existing = await db.get<{ key_id: string }>(
    'SELECT key_id FROM trusted_issuer_keys WHERE key_id = ?',
    [keyId],
  );
  if (!existing) {
    await db.run(
      'INSERT OR IGNORE INTO trusted_issuer_keys (key_id, firm_name_en, licence_no, public_key_b64u, status, created_at) VALUES (?, ?, ?, ?, ?, ?)',
      [keyId, firmMeta.firmNameEn, firmMeta.licenceNo, publicKeyB64Url, 'active', new Date().toISOString()],
    );
  }

  return { keyId, publicKeyB64Url, privateKeyHex };
}

export async function listTrustedIssuerKeys(db: DbExecutor): Promise<RegisteredIssuerKey[]> {
  const rows = await db.all<{
    key_id: string;
    firm_name_en: string;
    licence_no: string;
    public_key_b64u: string;
    status: 'active' | 'rotated' | 'revoked';
    created_at: string;
  }>(
    'SELECT key_id, firm_name_en, licence_no, public_key_b64u, status, created_at FROM trusted_issuer_keys ORDER BY created_at DESC',
  );
  return rows.map((r) => ({
    keyId: r.key_id,
    firmNameEn: r.firm_name_en,
    licenceNo: r.licence_no,
    publicKeyB64Url: r.public_key_b64u,
    status: r.status,
    createdAt: r.created_at,
  }));
}
