import { createHash } from 'node:crypto';

export const CryptoDigestAlgorithm = {
  SHA256: 'SHA-256',
} as const;

export const CryptoEncoding = {
  HEX: 'hex',
} as const;

export async function digestStringAsync(
  _algorithm: string,
  data: string,
): Promise<string> {
  return createHash('sha256').update(data, 'utf8').digest('hex');
}

const store = new Map<string, string>();

export async function getItemAsync(key: string): Promise<string | null> {
  return store.get(key) ?? null;
}

export async function setItemAsync(key: string, value: string): Promise<void> {
  store.set(key, value);
}

export async function deleteItemAsync(key: string): Promise<void> {
  store.delete(key);
}

const kvMap = new Map<string, string>();

const kvStore = {
  getItemSync(key: string): string | null {
    return kvMap.get(key) ?? null;
  },
  setItemSync(key: string, value: string): void {
    kvMap.set(key, value);
  },
  removeItemSync(key: string): void {
    kvMap.delete(key);
  },
};

export default kvStore;
