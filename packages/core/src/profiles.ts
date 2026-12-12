import type { ChargeBearer, ProfileId, ProfileRule, RateCard } from './types.js';

export const PROFILES: Record<ProfileId, ProfileRule> = {
  demo: {
    id: 'demo',
    labelHi: 'डेमो (उदाहरण दर-पत्र)',
    labelEn: 'Demo (illustrative)',
    lockedHeads: {},
    slipFooterNote: 'Illustrative rate card',
  },
  mp: {
    id: 'mp',
    labelHi: 'मध्य प्रदेश (मंडी अधिनियम धारा 37(4))',
    labelEn: 'Madhya Pradesh (strict)',
    lockedHeads: {
      aadhat: {
        bearer: 'buyer',
        reasonHi: 'इस राज्य में आढ़त किसान से नहीं काटा जाता; व्यापारी से लिया जाता है।',
        reasonEn: 'Is rajya me aadhat kisan se nahi kata jata; vyapari se liya jata hai.',
      },
    },
  },
};

export function getProfileRule(profile: ProfileId): ProfileRule {
  return PROFILES[profile];
}

export function getLockedBearer(
  profile: ProfileId,
  headKey: string,
): { bearer: ChargeBearer; reasonHi: string; reasonEn: string } | undefined {
  return PROFILES[profile].lockedHeads[headKey];
}

export function applyProfileToRateCard(card: RateCard, profile: ProfileId): RateCard {
  const rule = PROFILES[profile];
  return {
    ...card,
    heads: card.heads.map((h) => {
      const lock = rule.lockedHeads[h.key];
      if (lock) {
        return {
          ...h,
          bearer: lock.bearer,
          bearerLocked: true,
        };
      }
      return {
        ...h,
        bearerLocked: false,
      };
    }),
  };
}
