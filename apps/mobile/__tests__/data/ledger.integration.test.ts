import { afterEach, describe, expect, it } from 'vitest';
import { openNodeTestDatabase } from '../../src/data/adapters/BetterSqliteAdapter';
import { api, setApiDatabase } from '../../src/data/api';
import { runMigrations } from '../../src/data/migrations';
import { seedDatabaseIfEmpty } from '../../src/data/seed';

describe('On-device ledger integration (confirm -> pay chunks -> void -> reissue)', () => {
  const cleanups: Array<() => Promise<void>> = [];

  afterEach(async () => {
    setApiDatabase(null);
    while (cleanups.length > 0) {
      await cleanups.pop()!();
    }
  });

  it('maintains farmer balance = 0 after full payment and excludes voided slips from day totals', async () => {
    const db = await openNodeTestDatabase(':memory:');
    await runMigrations(db);
    await seedDatabaseIfEmpty(db);
    setApiDatabase(db);
    cleanups.push(async () => {
      await db.close();
    });

    const c1 = await api.confirmSettlement({
      farmerId: 'f_01_ramlal_dep',
      commodity: 'soyabean',
      grams: 4_230_000,
      bhavPaisePerQuintal: 465_000,
      cashAdvancesPaise: [400_000],
      overrides: {},
      rawUtterance: 'test',
      expectedPayablePaise: 19_030_500,
    });

    for (const chunk of c1.payout.chunks) {
      await api.updateChunk(c1.id, chunk.id, { status: 'paid', utr: `UTR${chunk.seq}` });
    }

    const ledgerAfterPay = await api.getFarmerLedger('f_01_ramlal_dep');
    expect(ledgerAfterPay.balancePaise).toBe(0);
    expect(ledgerAfterPay.pendingPayoutPaise).toBe(0);

    const voided = await api.voidSettlement(c1.id, 'Wrong weight');
    expect(voided.status).toBe('void');

    const ledgerAfterVoid = await api.getFarmerLedger('f_01_ramlal_dep');
    expect(ledgerAfterVoid.balancePaise).toBe(0);

    const dayAfterVoid = await api.getDayReport();
    expect(dayAfterVoid.counts.confirmed).toBe(0);
    expect(dayAfterVoid.counts.voided).toBe(1);
    expect(dayAfterVoid.totals.gross).toBe(0);

    const reissue = await api.confirmSettlement({
      farmerId: 'f_01_ramlal_dep',
      commodity: 'soyabean',
      grams: 4_230_000,
      bhavPaisePerQuintal: 465_000,
      cashAdvancesPaise: [400_000],
      overrides: {},
      supersedes: c1.id,
      rawUtterance: 'reissue',
      expectedPayablePaise: 19_030_500,
    });
    expect(reissue.supersedes).toBe(c1.id);

    const oldReloaded = await api.getSettlement(c1.id);
    expect(oldReloaded.supersededBy).toBe(reissue.id);
  });
});
