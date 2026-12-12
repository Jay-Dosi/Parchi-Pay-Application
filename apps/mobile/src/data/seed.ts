import {
  DEFAULT_INDORE_RATE_CARD,
  type Farmer,
  type RateCard,
  type Settings,
} from '@parchi/core';
import { DEFAULT_ANDROID_SETTINGS, getIstDate } from './config';
import type { DbAdapter } from './db';

export const DEFAULT_SETTINGS: Settings = {
  firmNameHi: 'श्री गणेश आढ़त (sample)',
  firmNameEn: 'Sri Ganesh Aadhat (sample)',
  proprietor: 'रामेश्वर पाटीदार (sample)',
  mandiNameHi: 'कृषि उपज मंडी, इंदौर',
  mandiNameEn: 'Krishi Upaj Mandi, Indore',
  licenceNo: 'MP-IND-0421 (sample)',
  uiLang: 'hi',
  slipSize: 'a5',
  upiCapPaise: 10_000_000,
  dailyUpiCapPaise: 20_000_000,
  speechLang: 'hi-IN',
  confirmStep: 'risky',
  profile: 'demo',
  upiSplit: 'greedy',
};

export const SEED_FARMERS: Array<Omit<Farmer, 'createdAt'>> = [
  { id: 'f_01_ramlal_dep', nameHi: 'रामलाल पाटीदार', nameEn: 'Ramlal Patidar', aliases: ['ramlal'], village: 'Depalpur', phone: '9826011001', upiVpa: 'ramlal.patidar@upi' },
  { id: 'f_02_ramlal_san', nameHi: 'रामलाल वर्मा', nameEn: 'Ramlal Verma', aliases: ['ramlal'], village: 'Sanwer', phone: '9826011002', upiVpa: 'ramlal.verma@upi' },
  { id: 'f_03_kailash_mhow', nameHi: 'कैलाश माली', nameEn: 'Kailash Mali', aliases: ['kailash'], village: 'Mhow', phone: '9826011003', upiVpa: 'kailash@upi' },
  { id: 'f_04_mohan_hatod', nameHi: 'मोहन चौधरी', nameEn: 'Mohan Choudhary', aliases: ['mohan'], village: 'Hatod', phone: '9826011004', upiVpa: 'mohan@upi' },
  { id: 'f_05_suresh_gautam', nameHi: 'सुरेश यादव', nameEn: 'Suresh Yadav', aliases: ['suresh'], village: 'Gautampura', phone: '9826011005', upiVpa: 'suresh.yadav@upi' },
  { id: 'f_06_mahesh_betma', nameHi: 'महेश जाट', nameEn: 'Mahesh Jat', aliases: ['mahesh'], village: 'Betma', phone: '9826011006', upiVpa: 'mahesh@upi' },
  { id: 'f_07_ramesh_kampel', nameHi: 'रमेश धाकड़', nameEn: 'Ramesh Dhakad', aliases: ['ramesh'], village: 'Kampel', phone: '9826011007', upiVpa: 'ramesh@upi' },
  { id: 'f_08_dinesh_dep', nameHi: 'दिनेश पटेल', nameEn: 'Dinesh Patel', aliases: ['dinesh'], village: 'Depalpur', phone: '9826011008', upiVpa: 'dinesh@upi' },
  { id: 'f_09_gopal_san', nameHi: 'गोपाल शर्मा', nameEn: 'Gopal Sharma', aliases: ['gopal'], village: 'Sanwer', phone: '9826011009', upiVpa: 'gopal@upi' },
  { id: 'f_10_shankar_mhow', nameHi: 'शंकर ठाकुर', nameEn: 'Shankar Thakur', aliases: ['shankar'], village: 'Mhow', phone: '9826011010', upiVpa: 'shankar@upi' },
  { id: 'f_11_babulal_hatod', nameHi: 'बाबूलाल प्रजापत', nameEn: 'Babulal Prajapat', aliases: ['babulal'], village: 'Hatod', phone: '', upiVpa: '' },
];

export const SEED_FARMER_IDS = new Set(SEED_FARMERS.map((f) => f.id));

export interface SeedOptions {
  seedSampleFarmers?: boolean;
}

export async function seedDatabaseIfEmpty(
  db: DbAdapter,
  opts: SeedOptions = {},
): Promise<void> {
  const { seedSampleFarmers = true } = opts;
  const now = new Date().toISOString();

  const existingSettings = await db.get<{ value: string }>(
    "SELECT value FROM settings WHERE key = 'app'",
  );

  if (!existingSettings) {
    await db.run("INSERT INTO settings (key, value) VALUES ('app', ?)", [
      JSON.stringify(DEFAULT_SETTINGS),
    ]);
  }

  const existingAndroid = await db.get<{ value: string }>(
    "SELECT value FROM settings WHERE key = 'android'",
  );

  if (!existingAndroid) {
    await db.run("INSERT INTO settings (key, value) VALUES ('android', ?)", [
      JSON.stringify(DEFAULT_ANDROID_SETTINGS),
    ]);
  }

  const cardCountRow = await db.get<{ c: number }>('SELECT COUNT(*) as c FROM rate_cards');
  if ((cardCountRow?.c ?? 0) === 0) {
    await db.run(
      'INSERT INTO rate_cards (id, effective_from, json, created_at) VALUES (?, ?, ?, ?)',
      [
        DEFAULT_INDORE_RATE_CARD.id,
        DEFAULT_INDORE_RATE_CARD.effectiveFrom,
        JSON.stringify(DEFAULT_INDORE_RATE_CARD),
        now,
      ],
    );
  }

  const activeCard = await db.get<{ id: string; json: string }>(
    'SELECT id, json FROM rate_cards WHERE effective_from <= ? ORDER BY effective_from DESC, created_at DESC LIMIT 1',
    [getIstDate()],
  );
  if (activeCard && /^rc_indore_sample_v\d+$/.test(activeCard.id)) {
    const storedCard = JSON.parse(activeCard.json) as RateCard;
    const existingHeadKeys = new Set(storedCard.heads.map((head) => head.key));
    const missingHeads = DEFAULT_INDORE_RATE_CARD.heads.filter(
      (head) => !existingHeadKeys.has(head.key),
    );

    if (missingHeads.length > 0) {
      let version = 2;
      let versionId = `rc_indore_sample_v${version}`;
      while (await db.get('SELECT 1 FROM rate_cards WHERE id = ?', [versionId])) {
        version += 1;
        versionId = `rc_indore_sample_v${version}`;
      }

      const effectiveFrom = getIstDate();
      const upgradedCard: RateCard = {
        ...storedCard,
        id: versionId,
        effectiveFrom,
        heads: [...storedCard.heads, ...missingHeads].sort((a, b) => a.order - b.order),
      };
      await db.run(
        'INSERT OR IGNORE INTO rate_cards (id, effective_from, json, created_at) VALUES (?, ?, ?, ?)',
        [versionId, effectiveFrom, JSON.stringify(upgradedCard), now],
      );
    }
  }

  if (seedSampleFarmers) {
    const farmerCountRow = await db.get<{ c: number }>('SELECT COUNT(*) as c FROM farmers');
    if ((farmerCountRow?.c ?? 0) === 0) {
      await db.transaction(async (tx) => {
        for (const f of SEED_FARMERS) {
          await tx.run(
            'INSERT INTO farmers (id, name_hi, name_en, aliases, village, phone, upi_vpa, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
            [
              f.id,
              f.nameHi,
              f.nameEn,
              JSON.stringify(f.aliases),
              f.village,
              f.phone,
              f.upiVpa,
              now,
            ],
          );
        }
      });
    }
  }
}
