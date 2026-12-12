import { describe, expect, it } from 'vitest';
import {
  applyManualDraftPatch,
  createConversationState,
  DEFAULT_COMMODITIES,
  DEFAULT_INDORE_RATE_CARD,
  markReadBackCompleted,
  processConversationTurn,
  type Farmer,
  type ParseContext,
} from '@parchi/core';

const FARMERS: Farmer[] = [
  {
    id: 'f_01_ramlal_dep',
    nameHi: 'रामलाल पाटीदार',
    nameEn: 'Ramlal Patidar',
    aliases: ['ramlal'],
    village: 'Depalpur',
    phone: '9826011001',
    upiVpa: 'ramlal.patidar@upi',
    createdAt: '2026-11-01T00:00:00Z',
  },
  {
    id: 'f_02_ramlal_san',
    nameHi: 'रामलाल वर्मा',
    nameEn: 'Ramlal Verma',
    aliases: ['ramlal'],
    village: 'Sanwer',
    phone: '9826011002',
    upiVpa: 'ramlal.verma@upi',
    createdAt: '2026-11-01T00:00:00Z',
  },
  {
    id: 'f_04_mohan_hatod',
    nameHi: 'मोहन चौधरी',
    nameEn: 'Mohan Choudhary',
    aliases: ['mohan'],
    village: 'Hatod',
    phone: '9826011004',
    upiVpa: 'mohan@upi',
    createdAt: '2026-11-01T00:00:00Z',
  },
];

const CTX: ParseContext = {
  rateCard: DEFAULT_INDORE_RATE_CARD,
  profile: 'demo',
  farmers: FARMERS,
  commodities: DEFAULT_COMMODITIES,
};

describe('Phase 3 conversational transaction engine', () => {
  it('handles multi-turn village clarification, rate correction, deduction removal, read-back & stale-approval guard', () => {
    let state = createConversationState('conv_test_1');

    // Turn 1: Ambiguous Ramlal
    const t1 = processConversationTurn(state, 'Ramlal ka soyabean 42 quintal 30 kilo, bhav 4650', CTX);
    expect(t1.intent).toBe('NEW_TRANSACTION');
    expect(t1.state.status).toBe('awaiting_clarification');
    expect(t1.state.pendingClarification?.field).toBe('farmer');
    expect(t1.state.draftVersion).toBe(1);
    state = t1.state;

    // Turn 2: Answer village clarification
    const t2 = processConversationTurn(state, 'Depalpur', CTX);
    expect(t2.intent).toBe('ANSWER_CLARIFICATION');
    expect(t2.state.draft.farmerId).toBe('f_01_ramlal_dep');
    expect(t2.state.pendingClarification).toBeUndefined();
    expect(t2.needsReadBack).toBe(true);
    expect(t2.state.draftVersion).toBe(2);
    state = markReadBackCompleted(t2.state);
    expect(state.readBackVersion).toBe(2);

    // Turn 3: Ask question without modifying state
    const q = processConversationTurn(state, 'kul kitna hua', CTX);
    expect(q.intent).toBe('ASK_TRANSACTION_QUESTION');
    expect(q.draftChanged).toBe(false);
    expect(q.state.draftVersion).toBe(2);

    // Turn 4: Rate correction invalidates prior read-back!
    const t3 = processConversationTurn(state, 'bhav 4700 kar do', CTX);
    expect(t3.intent).toBe('CORRECT_RATE');
    expect(t3.draftChanged).toBe(true);
    expect(t3.readBackInvalidated).toBe(true);
    expect(t3.state.draft.bhavPaisePerQuintal).toBe(470_000);
    expect(t3.state.draftVersion).toBe(3);
    state = t3.state;

    // Attempting to confirm BEFORE re-reading back must block!
    const staleConfirm = processConversationTurn(state, 'bilkul sahi', CTX);
    expect(staleConfirm.intent).toBe('CONFIRM_TRANSACTION');
    expect(staleConfirm.readyToCommit).toBe(false);
    expect(staleConfirm.needsReadBack).toBe(true);

    // Turn 5: Remove hamali
    const t4 = processConversationTurn(state, 'hamali hata do', CTX);
    expect(t4.intent).toBe('REMOVE_DEDUCTION');
    expect(t4.state.draft.overrides.hamali?.removed).toBe(true);
    expect(t4.state.draftVersion).toBe(4);
    state = markReadBackCompleted(t4.state);

    // Negative / uncertain response does NOT confirm
    const neg = processConversationTurn(state, 'ruko', CTX);
    expect(neg.readyToCommit).toBe(false);
    state = neg.state;

    // Explicit approval after fresh read-back succeeds
    const ok = processConversationTurn(state, 'bilkul sahi', CTX);
    expect(ok.intent).toBe('CONFIRM_TRANSACTION');
    expect(ok.readyToCommit).toBe(true);
    expect(ok.state.approvedVersion).toBe(4);
    expect(ok.state.turns.length).toBe(6);
    expect(ok.state.auditLog.length).toBeGreaterThan(0);
  });

  it('starts a clean draft on NEW_TRANSACTION after confirmed or cancelled and invalidates approval on manual edit', () => {
    let state = createConversationState('conv_test_2');
    const t1 = processConversationTurn(state, 'Mohan ka soyabean 10 quintal, bhav 4500, 2000 nagad diya', CTX);
    state = markReadBackCompleted(t1.state);
    state = applyManualDraftPatch(state, { bhavPaisePerQuintal: 460_000 }, 'Manual bhav tweak', CTX);
    expect(state.approvedVersion).toBeUndefined();
    expect(state.readBackVersion).not.toBe(state.draftVersion);

    const cancel = processConversationTurn(state, 'radd karo', CTX);
    expect(cancel.intent).toBe('CANCEL_TRANSACTION');
    expect(cancel.state.status).toBe('cancelled');

    const fresh = processConversationTurn(cancel.state, 'Mohan ka chana 5 quintal', CTX);
    expect(fresh.intent).toBe('NEW_TRANSACTION');
    expect(fresh.state.draft.cashAdvancesPaise).toEqual([]);
    expect(fresh.state.draft.bhavPaisePerQuintal).toBeUndefined();
  });
});
