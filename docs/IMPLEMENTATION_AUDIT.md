# Parchi-Pay Android — Implementation Audit & Baseline

**Date:** 2026-12-08  
**Scope:** Full audit of `packages/core`, `apps/mobile`, SQLite data layer, voice/speech pipeline, UI screens, payment/ledger flows, verification/security, and CI/test suite prior to Phase 2–11 upgrades.

---

## 1. Existing Architecture

- **Monorepo (`package.json`, `tsconfig.base.json`, `vitest.config.ts`):** npm workspaces (`packages/core` and `apps/mobile`), TypeScript strict mode (`tsc -p tsconfig.json --noEmit`), Vitest for core/data/parity tests, Jest + RNTL for component tests, and `scripts/check-bans.mjs` enforcing visual/platform invariants.
- **Deterministic Core (`packages/core/src/`):**
  - `money.ts`: Integer-paise BigInt arithmetic (`mulDivRound`, `lineAmount`, `percentAmount`, `roundNearestRupee`, `formatINR`, `formatUpiAmount`).
  - `settlement.ts`: Pure `computeSettlement` computing gross, weight deductions, farmer/buyer charges, round-off (`kasar`), net payable, carry-forward, and UPI split chunks.
  - `ledger.ts`: Double-entry ledger generator (`postLedger`, `postChunkPaidLedger`, `postVoidLedger`).
  - `payout.ts`: UPI deep-link builder (`buildUpiLink`) and `greedy`/`equal` payout splitter (`splitPayout`, `buildRecipientPayoutPlan`).
  - `profiles.ts` & `ratecard.ts`: `demo` and `mp` profiles plus 30-head Indore sample rate card and 11 commodities.
  - `canonical.ts`: Deterministic `canonicalJson` and `settlementVerifyPayload`.
  - `voice/`: `normalise.ts`, `numberWords.ts`, `numbers.ts`, `lexicon.ts`, `fuzzy.ts`, `farmerMatch.ts`, `parseDeal.ts`, `corrections.ts`, `speakNumbers.ts`.
- **On-Device Data Layer (`apps/mobile/src/data/`):**
  - Zero backend; `DbAdapter` backed by `ExpoSqliteAdapter` (`expo-sqlite`) on Android and `BetterSqliteAdapter` (`better-sqlite3` / `node:sqlite`) in Vitest.
  - 8 SQLite tables (`settings`, `farmers`, `rate_cards`, `slip_counters`, `settlements`, `payout_chunks`, `ledger_entries`, `utterances`).
  - Transactional services (`confirm.ts`, `void.ts`, `chunks.ts`, `verifyCode.ts`), repos, JSON backup/restore (`backup.ts`), CSV export (`csv.ts`), optional Anthropic AI second opinion (`assist.ts` via `expo-secure-store`).
- **React Native App (`apps/mobile/src/`):**
  - Expo SDK 58 (`expo` `~58.1.1`), RN `0.88.1`, React `19.3.0`, Hermes, Android-only (`app.config.ts`, `forceDarkAllowed="false"`).
  - Warm-paper ledger tokens (`tokens.ts`), Plex/Noto Serif fonts (`typography.ts`).
  - Navigation: `AajTab` (`AajMain`, `Slip`), `KhataTab`, `DarTab`, `HisaabTab` (`HisaabMain`, `Verify`, `SelfTest`), responsive 188 dp left rail at `>= 840 dp`.
  - Voice & Share: `expo-speech-recognition`, `expo-speech`, `expo-print` (A5 & 58 mm HTML PDFs), `react-native-view-shot` PNG share, `expo-sharing`, `expo-camera` QR scanner, `expo-local-authentication`.

---

## 2. Baseline Test Results (Pre-Change)

Executed on 2026-12-08 prior to any code modifications:
- `npm run typecheck`: **PASS** (`0` errors in `@parchi/core` and `@parchi/mobile`).
- `npm test`: **PASS** — Vitest `11` files, `58` tests passed (`45` core tests across 7 files; `13` data/parity tests across 4 files), plus `node scripts/check-bans.mjs` (`Ban check passed (68 files checked)`).
- `npm run test:components`: **PASS** — Jest `1` suite, `5` tests passed (`apps/mobile/__tests__/components/parchi.test.tsx`).
- Android SDK / emulator / Maestro are not installed in this Windows environment; EAS cloud APK build (`@parchi-pay/parchi-pay`) is configured in `apps/mobile/app.config.ts` and `apps/mobile/eas.json`.

---

## 3. Existing Working Features

- Exact integer-paise/grams settlement math passing 6 Golden Cases and 1,000-case conservation property tests.
- Double-entry ledger posting, void reversal, reissue (`supersedes` / `superseded_by`), and gapless `PP-YYMMDD-NNN` slip counters inside SQLite transactions.
- Seeded Indore data (11 farmers, 11 commodities, 30-head rate card, 6 sample bolis, 12-slip demo day).
- Deterministic SHA-256 8-hex `verifyCode` matching Golden Case 1 vector (`18819288`).
- Bilingual Hindi/English UI (`hi` / `en`), ruled tables, warm-paper theme, A5/58 mm PDF templates, PNG share, WhatsApp text export, UPI intent launch + VPA copy fallback, optional Keystore-backed AI key, JSON backup/restore, CSV export, and on-device Self-test.

---

## 4. Reproduced Bugs (Audit Section 4 Verification)

Direct execution against `packages/core/dist/index.js` reproduced the following concrete defects:

1. **Similar farmer names silently resolve (`farmerMatch.ts:69,138-159`):**
   - `tokenSimilarity` scores `damerauLevenshtein(qTok, targetTok) === 1` at `0.85` (>= `0.75` threshold) and `matchFarmer` auto-selects when `topTied.length === 1`:
   - `"Rajesh ka soyabean..."` -> silently resolves to **`f_07_ramesh_kampel` (Ramesh Dhakad)** (`0.85`).
   - `"Rakesh ka soyabean..."` -> silently resolves to **`f_07_ramesh_kampel` (Ramesh Dhakad)** (`0.85`).
   - `"Rohan ka soyabean..."` -> silently resolves to **`f_04_mohan_hatod` (Mohan Choudhary)** (`0.85`).
2. **`"rate chhiyalis pachaas"` misparses (`parseDeal.ts:426` & `numbers.ts:199`):**
   - `parseNumberPhraseAt` breaks on second standalone `current` (`46` followed by `50`).
   - Result: `bhavPaisePerQuintal = 4600` (**₹46** instead of **₹4,650** or asking clarification!), leaving `"pachaas"` unparsed and unflagged.
3. **`"nagad hata do"` sets cash advance to ₹2 (`corrections.ts:145-196` & `parseDeal.ts:638-694`):**
   - In `applyCorrection`: `isRemove` only checks `HEADS.has(targetKw)`, skipping `cash`; `parseNumberPhraseAt` scans `tokens` and parses `"do"` (from `"hata do"`) as **`2`** -> **`cashAdvancesPaise: [200]` (`"Cash updated to ₹2."`)**!
   - In `parseDeal`: `"nagad hata do"` ignores `"hata do"` (left unparsed) and does not clear/mark cash removal.
4. **`"43 quintal 20 kilo kar do"` drops kilos (`corrections.ts:129-217`):**
   - `applyCorrection` takes only the first unit keyword (`quintal`) and first number (`43`), setting `grams = 4_300_000` (43.00 q) instead of `4_320_000` (43.20 q).
5. **`"bina hamali ke"` fails to remove hamali (`lexicon.ts` & `parseDeal.ts:470`):**
   - `"bina"` / `"बिना"` is absent from `KEYWORD_LEXICON.remove`, and removal is only checked *after* the head keyword (`next1`). `"bina hamali ke"` leaves `["bina", "ke"]` unparsed and leaves hamali active.
6. **`"bhav 4650 nahi 4700"` keeps stale ₹4,650 (`parseDeal.ts:420-449`):**
   - `bhav` parsing takes the first value (`465000`), leaving `"nahi 4700"` unparsed instead of replacing `bhav` with `470000`. Same issue for self-corrections like `"bhav 4650 bhav 4700"` (`parseDeal.ts` breaks on the first `bhav`).
7. **`"bhada 500"` and `"pichhla 5000 baaki"` silently disappear (`parseDeal.ts`, `AajScreen.tsx:622-630`):**
   - Neither `bhada` nor `pichhla`/`baaki` is in `lexicon.ts`. Both numbers (`500`, `5000`) drop into `unparsedTokens`, and `AajScreen.canConfirm` does **not** block when `unparsedTokens` contains unresolved numeric tokens.
8. **Missing mandi vocabulary & suffixes (`lexicon.ts`, `ratecard.ts`, `farmerMatch.ts`):**
   - Missing weight aliases (`कुंटल`, `kuntal`, `क्विंटल` edge spacing), wheat with chandrabindu (`गेहूँ` vs `गेहूं` in `DEFAULT_COMMODITIES`), `katta`, `ke bhav se`, `bhada`, `pichhla`/`baaki`, and careful stripping of trailing honorifics (`ji`, `bhai`, `seth`, `जी`, `भाई`, `सेठ`).
9. **Multi-line parsing inconsistent in core vs screen (`parseDeal.ts` vs `AajScreen.tsx:355-428`):**
   - Core `parseDeal` ignores newline structure and drops lines after the first `bhav`, whereas `AajScreen` bolted on a line loop only for `isCorrectionUtterance`, missing multi-line continuation turns and multi-line non-correction values.
10. **Number compound edge cases (`numbers.ts`, `normalise.ts`):**
    - Verified `"paanch hazaar chaar sau"` parses as `5400` and `"saade teen hazaar"` as `3500` in current `parseDeal`, but Hindi spoken variants (`"saade"` spelling variants like `साडे`, decimal weights like `42.3 quintal`, two-part spoken rates like `chhiyalis pachaas` / `46 50`, ambiguous bare numbers before/after fields, and comma-less numbers like `190305` or `4650`) need explicit grammar and ambiguity blocking so no partial number can slip through.

---

## 5. Missing Features (Relative to Target Product Standard)

1. **Transaction-Aware Conversational Engine:** Single flat `rawText` box with no turn history, explicit intent classifier (11 intents), `draftVersion` invalidation, read-back cancellation on edit, or audit trail per turn.
2. **Mandi Guard (3-check Safety Engine):** `draft.ts` only has 4 basic `computeSanityWarnings`; lacks structured 3-layer checks (speech understanding transparency without fabricated acoustic scores, parsing confidence & unresolved tokens, business-rule validation explaining what/why/field/action + audited operator override).
3. **Full Spoken Read-Back & Stale Approval Guard:** `readback.ts` (`buildSunaoSpeech`) only speaks weight, bhav, and payable — omits farmer, village, commodity, gross, itemized deductions & basis, advance, channel, and remaining balance, and has no `approvedDraftVersion` gating Commit or voice affirmative/negative approval.
4. **Jurisdiction-Aware Business Rules & Config Audit Log:** Only hardcoded `demo` and `mp` profiles exist; no state/mandi/business-role/deadline/units config, no explicit MP Sections 32/36/37 caution and non-compliance disclaimer, and no settings/rate-card configuration audit log.
5. **Payment States & Multi-Channel Safety:** Chunks only have `'pending' | 'paid'` and basic `'upi' | 'bank' | 'cash'`; missing full state machine (`PENDING`, `INITIATED`, `MANUALLY_MARKED_PAID`, `UTR_RECORDED`, `RECONCILED`, `FAILED`, `PARTIALLY_PAID`), NEFT/RTGS/Other channels, bank beneficiary details, cash operator/acknowledgement audit, honest messaging that opening UPI != paid and manual UTR != proof, and configurable warning replacing any bank-limit assumption.
6. **Pakki Parchi (Signed Verifiable Record & Public Verification Page):** Currently only computes an internal 8-char SHA-256 `verifyCode` verifiable inside the same SQLite DB; lacks asymmetric Ed25519 signing, Android Keystore/SecureStore key protection, registered firm public key, schema-versioned signed QR payload, standalone static public verification page (offline-verifiable QR payload without needing Parchi-Pay installed), clear trust-boundary disclosure, and farmer actions (acknowledge / report discrepancy / void-reissue history).
7. **Payment Clock:** No prominent payment clock section on `Aaj`, overdue/due-today tracking, unpaid EOD report, or follow-up actions.
8. **Guided Onboarding & Farmer CSV Import:** App drops straight into seeded demo data with no distinction banner (`DEMO DATA`), no guided trader setup wizard, and no validated CSV/structured farmer import.
9. **Backup Encryption & Privacy Controls:** `exportBackup` exports unencrypted plaintext JSON containing farmer phone numbers and VPAs; AI assist exposes raw farmer names/text without explicit consent gate or PII minimisation.
10. **Ask Your Khata:** No natural-language deterministic query engine against local SQLite with spoken Hindi answers.
11. **Voice-First Aaj Hierarchy:** Textbox sits above a small secondary mic button rather than a commanding voice-first hierarchy with clear state indicators, inline questions, Mandi Guard alerts, and Payment Clock.

---

## 6. Financial Risks

- **Silent wrong numbers:** `"rate chhiyalis pachaas"` -> ₹46; `"nagad hata do"` -> ₹2 advance; `"43 quintal 20 kilo kar do"` -> 43.00 q; `"bhav 4650 nahi 4700"` -> ₹4,650.
- **Unresolved charges silently dropped:** `"bhada 500"` or `"pichhla 5000 baaki"` do not block settlement confirmation.
- **Wrong farmer credited/debited:** Single-edit-distance fuzzy matching maps unknown farmers (`Rajesh`, `Rakesh`, `Rohan`) onto existing seeded accounts (`Ramesh`, `Mohan`).
- **UPI split misconception:** Current copy implies splitting under ₹1,00,000 solves bank caps; real bank daily/per-tx caps vary by bank and payer account.
- **MP statutory risk:** Default `demo` profile enables farmer-borne `aadhat` (1%), which conflicts with MP Mandi Act buyer-side commission rules if mistaken for MP compliance.

---

## 7. Security & Privacy Risks

- **Verify QR only works locally:** Current `parchipay://verify?slip=...&code=...` depends on the firm's local SQLite row; farmers cannot independently verify authenticity on another device without cryptographic signatures.
- **Plaintext JSON backups:** `backup.ts` exports raw PII (`phone`, `upi_vpa`) unencrypted.
- **Unencrypted/minimisation-free AI prompt:** Raw utterance (including farmer name/village) is sent to Anthropic if AI assist is enabled, without PII redaction or clear per-action privacy explanation.
- **No audit trail for overrides/config/payments:** Overriding warnings, changing rate-card/profile rules, or marking chunks paid lacks operator/timestamp/method/reason audit entries.

---

## 8. Test Coverage Gaps

- No regression tests for the 17 audit parser/correction cases (especially negative/removal phrases, similar names, unparsed amounts, multi-line deals, duplicate self-corrections).
- No conversational state-machine tests (turn intents, version invalidation, read-back cancellation/stale-approval rejection).
- No Mandi Guard tests (3-check pipeline, outlier detection, override auditing).
- No Pakki Parchi cryptographic signature verification / tamper / key-mismatch / void-reissue / offline-payload tests.
- No tests for extended payment state transitions, NEFT/RTGS/Cash receipts, Payment Clock queries, CSV farmer import validation, encrypted backup round-trip, or Ask Your Khata queries.

---

## 9. Prioritised Implementation Plan

1. **Phase 2 — Fix Financial & Parser Bugs (`packages/core`):** Write failing regression tests for all 17 cases + vocabulary, then fix `farmerMatch.ts`, `numbers.ts`, `lexicon.ts`, `normalise.ts`, `parseDeal.ts`, and `corrections.ts`.
2. **Phase 3 — Conversational Transaction Engine (`packages/core` + `apps/mobile`):** Build multi-turn state machine (`conversation.ts`) with 11 intents, `draftVersion`, per-turn history, and audit log.
3. **Phase 4 — Spoken Read-Back & Mandi Guard (`packages/core` + `apps/mobile`):** Build full-field bilingual read-back with versioned explicit approval/invalidation, plus 3-check `mandiGuard.ts` with actionable warnings and audited overrides.
4. **Phase 5 — Jurisdiction-Aware Business Rules (`packages/core` + `apps/mobile`):** Add state/mandi/role/deadline/units config, MP Section 32/36/37 caution & disclaimers, buyer-vs-seller transparency, and SQLite config audit log.
5. **Phase 6 — Payment States & Channels (`packages/core` + `apps/mobile`):** Upgrade payout schema/service to explicit state machine (`PENDING`, `INITIATED`, `MANUALLY_MARKED_PAID`, `UTR_RECORDED`, `RECONCILED`, `FAILED`, `PARTIALLY_PAID`), UPI/Bank/NEFT/RTGS/Cash/Other channels, honest UX, and configurable warnings.
6. **Phase 7 — Pakki Parchi (`packages/core`, `apps/mobile`, `docs/verify/`):** Implement Ed25519 signing/verification (`@noble/ed25519` or pure JS/Expo crypto audit), Keystore-backed firm keys, self-contained signed QR URL + standalone static public verification HTML page (`docs/verify/index.html`), trust-boundary disclosures, and farmer acknowledgement/discrepancy actions.
7. **Phase 8 — Payment Clock (`apps/mobile`):** Add prominent Aaj Payment Clock widget, overdue/due-today tracking, EOD unpaid report, and follow-up actions.
8. **Phase 9 — Onboarding, Farmer CSV Import, Encrypted Backup & Ask Your Khata (`apps/mobile`):** Guided onboarding wizard, demo-data badge, validated CSV farmer import, AES-GCM/PBKDF2 password-encrypted backup option (`backupCrypto.ts`) alongside validated JSON restore, PII-minimised AI consent, and deterministic Ask Your Khata Q&A + TTS.
9. **Phase 10 — Voice-First UI & Presentation Readiness (`apps/mobile`, `README.md`, `DECISIONS.md`, `PRD.md`):** Elevate `AajScreen` hierarchy, `SlipSheet` Pakki Parchi QR, Self-test additions, and updated documentation.
10. **Phase 11 — Full Verification & Report (`docs/IMPLEMENTATION_REPORT.md`):** Run `npm run typecheck`, `npm test`, `npm run test:components`, `npx expo config`, and record exact results and honest device-testing boundaries.
