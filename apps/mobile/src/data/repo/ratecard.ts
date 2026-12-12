import { ulid } from 'ulid';
import { z } from 'zod';
import { applyProfileToRateCard, type RateCard } from '@parchi/core';
import { getIstDate } from '../config';
import type { DbAdapter } from '../db';
import { ApiError } from '../services/errors';
import { getActiveRateCard, getSettings } from '../services/store';

const DeductionHeadSchema = z.object({
  key: z.string().min(1),
  labelHi: z.string().min(1),
  labelEn: z.string().min(1),
  enabled: z.boolean(),
  basis: z.enum([
    'per_quintal',
    'percent_of_gross',
    'per_bag',
    'flat',
    'per_bag_weight',
    'percent_of_weight',
    'flat_weight',
  ]),
  rate: z.number().int().nonnegative(),
  bearer: z.enum(['farmer', 'buyer']),
  bearerLocked: z.boolean().optional(),
  order: z.number().int(),
});

const RateCardSchema = z.object({
  mandiName: z.string().min(1),
  effectiveFrom: z.string().min(1),
  rounding: z.enum(['none', 'nearest_rupee']),
  heads: z.array(DeductionHeadSchema).min(1),
  commodityOverrides: z
    .record(
      z.record(
        z.object({
          enabled: z.boolean().optional(),
          basis: z
            .enum([
              'per_quintal',
              'percent_of_gross',
              'per_bag',
              'flat',
              'per_bag_weight',
              'percent_of_weight',
              'flat_weight',
            ])
            .optional(),
          rate: z.number().int().nonnegative().optional(),
          bearer: z.enum(['farmer', 'buyer']).optional(),
        }),
      ),
    )
    .optional(),
});

export async function getActiveProfileRateCard(db: DbAdapter): Promise<RateCard> {
  const today = getIstDate();
  const settings = await getSettings(db);
  return applyProfileToRateCard(await getActiveRateCard(db, today), settings.profile);
}

export async function getRateCardVersions(db: DbAdapter): Promise<{
  versions: Array<{ id: string; effectiveFrom: string; createdAt: string; rateCard: RateCard }>;
}> {
  const rows = await db.all<{ id: string; effective_from: string; json: string; created_at: string }>(
    'SELECT id, effective_from, json, created_at FROM rate_cards ORDER BY effective_from DESC, created_at DESC',
  );
  return {
    versions: rows.map((r) => ({
      id: r.id,
      effectiveFrom: r.effective_from,
      createdAt: r.created_at,
      rateCard: JSON.parse(r.json) as RateCard,
    })),
  };
}

export async function saveRateCard(
  db: DbAdapter,
  cardInput: Omit<RateCard, 'id'>,
): Promise<RateCard> {
  const parsed = RateCardSchema.safeParse(cardInput);
  if (!parsed.success) {
    throw new ApiError(400, 'validation_error', 'Invalid rate card payload', parsed.error.flatten());
  }
  const id = `rc_${ulid()}`;
  const createdAt = new Date().toISOString();
  const settings = await getSettings(db);
  const card: RateCard = applyProfileToRateCard(
    {
      id,
      ...parsed.data,
    },
    settings.profile,
  );

  await db.run(
    'INSERT INTO rate_cards (id, effective_from, json, created_at) VALUES (?, ?, ?, ?)',
    [id, card.effectiveFrom, JSON.stringify(card), createdAt],
  );

  return card;
}
