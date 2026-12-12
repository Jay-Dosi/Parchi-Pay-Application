import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { computeSettlement, DEFAULT_INDORE_RATE_CARD, validateBankBeneficiary } from '@parchi/core';
import { openNodeTestDatabase } from '../../src/data/adapters/BetterSqliteAdapter';
import { api, registerWorkspaceDatabaseOpener, setApiDatabase } from '../../src/data/api';
import type { DbAdapter } from '../../src/data/db';
import { runMigrations } from '../../src/data/migrations';
import { getWorkspaceDbFileName, isDemoAccount } from '../../src/data/repo/auth';
import { seedDatabaseIfEmpty } from '../../src/data/seed';

describe('Phase 5-9 on-device data layer integration', () => {
  let db: DbAdapter;

  beforeEach(async () => {
    db = await openNodeTestDatabase(':memory:');
    await runMigrations(db);
    await seedDatabaseIfEmpty(db);
    setApiDatabase(db);
  });

  afterEach(async () => {
    setApiDatabase(null);
    await db.close();
  });

  it('signs Pakki Parchi on confirm, verifies QR offline, updates on void, and records farmer action', async () => {
    await api.saveSettings({ profile: 'mp' });
    const calc = computeSettlement(
      {
        farmerId: 'f_01_ramlal_dep',
        commodity: 'soyabean',
        grams: 1_000_000,
        bhavPaisePerQuintal: 465_000,
        cashAdvancesPaise: [],
        overrides: {},
      },
      DEFAULT_INDORE_RATE_CARD,
      'mp',
    );
    const created = await api.confirmSettlement({
      farmerId: 'f_01_ramlal_dep',
      commodity: 'soyabean',
      grams: 1_000_000,
      bhavPaisePerQuintal: 465_000,
      cashAdvancesPaise: [],
      overrides: {},
      rawUtterance: 'Ramlal ka soyabean 10 quintal bhav 4650',
      expectedPayablePaise: calc.lines.payable,
    });

    const pakki = await api.getPakkiRecord(created.id);
    expect(pakki).not.toBeNull();
    expect(pakki!.payload.status).toBe('confirmed');

    const verified = await api.verifyPakkiQr(pakki!.qrUrl);
    expect(verified.valid).toBe(true);
    expect(verified.payload?.payablePaise).toBe(calc.lines.payable);

    await api.acknowledgePakki(created.id, 'Checked weight and rate');
    const afterAck = await api.getPakkiRecord(created.id);
    expect(afterAck?.farmerAckStatus).toBe('acknowledged');

    await api.voidSettlement(created.id, 'Incorrect rate');
    const afterVoid = await api.getPakkiRecord(created.id);
    expect(afterVoid?.payload.status).toBe('void');
    const verifiedVoid = await api.verifyPakkiQr(afterVoid!.qrUrl);
    expect(verifiedVoid.valid).toBe(true);
    expect(verifiedVoid.payload?.status).toBe('void');
  });

  it('tracks extended payment states, Payment Clock, Ask Your Khata, and audit logs', async () => {
    const calc = computeSettlement(
      {
        farmerId: 'f_04_mohan_hatod',
        commodity: 'chana',
        grams: 4_230_000,
        bhavPaisePerQuintal: 465_000,
        cashAdvancesPaise: [400_000],
        overrides: {},
      },
      DEFAULT_INDORE_RATE_CARD,
      'demo',
    );
    const created = await api.confirmSettlement({
      farmerId: 'f_04_mohan_hatod',
      commodity: 'chana',
      grams: 4_230_000,
      bhavPaisePerQuintal: 465_000,
      cashAdvancesPaise: [400_000],
      overrides: {},
      rawUtterance: 'Mohan ka chana 42 q 30 kg',
      expectedPayablePaise: calc.lines.payable,
    });

    const c1 = created.payout.chunks[0]!;
    await api.updateChunk(created.id, c1.id, {
      detailedStatus: 'INITIATED',
      operator: 'Munim A',
    });

    let clock = await api.getPaymentClock();
    expect(clock.totalPendingSettlements).toBe(1);
    expect(clock.totalOutstandingPaise).toBe(calc.lines.payable);

    const bankCheck = validateBankBeneficiary({
      accountName: 'Mohan',
      accountNumber: '123456789012',
      ifsc: 'SBIN0001234',
    });
    expect(bankCheck.ok).toBe(true);
    if (bankCheck.ok) {
      await api.updateChunk(created.id, c1.id, {
        status: 'paid',
        detailedStatus: 'UTR_RECORDED',
        extendedChannel: 'neft',
        utr: 'NEFT123456',
        bankBeneficiary: bankCheck.details,
        operator: 'Munim A',
      });
    }

    clock = await api.getPaymentClock();
    expect(clock.partiallyPaidCount).toBe(created.payout.chunks.length > 1 ? 1 : 0);

    const qaCount = await api.askKhata('Aaj kitni parchi bani?');
    expect(qaCount.needsClarification).toBe(false);
    expect(qaCount.answerEn).toContain('1 confirmed slips');

    const qaMohan = await api.askKhata('Mohan ka kitna baaki hai?');
    expect(qaMohan.needsClarification).toBe(false);

    const logs = await api.getAuditLog(10);
    expect(logs.some((l) => l.action === 'confirm')).toBe(true);
    expect(logs.some((l) => l.category === 'payment')).toBe(true);
  });

  it('validates CSV farmer import without overwriting existing farmers and supports encrypted backup/restore', async () => {
    const csv = [
      'name_en,name_hi,village,phone,upi_vpa,opening_balance,existing_advance',
      'Ramlal Patidar,रामलाल पाटीदार,Depalpur,9826011001,ramlal@upi,0,0',
      'Harish Patel,हरीश पटेल,Indore,9826099999,harish@upi,2500,500',
      'Bad Row,,Indore,123,bad@upi,10,0',
    ].join('\n');

    const preview = await api.previewFarmerCsv(csv);
    expect(preview.duplicateRows.length).toBe(1);
    expect(preview.validRows.length).toBe(1);
    expect(preview.invalidRows.length).toBe(1);

    const committed = await api.commitFarmerCsv(preview.validRows);
    expect(committed.importedCount).toBe(1);
    const harishLedger = await api.getFarmerLedger(committed.farmers[0]!.id);
    expect(harishLedger.balancePaise).toBe(200_000);

    const enc = await api.exportEncryptedBackup('secure-mandi-123');
    await api.resetDemo();
    const afterReset = await api.getFarmers();
    expect(afterReset.some((f) => f.nameEn === 'Harish Patel')).toBe(false);

    await expect(api.restoreEncryptedBackup(enc, 'wrong-pass')).rejects.toThrow();
    await api.restoreEncryptedBackup(enc, 'secure-mandi-123');
    const afterRestore = await api.getFarmers();
    expect(afterRestore.some((f) => f.nameEn === 'Harish Patel')).toBe(true);
  });

  it('supports offline trader sign up, login, duplicate/wrong-PIN errors, demo access, and logout', async () => {
    expect(await api.getAuthSession()).toBeNull();

    const created = await api.signUp({
      name: 'महेश वर्मा',
      phone: '9826055555',
      firmNameHi: 'वर्मा ट्रेडर्स',
      mandiName: 'Sanwer Mandi',
      password: 'pin42',
    });
    expect(created.phone).toBe('9826055555');
    expect((await api.getAuthSession())?.id).toBe(created.id);

    const bootAfter = await api.bootstrap();
    expect(bootAfter.settings.firmNameHi).toBe('वर्मा ट्रेडर्स');

    await expect(
      api.signUp({
        name: 'Duplicate',
        phone: '9826055555',
        firmNameHi: 'Dup Firm',
        password: 'pin42',
      }),
    ).rejects.toThrow(/already exists/i);

    await api.signOut();
    expect(await api.getAuthSession()).toBeNull();

    await expect(api.signIn({ phone: '9826055555', password: 'wrong' })).rejects.toThrow(/Invalid/i);
    const signedBackIn = await api.signIn({ phone: '9826055555', password: 'pin42' });
    expect(signedBackIn.id).toBe(created.id);

    const demoAcct = await api.signInDemo();
    expect(demoAcct.phone).toBe('9826000000');
  });

  it('isolates live trader signups from demo seed farmers and other accounts', async () => {
    const workspaces = new Map<string, DbAdapter>();
    registerWorkspaceDatabaseOpener(async (accountId) => {
      const key = getWorkspaceDbFileName(accountId);
      const existing = workspaces.get(key);
      if (existing) return existing;
      const ws = await openNodeTestDatabase(':memory:');
      await runMigrations(ws);
      await seedDatabaseIfEmpty(ws, { seedSampleFarmers: isDemoAccount(accountId) });
      workspaces.set(key, ws);
      return ws;
    });

    try {
      // Fresh Live Account A starts with 0 seed farmers and live defaults
      const acctA = await api.signUp({
        name: 'Jain Proprietor',
        phone: '9999999999',
        firmNameHi: 'Jain traders',
        mandiName: 'Indore Mandi',
        password: '1234',
      });
      const bootA = await api.bootstrap();
      expect(bootA.farmers).toHaveLength(0);
      expect(bootA.todaySettlements).toHaveLength(0);
      expect(bootA.demoRoutesEnabled).toBe(false);
      expect(bootA.settings.firmNameHi).toBe('Jain traders');
      expect(bootA.settings.licenceNo).toBe('—');

      // Add a farmer in Account A
      await api.createFarmer({ nameEn: 'Kisan Live A', nameHi: 'किसान ए', village: 'Sanwer' });
      expect((await api.getFarmers()).map((f) => f.nameEn)).toEqual(['Kisan Live A']);

      // Demo account keeps the 11 seed farmers and never sees Account A's farmer
      await api.signInDemo();
      const bootDemo = await api.bootstrap();
      expect(bootDemo.farmers).toHaveLength(11);
      expect(bootDemo.farmers.some((f) => f.nameEn === 'Kisan Live A')).toBe(false);
      expect(bootDemo.demoRoutesEnabled).toBe(true);

      // Fresh Live Account B starts empty (sees neither Demo's 11 nor Account A's farmer)
      await api.signUp({
        name: 'Patel Trader',
        phone: '9888888888',
        firmNameHi: 'Patel Traders',
        mandiName: 'Dewas Mandi',
        password: '5678',
      });
      const bootB = await api.bootstrap();
      expect(bootB.farmers).toHaveLength(0);
      expect(bootB.settings.firmNameHi).toBe('Patel Traders');

      // Signing back into Account A restores only Account A's farmer
      await api.signOut();
      const backA = await api.signIn({ phone: '9999999999', password: '1234' });
      expect(backA.id).toBe(acctA.id);
      expect((await api.getFarmers()).map((f) => f.nameEn)).toEqual(['Kisan Live A']);
    } finally {
      registerWorkspaceDatabaseOpener(null);
      for (const ws of workspaces.values()) {
        await ws.close();
      }
    }
  });
});
