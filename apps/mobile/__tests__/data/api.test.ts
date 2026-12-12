import { afterEach, describe, expect, it } from 'vitest';
import { DEFAULT_INDORE_RATE_CARD } from '@parchi/core';
import { openNodeTestDatabase } from '../../src/data/adapters/BetterSqliteAdapter';
import { api, ApiError, setApiDatabase } from '../../src/data/api';
import { getIstDate } from '../../src/data/config';
import type { DbAdapter } from '../../src/data/db';
import { runMigrations } from '../../src/data/migrations';
import { seedDatabaseIfEmpty } from '../../src/data/seed';

describe('On-device Data Layer API', () => {
  const cleanups: Array<() => Promise<void>> = [];

  afterEach(async () => {
    setApiDatabase(null);
    while (cleanups.length > 0) {
      await cleanups.pop()!();
    }
  });

  async function setup(): Promise<DbAdapter> {
    const db = await openNodeTestDatabase(':memory:');
    await runMigrations(db);
    await seedDatabaseIfEmpty(db);
    setApiDatabase(db);
    cleanups.push(async () => {
      await db.close();
    });
    return db;
  }

  it('health & bootstrap work with no API keys', async () => {
    await setup();
    const h = await api.health();
    expect(h).toMatchObject({ ok: true, llm: { configured: false } });

    const boot = await api.bootstrap();
    expect(boot.farmers.length).toBe(11);
    expect(boot.commodities.length).toBe(11);
    expect(boot.rateCard.mandiName).toContain('Indore');
    expect(boot.llm.configured).toBe(false);
  });

  it('adds newly introduced sample rates as a new version without changing the saved version', async () => {
    const db = await setup();
    const legacyCard = {
      ...DEFAULT_INDORE_RATE_CARD,
      heads: DEFAULT_INDORE_RATE_CARD.heads.slice(0, 5).map((head, index) =>
        index === 0 ? { ...head, rate: 1234 } : head,
      ),
    };
    await db.run('UPDATE rate_cards SET json = ? WHERE id = ?', [
      JSON.stringify(legacyCard),
      legacyCard.id,
    ]);

    await seedDatabaseIfEmpty(db);

    const activeCard = await api.getRateCard();
    expect(activeCard.heads.map((head) => head.key)).toEqual(
      DEFAULT_INDORE_RATE_CARD.heads.map((head) => head.key),
    );
    expect(activeCard.heads.find((head) => head.key === 'hamali')?.rate).toBe(1234);

    const { versions } = await api.getRateCardVersions();
    expect(versions).toHaveLength(2);
    expect(versions.find((v) => v.id === legacyCard.id)?.rateCard.heads).toHaveLength(5);
  });

  it('treats missing or placeholder AI keys as not set and throws key_not_set', async () => {
    await setup();
    await api.saveAndroidSettings({ aiAssistEnabled: true });
    const h = await api.health();
    expect(h.llm.configured).toBe(false);

    await expect(api.assistParse('Ramlal ka soyabean')).rejects.toMatchObject({
      code: 'key_not_set',
    });
  });

  it('rejects tampered expectedPayablePaise with payable_mismatch and stores nothing', async () => {
    const db = await setup();
    await expect(
      api.confirmSettlement({
        farmerId: 'f_01_ramlal_dep',
        commodity: 'soyabean',
        grams: 4_230_000,
        bhavPaisePerQuintal: 465_000,
        cashAdvancesPaise: [400_000],
        overrides: {},
        rawUtterance: 'test',
        expectedPayablePaise: 9_999_999,
      }),
    ).rejects.toMatchObject({ code: 'payable_mismatch', statusCode: 409 });

    const countRow = await db.get<{ c: number }>('SELECT COUNT(*) as c FROM settlements');
    expect(countRow?.c).toBe(0);
  });

  it('confirms Golden Case 1, verifies code, detects DB tampering, and preserves snapshot after rate card edit', async () => {
    const db = await setup();
    const created = await api.confirmSettlement({
      farmerId: 'f_01_ramlal_dep',
      commodity: 'soyabean',
      grams: 4_230_000,
      bhavPaisePerQuintal: 465_000,
      cashAdvancesPaise: [400_000],
      overrides: {},
      rawUtterance: 'Ramlal ka soyabean 42 quintal 30 kilo, bhav 4650, chaar hazaar nagad diya',
      expectedPayablePaise: 19_030_500,
    });
    expect(created.slipNo).toMatch(/^PP-\d{6}-001$/);
    expect(created.verifyCode).toMatch(/^[A-F0-9]{8}$/);
    expect(created.payout.chunks.map((c) => c.amountPaise)).toEqual([10_000_000, 9_030_500]);

    const vOk = await api.verifySlip(created.slipNo, created.verifyCode);
    expect(vOk.valid).toBe(true);

    await api.saveRateCard({
      mandiName: 'Indore Updated',
      effectiveFrom: '2026-11-29',
      rounding: 'nearest_rupee',
      heads: [
        {
          key: 'hamali',
          labelHi: 'हमाली',
          labelEn: 'Hamali',
          enabled: true,
          basis: 'per_quintal',
          rate: 2500,
          bearer: 'farmer',
          order: 1,
        },
      ],
    });
    const fetched = await api.getSettlement(created.id);
    expect(fetched.lines.payable).toBe(19_030_500);

    const tampered = { ...fetched, lines: { ...fetched.lines, payable: 100 } };
    await db.run('UPDATE settlements SET json = ? WHERE id = ?', [
      JSON.stringify(tampered),
      created.id,
    ]);
    const vBad = await api.verifySlip(created.slipNo, created.verifyCode);
    expect(vBad.valid).toBe(false);
    expect(vBad.mismatch).toBe('tampered_record');
  });

  it('validates and persists a multi-recipient payout plan', async () => {
    await setup();
    const settlement = {
      farmerId: 'f_01_ramlal_dep',
      commodity: 'soyabean',
      grams: 4_230_000,
      bhavPaisePerQuintal: 465_000,
      cashAdvancesPaise: [400_000],
      overrides: {},
      rawUtterance: 'recipient payout test',
      expectedPayablePaise: 19_030_500,
    };

    await expect(
      api.confirmSettlement({
        ...settlement,
        payoutRecipients: [
          {
            name: 'Ramlal Patidar',
            amountPaise: 19_030_400,
            channel: 'upi',
            destination: 'ramlal@upi',
          },
        ],
      }),
    ).rejects.toBeInstanceOf(ApiError);

    await expect(
      api.confirmSettlement({
        ...settlement,
        payoutRecipients: [
          {
            name: 'Ramlal Patidar',
            amountPaise: 19_030_500,
            channel: 'upi',
            destination: '',
          },
        ],
      }),
    ).rejects.toMatchObject({ code: 'payout_recipient_destination_required' });

    const created = await api.confirmSettlement({
      ...settlement,
      payoutRecipients: [
        {
          name: 'Ramlal Patidar',
          amountPaise: 9_000_000,
          channel: 'upi',
          destination: 'ramlal@upi',
        },
        {
          name: 'Family account',
          amountPaise: 10_030_500,
          channel: 'bank',
          destination: '123456789 / IFSC0001',
        },
      ],
    });
    expect(created.payout.recipients).toHaveLength(2);
    expect(created.payout.chunks.map((c) => [c.channel, c.recipientId])).toEqual([
      ['upi', 'recipient_1'],
      ['bank', 'recipient_2'],
    ]);

    const fetched = await api.getSettlement(created.id);
    expect(fetched.payout.recipients).toHaveLength(2);
    expect(fetched.payout.chunks.map((c) => c.recipientId)).toEqual(['recipient_1', 'recipient_2']);

    const paidChunk = await api.updateChunk(created.id, created.payout.chunks[0]!.id, {
      status: 'paid',
      utr: 'TESTUTR1',
    });
    expect(paidChunk.payout.recipients).toHaveLength(2);
    expect(paidChunk.payout.chunks[0]!.recipientId).toBe('recipient_1');

    const verification = await api.verifySlip(created.slipNo, created.verifyCode);
    expect(verification.valid).toBe(true);
  });

  it('supports demo seed-day, CSV export with BOM & injection guard, and backup/restore', async () => {
    await setup();
    const seedRes = await api.seedDemoDay();
    expect(seedRes.seeded).toBe(12);

    const ledger = await api.getFarmerLedger('f_01_ramlal_dep');
    expect(ledger.entries.length).toBeGreaterThan(0);

    const seededBackup = await api.getBackup();
    const seededDates = [
      ...new Set(seededBackup.settlements.map((s) => String(s.mandi_date))),
    ];
    expect(seededDates).toHaveLength(5);
    expect(seededDates.every((date) => date < getIstDate())).toBe(true);

    let seededSettlementCount = 0;
    let seededVoidedCount = 0;
    for (const date of seededDates) {
      const report = await api.getDayReport(date);
      seededSettlementCount += report.counts.total;
      seededVoidedCount += report.counts.voided;
    }
    expect(seededSettlementCount).toBe(12);
    expect(seededVoidedCount).toBe(1);

    const todayReport = await api.getDayReport();
    expect(todayReport.counts.total).toBe(0);

    const evilFarmer = await api.createFarmer({ nameEn: '=CMD()', nameHi: 'टेस्ट', village: '+Attack' });
    await api.confirmSettlement({
      farmerId: evilFarmer.id,
      commodity: 'soyabean',
      grams: 100_000,
      bhavPaisePerQuintal: 400_000,
      cashAdvancesPaise: [],
      overrides: {},
      rawUtterance: '=HYPERLINK("http://evil")',
      expectedPayablePaise: 395_000,
    });
    const csv = await api.exportSettlementsCsv();
    expect(csv.startsWith('\uFEFF')).toBe(true);
    expect(csv).toContain("'=CMD()");
    expect(csv).toContain("'+Attack");

    const backupJson = await api.getBackup();
    expect(backupJson.settlements).toHaveLength(13);

    await api.resetDemo();
    const afterReset = await api.getDayReport();
    expect(afterReset.counts.total).toBe(0);

    // Invalid restore fails and changes nothing
    await expect(api.restoreBackup({ version: 2 })).rejects.toMatchObject({
      code: 'validation_error',
    });

    await api.restoreBackup(backupJson);
    const afterRestore = await api.getDayReport();
    expect(afterRestore.counts.total).toBe(1);
  });
});
