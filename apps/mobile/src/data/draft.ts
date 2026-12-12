import type { ParsedDeal, Settlement } from '@parchi/core';
import Storage from 'expo-sqlite/kv-store';
import type { TodaySettlementSummary } from './repo/bootstrap';

const DRAFT_KEY_PREFIX = 'parchi_draft_state_v1';
const ROUTE_KEY = 'parchi_last_route_v1';

let activeDraftScope = 'default';

export function setDraftAccountScope(accountId?: string | null): void {
  activeDraftScope = accountId ? accountId.replace(/[^a-zA-Z0-9_-]/g, '') || 'default' : 'default';
}

function getDraftKey(): string {
  return `${DRAFT_KEY_PREFIX}_${activeDraftScope}`;
}

export interface PersistedDraftState {
  rawText: string;
  defaultRecipientChannel?: 'upi' | 'bank';
  defaultRecipientDestination?: string;
  additionalRecipients?: Array<{
    id: number;
    name: string;
    amountRupees: string;
    channel: 'upi' | 'bank';
    destination: string;
  }>;
}

export function loadDraftState(): PersistedDraftState {
  try {
    const raw = Storage.getItemSync(getDraftKey());
    if (!raw) return { rawText: '' };
    const parsed = JSON.parse(raw) as Partial<PersistedDraftState>;
    return {
      rawText: typeof parsed.rawText === 'string' ? parsed.rawText : '',
      defaultRecipientChannel: parsed.defaultRecipientChannel,
      defaultRecipientDestination: parsed.defaultRecipientDestination,
      additionalRecipients: Array.isArray(parsed.additionalRecipients) ? parsed.additionalRecipients : undefined,
    };
  } catch {
    return { rawText: '' };
  }
}

export function saveDraftState(state: PersistedDraftState): void {
  try {
    Storage.setItemSync(getDraftKey(), JSON.stringify(state));
  } catch {
    // ignore storage errors
  }
}

export function loadDraftText(): string {
  return loadDraftState().rawText;
}

export function saveDraftText(text: string): void {
  const prev = loadDraftState();
  saveDraftState({ ...prev, rawText: text });
}

export function loadLastRoute(): string | null {
  try {
    return Storage.getItemSync(ROUTE_KEY);
  } catch {
    return null;
  }
}

export function saveLastRoute(routeJson: string): void {
  try {
    Storage.setItemSync(ROUTE_KEY, routeJson);
  } catch {
    // ignore
  }
}

export interface SampleBoli {
  labelHi: string;
  labelEn: string;
  text: string;
}

export const SAMPLE_BOLIS: SampleBoli[] = [
  {
    labelHi: 'सोयाबीन (मुख्य उदाहरण — split UPI)',
    labelEn: 'Headline utterance (Golden 1)',
    text: 'Ramlal Depalpur wale ka soyabean 42 quintal 30 kilo, bhav 4,650, hamali 8 rupaye quintal, tulai 2, aadhat ek pratishat, chaar hazaar nagad diya.',
  },
  {
    labelHi: 'देवनागरी (मुख्य उदाहरण)',
    labelEn: 'Devanagari headline',
    text: 'रामलाल देपालपुर वाले का सोयाबीन ४२ क्विंटल ३० किलो, भाव ४,६५०, हमाली ८ रुपये क्विंटल, तुलाई २, आढ़त १ प्रतिशत, चार हजार नकद दिया।',
  },
  {
    labelHi: 'पूरा शब्दों में (Hinglish)',
    labelEn: 'Full Hindi number words',
    text: 'Mohan ka chana saat quintal paanch kilo, bhav paanch hazaar chaar sau, saade teen hazaar nagad diya.',
  },
  {
    labelHi: 'बारदाना सहित (Golden 2)',
    labelEn: 'Wheat with 40 bags bardana',
    text: 'Kailash ka gehu 18 quintal, bhav 2,500, bardana 40 bori 18 rupaye bori.',
  },
  {
    labelHi: 'ज़्यादा नकद / बाकी (Golden 4)',
    labelEn: 'Advance exceeds gross (carry-forward)',
    text: 'Ramlal Sanwer wale ka soyabean 1 quintal, bhav 4,000, paanch hazaar nagad diya.',
  },
  {
    labelHi: 'बिना भाव (फ्लैग दिखाने के लिए)',
    labelEn: 'Missing bhav (never guesses)',
    text: 'Suresh ka makka 15 quintal 20 kilo, 2000 nagad diya.',
  },
];

export interface SanityWarning {
  code: string;
  messageHi: string;
  messageEn: string;
}

/**
 * R3 Sanity warnings (non-blocking, inline).
 */
export function computeSanityWarnings(opts: {
  settlement: Settlement | null;
  parsed: ParsedDeal | null;
  farmerId?: string;
  commodity?: string;
  grams?: number;
  bhavPaise?: number;
  bhavAverages: Record<string, { avgPaise: number; count: number }>;
  todaySettlements: TodaySettlementSummary[];
}): SanityWarning[] {
  const warnings: SanityWarning[] = [];
  const { settlement, parsed, farmerId, commodity, grams, bhavPaise, bhavAverages, todaySettlements } = opts;

  if (grams && grams > 100_000_000) {
    warnings.push({
      code: 'high_weight',
      messageHi: 'तौल 1,000 क्विंटल से अधिक है — जाँच करें।',
      messageEn: 'Weight exceeds 1,000 quintals — please verify.',
    });
  }

  if (commodity && bhavPaise && bhavAverages[commodity]) {
    const avg = bhavAverages[commodity]!;
    if (avg.count >= 3 && avg.avgPaise > 0) {
      const diffRatio = Math.abs(bhavPaise - avg.avgPaise) / avg.avgPaise;
      if (diffRatio > 0.3) {
        warnings.push({
          code: 'bhav_outlier',
          messageHi: 'भाव पिछले 7 दिन के औसत से 30% से ज़्यादा अलग है।',
          messageEn: 'Bhav differs by more than 30% from the 7-day average.',
        });
      }
    }
  }

  if (settlement) {
    if (settlement.lines.gross > 0) {
      for (const d of settlement.lines.deductions) {
        if (d.amount * 10 > settlement.lines.gross) {
          warnings.push({
            code: `high_ded_${d.key}`,
            messageHi: `${d.labelHi} कुल रकम के 10% से अधिक है।`,
            messageEn: `${d.labelEn} exceeds 10% of gross.`,
          });
        }
      }
    }

    if (settlement.lines.carryForward > 0) {
      warnings.push({
        code: 'negative_balance',
        messageHi: 'नकद अग्रिम शुद्ध देय से ज़्यादा है — किसान पर बाकी रहेगा।',
        messageEn: 'Cash advance exceeds net — balance carried forward on farmer.',
      });
    }
  }

  if (farmerId && grams) {
    const twoMinAgo = Date.now() - 120_000;
    const dup = todaySettlements.find(
      (s) =>
        s.status === 'confirmed' &&
        s.farmerId === farmerId &&
        s.grams === grams &&
        new Date(s.createdAt).getTime() >= twoMinAgo,
    );
    if (dup) {
      warnings.push({
        code: 'possible_duplicate',
        messageHi: `2 मिनट पहले इसी किसान और तौल की पर्ची (${dup.slipNo}) बन चुकी है।`,
        messageEn: `Possible duplicate: same farmer and weight (${dup.slipNo}) within 2 minutes.`,
      });
    }
  }

  if (parsed && (parsed.fuzzyTokens.length > 0 || parsed.confusableWarnings.length > 0)) {
    const list = [...new Set([...parsed.fuzzyTokens, ...parsed.confusableWarnings])].join(', ');
    warnings.push({
      code: 'fuzzy_words',
      messageHi: `अनुमानित / मिलते-जुलते शब्द जाँचें: ${list}`,
      messageEn: `Check fuzzy/confusable words: ${list}`,
    });
  }

  return warnings;
}
