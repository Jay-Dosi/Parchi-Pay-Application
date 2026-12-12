import type {
  Confidence,
  DeductionOverrideInput,
  ParseContext,
  ParsedDeal,
  RateCard,
  Settlement,
  ValueSource,
} from '../types.js';
import { computeSettlement } from '../settlement.js';
import { applyCorrection, draftToSettlementInputs, isCorrectionUtterance, type DraftDealState } from './corrections.js';
import { matchDarHeadAt } from './darDictionary.js';
import { matchFarmer } from './farmerMatch.js';
import { normaliseText, tokeniseWithSpans } from './normalise.js';
import { parseNumberPhraseAt } from './numbers.js';
import { parseDeal } from './parseDeal.js';

export type ConversationIntent =
  | 'NEW_TRANSACTION'
  | 'CORRECT_FARMER'
  | 'CORRECT_WEIGHT'
  | 'CORRECT_RATE'
  | 'CORRECT_ADVANCE'
  | 'REMOVE_DEDUCTION'
  | 'SET_DEDUCTION'
  | 'ANSWER_CLARIFICATION'
  | 'ASK_TRANSACTION_QUESTION'
  | 'CONFIRM_TRANSACTION'
  | 'CANCEL_TRANSACTION';

export type ConversationStatus =
  | 'idle'
  | 'drafting'
  | 'awaiting_clarification'
  | 'awaiting_confirmation'
  | 'confirmed'
  | 'cancelled';

export interface PendingClarification {
  field: 'farmer' | 'commodity' | 'weight' | 'bhav' | 'bags' | 'bhada' | 'previous_balance' | 'unresolved_amount';
  questionHi: string;
  questionEn: string;
  options?: Array<{ label: string; value: string }>;
}

export interface ConversationTurn {
  turnId: string;
  at: string;
  rawText: string;
  intent: ConversationIntent;
  source: ValueSource;
  draftVersionBefore: number;
  draftVersionAfter: number;
  changes: string[];
  assistantReplyHi: string;
  assistantReplyEn: string;
}

export interface ConversationAuditEntry {
  at: string;
  draftVersion: number;
  action: string;
  detail: string;
}

export interface TransactionConversationState {
  conversationId: string;
  draftVersion: number;
  status: ConversationStatus;
  draft: DraftDealState;
  farmerName?: string;
  commodity?: string;
  lastParsed?: ParsedDeal;
  pendingClarification?: PendingClarification;
  readBackVersion?: number;
  approvedVersion?: number;
  readBackActive?: boolean;
  turns: ConversationTurn[];
  auditLog: ConversationAuditEntry[];
}

export interface ConversationTurnResult {
  state: TransactionConversationState;
  intent: ConversationIntent;
  draftChanged: boolean;
  readBackInvalidated: boolean;
  shouldCancelActiveReadBack: boolean;
  readyToCommit: boolean;
  needsReadBack: boolean;
  settlementPreview: Settlement | null;
  replyHi: string;
  replyEn: string;
}

const CONFIRM_PHRASES = [
  'bilkul sahi',
  'haan sahi hai',
  'ha sahi hai',
  'sahi hai',
  'pakka karo',
  'theek hai',
  'thik hai',
  'ok confirm',
  'confirm karo',
  'bilkul theek',
  'बिलकुल सही',
  'हाँ सही है',
  'सही है',
  'पक्का करो',
  'ठीक है',
  'कन्फर्म करो',
];

const AMBIGUOUS_OR_NEGATIVE_PHRASES = [
  'nahi',
  'galat',
  'ruko',
  'shayed',
  'shayad',
  'mat karo',
  'नहीं',
  'गलत',
  'रुको',
  'शायद',
  'मत करो',
];

const CANCEL_PHRASES = [
  'radd karo',
  'cancel karo',
  'cancel transaction',
  'chhodo',
  'naya sauda',
  'रद्द करो',
  'कैंसल करो',
  'नया सौदा',
];

const QUESTION_RE =
  /(kitna hua|kul kitna|kitne paise|kya bhav|kya rate|how much|total|payable|dene hain|कितना हुआ|कुल कितना|क्या भाव|कितने पैसे|देने हैं)/i;

export function createEmptyDraft(): DraftDealState {
  return {
    cashAdvancesPaise: [],
    overrides: {},
    cashAtSettlementPaise: 0,
  };
}

export function createConversationState(conversationId = 'conv_1'): TransactionConversationState {
  return {
    conversationId,
    draftVersion: 0,
    status: 'idle',
    draft: createEmptyDraft(),
    turns: [],
    auditLog: [],
  };
}

function hasActiveDraft(state: TransactionConversationState): boolean {
  if (state.status === 'confirmed' || state.status === 'cancelled' || state.status === 'idle') {
    return false;
  }
  const d = state.draft;
  return Boolean(
    d.farmerId ||
      d.commodity ||
      d.grams ||
      d.bhavPaisePerQuintal ||
      d.cashAdvancesPaise.length > 0 ||
      Object.keys(d.overrides).length > 0,
  );
}

function resolvePendingClarification(
  parsed: ParsedDeal | undefined,
  draft: DraftDealState,
): PendingClarification | undefined {
  if (!draft.farmerId) {
    if (parsed?.farmer && parsed.farmer.candidates.length > 1) {
      return {
        field: 'farmer',
        questionHi: `"${parsed.farmer.value}" नाम के ${parsed.farmer.candidates.length} किसान मिले — गाँव बताएं।`,
        questionEn: `Multiple farmers match "${parsed.farmer.value}" — choose village.`,
        options: parsed.farmer.candidates.map((c) => ({
          label: `${c.farmer.nameEn} (${c.farmer.village})`,
          value: c.farmer.id,
        })),
      };
    }
    return {
      field: 'farmer',
      questionHi: parsed?.farmer
        ? `किसान "${parsed.farmer.value}" खाते में नहीं मिला — चुनें या नया जोड़ें।`
        : 'किसान का नाम बताएं?',
      questionEn: parsed?.farmer
        ? `Farmer "${parsed.farmer.value}" is not registered — pick or create farmer.`
        : 'Which farmer is this settlement for?',
    };
  }
  if (!draft.commodity) {
    return {
      field: 'commodity',
      questionHi: 'कौन सी फसल / माल है?',
      questionEn: 'Which commodity?',
    };
  }
  if (!draft.grams || draft.grams <= 0) {
    const amb = parsed?.ambiguities.find((a) => a.field === 'weight');
    return {
      field: 'weight',
      questionHi: amb?.messageHi ?? 'तौल कितना क्विंटल / किलो है?',
      questionEn: amb?.messageEn ?? 'What is the weight in quintals/kilos?',
    };
  }
  if (!draft.bhavPaisePerQuintal || draft.bhavPaisePerQuintal <= 0) {
    return {
      field: 'bhav',
      questionHi: 'भाव (रुपये प्रति क्विंटल) क्या है?',
      questionEn: 'What is the bhav (rate per quintal)?',
    };
  }
  if (parsed?.unresolvedCharges?.length) {
    const ch = parsed.unresolvedCharges[0]!;
    return {
      field: 'bhada',
      questionHi: `अतिरिक्त खर्च "${ch.text}" दर-पत्र में नहीं है — इसे स्पष्ट करें या हटाएँ।`,
      questionEn: `Extra item "${ch.text}" is not in rate card — clarify or remove.`,
    };
  }
  if (parsed?.previousBalancePaise) {
    return {
      field: 'previous_balance',
      questionHi: 'पिछला बाकी बोला गया है — इसे नकद समायोजन में जोड़ें या जाँचें।',
      questionEn: 'Previous balance mentioned — confirm adjustment before settling.',
    };
  }
  if (parsed?.hasUnresolvedNumericTokens) {
    return {
      field: 'unresolved_amount',
      questionHi: 'वाक्य में एक अस्पष्ट संख्या बाकी है — उसे स्पष्ट करें।',
      questionEn: 'An unresolved number remains in the utterance — clarify before confirming.',
    };
  }
  return undefined;
}

function previewForState(draft: DraftDealState, ctx: ParseContext): Settlement | null {
  const inputs = draftToSettlementInputs(draft);
  if (!inputs) return null;
  return computeSettlement(inputs, ctx.rateCard, ctx.profile);
}

function detectCorrectionIntent(
  rawText: string,
  draft: DraftDealState,
  rateCard?: RateCard,
): ConversationIntent | null {
  const norm = normaliseText(rawText);
  if (/(kisan|farmer|किसान|gaon|gram|गाँव|गांव)/.test(norm) && (isCorrectionUtterance(rawText) || /^(kisan|farmer|किसान)\b/.test(norm))) {
    return 'CORRECT_FARMER';
  }
  if (isCorrectionUtterance(rawText)) {
    if (/(bhav|bhaav|rate|dar|भाव|रेट|दर)/.test(norm)) return 'CORRECT_RATE';
    if (/(quintal|kilo|kg|kuntal|क्विंटल|कुंटल|किलो)/.test(norm)) return 'CORRECT_WEIGHT';
    const tokens = tokeniseWithSpans(rawText);
    const hasDarHead = tokens.some((_, idx) => Boolean(matchDarHeadAt(tokens, idx, rateCard)));
    if (hasDarHead) {
      return /(hata|hatao|nahi|mat|bina|हटा|नहीं|मत|बिना)/.test(norm)
        ? 'REMOVE_DEDUCTION'
        : 'SET_DEDUCTION';
    }
    if (/(nagad|nakad|naqad|cash|advance|peshgi|नकद|पेशगी|अग्रिम)/.test(norm)) return 'CORRECT_ADVANCE';
    if (draft.farmerId && /(village|gaon|gram|गाँव|गांव)/.test(norm)) return 'CORRECT_FARMER';
  }
  return null;
}

/**
 * Mark that spoken read-back completed for the current draftVersion.
 */
export function markReadBackCompleted(
  state: TransactionConversationState,
): TransactionConversationState {
  const at = new Date().toISOString();
  return {
    ...state,
    status: state.pendingClarification ? 'awaiting_clarification' : 'awaiting_confirmation',
    readBackVersion: state.draftVersion,
    readBackActive: false,
    auditLog: [
      ...state.auditLog,
      {
        at,
        draftVersion: state.draftVersion,
        action: 'read_back_completed',
        detail: `Spoken read-back completed for draft v${state.draftVersion}`,
      },
    ],
  };
}

/**
 * Apply a manual UI field patch onto the conversation draft, bumping version
 * and invalidating any prior read-back approval.
 */
export function applyManualDraftPatch(
  state: TransactionConversationState,
  patch: Partial<DraftDealState> & { farmerName?: string; commodity?: string },
  detail: string,
  ctx: ParseContext,
): TransactionConversationState {
  const at = new Date().toISOString();
  const nextVersion = state.draftVersion + 1;
  const nextDraft: DraftDealState = {
    ...state.draft,
    ...patch,
    cashAdvancesPaise: patch.cashAdvancesPaise ? [...patch.cashAdvancesPaise] : [...state.draft.cashAdvancesPaise],
    overrides: patch.overrides ? { ...patch.overrides } : { ...state.draft.overrides },
  };
  const pending = resolvePendingClarification(state.lastParsed, nextDraft);
  return {
    ...state,
    draftVersion: nextVersion,
    status: pending ? 'awaiting_clarification' : 'drafting',
    draft: nextDraft,
    farmerName:
      patch.farmerName ??
      (nextDraft.farmerId
        ? ctx.farmers.find((f) => f.id === nextDraft.farmerId)?.nameEn
        : state.farmerName),
    commodity: nextDraft.commodity ?? state.commodity,
    pendingClarification: pending,
    approvedVersion: undefined,
    readBackActive: false,
    auditLog: [
      ...state.auditLog,
      { at, draftVersion: nextVersion, action: 'manual_edit', detail },
    ],
  };
}

/**
 * Process one conversational operator turn safely.
 */
export function processConversationTurn(
  prevState: TransactionConversationState,
  rawText: string,
  ctx: ParseContext,
  opts: { at?: string; source?: ValueSource; turnId?: string } = {},
): ConversationTurnResult {
  const at = opts.at ?? new Date().toISOString();
  const source: ValueSource = opts.source ?? 'voice';
  const turnId = opts.turnId ?? `turn_${prevState.turns.length + 1}`;
  const trimmed = rawText.trim();
  const norm = normaliseText(trimmed);

  // Guard: after confirmed/cancelled, never inherit previous transaction's values!
  const baseState =
    prevState.status === 'confirmed' || prevState.status === 'cancelled'
      ? createConversationState(`${prevState.conversationId}_next`)
      : prevState;

  const prevReadBackActive = Boolean(baseState.readBackActive);

  // 1. Cancellation intent
  if (CANCEL_PHRASES.some((p) => norm === p || norm.includes(p))) {
    const nextVersion = baseState.draftVersion + 1;
    const nextState: TransactionConversationState = {
      conversationId: baseState.conversationId,
      draftVersion: nextVersion,
      status: 'cancelled',
      draft: createEmptyDraft(),
      turns: [
        ...baseState.turns,
        {
          turnId,
          at,
          rawText: trimmed,
          intent: 'CANCEL_TRANSACTION',
          source,
          draftVersionBefore: baseState.draftVersion,
          draftVersionAfter: nextVersion,
          changes: ['Draft cancelled and cleared'],
          assistantReplyHi: 'सौदा रद्द कर दिया। नया सौदा बोलें।',
          assistantReplyEn: 'Transaction cancelled. Ready for a new deal.',
        },
      ],
      auditLog: [
        ...baseState.auditLog,
        { at, draftVersion: nextVersion, action: 'cancel', detail: trimmed },
      ],
    };
    return {
      state: nextState,
      intent: 'CANCEL_TRANSACTION',
      draftChanged: true,
      readBackInvalidated: baseState.readBackVersion !== undefined,
      shouldCancelActiveReadBack: prevReadBackActive,
      readyToCommit: false,
      needsReadBack: false,
      settlementPreview: null,
      replyHi: 'सौदा रद्द कर दिया।',
      replyEn: 'Transaction cancelled.',
    };
  }

  // 2. Explicit negative / uncertain utterance while awaiting confirmation
  if (AMBIGUOUS_OR_NEGATIVE_PHRASES.some((p) => norm === p)) {
    const nextState: TransactionConversationState = {
      ...baseState,
      status: 'drafting',
      approvedVersion: undefined,
      readBackActive: false,
      turns: [
        ...baseState.turns,
        {
          turnId,
          at,
          rawText: trimmed,
          intent: 'ANSWER_CLARIFICATION',
          source,
          draftVersionBefore: baseState.draftVersion,
          draftVersionAfter: baseState.draftVersion,
          changes: ['Confirmation withheld after negative/uncertain phrase'],
          assistantReplyHi: 'ठीक है, क्या बदलना है बताएं?',
          assistantReplyEn: 'Okay, what would you like to change?',
        },
      ],
    };
    return {
      state: nextState,
      intent: 'ANSWER_CLARIFICATION',
      draftChanged: false,
      readBackInvalidated: false,
      shouldCancelActiveReadBack: prevReadBackActive,
      readyToCommit: false,
      needsReadBack: false,
      settlementPreview: previewForState(baseState.draft, ctx),
      replyHi: 'ठीक है, क्या बदलना है बताएं?',
      replyEn: 'Okay, what would you like to change?',
    };
  }

  // 3. Explicit confirmation phrase
  if (CONFIRM_PHRASES.some((p) => norm === p || norm.endsWith(p))) {
    const pending = resolvePendingClarification(baseState.lastParsed, baseState.draft);
    const preview = previewForState(baseState.draft, ctx);
    const hasCurrentReadBack =
      baseState.readBackVersion !== undefined && baseState.readBackVersion === baseState.draftVersion;
    const readyToCommit = Boolean(!pending && preview && hasCurrentReadBack);

    const nextState: TransactionConversationState = {
      ...baseState,
      status: readyToCommit ? 'awaiting_confirmation' : pending ? 'awaiting_clarification' : 'drafting',
      approvedVersion: readyToCommit ? baseState.draftVersion : undefined,
      turns: [
        ...baseState.turns,
        {
          turnId,
          at,
          rawText: trimmed,
          intent: 'CONFIRM_TRANSACTION',
          source,
          draftVersionBefore: baseState.draftVersion,
          draftVersionAfter: baseState.draftVersion,
          changes: [
            readyToCommit
              ? `Approved draft v${baseState.draftVersion}`
              : hasCurrentReadBack
                ? 'Blocked confirmation due to unresolved fields'
                : 'Stale or missing read-back; fresh read-back required',
          ],
          assistantReplyHi: readyToCommit
            ? 'पर्ची पक्की की जा रही है।'
            : pending
              ? pending.questionHi
              : 'पक्की करने से पहले पूरा हिसाब सुनें।',
          assistantReplyEn: readyToCommit
            ? 'Confirming settlement.'
            : pending
              ? pending.questionEn
              : 'Please listen to full read-back for the latest changes before confirming.',
        },
      ],
      auditLog: [
        ...baseState.auditLog,
        {
          at,
          draftVersion: baseState.draftVersion,
          action: readyToCommit ? 'explicit_approval' : 'confirm_blocked',
          detail: trimmed,
        },
      ],
    };

    return {
      state: nextState,
      intent: 'CONFIRM_TRANSACTION',
      draftChanged: false,
      readBackInvalidated: false,
      shouldCancelActiveReadBack: false,
      readyToCommit,
      needsReadBack: !pending && !hasCurrentReadBack,
      settlementPreview: preview,
      replyHi: nextState.turns[nextState.turns.length - 1]!.assistantReplyHi,
      replyEn: nextState.turns[nextState.turns.length - 1]!.assistantReplyEn,
    };
  }

  // 4. Question about current draft
  if (hasActiveDraft(baseState) && QUESTION_RE.test(norm)) {
    const preview = previewForState(baseState.draft, ctx);
    const replyHi = preview
      ? `भाव ₹${Math.round(preview.inputs.bhavPaisePerQuintal / 100)}, शुद्ध देय ₹${Math.round(preview.lines.payable / 100)} है।`
      : 'अभी तौल या भाव पूरा नहीं हुआ है।';
    const replyEn = preview
      ? `Bhav is ₹${Math.round(preview.inputs.bhavPaisePerQuintal / 100)}, net payable is ₹${Math.round(preview.lines.payable / 100)}.`
      : 'Weight or bhav is still incomplete.';
    const nextState: TransactionConversationState = {
      ...baseState,
      turns: [
        ...baseState.turns,
        {
          turnId,
          at,
          rawText: trimmed,
          intent: 'ASK_TRANSACTION_QUESTION',
          source,
          draftVersionBefore: baseState.draftVersion,
          draftVersionAfter: baseState.draftVersion,
          changes: [],
          assistantReplyHi: replyHi,
          assistantReplyEn: replyEn,
        },
      ],
    };
    return {
      state: nextState,
      intent: 'ASK_TRANSACTION_QUESTION',
      draftChanged: false,
      readBackInvalidated: false,
      shouldCancelActiveReadBack: false,
      readyToCommit: false,
      needsReadBack: false,
      settlementPreview: preview,
      replyHi,
      replyEn,
    };
  }

  // 5. Correction on existing draft
  const correctionIntent = hasActiveDraft(baseState) ? detectCorrectionIntent(trimmed, baseState.draft, ctx.rateCard) : null;
  if (hasActiveDraft(baseState) && correctionIntent) {
    let nextDraft: DraftDealState = {
      ...baseState.draft,
      cashAdvancesPaise: [...baseState.draft.cashAdvancesPaise],
      overrides: { ...baseState.draft.overrides },
    };
    let applied = false;
    let msgHi = '';
    let msgEn = '';

    if (correctionIntent === 'CORRECT_FARMER') {
      const cleanedFarmer = trimmed
        .replace(/^(kisan|farmer|किसान)\s+/i, '')
        .replace(/\b(kar do|kardo|rakh do|कर दो|रख दो)\b/gi, '')
        .trim();
      if (/^(gaon|gram|village|गाँव|गांव)\b/i.test(norm)) {
        const res = applyCorrection(nextDraft, trimmed, ctx);
        if (res.applied) {
          nextDraft = res.draft;
          if (baseState.lastParsed?.farmer?.value) {
            const rematch = matchFarmer(baseState.lastParsed.farmer.value, ctx.farmers, nextDraft.village);
            if (rematch.matchedFarmerId) nextDraft.farmerId = rematch.matchedFarmerId;
          }
          applied = true;
          msgHi = res.messageHi ?? 'गाँव अपडेट किया।';
          msgEn = res.messageEn ?? 'Updated village.';
        }
      } else {
        const rematch = matchFarmer(cleanedFarmer, ctx.farmers, nextDraft.village);
        if (rematch.matchedFarmerId) {
          nextDraft.farmerId = rematch.matchedFarmerId;
          applied = true;
          const f = ctx.farmers.find((x) => x.id === rematch.matchedFarmerId);
          msgHi = `किसान ${f?.nameHi ?? cleanedFarmer} सेट किया।`;
          msgEn = `Farmer updated to ${f?.nameEn ?? cleanedFarmer}.`;
        }
      }
    } else {
      const res = applyCorrection(nextDraft, trimmed, ctx);
      if (res.applied) {
        nextDraft = res.draft;
        applied = true;
        msgHi = res.messageHi ?? 'सुधार लागू किया।';
        msgEn = res.messageEn ?? 'Correction applied.';
      }
    }

    if (applied) {
      const nextVersion = baseState.draftVersion + 1;
      const pending = resolvePendingClarification(baseState.lastParsed, nextDraft);
      const preview = previewForState(nextDraft, ctx);
      const invalidated = baseState.readBackVersion !== undefined;
      const farmerObj = nextDraft.farmerId
        ? ctx.farmers.find((f) => f.id === nextDraft.farmerId)
        : undefined;
      const nextState: TransactionConversationState = {
        ...baseState,
        draftVersion: nextVersion,
        status: pending ? 'awaiting_clarification' : 'drafting',
        draft: nextDraft,
        farmerName: farmerObj?.nameEn ?? baseState.farmerName,
        commodity: nextDraft.commodity ?? baseState.commodity,
        pendingClarification: pending,
        approvedVersion: undefined,
        readBackActive: false,
        turns: [
          ...baseState.turns,
          {
            turnId,
            at,
            rawText: trimmed,
            intent: correctionIntent,
            source,
            draftVersionBefore: baseState.draftVersion,
            draftVersionAfter: nextVersion,
            changes: [msgEn],
            assistantReplyHi: msgHi,
            assistantReplyEn: msgEn,
          },
        ],
        auditLog: [
          ...baseState.auditLog,
          { at, draftVersion: nextVersion, action: correctionIntent.toLowerCase(), detail: trimmed },
        ],
      };
      return {
        state: nextState,
        intent: correctionIntent,
        draftChanged: true,
        readBackInvalidated: invalidated,
        shouldCancelActiveReadBack: prevReadBackActive,
        readyToCommit: false,
        needsReadBack: !pending && Boolean(preview),
        settlementPreview: preview,
        replyHi: msgHi,
        replyEn: msgEn,
      };
    }
  }

  // 6. Answering pending clarification on an active draft (e.g., village name "Depalpur", or bare number "4650")
  if (hasActiveDraft(baseState) && baseState.pendingClarification) {
    const pending = baseState.pendingClarification;
    const nextDraft: DraftDealState = {
      ...baseState.draft,
      cashAdvancesPaise: [...baseState.draft.cashAdvancesPaise],
      overrides: { ...baseState.draft.overrides },
    };
    let resolvedClarification = false;
    let msgHi = '';
    let msgEn = '';

    if (pending.field === 'farmer') {
      const candidateName = baseState.lastParsed?.farmer?.value;
      const tryVillage = candidateName
        ? matchFarmer(candidateName, ctx.farmers, trimmed)
        : { matchedFarmerId: undefined };
      const tryDirect = matchFarmer(trimmed, ctx.farmers, nextDraft.village);
      const matchedId = tryVillage.matchedFarmerId ?? tryDirect.matchedFarmerId;
      if (matchedId) {
        nextDraft.farmerId = matchedId;
        const f = ctx.farmers.find((x) => x.id === matchedId);
        nextDraft.village = f?.village;
        resolvedClarification = true;
        msgHi = `किसान ${f?.nameHi ?? trimmed} (${f?.village ?? ''}) चुना गया।`;
        msgEn = `Selected ${f?.nameEn ?? trimmed} (${f?.village ?? ''}).`;
      }
    } else if (pending.field === 'bhav') {
      const toks = tokeniseWithSpans(trimmed);
      const num = parseNumberPhraseAt(toks, 0);
      if (num && num.value > 0) {
        nextDraft.bhavPaisePerQuintal = Math.round(num.value * 100);
        resolvedClarification = true;
        msgHi = `भाव ₹${num.value} सेट किया।`;
        msgEn = `Bhav set to ₹${num.value}.`;
      }
    } else if (pending.field === 'weight') {
      const partial = parseDeal(`dummy ka soyabean ${trimmed}`, { ...ctx, farmers: [] });
      if (partial.weightGrams?.value) {
        nextDraft.grams = partial.weightGrams.value;
        resolvedClarification = true;
        msgHi = 'तौल अपडेट किया।';
        msgEn = 'Weight updated.';
      }
    } else if (pending.field === 'commodity') {
      const partial = parseDeal(trimmed, ctx);
      if (partial.commodity?.value) {
        nextDraft.commodity = partial.commodity.value;
        resolvedClarification = true;
        msgHi = 'फसल सेट की गई।';
        msgEn = `Commodity set to ${partial.commodity.value}.`;
      }
    }

    if (resolvedClarification) {
      const nextVersion = baseState.draftVersion + 1;
      const nextPending = resolvePendingClarification(baseState.lastParsed, nextDraft);
      const preview = previewForState(nextDraft, ctx);
      const farmerObj = nextDraft.farmerId ? ctx.farmers.find((f) => f.id === nextDraft.farmerId) : undefined;
      const nextState: TransactionConversationState = {
        ...baseState,
        draftVersion: nextVersion,
        status: nextPending ? 'awaiting_clarification' : 'drafting',
        draft: nextDraft,
        farmerName: farmerObj?.nameEn ?? baseState.farmerName,
        commodity: nextDraft.commodity ?? baseState.commodity,
        pendingClarification: nextPending,
        approvedVersion: undefined,
        readBackActive: false,
        turns: [
          ...baseState.turns,
          {
            turnId,
            at,
            rawText: trimmed,
            intent: 'ANSWER_CLARIFICATION',
            source,
            draftVersionBefore: baseState.draftVersion,
            draftVersionAfter: nextVersion,
            changes: [msgEn],
            assistantReplyHi: msgHi,
            assistantReplyEn: msgEn,
          },
        ],
        auditLog: [
          ...baseState.auditLog,
          { at, draftVersion: nextVersion, action: 'answer_clarification', detail: trimmed },
        ],
      };
      return {
        state: nextState,
        intent: 'ANSWER_CLARIFICATION',
        draftChanged: true,
        readBackInvalidated: baseState.readBackVersion !== undefined,
        shouldCancelActiveReadBack: prevReadBackActive,
        readyToCommit: false,
        needsReadBack: !nextPending && Boolean(preview),
        settlementPreview: preview,
        replyHi: msgHi,
        replyEn: msgEn,
      };
    }
  }

  // 7. New transaction utterance (parses fresh deal, never inheriting prior transaction)
  const parsed = parseDeal(trimmed, { ...ctx, fromMic: source === 'voice' });
  const freshDraft: DraftDealState = {
    farmerId: parsed.farmer?.matchedFarmerId,
    farmerName: parsed.farmer?.value,
    village: parsed.village?.value ?? parsed.farmer?.villageHint,
    commodity: parsed.commodity?.value,
    grams: parsed.weightGrams?.value,
    bhavPaisePerQuintal: parsed.bhavPaisePerQuintal?.value,
    bags: parsed.bags?.value,
    cashAdvancesPaise: parsed.cashAdvancesPaise.map((c) => c.value),
    overrides: Object.fromEntries(
      Object.entries(parsed.deductions).map(([k, d]) => [
        k,
        {
          ...(d.enabled !== undefined ? { enabled: d.enabled } : {}),
          ...(d.basis ? { basis: d.basis } : {}),
          ...(d.rate !== undefined ? { rate: d.rate } : {}),
          ...(d.removed ? { removed: true } : {}),
          source: d.source,
        } satisfies DeductionOverrideInput,
      ]),
    ),
    cashAtSettlementPaise: 0,
  };

  const nextVersion = baseState.draftVersion + 1;
  const nextPending = resolvePendingClarification(parsed, freshDraft);
  const preview = previewForState(freshDraft, ctx);
  const farmerObj = freshDraft.farmerId ? ctx.farmers.find((f) => f.id === freshDraft.farmerId) : undefined;

  const replyHi = nextPending
    ? nextPending.questionHi
    : `${farmerObj?.nameHi ?? freshDraft.farmerName ?? ''}: विवरण तैयार है — बोलकर जाँच सुनें।`;
  const replyEn = nextPending
    ? nextPending.questionEn
    : `${farmerObj?.nameEn ?? freshDraft.farmerName ?? ''}: draft ready for read-back.`;

  const nextState: TransactionConversationState = {
    conversationId: baseState.conversationId,
    draftVersion: nextVersion,
    status: nextPending ? 'awaiting_clarification' : 'drafting',
    draft: freshDraft,
    farmerName: farmerObj?.nameEn ?? freshDraft.farmerName,
    commodity: freshDraft.commodity,
    lastParsed: parsed,
    pendingClarification: nextPending,
    approvedVersion: undefined,
    readBackVersion: undefined,
    readBackActive: false,
    turns: [
      ...baseState.turns,
      {
        turnId,
        at,
        rawText: trimmed,
        intent: 'NEW_TRANSACTION',
        source,
        draftVersionBefore: baseState.draftVersion,
        draftVersionAfter: nextVersion,
        changes: [`Parsed deal v${nextVersion}`],
        assistantReplyHi: replyHi,
        assistantReplyEn: replyEn,
      },
    ],
    auditLog: [
      ...baseState.auditLog,
      { at, draftVersion: nextVersion, action: 'new_transaction', detail: trimmed },
    ],
  };

  return {
    state: nextState,
    intent: 'NEW_TRANSACTION',
    draftChanged: true,
    readBackInvalidated: baseState.readBackVersion !== undefined,
    shouldCancelActiveReadBack: prevReadBackActive,
    readyToCommit: false,
    needsReadBack: !nextPending && Boolean(preview),
    settlementPreview: preview,
    replyHi,
    replyEn,
  };
}
