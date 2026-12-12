import type { DbAdapter } from '../db';
import type { TraderAccount } from '../repo/auth';

export interface SyncResult {
  ok: boolean;
  pushed: Record<string, number>;
  pulled: Record<string, number>;
  errors: string[];
}

export async function syncAll(
  _db: DbAdapter,
  _localTraderId: string,
  _trader?: TraderAccount,
): Promise<SyncResult> {
  return {
    ok: false,
    pushed: {},
    pulled: {},
    errors: ['Cloud sync is disabled'],
  };
}
