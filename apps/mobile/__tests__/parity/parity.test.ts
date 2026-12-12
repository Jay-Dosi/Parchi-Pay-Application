import { createHash } from 'node:crypto';
import { afterEach, describe, expect, it } from 'vitest';
import {
  canonicalJson,
  computeSettlement,
  DEFAULT_COMMODITIES,
  DEFAULT_INDORE_RATE_CARD,
  parseDeal,
  settlementVerifyPayload,
  type Settlement,
} from '@parchi/core';
import verifyVector from '../../../../packages/core/test/fixtures/verify-vector.json';
import { openNodeTestDatabase } from '../../src/data/adapters/BetterSqliteAdapter';
import { api, setApiDatabase } from '../../src/data/api';
import { runMigrations } from '../../src/data/migrations';
import { seedDatabaseIfEmpty } from '../../src/data/seed';
import { computeVerifyCode } from '../../src/data/services/verifyCode';
import { runSelfTests } from '../../src/selfTest';

describe('Web / Android Parity & Self-test suite', () => {
  const cleanups: Array<() => Promise<void>> = [];

  afterEach(async () => {
    setApiDatabase(null);
    while (cleanups.length > 0) {
      await cleanups.pop()!();
    }
  });

  it('matches verify-code vector from reference web server', async () => {
    const s = verifyVector.settlement as unknown as Settlement;
    const payload = canonicalJson(settlementVerifyPayload(s));
    expect(payload).toBe(verifyVector.canonicalPayload);

    const nodeCode = createHash('sha256')
      .update(payload, 'utf8')
      .digest('hex')
      .slice(0, 8)
      .toUpperCase();
    expect(nodeCode).toBe(verifyVector.expectedVerifyCode);

    const mobileCode = await computeVerifyCode(s);
    expect(mobileCode).toBe(verifyVector.expectedVerifyCode);
  });

  it('produces identical lines and payout chunks between core computeSettlement and on-device confirm', async () => {
    const db = await openNodeTestDatabase(':memory:');
    await runMigrations(db);
    await seedDatabaseIfEmpty(db);
    setApiDatabase(db);
    cleanups.push(async () => {
      await db.close();
    });

    const boot = await api.bootstrap();
    const utterance =
      'Ramlal Depalpur wale ka soyabean 42 quintal 30 kilo, bhav 4,650, hamali 8 rupaye quintal, tulai 2, aadhat ek pratishat, chaar hazaar nagad diya.';

    const parsed = parseDeal(utterance, {
      rateCard: boot.rateCard,
      profile: boot.settings.profile,
      farmers: boot.farmers,
      commodities: DEFAULT_COMMODITIES,
    });

    const inputs = {
      farmerId: parsed.farmer!.matchedFarmerId!,
      commodity: parsed.commodity!.value,
      grams: parsed.weightGrams!.value,
      bhavPaisePerQuintal: parsed.bhavPaisePerQuintal!.value,
      cashAdvancesPaise: parsed.cashAdvancesPaise.map((c) => c.value),
      overrides: parsed.deductions,
    };

    const clientPreview = computeSettlement(inputs, DEFAULT_INDORE_RATE_CARD, 'demo', {
      upiCapPaise: boot.settings.upiCapPaise,
      upiSplit: boot.settings.upiSplit,
    });

    const confirmed = await api.confirmSettlement({
      ...inputs,
      rawUtterance: utterance,
      expectedPayablePaise: clientPreview.lines.payable,
    });

    expect(canonicalJson(confirmed.lines)).toBe(canonicalJson(clientPreview.lines));
    expect(confirmed.payout.chunks.map((c) => c.amountPaise)).toEqual(
      clientPreview.payout.chunks.map((c) => c.amountPaise),
    );
  });

  it('restores a reference web backup JSON into the mobile repository and vice versa', async () => {
    // Build a backup using identical schema shape from the web app
    const db1 = await openNodeTestDatabase(':memory:');
    await runMigrations(db1);
    await seedDatabaseIfEmpty(db1);
    setApiDatabase(db1);
    await api.seedDemoDay();
    const exportedFromWebShape = await api.getBackup();
    await db1.close();

    const db2 = await openNodeTestDatabase(':memory:');
    await runMigrations(db2);
    await seedDatabaseIfEmpty(db2);
    setApiDatabase(db2);
    cleanups.push(async () => {
      await db2.close();
    });

    const res = await api.restoreBackup(exportedFromWebShape);
    expect(res.ok).toBe(true);
    const ledger = await api.getFarmerLedger('f_01_ramlal_dep');
    expect(ledger.entries.length).toBeGreaterThan(0);
    const roundTripped = await api.getBackup();
    expect(roundTripped.settlements).toHaveLength(12);
    expect(roundTripped.farmers).toHaveLength(11);
  });

  it('passes all on-device self-test checks', async () => {
    const report = await runSelfTests(() => openNodeTestDatabase(':memory:'));
    expect(report.items.filter((i) => !i.pass)).toEqual([]);
    expect(report.failed).toBe(0);
    expect(report.passed).toBeGreaterThanOrEqual(20);
  });
});
