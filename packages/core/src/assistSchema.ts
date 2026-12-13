import { DEFAULT_COMMODITIES, DEFAULT_INDORE_RATE_CARD } from './ratecard.js';
import type { CommodityDef, DeductionBasis, Farmer, RateCard } from './types.js';
import { DAR_HEAD_DICTIONARY } from './voice/darDictionary.js';
import { matchFarmer } from './voice/farmerMatch.js';

export const VALID_ASSIST_BASES: ReadonlySet<DeductionBasis> = new Set<DeductionBasis>([
  'per_quintal',
  'percent_of_gross',
  'per_bag',
  'flat',
  'per_bag_weight',
  'percent_of_weight',
  'flat_weight',
]);

export interface AssistDeductionItem {
  key: string;
  action: 'set' | 'remove';
  basis?: DeductionBasis;
  rate?: number;
  bags?: number;
}

export interface AssistUnresolvedCharge {
  label: string;
  amountRupees?: number;
}

export interface AssistSuggestion {
  farmerId?: string;
  farmerName?: string;
  village?: string;
  commodity?: string;
  quintals?: number;
  kilos?: number;
  bags?: number;
  bhavRupees?: number;
  cashAdvanceRupees?: number;
  removeCash?: boolean;
  upiHint?: boolean;
  deductions?: AssistDeductionItem[];
  previousBalanceRupees?: number;
  unresolvedCharges?: AssistUnresolvedCharge[];
}

export interface AssistCurrentValues {
  bhavRupees?: number;
  quintals?: number;
  kilos?: number;
  bags?: number;
  cashAdvanceRupees?: number;
  commodity?: string;
  farmerName?: string;
}

export interface AssistParseContext {
  farmers?: Farmer[];
  commodities?: CommodityDef[];
  rateCard?: RateCard;
  currentValues?: AssistCurrentValues;
}

const DAR_HINT_MAP = new Map<string, string>(
  DAR_HEAD_DICTIONARY.map((entry) => [
    entry.key,
    [...entry.latinAliases.slice(0, 3), ...entry.devaAliases.slice(0, 2)].join(', '),
  ]),
);

export function redactPiiForAi(rawText: string): string {
  return rawText
    .replace(/\b\d{10}\b/g, '[PHONE]')
    .replace(/[a-zA-Z0-9._-]+@[a-zA-Z0-9.-]+/g, '[VPA]');
}

function buildCompactFarmerDirectory(farmers: Farmer[] = []): string {
  if (farmers.length === 0) return 'None registered.';
  return farmers
    .slice(0, 250)
    .map((f) => `${f.id}|${f.nameEn}|${f.nameHi}|${f.village}`)
    .join('\n');
}

function buildCurrentValuesSection(cv: AssistCurrentValues): string {
  const lines: string[] = ['CURRENT PARCHI VALUES (already filled — use for relative instructions):'];
  if (cv.farmerName !== undefined) lines.push(`  farmerName: ${cv.farmerName}`);
  if (cv.commodity !== undefined) lines.push(`  commodity: ${cv.commodity}`);
  if (cv.bhavRupees !== undefined) lines.push(`  bhavRupees: ${cv.bhavRupees}`);
  if (cv.quintals !== undefined) lines.push(`  quintals: ${cv.quintals}`);
  if (cv.kilos !== undefined) lines.push(`  kilos: ${cv.kilos}`);
  if (cv.bags !== undefined) lines.push(`  bags: ${cv.bags}`);
  if (cv.cashAdvanceRupees !== undefined) lines.push(`  cashAdvanceRupees: ${cv.cashAdvanceRupees}`);
  return lines.join('\n');
}

export function buildSchemaSystemPrompt(context: AssistParseContext = {}): string {
  const commodities = context.commodities?.length ? context.commodities : DEFAULT_COMMODITIES;
  const rateCard = context.rateCard ?? DEFAULT_INDORE_RATE_CARD;

  const commodityLines = commodities
    .map((c) => `- ${c.key}: ${c.labelEn} / ${c.labelHi}`)
    .join('\n');

  const darHeadLines = [...rateCard.heads]
    .sort((a, b) => a.order - b.order)
    .map((h) => {
      const hint = DAR_HINT_MAP.get(h.key);
      return `- ${h.key} (${h.labelEn} / ${h.labelHi}, defaultBasis=${h.basis}, active=${h.enabled}${hint ? `, words: ${hint}` : ''})`;
    })
    .join('\n');

  const farmerLines = buildCompactFarmerDirectory(context.farmers);

  const currentValuesSection = context.currentValues
    ? `\n${buildCurrentValuesSection(context.currentValues)}\n`
    : '';

  return `You extract structured Indian agricultural mandi grain settlement schemas from a Hindi/Hinglish STT transcript.
Return ONLY valid raw JSON matching this TypeScript contract (no markdown fences, no commentary, no monetary totals):
{
  "farmerId"?: string,
  "farmerName"?: string,
  "village"?: string,
  "commodity"?: string,
  "quintals"?: number,
  "kilos"?: number,
  "bags"?: integer,
  "bhavRupees"?: number,
  "cashAdvanceRupees"?: number,
  "removeCash"?: boolean,
  "upiHint"?: boolean,
  "deductions"?: Array<{
    "key": string,
    "action": "set" | "remove",
    "basis"?: "per_quintal" | "percent_of_gross" | "per_bag" | "flat" | "per_bag_weight" | "percent_of_weight" | "flat_weight",
    "rate"?: number,
    "bags"?: integer
  }>,
  "previousBalanceRupees"?: number,
  "unresolvedCharges"?: Array<{ "label": string, "amountRupees"?: number }>
}

ACTIVE COMMODITIES (mal / commodity key):
${commodityLines}

ACTIVE RATE CARD / DAR HEADS (key + metadata):
${darHeadLines}

REGISTERED FARMERS (id|nameEn|nameHi|village):
${farmerLines}
${currentValuesSection}
STRICT RULES:
1. Main schemas:
   - Kisaan: Extract farmerName from both direct mentions ("Ram ka", "Ram bhai") AND possessive/source phrases ("Ram ke yahan se aaya", "X के यहां से आया", "X ke maal"). Only set "farmerId" from the list above when BOTH name matches cleanly and (if duplicate names exist in different villages) the village in the transcript matches. If multiple farmers share the name and no village is given, OMIT "farmerId" and set "farmerName" only. NEVER force-match similar but distinct personal names (e.g. Rajesh != Ramesh, Rohan != Mohan).
   - Mal: Set "commodity" to an exact key from ACTIVE COMMODITIES. If the spoken commodity is NOT in the list, return its spoken name verbatim — do NOT substitute a different commodity key (e.g. if "आलू" is spoken but not in the list, return "आलू", not "gehu" or any other key).
   - Quantity: Extract "quintals", "kilos", and integer "bags" (bori/katta) accurately. Do not convert bags to quintals unless stated. Hindi indicators: "क्विंटल" = quintals, "किलो/किलोग्राम" = kilos, "बोरी/बोरा/कट्टा" = bags.
   - Bhav: Extract "bhavRupees" as rupees per quintal. Hindi indicators: "भाव", "प्रति क्विंटल भाव", "X रुपये भाव", "X/क्विंटल", "X का भाव".
   - Cash: "nagad diya / cash / peshgi diya" -> "cashAdvanceRupees" (in ₹); "bina nagad / nagad hata do" -> "removeCash": true.
2. Rate Card / Dar schemas:
   - Inspect EVERY spoken deduction/charge/cess/weight-cut and match to an exact key from ACTIVE RATE CARD / DAR HEADS above.
   - For "bina <head> ke" / "<head> nahi" / "<head> hata do": emit { "key": "<headKey>", "action": "remove" }.
   - For "<head> <rate>": emit { "key": "<headKey>", "action": "set", "basis": "<basis>", "rate": <num> }.
     Rate units MUST match basis:
     * per_quintal / per_bag / flat -> rate in RUPEES (e.g. ₹8/q -> 8, ₹100 flat -> 100)
     * percent_of_gross / percent_of_weight -> rate in PERCENT points (e.g. 1.5% -> 1.5)
     * per_bag_weight / flat_weight -> rate in GRAMS (e.g. 600g -> 600, 1 kilo -> 1000)
   - "bhada" / "kiraya" / freight goes in "unresolvedCharges" with label "bhada".
   - If the transcript says "pichhla <amount> baaki", set "previousBalanceRupees".
3. Relative / incremental correction instructions — resolve using CURRENT PARCHI VALUES above:
   - Increase instructions: "bhada do" / "badha do" / "upar karo" / "zyada karo" / "plus X" / "X aur badha do"
     -> Add X to the current value and emit the new absolute value.
     e.g. currentBhav=4500, transcript says "bhav mein 200 badha do" -> emit "bhavRupees": 4700
   - Decrease instructions: "ghata do" / "kam karo" / "neeche karo" / "minus X" / "X kam karo" / "X ghata do"
     -> Subtract X from the current value and emit the new absolute value.
     e.g. currentBhav=4500, transcript says "bhav 100 ghata do" -> emit "bhavRupees": 4400
   - Apply same logic for quintals, kilos, bags, cashAdvanceRupees.
   - If no current value exists for the field being adjusted, treat as an absolute set.
   - Never emit a negative value; floor at 0.
4. Never guess or fabricate missing fields. Omit any schema not present in the transcript.

FEW-SHOT EXAMPLES (Hindi/Devanagari — always extract these patterns):
Transcript: "सोयाबीन 50 क्विंटल ₹4650 प्रति क्विंटल भाव"
Output: {"commodity":"soyabean","quintals":50,"bhavRupees":4650}

Transcript: "राम का गेहूं बीस क्विंटल 2200 भाव"
Output: {"farmerName":"राम","commodity":"gehu","quintals":20,"bhavRupees":2200}

Transcript: "राम के यहां से आया गेहूं 10 क्विंटल 2200 भाव"
Output: {"farmerName":"राम","commodity":"gehu","quintals":10,"bhavRupees":2200}

Transcript: "प्याज 15 क्विंटल 1800 रुपये भाव"
Output: {"commodity":"pyaz","quintals":15,"bhavRupees":1800}

Transcript: "आलू 50 क्विंटल ₹700 प्रति क्विंटल भाव"
Output: {"commodity":"aalu","quintals":50,"bhavRupees":700}

Transcript: "आलू 4600 प्रति क्विंटल के भाव से रामलाल के यहां से 42 क्विंटल लाया"
Output: {"farmerName":"रामलाल","commodity":"aalu","quintals":42,"bhavRupees":4600}`;
}

function resolveCommodityKey(raw: string | undefined, commodities: CommodityDef[]): string | undefined {
  if (!raw) return undefined;
  const cleaned = raw.trim().toLowerCase();
  for (const c of commodities) {
    if (
      c.key.toLowerCase() === cleaned ||
      c.labelEn.toLowerCase() === cleaned ||
      c.labelHi.normalize('NFC') === raw.trim().normalize('NFC')
    ) {
      return c.key;
    }
  }
  return undefined;
}

function resolveRateCardHeadKey(rawKey: string, rateCard: RateCard): string | undefined {
  const cleaned = rawKey.trim().toLowerCase();
  const exact = rateCard.heads.find((h) => h.key.toLowerCase() === cleaned);
  if (exact) return exact.key;
  const byLabel = rateCard.heads.find(
    (h) =>
      h.labelEn.toLowerCase() === cleaned ||
      h.labelHi.normalize('NFC').toLowerCase() === rawKey.trim().normalize('NFC').toLowerCase(),
  );
  return byLabel?.key;
}

function asNonNegativeNum(v: unknown): number | undefined {
  return typeof v === 'number' && Number.isFinite(v) && v >= 0 ? v : undefined;
}

function asNonEmptyStr(v: unknown): string | undefined {
  return typeof v === 'string' && v.length > 0 ? v : undefined;
}

export function validateAssistSuggestionShape(raw: unknown): AssistSuggestion | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const obj = raw as Record<string, unknown>;
  const out: AssistSuggestion = {};

  if (obj.farmerId !== undefined) {
    const s = asNonEmptyStr(obj.farmerId);
    if (s === undefined && typeof obj.farmerId !== 'string') return null;
    if (s) out.farmerId = s;
  }
  if (obj.farmerName !== undefined) {
    if (typeof obj.farmerName !== 'string') return null;
    if (obj.farmerName) out.farmerName = obj.farmerName;
  }
  if (obj.village !== undefined) {
    if (typeof obj.village !== 'string') return null;
    if (obj.village) out.village = obj.village;
  }
  if (obj.commodity !== undefined) {
    if (typeof obj.commodity !== 'string') return null;
    if (obj.commodity) out.commodity = obj.commodity;
  }
  if (obj.quintals !== undefined) {
    const n = asNonNegativeNum(obj.quintals);
    if (n === undefined) return null;
    out.quintals = n;
  }
  if (obj.kilos !== undefined) {
    const n = asNonNegativeNum(obj.kilos);
    if (n === undefined) return null;
    out.kilos = n;
  }
  if (obj.bags !== undefined) {
    const n = asNonNegativeNum(obj.bags);
    if (n === undefined || !Number.isInteger(n)) return null;
    out.bags = n;
  }
  if (obj.bhavRupees !== undefined) {
    if (typeof obj.bhavRupees !== 'number' || !Number.isFinite(obj.bhavRupees) || obj.bhavRupees <= 0) {
      return null;
    }
    out.bhavRupees = obj.bhavRupees;
  }
  if (obj.cashAdvanceRupees !== undefined) {
    const n = asNonNegativeNum(obj.cashAdvanceRupees);
    if (n === undefined) return null;
    out.cashAdvanceRupees = n;
  }
  if (obj.removeCash !== undefined) {
    if (typeof obj.removeCash !== 'boolean') return null;
    out.removeCash = obj.removeCash;
  }
  if (obj.upiHint !== undefined) {
    if (typeof obj.upiHint !== 'boolean') return null;
    out.upiHint = obj.upiHint;
  }
  if (obj.previousBalanceRupees !== undefined) {
    const n = asNonNegativeNum(obj.previousBalanceRupees);
    if (n === undefined) return null;
    out.previousBalanceRupees = n;
  }
  if (obj.deductions !== undefined) {
    if (!Array.isArray(obj.deductions)) return null;
    const deds: AssistDeductionItem[] = [];
    for (const item of obj.deductions) {
      if (!item || typeof item !== 'object' || Array.isArray(item)) return null;
      const d = item as Record<string, unknown>;
      const key = asNonEmptyStr(d.key);
      if (!key) return null;
      const action = d.action === undefined ? 'set' : d.action;
      if (action !== 'set' && action !== 'remove') return null;
      const nextItem: AssistDeductionItem = { key, action };
      if (d.basis !== undefined) {
        if (typeof d.basis !== 'string' || !VALID_ASSIST_BASES.has(d.basis as DeductionBasis)) {
          return null;
        }
        nextItem.basis = d.basis as DeductionBasis;
      }
      if (d.rate !== undefined) {
        const rate = asNonNegativeNum(d.rate);
        if (rate === undefined) return null;
        nextItem.rate = rate;
      }
      if (d.bags !== undefined) {
        const bags = asNonNegativeNum(d.bags);
        if (bags === undefined || !Number.isInteger(bags)) return null;
        nextItem.bags = bags;
      }
      deds.push(nextItem);
    }
    out.deductions = deds;
  }
  if (obj.unresolvedCharges !== undefined) {
    if (!Array.isArray(obj.unresolvedCharges)) return null;
    const charges: AssistUnresolvedCharge[] = [];
    for (const item of obj.unresolvedCharges) {
      if (!item || typeof item !== 'object' || Array.isArray(item)) return null;
      const c = item as Record<string, unknown>;
      const label = asNonEmptyStr(c.label);
      if (!label) return null;
      const nextCharge: AssistUnresolvedCharge = { label };
      if (c.amountRupees !== undefined) {
        const amt = asNonNegativeNum(c.amountRupees);
        if (amt === undefined) return null;
        nextCharge.amountRupees = amt;
      }
      charges.push(nextCharge);
    }
    out.unresolvedCharges = charges;
  }

  return out;
}

/**
 * Deterministic post-LLM guardrails:
 * - Enforces real commodity & Rate Card head keys
 * - Cross-verifies any LLM farmerId via local `matchFarmer` so confusable names
 *   (e.g. Rajesh -> Ramesh) or ambiguous multi-village names can never silently lock
 */
export function sanitizeAssistSuggestion(
  raw: AssistSuggestion,
  context: AssistParseContext = {},
): AssistSuggestion {
  const commodities = context.commodities?.length ? context.commodities : DEFAULT_COMMODITIES;
  const rateCard = context.rateCard ?? DEFAULT_INDORE_RATE_CARD;
  const farmers = context.farmers ?? [];

  const sanitized: AssistSuggestion = { ...raw };

  if (raw.commodity !== undefined) {
    sanitized.commodity = resolveCommodityKey(raw.commodity, commodities);
    if (!sanitized.commodity) delete sanitized.commodity;
  }

  if (raw.farmerId !== undefined) {
    const candidateFarmer = farmers.find((f) => f.id === raw.farmerId);
    if (!candidateFarmer) {
      delete sanitized.farmerId;
    } else if (raw.farmerName?.trim()) {
      const localCheck = matchFarmer(raw.farmerName, farmers, raw.village);
      if (localCheck.candidates.length > 1 && !localCheck.matchedFarmerId) {
        delete sanitized.farmerId;
      } else if (localCheck.matchedFarmerId && localCheck.matchedFarmerId !== candidateFarmer.id) {
        sanitized.farmerId = localCheck.matchedFarmerId;
      } else if (
        !localCheck.matchedFarmerId &&
        !localCheck.candidates.some((c) => c.farmer.id === candidateFarmer.id)
      ) {
        delete sanitized.farmerId;
      }
    }
  }

  if (raw.deductions && raw.deductions.length > 0) {
    const dedMap = new Map<string, AssistDeductionItem>();
    for (const item of raw.deductions) {
      const resolvedKey = resolveRateCardHeadKey(item.key, rateCard);
      if (!resolvedKey) continue;
      dedMap.set(resolvedKey, {
        ...item,
        key: resolvedKey,
      });
    }
    const dedList = [...dedMap.values()];
    if (dedList.length > 0) {
      sanitized.deductions = dedList;
    } else {
      delete sanitized.deductions;
    }
  }

  return sanitized;
}

export function parseAndSanitizeAssistJson(
  rawResponseText: string | undefined,
  context: AssistParseContext = {},
): AssistSuggestion | null {
  if (!rawResponseText) return null;
  const trimmed = rawResponseText.trim();
  if (!trimmed) return null;
  const jsonStr = trimmed
    .replace(/^```json\s*/i, '')
    .replace(/^```\s*/i, '')
    .replace(/```$/i, '')
    .trim();
  let decoded: unknown;
  try {
    decoded = JSON.parse(jsonStr);
  } catch {
    return null;
  }
  const validated = validateAssistSuggestionShape(decoded);
  if (!validated) return null;
  return sanitizeAssistSuggestion(validated, context);
}
