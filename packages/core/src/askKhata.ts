import { formatINR } from './money.js';
import type { Farmer } from './types.js';
import { matchFarmer } from './voice/farmerMatch.js';
import { normaliseText } from './voice/normalise.js';

export type KhataQueryIntent =
  | 'TODAY_COUNT'
  | 'FARMER_COUNT'
  | 'FARMER_BALANCE'
  | 'PENDING_PAYMENTS'
  | 'TODAY_CASH_GIVEN'
  | 'WEEKLY_SUMMARY'
  | 'TODAY_VS_YESTERDAY_PAYOUT'
  | 'AMBIGUOUS';

export interface ParsedKhataQuery {
  intent: KhataQueryIntent;
  matchedFarmer?: Farmer;
  ambiguousFarmers?: Farmer[];
  clarificationHi?: string;
  clarificationEn?: string;
}

/**
 * Deterministic natural-language classifier for "Ask Your Khata" queries (Section 15).
 */
export function parseKhataQuery(rawQuery: string, farmers: Farmer[]): ParsedKhataQuery {
  const q = normaliseText(rawQuery);
  if (!q) {
    return {
      intent: 'AMBIGUOUS',
      clarificationHi: 'कृपया अपना सवाल पूछें (जैसे: "आज कितनी पर्ची बनी?")।',
      clarificationEn: 'Please ask a question (e.g. "How many slips today?").',
    };
  }

  // 0. Farmer count
  if (/(kitne kisan|kitne kisaan|total kisan|kisan kitne|kaun kaun kisan|how many farmer|कितने किसान|कुल किसान|कौन कौन किसान|खाते में किसान)/.test(q)) {
    return { intent: 'FARMER_COUNT' };
  }

  // 1. Today vs yesterday comparison
  if (/(kal ke mukable|kal se|yesterday|कल के मुकाबले|कल से)/.test(q)) {
    return { intent: 'TODAY_VS_YESTERDAY_PAYOUT' };
  }

  // 2. Weekly summary
  if (/(is hafte|hafta|week|7 din|इस हफ्ते|सप्ताह)/.test(q)) {
    return { intent: 'WEEKLY_SUMMARY' };
  }

  // 3. Pending payments list
  if (/(kiski payment|pending|baki kiska|unpaid|किसकी पेमेंट|बकाया किसका|पेंडिंग)/.test(q)) {
    return { intent: 'PENDING_PAYMENTS' };
  }

  // 4. Today cash given
  if (/(cash diya|nagad diya|kitna cash|kitna nagad|नकद दिया|कैश दिया)/.test(q)) {
    return { intent: 'TODAY_CASH_GIVEN' };
  }

  // 5. Today slip count
  if (/(kitni parchi|kitni slip|parchi bani|how many slip|कितनी पर्ची|पर्ची बनी)/.test(q)) {
    return { intent: 'TODAY_COUNT' };
  }

  // 6. Specific farmer balance ("Ramlal ka kitna baaki hai?")
  if (/(baaki|baki|khata|balance|hisab|बाकी|खाता|बैलेंस|हिसाब)/.test(q) || farmers.length > 0) {
    const STOP_WORDS = new Set([
      'ka', 'ki', 'ke', 'kitna', 'baaki', 'baki', 'hai', 'khata', 'balance', 'hisab',
      'का', 'की', 'के', 'कितना', 'बाकी', 'है', 'खाता', 'बैलेंस', 'हिसाब',
    ]);
    const cleaned = q
      .replace(/[?!.,।]/g, ' ')
      .split(/\s+/)
      .filter((w) => w && !STOP_WORDS.has(w))
      .join(' ')
      .trim();
    if (cleaned) {
      const m = matchFarmer(cleaned, farmers);
      if (m.matchedFarmerId) {
        return {
          intent: 'FARMER_BALANCE',
          matchedFarmer: farmers.find((f) => f.id === m.matchedFarmerId),
        };
      }
      if (m.candidates.length > 1) {
        return {
          intent: 'AMBIGUOUS',
          ambiguousFarmers: m.candidates.map((c) => c.farmer),
          clarificationHi: `"${cleaned}" नाम के ${m.candidates.length} किसान मिले — गाँव के साथ पूछें।`,
          clarificationEn: `Multiple farmers match "${cleaned}" — please specify village.`,
        };
      }
    }
  }

  return {
    intent: 'AMBIGUOUS',
    clarificationHi: 'सवाल स्पष्ट नहीं हुआ — किसान का नाम या तारीख पूछें।',
    clarificationEn: 'Could not match question — try asking about today slips, pending payments, cash given, or a farmer name.',
  };
}

export function formatKhataTodayCount(count: number, totalPayablePaise: number): { hi: string; en: string } {
  return {
    hi: `आज कुल ${count} पक्की पर्ची बनीं, कुल देय ${formatINR(totalPayablePaise)} है।`,
    en: `${count} confirmed slips created today, total payable ${formatINR(totalPayablePaise)}.`,
  };
}

export function formatKhataFarmerBalance(farmer: Farmer, balancePaise: number): { hi: string; en: string } {
  if (balancePaise > 0) {
    return {
      hi: `${farmer.nameHi} (${farmer.village}) को कुल ${formatINR(balancePaise)} देना बाकी है।`,
      en: `${farmer.nameEn} (${farmer.village}) has ${formatINR(balancePaise)} payable pending.`,
    };
  }
  if (balancePaise < 0) {
    return {
      hi: `${farmer.nameHi} (${farmer.village}) से ${formatINR(-balancePaise)} अग्रिम वापस लेना बाकी है।`,
      en: `${farmer.nameEn} (${farmer.village}) carries an advance balance of ${formatINR(-balancePaise)}.`,
    };
  }
  return {
    hi: `${farmer.nameHi} (${farmer.village}) का खाता बराबर है (₹0 बाकी)।`,
    en: `${farmer.nameEn} (${farmer.village}) balance is settled (₹0).`,
  };
}
