import {
  canonicalJson,
  computeSettlement,
  DEFAULT_COMMODITIES,
  DEFAULT_INDORE_RATE_CARD,
  parseDeal,
  settlementVerifyPayload,
  type Settlement,
} from '@parchi/core';
import verifyVector from '../../../packages/core/test/fixtures/verify-vector.json';
import { exportBackup, restoreBackup } from './data/backup';
import type { DbAdapter } from './data/db';
import { runMigrations } from './data/migrations';
import { verifySlip } from './data/repo/verify';
import { SEED_FARMERS, seedDatabaseIfEmpty } from './data/seed';
import { confirmSettlement } from './data/services/confirm';
import { getSettlementById } from './data/services/store';
import { computeVerifyCode } from './data/services/verifyCode';
import { voidSettlement } from './data/services/void';
import { runRuntimeGuard } from './runtimeGuard';

export interface SelfTestItem {
  category: 'runtime' | 'golden' | 'parser' | 'verify' | 'db';
  name: string;
  pass: boolean;
  detail: string;
}

export interface SelfTestReport {
  passed: number;
  failed: number;
  items: SelfTestItem[];
}

export async function runSelfTests(
  createTempDb: () => Promise<DbAdapter>,
): Promise<SelfTestReport> {
  const items: SelfTestItem[] = [];
  const seedFarmers = SEED_FARMERS.map((f) => ({ ...f, createdAt: '2026-11-29T00:00:00Z' }));
  const parseCtx = {
    rateCard: DEFAULT_INDORE_RATE_CARD,
    profile: 'demo' as const,
    farmers: seedFarmers,
    commodities: DEFAULT_COMMODITIES,
  };

  // 1. Runtime guard
  const guard = runRuntimeGuard();
  for (const c of guard.checks) {
    items.push({
      category: 'runtime',
      name: c.name,
      pass: c.pass,
      detail: c.pass ? 'OK' : 'FAILED',
    });
  }

  // 2. Golden cases 1 to 6
  const g1 = computeSettlement(
    {
      farmerId: 'f_01_ramlal_dep',
      commodity: 'soyabean',
      grams: 4_230_000,
      bhavPaisePerQuintal: 465_000,
      cashAdvancesPaise: [400_000],
      overrides: {},
    },
    DEFAULT_INDORE_RATE_CARD,
    'demo',
    { upiCapPaise: 10_000_000, upiSplit: 'greedy' },
  );
  items.push({
    category: 'golden',
    name: 'Golden 1: 42q 30kg @ 4650, cash 4000',
    pass:
      g1.lines.payable === 19_030_500 &&
      g1.lines.roundOff === -5 &&
      g1.payout.chunks.map((c) => c.amountPaise).join(',') === '10000000,9030500',
    detail: `payable=${g1.lines.payable}, roundOff=${g1.lines.roundOff}, chunks=${g1.payout.chunks.map((c) => c.amountPaise).join('+')}`,
  });

  const g2 = computeSettlement(
    {
      farmerId: 'f_03_kailash_mhow',
      commodity: 'gehu',
      grams: 1_800_000,
      bhavPaisePerQuintal: 250_000,
      bags: 40,
      cashAdvancesPaise: [],
      overrides: { bardana: { basis: 'per_bag', rate: 1_800, source: 'voice' } },
    },
    DEFAULT_INDORE_RATE_CARD,
    'demo',
  );
  items.push({
    category: 'golden',
    name: 'Golden 2: 18q @ 2500, 40 bags x 18',
    pass: g2.lines.payable === 4_365_000 && g2.lines.roundOff === 0,
    detail: `payable=${g2.lines.payable}, roundOff=${g2.lines.roundOff}`,
  });

  const g3 = computeSettlement(
    {
      farmerId: 'f_04_mohan_hatod',
      commodity: 'chana',
      grams: 705_000,
      bhavPaisePerQuintal: 540_000,
      cashAdvancesPaise: [350_000],
      overrides: {},
    },
    DEFAULT_INDORE_RATE_CARD,
    'demo',
  );
  items.push({
    category: 'golden',
    name: 'Golden 3: 7q 5kg @ 5400, cash 3500',
    pass: g3.lines.payable === 3_411_900 && g3.lines.roundOff === 20,
    detail: `payable=${g3.lines.payable}, roundOff=${g3.lines.roundOff}`,
  });

  const g4 = computeSettlement(
    {
      farmerId: 'f_02_ramlal_san',
      commodity: 'soyabean',
      grams: 100_000,
      bhavPaisePerQuintal: 400_000,
      cashAdvancesPaise: [500_000],
      overrides: {},
    },
    DEFAULT_INDORE_RATE_CARD,
    'demo',
  );
  items.push({
    category: 'golden',
    name: 'Golden 4: 1q @ 4000, cash 5000 (carry-forward)',
    pass: g4.lines.payable === 0 && g4.lines.carryForward === 105_000 && g4.payout.chunks.length === 0,
    detail: `payable=${g4.lines.payable}, carryForward=${g4.lines.carryForward}`,
  });

  const g5 = computeSettlement(
    {
      farmerId: 'f_01_ramlal_dep',
      commodity: 'soyabean',
      grams: 307_000,
      bhavPaisePerQuintal: 433_300,
      cashAdvancesPaise: [],
      overrides: { aadhat: { basis: 'percent_of_gross', rate: 150, source: 'voice' } },
    },
    DEFAULT_INDORE_RATE_CARD,
    'demo',
  );
  items.push({
    category: 'golden',
    name: 'Golden 5: 3q 7kg @ 4333, aadhat 1.5%',
    pass: g5.lines.payable === 1_307_200 && g5.lines.roundOff === -8,
    detail: `payable=${g5.lines.payable}, roundOff=${g5.lines.roundOff}`,
  });

  const g6 = computeSettlement(
    {
      farmerId: 'f_01_ramlal_dep',
      commodity: 'soyabean',
      grams: 4_230_000,
      bhavPaisePerQuintal: 465_000,
      cashAdvancesPaise: [400_000],
      overrides: {},
    },
    DEFAULT_INDORE_RATE_CARD,
    'mp',
    { upiCapPaise: 10_000_000, upiSplit: 'greedy' },
  );
  items.push({
    category: 'golden',
    name: 'Golden 6: MP profile (buyer-borne aadhat)',
    pass:
      g6.lines.payable === 19_227_200 &&
      g6.lines.deductions.every((d) => d.key !== 'aadhat') &&
      g6.lines.buyerCharges.some((c) => c.key === 'aadhat' && c.amount === 196_695),
    detail: `payable=${g6.lines.payable}, chunks=${g6.payout.chunks.map((c) => c.amountPaise).join('+')}`,
  });

  // 3. 10 parser utterances
  const parserCases: Array<{ name: string; text: string; fromMic?: boolean; check: (p: ReturnType<typeof parseDeal>) => boolean }> = [
    {
      name: 'Parser 1: Headline Latin',
      text: 'Ramlal Depalpur wale ka soyabean 42 quintal 30 kilo, bhav 4,650, hamali 8 rupaye quintal, tulai 2, aadhat ek pratishat, chaar hazaar nagad diya.',
      check: (p) => p.farmer?.matchedFarmerId === 'f_01_ramlal_dep' && p.weightGrams?.value === 4_230_000 && p.bhavPaisePerQuintal?.value === 465_000,
    },
    {
      name: 'Parser 2: Headline Devanagari',
      text: 'रामलाल का सोयाबीन ४२ क्विंटल ३० किलो, भाव ४,६५०, हमाली ८ रुपये क्विंटल, तुलाई २, आढ़त १ प्रतिशत, चार हजार नकद दिया।',
      check: (p) =>
        (p.farmer?.candidates.length ?? 0) >= 1 &&
        p.commodity?.value === 'soyabean' &&
        p.weightGrams?.value === 4_230_000 &&
        p.bhavPaisePerQuintal?.value === 465_000 &&
        p.cashAdvancesPaise[0]?.value === 400_000,
    },
    {
      name: 'Parser 3: Hinglish number words',
      text: 'Mohan ka soyabean bayalis quintal tees kilo, bhav chaar hazaar chhe sau pachaas',
      check: (p) =>
        p.farmer?.matchedFarmerId === 'f_04_mohan_hatod' &&
        p.commodity?.value === 'soyabean' &&
        p.weightGrams?.value === 4_230_000 &&
        p.bhavPaisePerQuintal?.value === 465_000,
    },
    {
      name: 'Parser 4: Missing bhav flagged',
      text: 'Suresh ka makka 15 quintal 20 kilo, 2000 nagad diya.',
      check: (p) => p.missingRequired.includes('bhav') && p.bhavPaisePerQuintal === undefined,
    },
    {
      name: 'Parser 5: Bare number weight flagged',
      text: 'Kailash ka gehu 18, bhav 2500',
      check: (p) => p.ambiguities.some((a) => a.field === 'weight') && p.weightGrams === undefined,
    },
    {
      name: 'Parser 6: Ambiguous Ramlal disambiguation',
      text: 'Ramlal ka soyabean 10 quintal bhav 4500',
      check: (p) => (p.farmer?.candidates.length ?? 0) >= 2 && !p.farmer?.matchedFarmerId,
    },
    {
      name: 'Parser 7: Bardana bags extraction',
      text: 'Kailash ka gehu 18 quintal, bhav 2,500, bardana 40 bori 18 rupaye bori.',
      check: (p) => p.bags?.value === 40 && p.deductions.bardana?.rate === 1_800,
    },
    {
      name: 'Parser 8: Confusable mic number warning',
      text: 'Mohan ka chana pandrah kilo bhav 5400',
      fromMic: true,
      check: (p) => p.confusableWarnings.length > 0,
    },
    {
      name: 'Parser 9: Devanagari mixed lakh/hazar',
      text: 'दिनेश का प्याज २८ क्विंटल, भाव २४००, पाँच हजार नकद दिया',
      check: (p) => p.farmer?.matchedFarmerId === 'f_08_dinesh_dep' && p.commodity?.value === 'pyaz' && p.weightGrams?.value === 2_800_000,
    },
    {
      name: 'Parser 10: Deductions override (percent)',
      text: 'Gopal ka masoor 9 quintal 50 kilo, bhav 6200, aadhat 1.5 pratishat',
      check: (p) => p.commodity?.value === 'masoor' && p.deductions.aadhat?.rate === 150,
    },
  ];

  for (const tc of parserCases) {
    const parsed = parseDeal(tc.text, { ...parseCtx, fromMic: tc.fromMic });
    const pass = tc.check(parsed);
    items.push({
      category: 'parser',
      name: tc.name,
      pass,
      detail: pass
        ? `matched=[${parsed.matchedCategories.join(', ')}]`
        : `missing=[${parsed.missingRequired.join(',')}]`,
    });
  }

  // 4. Verify-code vector
  const vecSettlement = verifyVector.settlement as unknown as Settlement;
  const canonicalPayload = canonicalJson(settlementVerifyPayload(vecSettlement));
  const computedCode = await computeVerifyCode(vecSettlement);
  const vectorOk =
    canonicalPayload === verifyVector.canonicalPayload &&
    computedCode === verifyVector.expectedVerifyCode;
  items.push({
    category: 'verify',
    name: 'SHA-256 verify vector parity',
    pass: vectorOk,
    detail: `computed=${computedCode}, expected=${verifyVector.expectedVerifyCode}`,
  });

  // 5. DB round-trip (insert, read, void, restore)
  let dbPass = false;
  let dbDetail = '';
  let tempDb: DbAdapter | null = null;
  try {
    tempDb = await createTempDb();
    await runMigrations(tempDb);
    await seedDatabaseIfEmpty(tempDb);
    const created = await confirmSettlement(tempDb, {
      farmerId: 'f_01_ramlal_dep',
      commodity: 'soyabean',
      grams: 4_230_000,
      bhavPaisePerQuintal: 465_000,
      cashAdvancesPaise: [400_000],
      overrides: {},
      rawUtterance: 'self-test round trip',
      expectedPayablePaise: 19_030_500,
    });
    const readBack = await getSettlementById(tempDb, created.id);
    const verifyOk = await verifySlip(tempDb, created.slipNo, created.verifyCode);
    const backup = await exportBackup(tempDb);
    const voided = await voidSettlement(tempDb, created.id, 'Self-test void');
    await restoreBackup(tempDb, backup);
    const afterRestore = await getSettlementById(tempDb, created.id);
    dbPass =
      Boolean(readBack) &&
      verifyOk.valid === true &&
      voided.status === 'void' &&
      afterRestore?.status === 'confirmed';
    dbDetail = `slip=${created.slipNo}, verify=${verifyOk.valid}, void=${voided.status}, restored=${afterRestore?.status}`;
  } catch (err) {
    dbPass = false;
    dbDetail = err instanceof Error ? err.message : String(err);
  } finally {
    if (tempDb) {
      await tempDb.close().catch(() => {});
    }
  }
  items.push({
    category: 'db',
    name: 'SQLite insert -> read -> verify -> void -> restore',
    pass: dbPass,
    detail: dbDetail,
  });

  const passed = items.filter((i) => i.pass).length;
  return {
    passed,
    failed: items.length - passed,
    items,
  };
}
