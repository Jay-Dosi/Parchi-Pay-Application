# Parchi-Pay Android — Evaluation Round 1 Master Guide

> **Evaluation Rubric Covered (100 Points · By Mentors)**
> 1. **Build Depth (50%)** — *The logic, data and fallbacks you built beyond the APIs*
> 2. **Live Reliability (20%)** — *Mentors use it themselves, off-script, and it holds up*
> 3. **Voice-First Flow (15%)** — *How much of the core task runs on voice*
> 4. **User Fit for Voice (15%)** — *A clear user, a real pain point, and why voice wins*

This document maps **every single module, algorithm, SQLite table, fallback path, safety check, test suite, and live demo flow** in `Parchi-pay-application` directly to the Round 1 mentor evaluation criteria.

---

## Table of Contents

1. [Executive Summary & Scorecard Strategy](#1-executive-summary--scorecard-strategy)
2. [Criterion 1: Build Depth (50%) — Logic, Data & Fallbacks Beyond APIs](#2-criterion-1-build-depth-50--logic-data--fallbacks-beyond-apis)
   - [2.1 Monorepo & Zero-Backend Architecture](#21-monorepo--zero-backend-architecture)
   - [2.2 Exact Integer-Paise & BigInt Settlement Engine](#22-exact-integer-paise--bigint-settlement-engine)
   - [2.3 Offline Hindi/Hinglish/Devanagari Voice Parser Pipeline](#23-offline-hindihinglishdevanagari-voice-parser-pipeline)
   - [2.4 All 4 Multi-Layer Fallback Chains](#24-all-4-multi-layer-fallback-chains)
   - [2.5 Mandi Guard Safety Engine & Jurisdiction Rules](#25-mandi-guard-safety-engine--jurisdiction-rules)
   - [2.6 On-Device SQLite Schema, Transactions & Double-Entry Ledger](#26-on-device-sqlite-schema-transactions--double-entry-ledger)
   - [2.7 Pakki Parchi Cryptography, Encrypted Backups & Verify Portal](#27-pakki-parchi-cryptography-encrypted-backups--verify-portal)
   - [2.8 Multi-Channel Payouts, Payment Clock & Print/Share](#28-multi-channel-payouts-payment-clock--printshare)
   - [2.9 Runtime Guards & Enforced Visual/Platform Invariants](#29-runtime-guards--enforced-visualplatform-invariants)
3. [Criterion 2: Live Reliability (20%) — Surviving Off-Script Mentor Testing](#3-criterion-2-live-reliability-20--surviving-off-script-mentor-testing)
   - [3.1 Off-Script Inputs Mentors Will Try (And Exact System Behaviour)](#31-off-script-inputs-mentors-will-try-and-exact-system-behaviour)
   - [3.2 Hardware, Network & Lifecycle Resilience](#32-hardware-network--lifecycle-resilience)
   - [3.3 Live Diagnostics & On-Device Self-Test](#33-live-diagnostics--on-device-self-test)
   - [3.4 Verified Automated Test Results](#34-verified-automated-test-results)
   - [3.5 Honest Boundaries & Watchouts Before Live Demo](#35-honest-boundaries--watchouts-before-live-demo)
4. [Criterion 3: Voice-First Flow (15%) — End-to-End Voice Coverage](#4-criterion-3-voice-first-flow-15--end-to-end-voice-coverage)
   - [4.1 How Much of the Core Task Runs on Voice](#41-how-much-of-the-core-task-runs-on-voice)
   - [4.2 Step-by-Step Voice UX Loop](#42-step-by-step-voice-ux-loop)
   - [4.3 Where Touch Intentionally Gates Money & Why](#43-where-touch-intentionally-gates-money--why)
5. [Criterion 4: User Fit for Voice (15%) — Persona, Pain Point & Why Voice Wins](#5-criterion-4-user-fit-for-voice-15--persona-pain-point--why-voice-wins)
6. [Live Demo Playbook & Mentor Q&A Cheat Sheet](#6-live-demo-playbook--mentor-qa-cheat-sheet)

---

## 1. Executive Summary & Scorecard Strategy

Parchi-Pay Android (**पर्ची-पे — BOLO. JAANCHO. PAKKA KARO.**) is an **offline-first native Android mandi settlement slip, double-entry khata, and cryptographic trust-pass application** built in React Native (Expo SDK 58, Hermes, TypeScript strict) with a shared deterministic core (`@parchi/core`).

**Why Parchi-Pay scores strongly across all 4 rubric dimensions:**
- **Build Depth (50%):** It is **not** a thin wrapper around an LLM or speech API. Every rupee is computed in **BigInt integer paise**; a **6-stage deterministic Hindi/Hinglish/Devanagari parser** (`1,896` lines in `parseDeal.ts` alone) handles number words, fractions, 29 rate-card deduction heads, ASR homophones, multi-line corrections, and strict ambiguity blocking. Persistence runs in an **on-device 15-table SQLite database** with double-entry accounting, **Ed25519 digital signatures** stored in Android Keystore, **AES-256-GCM encrypted backups**, **on-device AI4Bharat IndicConformer ONNX STT**, and **hybrid vector/keyword RAG** (`Ask Your Khata`).
- **Live Reliability (20%):** Designed for noisy mandi counters with flaky internet. It runs 4 independent fallback stacks (STT → AI4Bharat/Android Offline; Gemini → Local Parser; Hindi TTS → Phonetic Hinglish TTS; Vector RAG → BM25 Keyword + Deterministic SQLite Q&A), never guesses missing or ambiguous values, prevents short-edit farmer collisions (`Rajesh` ≠ `Ramesh`), and includes an on-device **Self-test** screen verifying Hermes math parity.
- **Voice-First Flow (15%):** Capture, domain ASR refinement, N-best hypothesis reranking, spoken missing-field follow-up prompts, voice corrections (`"bhav 4700 kar do"`, `"hamali hata do"`), voice rate-card custom head creation (`DarScreen`), full bilingual spoken read-back (`Sunao` & `Read-Back`), and voice Khata Q&A (`AskKhataCard`) all run on voice.
- **User Fit for Voice (15%):** Targets *arhtiyas* (mandi commission agents) and *munims* (counter clerks) settling 30+ farmers/day with dusty/busy hands and long queues — where one 5-second spoken Hinglish sentence replaces 15+ form taps, and spoken read-back builds instant trust with farmers.

---

## 2. Criterion 1: Build Depth (50%) — Logic, Data & Fallbacks Beyond APIs

### 2.1 Monorepo & Zero-Backend Architecture

| Workspace | Path | Responsibility |
|---|---|---|
| **`@parchi/core`** | `packages/core/src/` | Pure deterministic TypeScript engine: BigInt paise math, settlement engine, 29-head Indore rate card, double-entry ledger generator, greedy/equal UPI splitter, 3-layer Mandi Guard, jurisdiction compliance, Ed25519 Pakki Parchi crypto, AES-256-GCM backup crypto, Khata Q&A classifier, Gemini schema sanitizer, and full Hindi/Hinglish/Devanagari voice parser + TTS word generator. |
| **`@parchi/mobile`** | `apps/mobile/src/` | Expo SDK 58 / React Native 0.88.1 (Hermes, Android-only) app: 15-table on-device SQLite (`parchi.db` + per-trader workspace DBs), native `expo-speech-recognition` + `react-native-sherpa-onnx` AI4Bharat offline STT, `expo-speech` TTS with voice scoring & self-heal, `expo-print` A5/58 mm PDFs, `expo-camera` QR scanner, `expo-secure-store` Keystore signing keys, `expo-local-authentication` app lock, local RAG index. |
| **`@parchi/server`** | `apps/server/src/server.ts` | **Optional** lightweight Node HTTP proxy (`GET /health`, `POST /api/assist-parse`) for teams wanting `GEMINI_API_KEY` kept off the APK via `EXPO_PUBLIC_AI_BACKEND_URL`. The mobile app functions **100% offline without it**. |
| **Public Verifier** | `docs/verify/index.html` | Standalone static HTML verifier that decodes signed Pakki Parchi QR URLs (`?p=...&s=...`) and verifies Ed25519 signatures directly in any mobile browser (native WebCrypto Ed25519 with `@noble/ed25519` fallback), including a live **Simulate ₹100 Alteration** tamper test. |

---

### 2.2 Exact Integer-Paise & BigInt Settlement Engine

Files: `packages/core/src/money.ts`, `units.ts`, `settlement.ts`, `ratecard.ts`, `profiles.ts`

1. **Zero Floating-Point Money:**
   - All money is stored as integer **paise** (`₹4,650` = `465000`).
   - All weights are stored as integer **grams** (`42 q 30 kg` = `4,230,000` g).
   - `mulDivRound(a, b, d)` uses `BigInt(a) * BigInt(b)` with exact **half-up rounding** (`r * 2n >= den ? q + 1n : q`) so large values like `4,230,000 g × 465,000 paise` never lose precision.
   - `roundNearestRupee(paise)` rounds half-up at `50 paise` (`rem >= 50`).
   - `formatINR()` formats Indian digit grouping (`1,94,305.05`, `1,90,305`) independently of `Intl` quirks on Hermes.

2. **29-Head Rate Card & 7 Calculation Bases (`ratecard.ts`, `settlement.ts`):**
   - `DEFAULT_INDORE_RATE_CARD` (`rc_indore_sample_v1`) models **29 real mandi charge heads** (orders `1..23` and `25..30`, skipping 24):
     - Default active: `hamali` (₹8/q, farmer), `tulai` (₹2/q, farmer), `aadhat` (1% of gross, farmer in `demo`, **locked `buyer` in `mp`**), `bardana` (₹0/bag, farmer).
     - Pre-configured inactive heads ready for voice/rate-card activation: `mandi_fee`, `utarai`, `chhanai`, `bharai`, `warai`, `silai`, `ladai`, `thappi`, `dharmakanta`, `bora_wajan`, `karda`, `nami_katoti`, `sookha`, `namoona`, `rdf`, `kkf`, `vikas`, `cow_welfare`, `awaaz`, `kasar`, `munimi`, `dharmada`, `dalali`, `peshgi`, `gst_rcm`.
   - **7 Deduction Bases:**
     - Money bases: `per_quintal`, `percent_of_gross` (basis points, e.g. `150` = `1.5%`), `per_bag`, `flat`.
     - Weight bases: `per_bag_weight` (`grams/bag`), `percent_of_weight` (`bps` of gross weight), `flat_weight` (`grams`).
   - **Two-Pass Computation:** Weight-based deductions (`bora_wajan`, `karda`, `nami_katoti`, `sookha`, `namoona`) reduce `chargeableGrams = max(0, grams - weightDeductionGrams)` **first**, then `gross = lineAmount(bhavPaisePerQuintal, chargeableGrams)`, then money deductions are split into `deductions` (`bearer === 'farmer'`) vs `buyerCharges` (`bearer === 'buyer'`).
   - **Per-Commodity Overrides & Profile Locks:** `resolveHeadForCommodity` applies commodity-specific rate overrides; `applyProfileToRateCard` enforces profile locks (under `mp` profile, `aadhat` cannot be deducted from the farmer even if spoken or edited).
   - **Bag-Count Guard:** If any active `per_bag` (with `rate > 0`) or `per_bag_weight` head lacks `inputs.bags`, `computeSettlement` emits flag `bag_count_needed:<headKey>`, blocking confirmation.

3. **Mathematical Conservation Law (Property-Tested across 1,000 random cases):**
   - Every settlement satisfies:
     `gross - totalDeductions - cashPaid - payable + roundOff + carryForward === 0`
   - Sign convention: `roundOff = payable - balance` (negative if rounded down, e.g. `-5` paise; positive if rounded up, e.g. `+20` paise).
   - If `cashPaid > net`, `payable = 0`, `roundOff = 0`, and `carryForward = -balance` (carried into the farmer's Khata as advance receivable).

---

### 2.3 Offline Hindi/Hinglish/Devanagari Voice Parser Pipeline

Files: `packages/core/src/voice/` (`normalise.ts`, `numberWords.ts`, `numbers.ts`, `fuzzy.ts`, `lexicon.ts`, `darDictionary.ts`, `asrRefine.ts`, `farmerMatch.ts`, `parseDeal.ts`, `corrections.ts`, `conversation.ts`, `speakNumbers.ts`)

1. **6-Stage Deterministic Pipeline (`parseDeal.ts`):**
   `raw text` → `normaliseText (NFC + Devanagari digits ०–९ → 0–9)` → `tokeniseWithSpans (preserving exact char offsets)` → `segment tagging (commands, gram disambiguation, Dar heads, multi-word keywords, fillers, commodities, numbers)` → `slot filling` → `matchFarmer` → `ParsedDeal`

2. **Number & Fraction Grammar (`numbers.ts`, `numberWords.ts`):**
   - **0–99** in both Latin/Hinglish and Devanagari (`bayalis`, `बयालीस`, `chhiyalis`, `chhe`, `forty-two`, etc.).
   - **Indian multipliers:** `sau` (100), `hazaar` (1,000), `lakh` (1,00,000), `crore` (1,00,00,000), plus ASR slip recovery like `"पांच सो"` → `"पांच सौ"`.
   - **Fractions:** standalone (`aadha` 0.5, `dedh` 1.5, `dhai` 2.5) and prefix modifiers (`sava X` = `X + 0.25`, `saade X` = `X + 0.5`, `paune X` = `X - 0.25`, plus multiplier scaling like `sava sau` = 125, `saade teen hazaar` = 3,500, `paune chaar hazaar` = 3,750).
   - **Spoken decimals:** `"42 point 5"` / `"बयालीस पॉइंट पाँच"` → `42.5`.
   - **2-digit shorthand bhav:** `"rate chhiyalis pachaas"` → `46 * 100 + 50 = ₹4,650` (instead of dropping `pachaas` and parsing `₹46`).
   - **Confusable number tracking:** When `fromMic: true`, flags phonetically confusable Hindi numbers (`pandrah`/`pachaas`, `bees`/`tees`, `saath`/`sattar`, `chaar`/`chhe`, `saat`/`sau`, etc.) in `confusableWarnings`.

3. **Domain Dictionaries & Acoustic Refinement (`lexicon.ts`, `darDictionary.ts`, `asrRefine.ts`):**
   - `KEYWORD_LEXICON` + `MULTI_WORD_KEYWORDS` index 23 canonical mandi keywords and multi-word phrases (`"ke bhav se"`, `"bhav hai"`, `"bhav laga"`, `"mat lagao"`, `"hata do"`, `"ke bina"`, `"mandi shulk"`, etc.).
   - `DAR_HEAD_DICTIONARY` covers all **29 Rate Card heads** with Latin aliases, Devanagari aliases, and contextual homophones (e.g., `"हमारी"` → `हमाली`, `"दुलाई"`/`"तुलाय"` → `तुलाई`, `"आदत"`/`"अदालत"` → `आढ़त`, `"भाओ"`/`"बाव"` → `भाव`, `"लड़ाई"` → `लदाई`, while guarding `"vikas"` and `"peshgi"` so personal names or cash advances aren't misclassified without deduction context).
   - `asrRefine.ts` runs **22 unit/phonetic normalizations** (e.g. `कुंतल`/`कुवंटल`/`कवंटल`/`quental` → `क्विंटल`/`quintal`, `हम्माली` → `हमाली`, `पाच` → `पाँच`, `देपाल पुरवाले` → `देपालपुर वाले`, `पर्सेंट` → `प्रतिशत`, `X सो` → `X सौ`), **7 contextual head fixes**, and **`selectBestAsrHypothesis()`** which parses every N-best ASR alternative returned by Android `SpeechRecognizer` and picks the hypothesis producing the richest valid mandi structure (farmer +45, crop +30, weight +25, bhav +25, cash +10, deductions +8 each, unparsed -3 each).

4. **Transliteration-Tolerant, Collision-Safe Farmer Matching (`farmerMatch.ts`):**
   - Strips trailing honorifics (`ji`, `bhai`, `seth`, `kaka`, `dada`, `साहब`, etc.).
   - Transliterates Devanagari queries (`"रामलाल"`, `"राम लाल"`) into Latin with nukta/ZWJ cleanup and Latin phonetic normalization (`fuzzy.ts`), and supports joined-token matching (`"राम लाल"` → `ramlal`).
   - **Strict Anti-Collision Safety:** Requires `exact` token/prefix evidence to auto-select (`matchedFarmerId`). A fuzzy Damerau-Levenshtein distance of 1 is **only** considered for tokens of length `>= 5` and **never auto-selects** (`matchType: 'fuzzy'`). Thus `"Rajesh"` or `"Rakesh"` never silently resolves to `Ramesh`, `"Rohan"` never silently resolves to `Mohan`, and `"Ramlal"` without a village ties between Depalpur & Sanwer and blocks Confirm until disambiguated.

5. **Context-Sensitive Disambiguation & Unresolved Amount Blocking (`parseDeal.ts`):**
   - **`gram` vs `ग्राम`:** `"Kailash gram Depalpur"` (followed by non-numeric word) = village; `"Kailash ka gram 15 quintal"` (followed by number/unit) = commodity `chana`; `"250 gram namoona"` (preceded by number) = `gram_unit`.
   - **`bhada` & `pichhla baaki`:** Freight (`bhada 500`) and previous arrears (`pichhla 5000 baaki`) are explicitly captured into `unresolvedCharges` / `previousBalancePaise` and raise blocking `ambiguities` so they are never silently dropped.
   - **Unresolved numbers & bare numbers:** Any unconsumed numeric token sets `hasUnresolvedNumericTokens = true` and blocks Confirm; a bare number after commodity (`"Mohan ka soyabean 42, bhav 4650"`) asks `"क्विंटल है या किलो?"` and blocks Confirm.
   - **Inline Self-Corrections & Multi-Line Turns:** Handles `"bhav 4650 nahi 4700"`, `"nagad 3000 nahi 4000"`, `"bina hamali ke"`, `"nagad hata do"` (never reads `"do"` as ₹2!), `"43 quintal 20 kilo kar do"`, and multi-line deals inside `parseDeal()`.

6. **Conversational Transaction State Machine (`conversation.ts`):**
   - Implements **11 intents** (`NEW_TRANSACTION`, `CORRECT_FARMER`, `CORRECT_WEIGHT`, `CORRECT_RATE`, `CORRECT_ADVANCE`, `REMOVE_DEDUCTION`, `SET_DEDUCTION`, `ANSWER_CLARIFICATION`, `ASK_TRANSACTION_QUESTION`, `CONFIRM_TRANSACTION`, `CANCEL_TRANSACTION`), monotonic `draftVersion`, `readBackVersion` / `approvedVersion` invalidation on any edit, cancellation cleanup (never leaks old deal values into the next deal), and per-turn audit logging.

---

### 2.4 All 4 Multi-Layer Fallback Chains

This is one of the strongest "beyond the APIs" stories in the codebase:

| Stack | Primary Layer | Automatic Fallback 1 | Automatic Fallback 2 | Manual / Zero-Dependency Floor |
|---|---|---|---|---|
| **1. Speech-to-Text (`AajScreen.tsx`, `speech.ts`, `indicConformerOffline.ts`)** | Android built-in `SpeechRecognizer` (`expo-speech-recognition`, `continuous` on Android 13+, domain `contextualStrings`, N-best reranking) | On `client` error with empty transcript: auto-retry in compatibility mode (`continuous: false`, no contextual strings) | On `network` / `service-not-allowed` / `busy` / `audio-capture` / `language-not-supported` / `client`: auto-handoff to **AI4Bharat IndicConformer** (189 MB int8 ONNX via `react-native-sherpa-onnx` + 60s PCM buffer + quiet-mic RMS gain boost) **or** Android Offline Speech Pack (`requiresOnDevice: true`) | Keyboard typing, **Wispr Flow** / Gboard voice keyboard, or 6 one-tap **Sample Bolis** (`SAMPLE_BOLIS`) |
| **2. Deal Structuring (`AajScreen.tsx`, `assist.ts`, `parseDeal.ts`)** | When `llmConfigured` (`EXPO_PUBLIC_AI_BACKEND_URL` or `EXPO_PUBLIC_GEMINI_API_KEY`): **Gemini 3.5 Flash-Lite** (`temperature: 0`, 4,000 ms timeout, PII redacted via `redactPiiForAi`, validated by Zod + `sanitizeAssistSuggestion`, relative corrections like `"+200"` supported) | On timeout, 5xx, network offline, or invalid JSON/schema: clears prior `[AI]` overrides and runs **deterministic offline `parseDeal()`** immediately (also runs live on every keystroke at 120 ms debounce) | Unresolved fields trigger 1-tap quick-select chips (`bhavQuickOptions` using 7-day average, weights `2/5/10/20/50 q`, top commodities/farmers) + inline **Add Farmer** / **Add Crop** | Full manual cell editing in `ReviewTable` (source tagged `[haath se]`) |
| **3. Spoken Read-Back TTS (`readback.ts`, `speakNumbers.ts`)** | `expo-speech` with `hi-IN` (`language: 'hi'` to avoid Android `IllformedLocaleException`), scoring local voices (preferring `Enhanced` / `-local` / neural `hie`/`hid`/`hia`, rejecting `-null` and `-network` stubs) | If `hi-IN` voice fails (`onError`) OR silently skips Devanagari (`elapsedMs < max(150, devaCount * 20)`): marks `runtimeHindiBlocked = true` and **self-heals by replaying phonetic Hinglish via `en-IN`** | If specific voice ID fails, retries with system default voice (`forceOmitVoice = true`) | Visual `CheckStrip` + itemized `ReviewTable` + `ConfirmSheet` |
| **4. Ask Your Khata Q&A (`khataQa.ts`, `rag/`)** | Hybrid RAG: builds SQLite chunks in `rag_index` (farmer summaries, last 50 slips, pending payouts, 7-day summaries) → embeds via Gemini `text-embedding-004` (with automatic fallback to `embedding-001`) → cosine + keyword + recency reranking (`0.60*sem + 0.25*kw + 0.15*recency`) → Gemini Q&A | If offline / no API key / embed fails: falls back to **BM25-style `keywordScore` + `recencyWeight`** (`0.50*kw + 0.50*recency`) | If Gemini Q&A fails/unavailable: falls back to **deterministic `parseKhataQuery()` + direct SQLite queries** across 6 intents (`TODAY_COUNT`, `FARMER_BALANCE`, `PENDING_PAYMENTS`, `TODAY_CASH_GIVEN`, `WEEKLY_SUMMARY`, `TODAY_VS_YESTERDAY_PAYOUT`) | Interactive `KhataScreen` ledger + `PaymentClockCard` + `HisaabScreen` Roj-naama |

---

### 2.5 Mandi Guard Safety Engine & Jurisdiction Rules

Files: `packages/core/src/mandiGuard.ts`, `packages/core/src/jurisdiction.ts`, `apps/mobile/src/data/draft.ts`, `apps/mobile/src/components/MandiGuardCard.tsx`

- **3-Layer Mandi Guard (`evaluateMandiGuard`):**
  1. **Layer 1 — Speech Transparency:** Explicitly sets `acousticConfidenceAvailable: false` (never fabricates fake confidence percentages when Android doesn't supply them) and raises overridable `speech_confusable_numbers` alerts when phonetic confusables appear via mic.
  2. **Layer 2 — Parse Confidence:** **Non-overridable hard blocks** (`severity: 'block'`, `overridable: false`) for missing required fields (`farmer`, `commodity`, `weight`, `bhav`), uncertain/multi-candidate farmer (`parse_uncertain_farmer`), `bhada`, `previous_balance`, bare numbers, or `unresolved_amount`. Overridable warning (`parse_fuzzy_tokens`) for fuzzy token matches.
  3. **Layer 3 — Business Rules:**
     - `biz_bag_count_needed` (**hard block**, non-overridable).
     - `biz_unusual_high_weight` (> 1,000 quintals) / `biz_unusual_low_weight` (< 5 kg).
     - `biz_bhav_outlier` (> 25% off firm's 7-day average when `count >= 2`).
     - `biz_possible_duplicate` (confirmed slip today for same farmer + commodity within ±1 kg).
     - `biz_excessive_ded_<key>` (single deduction > 10% of gross) & `biz_excessive_total_ded` (total deductions > 20% of gross).
     - `biz_negative_payable_carry_forward` (cash advance exceeds net proceeds).
     - `biz_mp_farmer_aadhat_caution` (warns when farmer-side `aadhat` is active under Demo profile, referencing **MP Krishi Upaj Mandi Adhiniyam Sections 32, 36, 37**).
- **Jurisdiction Config & Audit Trail (`jurisdiction.ts`):**
  - Tracks `stateCode`, `mandiName`, `businessRole` (`arhtiya`, `licensed_trader`, `fpo`, `processor`), `paymentDeadlineHours` (default `24`), `applicableUnits`, `chargePolicy` (`buyer_commission_strict` vs `custom_editable`), `legalVerifiedByOperator`, and explicit non-legal-advice notices.
  - Every settings change, rate card update, override, settlement confirmation, void, payout chunk update, farmer ack, and encrypted backup is recorded in SQLite `audit_log`.

---

### 2.6 On-Device SQLite Schema, Transactions & Double-Entry Ledger

Files: `apps/mobile/src/data/migrations.ts`, `db.ts`, `adapters/ExpoSqliteAdapter.ts`, `adapters/BetterSqliteAdapter.ts`, `repo/auth.ts`, `services/confirm.ts`, `services/void.ts`, `services/chunks.ts`, `packages/core/src/ledger.ts`

- **Database Engine:** `expo-sqlite` (`PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON`) on Android; `BetterSqliteAdapter` (`better-sqlite3` with `node:sqlite` `DatabaseSync` fallback) in Vitest so the **exact same repository code** runs in Node tests.
- **Multi-Account Local Workspace Isolation (`auth.ts`):** Auth DB (`parchi.db`) stores `trader_accounts` with salted PBKDF2-SHA256 (`5,000` iterations, constant-time byte XOR compare in `verifyAccountSecret`) plus a seeded Demo account (`9826000000` / PIN `1234`). Each trader account gets an isolated workspace DB (`parchi_ws_demo.db` or `parchi_ws_<id>.db`), and `draft.ts` scopes persisted drafts per account in `expo-sqlite/kv-store`.
- **15 Tables in `migrations.ts`:**
  1. `settings`
  2. `farmers`
  3. `rate_cards`
  4. `slip_counters` (atomic per-day `ON CONFLICT DO UPDATE` gapless `PP-YYMMDD-NNN`)
  5. `settlements` (`confirmed` / `void`, `supersedes`, `superseded_by`, `verify_code`)
  6. `payout_chunks`
  7. `ledger_entries` (double-entry `book IN ('farmer', 'day')`, `dr`, `cr`)
  8. `utterances`
  9. `audit_log`
  10. `trader_accounts`
  11. `trusted_issuer_keys`
  12. `pakki_records`
  13. `chunk_meta` (extended payment states, channels, masked bank beneficiary, cash receipts)
  14. `custom_commodities`
  15. `rag_index` (chunks + optional 768-d embedding JSON)
- **Atomic `confirmSettlement` Transaction (`confirm.ts`):**
  Inside **one exclusive transaction**, it validates the farmer, validates `supersedes` target, increments `slip_counters`, runs `computeSettlement`, rejects `bag_count_needed`, **cross-checks `expectedPayablePaise` (throws 409 `payable_mismatch` on drift)**, validates multi-recipient sums, computes `verifyCode`, inserts `settlements`, `payout_chunks`, `chunk_meta`, generates & signs `pakki_records`, writes `audit_log`, posts double-entry `ledger_entries` (`postLedger` — farmer book + day book, keeping `buyerCharges` cleanly in `buyer_receivable` vs `aadhat_income` without touching farmer balance), logs `utterances`, and links `superseded_by`. Any failure rolls back everything atomically.

---

### 2.7 Pakki Parchi Cryptography, Encrypted Backups & Verify Portal

Files: `packages/core/src/pakkiParchi.ts`, `canonical.ts`, `backupCrypto.ts`, `apps/mobile/src/data/signingKeys.ts`, `backup.ts`, `repo/verify.ts`, `repo/csvImport.ts`, `docs/verify/index.html`

1. **Ed25519 Signed Pakki Parchi (`pakkiParchi.ts`, `signingKeys.ts`):**
   - Uses `@noble/ed25519` v3 + `@noble/hashes/sha2.js` (`sha512` & `sha256`) so RFC 8032 signatures run identically in Hermes, Node, and browser.
   - Firm private keys are generated on-device and stored in **Android Keystore (`expo-secure-store`)** under `parchi_firm_ed25519_sk_v1` (never exported in backups, never put in QR URLs). Public keys register in `trusted_issuer_keys` with status `active | rotated | revoked`.
   - **PII-Minimised QR Payload:** `PakkiParchiPayload` (`schemaVersion: 1`) includes firm metadata, keyId, publicKeyB64Url, farmer display name/village (**never phone or UPI VPA**), produce, weight, rate, itemized deductions, buyer charges, payable, status, and `supersedes`/`supersededBy`.
   - Encoded as `https://jay-dosi.github.io/Parchi-Pay-app/verify/?p=<base64url>&s=<sigB64Url>`.
   - **Void Re-Signing (`void.ts`):** Voiding a slip re-signs `pakki_records` with `status: 'void'` and `paymentStatusSummary: 'VOID'` so old QR links cannot masquerade as valid if re-checked.
   - **Tamper & Key-Status Checks:** `verifyPakkiParchi` rejects tampered fields (`invalid_signature`), unknown keys (`unregistered_issuer`), mismatched public keys (`key_mismatch`), and revoked keys (`revoked_key`).
   - **Farmer Actions:** Persists `unacknowledged | acknowledged | discrepancy_reported` + notes in `pakki_records` and `audit_log`.
   - **Legacy/Short Verify Code:** Also computes 8-char uppercase SHA-256 `verifyCode` over `canonicalJson(settlementVerifyPayload(s))` matching Golden Case 1 vector `18819288`.

2. **Authenticated Encrypted Backups (`backupCrypto.ts`, `backup.ts`):**
   - Plaintext JSON backup (`version: 1`) + password-encrypted envelope (`parchi-encrypted-backup-v1`) using **PBKDF2-SHA256 (100,000 iterations, 16-byte random salt)** + **AES-256-GCM (12-byte random nonce, AAD `'parchi-encrypted-backup-v1'`)** via `@noble/ciphers` & `@noble/hashes`. Wrong passphrase or 1-bit tamper throws `encrypted_restore_failed` without touching SQLite.

3. **CSV Safety (`csv.ts`, `csvImport.ts`):**
   - Exports use RFC-4180 escaping, UTF-8 BOM (`\uFEFF`) for Excel Devanagari compatibility, and formula-injection prefixing (`'` before `=`, `+`, `-`, `@`).
   - Farmer CSV import (`previewFarmerCsvImport` / `commitFarmerCsvImport`) validates 10-digit phones and non-negative balances, skips duplicates by `nameEn|village` without overwriting existing farmers, and posts opening balances / existing advances directly into `ledger_entries`.

---

### 2.8 Multi-Channel Payouts, Payment Clock & Print/Share

Files: `packages/core/src/payout.ts`, `payment.ts`, `apps/mobile/src/data/services/chunks.ts`, `repo/paymentClock.ts`, `screens/slip/PayoutPanel.tsx`, `share/slipHtml.ts`, `share/whatsapp.ts`

- **Payout Splitting (`payout.ts`):** `greedy` or `equal` whole-rupee chunking under `upiCapPaise` (default `₹1,00,000`), plus multi-recipient splits (`buildRecipientPayoutPlan`) supporting UPI or Bank per recipient.
- **7 Explicit Payment States (`payment.ts`):** `PENDING`, `INITIATED`, `MANUALLY_MARKED_PAID`, `UTR_RECORDED`, `RECONCILED`, `FAILED`, `PARTIALLY_PAID` across 6 channels (`upi`, `neft`, `rtgs`, `bank`, `cash`, `other`).
- **Payment Honesty Disclosures:** UI explicitly states that opening a UPI app (`Linking.openURL` inside `try/catch`, never `canOpenURL` due to Android 11+ visibility) only marks `INITIATED` (never "Payment successful"), manual UTR is not automated bank proof, and splitting UPI does not bypass bank/NPCI daily limits.
- **Bank & Cash Safety:** Validates 9–18 digit account numbers and 11-char IFSC (`^[A-Z]{4}0[A-Z0-9]{6}$`), storing only masked `XXXX1234` in `bank_beneficiary_json`; records cash operator + timestamp + acknowledgement note in `cash_receipt_json`.
- **Payment Clock (`paymentClock.ts`, `PaymentClockCard.tsx`):** Tracks all confirmed slips with `remainingPaise > 0`, computes `hoursElapsed`, `isDueToday`, `isOverdue` against `jurisdiction.paymentDeadlineHours`, and generates bilingual **EOD Unpaid Settlement Reports** shareable via Android Share.
- **Printing & Sharing (`slipHtml.ts`, `SlipScreen.tsx`, `whatsapp.ts`):** Generates A5 (`420 × 595 pt`) and 58 mm thermal (`164 pt` width, dynamic height) PDFs with cached base64 `@font-face` (`IBMPlexMono` + `NotoSerifDevanagari`) and inline `<svg>` verify QR; also exports 2x PNG via `react-native-view-shot` and formatted WhatsApp messages (`whatsapp://send` → `https://wa.me` → Android system share sheet fallback).

---

### 2.9 Runtime Guards & Enforced Visual/Platform Invariants

- **`runtimeGuard.ts`:** Verifies `BigInt`, Latin NFC normalization, Devanagari NFC normalization, `Array.prototype.at`, and `Object.fromEntries` before rendering the app; fails loudly with a diagnostic screen rather than mis-parsing.
- **IST Date Guard (`config.ts`):** Fixed `UTC + 5:30` offset (`new Date(date.getTime() + 330 * 60000).toISOString().slice(0, 10)`) avoids Hermes `Intl` timezone bugs.
- **App Hardening (`app.config.ts`, `scripts/check-bans.mjs`):** `withDisableForceDark` sets `android:forceDarkAllowed="false"` so OEM dark mode never inverts warm-paper colors; `withSherpaOnnxConfig` configures ProGuard keep rules; `check-bans.mjs` runs in `npm test` over all `89` source files banning gradients, blurs, shadows, elevation > 0, emojis, blue/purple/teal hexes, `canOpenURL`, and external UI/icon kits.

---

## 3. Criterion 2: Live Reliability (20%) — Surviving Off-Script Mentor Testing

Mentors will deliberately go **off-script**—speaking out of order, mixing languages, mumbling numbers, naming unknown farmers, leaving fields out, toggling Airplane Mode, or hitting Back mid-flow. Here is how the app holds up.

### 3.1 Off-Script Inputs Mentors Will Try (And Exact System Behaviour)

| What a Mentor Might Say / Do | Code Behaviour | Live Result |
|---|---|---|
| **Word order scrambled:** `"42 quintal soyabean Ramlal Depalpur wale ka, 4650 rupaye quintal, 8 rupaye hamali, nagad mein 5000"` or `"bhav hai 4700, 10 quintal gehu Mohan ka"` | `parseDeal.ts` scans order-independently (commodity → farmer before `of`/commodity or fallback after weight/bhav → weights → forward/reverse bhav → forward/reverse deductions → cash). | Extracts every slot accurately regardless of order. |
| **Unknown farmer with similar name:** `"Rajesh ka soyabean 10 q, bhav 4500"` or `"Rohan ka gehu 10 q, bhav 2550"` | `farmerMatch.ts` blocks silent DL=1 auto-selection on names (`matchType !== 'exact'`). | Does **not** select Ramesh or Mohan; shows missing-farmer prompt + `+ Add Farmer` button; **Confirm disabled**. |
| **Ambiguous farmer:** `"Ramlal ka soyabean 10 quintal, bhav 4650"` *(two Ramlals in seed)* | `matchFarmer` returns `matchedFarmerId: undefined` and `candidates: [Depalpur, Sanwer]`. | Shows 1-tap disambiguation chips (`Ramlal Patidar (Depalpur)` vs `Ramlal Verma (Sanwer)`); **Confirm disabled** until picked. |
| **Bare number with no unit:** `"Mohan ka soyabean 42, bhav 4650"` | Step 9 of `parseDeal.ts` flags `ambiguities` (`field: 'weight'`), `hasWeightAmbiguity = true`. | Asks `"42 क्विंटल है या किलो?"`, leaves weight blank, shows 1-tap weight chips (`2 q`, `5 q`, `10 q`, `20 q`, `50 q`), **Confirm disabled**. |
| **Multiple bare numbers:** `"Mohan ka soyabean 2 4650 8 5000"` | Step 11 flags `hasUnresolvedNumericTokens = true` with indexed `parse_ambig_unresolved_amount_<n>` IDs. | `MandiGuard` blocks Confirm (`canProceed = false`) with zero duplicate-key crashes. |
| **Extra unconfigured charge / arrears:** `"bhada 500"` or `"pichhla 5000 baaki"` | Step 6 / Step 8.5 capture into `unresolvedCharges` / `previousBalancePaise` and emit blocking `ambiguities`. | Never silently dropped; surfaces clear Hindi/English alert and blocks Confirm until resolved/removed. |
| **2-digit shorthand rate:** `"Mohan ka soyabean 10 quintal, rate chhiyalis pachaas"` | Step 5 of `parseDeal.ts` combines two-part integers `46` + `50` → `4650` (tagged fuzzy). | Resolves `₹4,650/q` instead of `₹46/q`. |
| **Negative / removal phrases:** `"nagad hata do"`, `"bina hamali ke"`, `"tulai mat lagao"` | `corrections.ts` and `parseDeal.ts` check removal **before** scanning numbers (`"do"` in `"hata do"` never becomes ₹2); `"bina"` prefix & `"ke bina"` supported. | Cleanly zeros cash advance / marks deduction removed. |
| **Inline self-correction:** `"bhav 4650 nahi 4700"` or `"nagad 3000 nahi 4000"` | `parseDeal.ts` & `corrections.ts` detect `nahi` pivot and overwrite with replacement number. | Uses `₹4,700` / `₹4,000` (not `4650` or `7000`). |
| **Compound weight correction:** `"43 quintal 20 kilo kar do"` | `corrections.ts` accumulates all `<n> quintal` + `<m> kilo` pairs. | Sets `43.20 q` (`4,320,000 g`), never drops the `20 kg`. |
| **Noisy ASR homophones:** `"हमारी 8"`, `"दुलाई 2"`, `"आदत 1%"`, `"अदालत 1 प्रतिशत"`, `"भाओ 4650"`, `"पांच सो"`, `"गेहू"` | `asrRefine.ts` + `darDictionary.ts` + `numbers.ts` normalize contextual mandi terms without altering personal names. | All slots resolve accurately even from raw offline ASR output. |
| **Conversational filler noise:** `"haan toh matlab achha um Mohan ka soyabean 10 quintal aur bhav 4650"` | `FILLER_WORDS` + `PARCHI_COMMAND_FILLER_PHRASES` (`"पक्की पर्ची बना दो"`) + misheard Munim address guard (`"पूनम जी ..."`). | Fillers consumed cleanly without polluting farmer or unparsed chips. |
| **Missing UPI VPA (e.g. Babulal):** Confirming a slip for `f_11_babulal_hatod` | `canDeferPayoutDestination` allows confirming `upi` slip without VPA upfront; `PayoutPanel` prompts **Save VPA** or switches to Cash/Bank. | Never blocks weighing/slip creation just because farmer hasn't shared UPI ID yet. |

---

### 3.2 Hardware, Network & Lifecycle Resilience

1. **Airplane Mode Mid-Session:**
   - If Phone Mic (`SpeechRecognizer`) throws `network` / `service-not-allowed`, `AajScreen` automatically hands off (`180 ms` delay) to **AI4Bharat IndicConformer** (if downloaded) or Android Offline Pack—without freezing the UI.
   - If Gemini 3.5 Flash-Lite times out (`4,000 ms`) or fails offline, `AajScreen` immediately clears stale `[AI]` fields and applies deterministic `parseDeal()` offline.
   - If Hindi TTS fails or silently skips Devanagari (`< 20 ms/char`), `readback.ts` automatically falls back to phonetic Hinglish over `en-IN`.
2. **Stale Read-Back / Stale Approval Protection (`AajScreen.tsx` lines 358–390):**
   - Any mutation to transcript or any manual field immediately stops active `expo-speech` playback (`stopReadback()`), bumps `draftVersion`, and clears `readBackVersion = null` so stale approvals cannot carry over.
3. **Process Death & Back-Button Protection:**
   - Every keystroke/recipient edit persists immediately to `expo-sqlite/kv-store` (`draft.ts`) scoped by trader account; active navigation route also persists (`ROUTE_KEY`).
   - Hardware Back on `Aaj` with an unsaved draft requires double-press within `2s` (`"Dobara dabayen: bahar"` toast); Back on `Slip` navigates to `Aaj`; Back on `Khata` detail returns to list.
4. **Permissions Denied Gracefully:**
   - Denying `RECORD_AUDIO` shows a clear bilingual banner + **Open App Settings** button while typing, Wispr Flow/Gboard dictation, and Sample Bolis continue working.
   - Missing `CAMERA` permission on `VerifyScreen` shows a toast while manual `Slip No + Verify Code` and pasted QR URL verification still work.
5. **Android 11+ Intent Safety:**
   - Never uses `Linking.canOpenURL` (enforced by `check-bans.mjs`). Wraps `Linking.openURL` in `try/catch` with instant fallbacks: UPI → **Copy VPA** button; WhatsApp `whatsapp://send` → `https://wa.me` → Android Share Sheet.

---

### 3.3 Live Diagnostics & On-Device Self-Test

- **In-App Self-Test (`Hisaab → स्व-जाँच / Self-test`, `apps/mobile/src/selfTest.ts`):**
  Runs directly under **Hermes** on the phone with zero laptop connection and prints PASS/FAIL for:
  1. `runtimeGuard` (5 checks: `BigInt`, Latin NFC, Devanagari NFC, `Array.at`, `Object.fromEntries`)
  2. **Golden Cases 1 to 6** (payable, `roundOff`, `carryForward`, UPI chunking, `mp` buyer-borne aadhat)
  3. **10 Parser Utterances** (Latin headline, Devanagari headline, Hinglish number words, missing bhav, bare number weight, Ramlal disambiguation, bardana bags, mic confusable warning, Devanagari lakh/hazar, percent override)
  4. **Verify Code Vector** (`verify-vector.json` → `18819288`)
  5. **Full SQLite Round-Trip** (seed, confirm, read, verify, void, backup export & atomic restore)
- **Live USB Log Streaming (`npm run usb:logs`):**
  Streams tagged logs (`[VoiceRecognition]`, `[AI4Bharat]`, `[STT→Gemini]`, `[MandiGuard]`, `[KhataRAG]`, `[ReadBack]`) for instant debugging during rehearsal.

---

### 3.4 Verified Automated Test Results

Executed directly against the workspace after all edits:
- **`npm run typecheck`** (`@parchi/core`, `@parchi/mobile`, `@parchi/server`): **PASS** (`0` TypeScript strict errors).
- **`npm test`** (Vitest + `scripts/check-bans.mjs`): **PASS** — **`22` test files, `124` tests passed** + **Ban check passed (`89` files checked)**.
  - Includes `settlement.golden.test.ts` (7), `settlement.property.test.ts` (1,000 random conservation cases), `payout.test.ts` (500 random cases across greedy/equal), `ledger.test.ts` (3), `numbers.test.ts` (4), `fuzzy.test.ts` (2), `parseDeal.test.ts` (22), `parserRegression.test.ts` (25), `corrections.test.ts` (6), `conversation.test.ts` (2), `mandiGuard.test.ts` (4), `jurisdictionPayment.test.ts` (3), `pakkiParchi.test.ts` (4), `darDictionary.test.ts` (5), `asrRefine.test.ts` (5), `api.test.ts` (7), `assist.test.ts` (5), `budget.test.ts` (1), `ledger.integration.test.ts` (1), `parity.test.ts` (4), `platformFeatures.test.ts` (5), `apps/server/test/server.test.ts` (3).
- **`npm run test:components`** (Jest + React Native Testing Library): **PASS** — **`1` test suite, `18` tests passed** (`apps/mobile/__tests__/components/parchi.test.tsx`).

---

### 3.5 Honest Boundaries & Watchouts Before Live Demo

Being upfront about exact boundaries prevents surprises if a mentor inspects the code or pushes an edge case:

1. **Multi-Line Follow-Up vs `Turn +` in `AajScreen`:**
   - In `packages/core/src/voice/parseDeal.ts`, multi-line parsing merges both correction lines (`isCorrectionUtterance`) AND non-correction follow-up lines (`"bhav 4650"` or `"gaon Depalpur"`).
   - However, in `AajScreen.tsx` (lines 1051–1110), the live `useMemo` iterates lines `1..N` checking `if (isCorrectionUtterance(line))`—meaning if you type a **non-correction** phrase without `kar do` / `gaon` into the `Turn +` bar (e.g. just `"4650"` instead of `"bhav 4650 kar do"`), use the **Turn + mic button** (which appends space-separated via `followUpPendingRef`) or type `"bhav 4650 kar do"` / `"gaon Depalpur"` so `isCorrectionUtterance` triggers cleanly!
2. **`MandiGuardCard` & `processConversationTurn` Wiring:**
   - `evaluateMandiGuard` **is** live in `AajScreen.tsx` (gating `canConfirm`, `ConfirmSheet`, and logging alerts), and `ReviewTable` renders missing flags and `sanityWarnings`. Meanwhile, the standalone `MandiGuardCard.tsx` component (which renders per-alert `Acknowledge & Log Override` buttons) and `processConversationTurn` (11-intent conversation state machine in `conversation.ts`) are built and unit/component-tested, while `AajScreen.tsx` currently uses `ConfirmSheet` + `draftVersion`/`readBackVersion` + `Turn +`.
3. **Device-Tested Scope:**
   - Android SDK / Maestro CLI were not present in the local Windows build environment, so physical-device testing of live `SpeechRecognizer`, AI4Bharat 189 MB download, `expo-print`, `expo-camera`, and `docs/verify/index.html` over HTTPS must be checked on your USB Android phone before evaluation.
4. **Public Verification URL (`docs/verify/index.html`):**
   - QR URLs point to `https://jay-dosi.github.io/Parchi-Pay-app/verify/?p=...&s=...`. Ensure GitHub Pages is enabled for `docs/` on `main` if scanning with a *second* phone's stock camera; otherwise, scanning inside Parchi-Pay's own **Verify** tab works **100% offline**.
5. **`AskKhataCard` Mic Mode:**
   - `AskKhataCard.tsx` uses single-shot `ExpoSpeechRecognitionModule` (does not invoke the AI4Bharat offline WAV fallback that `AajScreen` uses). In Airplane Mode without an Android offline Hindi pack, type or tap the 6 sample questions in `AskKhataCard`.
6. **Cloud Sync Disabled:**
   - `syncEngine.ts` and `supabaseClient.ts` intentionally return `'Cloud sync is disabled'` (`isSupabaseConfigured() === false`). All persistence is strictly local SQLite + exportable encrypted backups.

---

## 4. Criterion 3: Voice-First Flow (15%) — How Much of the Core Task Runs on Voice

### 4.1 How Much of the Core Task Runs on Voice

Almost the entire counter workflow—from **capture → disambiguation prompt → correction → rate-card custom charge → farmer read-back → Khata query**—can run on voice without touching a form keyboard:

| Core Task Stage | Voice Support | Implementation Details |
|---|---|---|
| **1. Deal Dictation (Primary Capture)** | **100% Voice** | Prominent **Voice Hero Stage** (`mic-hero-btn`) at the very top of `AajScreen` (above transcript and review table). Supports **Hold-to-Speak** (`>= 350 ms` push-to-talk) AND **Tap-to-Start / Tap-to-Stop**, **8-second silence auto-stop watchdog**, `expo-keep-awake`, animated level bar (`ListeningWave`), `hi-IN` / `en-IN` pill, and `Phone Mic` / `Offline` pill. |
| **2. Domain Biasing & Transcript Repair** | **Automatic** | Passes 50+ mandi terms + all registered farmer names/villages as `contextualStrings`; runs N-best `selectBestAsrHypothesis` + `refineMandiTranscript` on every final result; mirrors live matched/fuzzy/unparsed spans in `TranscriptMirror`. |
| **3. Missing-Field Spoken Follow-Up** | **Voice Output + Voice Reply** | When STT ends with missing required slots (`farmer`, `commodity`, `weight`, `bhav`), `promptMissingFollowUp()` automatically speaks the exact question in Hindi/English (e.g. *"किसान कौन है?"*, *"भाव क्या है?"*) and arms `followUpPendingRef` so the next mic tap appends cleanly. |
| **4. Corrections & Multi-Turn Updates** | **Voice + Turn+ Bar** | Flow B phrases (`"bhav 4700 kar do"`, `"hamali hata do"`, `"nagad 5000 kar do"`, `"gaon Depalpur"`) and inline self-corrections (`"bhav 4650 nahi 4700"`, `"bina hamali ke"`). Dedicated `Speak` mic button sits right inside the `Turn +` bar. |
| **5. Custom Rate-Card Charge Creation** | **Voice-Capable** | `DarScreen` (`toggleCustomSpeech`) lets the trader speak a new charge like `"local cess 2 percent farmer"` to auto-fill charge name, basis (`percent_of_gross` / `per_quintal` / `per_bag` / `flat` / weight bases), rate, and bearer (`farmer` / `buyer`). |
| **6. Farmer Verification Read-Back** | **100% Voice (Bilingual)** | **Sunao** (`CheckStrip`) reads Weight, Rate, Payable. **Read-Back (`हिसाब सुनें`)** speaks the full 8-part itemized calculation (Farmer + Village, Crop + Weight, Rate + Gross, itemized farmer deductions + basis, buyer-borne notice, cash advance, net payable + channel, confirmation question) in Devanagari Hindi, with automatic phonetic Hinglish self-heal if the phone lacks a Hindi TTS pack. |
| **7. Ledger & Day-Book Q&A** | **Voice Input + Voice Answer** | `AskKhataCard` has a dedicated mic button (`"Aaj kitni parchi bani?"`, `"Mohan ka kitna baaki hai?"`, `"Kiski payment pending hai?"`) and reads the answer aloud via `speakPrompt()`. |

### 4.2 Step-by-Step Voice UX Loop

1. **Tap or Hold Orb** → `Sun raha hai` + live RMS/volume wave + screen stays awake.
2. **Speak naturally** (Hindi, Hinglish, or English; any word order). Interim text streams live; final N-best hypotheses rerank against mandi grammar.
3. **Visual Mirror + Live Settlement** → `TranscriptMirror` highlights matched vs fuzzy vs unparsed spans; `CheckStrip` shows **Tol**, **Bhav**, and **Dene hain** in large mono numerals; `ReviewTable` tags each cell (`[boli se]`, `[dar-patra se]`, `[AI se]`, `[haath se]`).
4. **Auto-Prompt if Incomplete** → App speaks the first missing item aloud; user taps mic again to answer.
5. **Read-Back to Farmer** → Trader taps **हिसाब सुनें (Read-Back)** so the farmer hears every rupee and deduction aloud before sealing. Editing any field immediately halts TTS and invalidates `readBackVersion`.

### 4.3 Where Touch Intentionally Gates Money & Why

- **Final Confirmation (`पक्का करो` / `ConfirmSheet`):** Intentionally requires an explicit tap (and repeats Tol / Bhav / Payable in `ConfirmSheet` when warnings/settings require) so background mandi chatter can never accidentally commit an immutable ledger entry.
- **UPI PIN / Bank UTR / QR Scan / Print-Share:** Handled via explicit taps and Android's native UPI/Print/Share intents, maintaining strict financial accountability.

---

## 5. Criterion 4: User Fit for Voice (15%) — Persona, Pain Point & Why Voice Wins

### Who Is the User?
- **Primary User:** The **Arhtiya** (mandi commission agent) and his **Munim** (counter clerk) operating a grain/produce counter in an Indian agricultural *mandi* (e.g., Krishi Upaj Mandi, Indore), settling **30 to 100+ farmers per day** during peak harvest.
- **Secondary User:** The **Farmer (*Kisaan*)** standing across the counter waiting for an accurate slip, transparent deductions, and timely payment.

### What Is the Real Pain Point?
1. **Hands & Eyes Occupied:** At the auction counter, the munim holds weighbridge slips, grain samples, cash bundles, and physical registers while a queue of farmers crowds the desk. Typing into multi-screen mobile forms is slow and error-prone.
2. **Complex, Error-Prone Mandi Math:** Every deal combines quintal + kilo weights, fluctuating auction rates (*bhav*), 4 to 29 different charge heads (*hamali, tulai, aadhat, bardana, karda, nami*) across 7 bases (per quintal, per bag, % of gross, flat, weight cuts), half-up rounding (*kasar*), and prior cash advances (*nagad / peshgi*). Manual calculator math causes disputes and late-night *khata* rewrites.
3. **Language & Literacy Barrier:** Munims think and speak in **code-switched Hindi/Hinglish/Malwi** (`"bayalis quintal tees kilo"`, `"chhiyalis pachaas"`, `"saade teen hazaar nagad"`), not rigid English SaaS forms.
4. **Mistrust & Payment Friction:** Farmers fear silent deductions or altered slips; large payouts exceed ₹1,00,000 UPI limits; mandi sheds frequently have weak or zero cellular data.

### Why Voice Wins Here (Over Typing, Forms, or Generic Chatbots)
- **6× Faster Capture:** One 5-second spoken sentence fills **farmer, village, commodity, weight, bhav, custom deductions, and cash advance** simultaneously, replacing 15+ taps across dropdowns and numeric pads.
- **Voice as a Two-Way Trust Loop (Not Just Input):** The munim speaks the deal *in*, and the app speaks the complete itemized calculation *back out* (`buildFullReadBackSpeech`) to the farmer in Hindi before sealing—eliminating arithmetic suspicion at the counter.
- **Built for Real Mandi Speech, Not Textbook Hindi:** Handles mixed scripts, regional crop aliases (`kanak`, `kanda`, `dollar chana`), Indian number phrasing (`sava`, `saade`, `paune`, `chhiyalis pachaas`), and ASR slips (`हमारी` → `हमाली`, `कुंतल` → `क्विंटल`).
- **Offline & Deterministic Where It Counts:** Unlike cloud-only voice wrappers, core parsing, integer-paise math, Ed25519 signing, and AI4Bharat STT work inside zero-signal mandi sheds—and **AI never touches the arithmetic**.

---

## 6. Live Demo Playbook & Mentor Q&A Cheat Sheet

### 6.1 Pre-Flight Checklist (5 Minutes Before Mentor Evaluation)
1. **Verify AI4Bharat Offline Model:** Open **Hisaab → Settings**; confirm `AI4Bharat IndicConformer (189 MB)` shows **Installed** (so Airplane Mode fallback works live).
2. **Verify TTS Voice:** On **Aaj**, load Sample Boli #1 and tap **हिसाब सुनें** to confirm phone speaker volume and Hindi/Hinglish playback work cleanly.
3. **Check Account / Data State:** Sign into the Demo account (`9826000000` / PIN `1234`) or your clean test account; if needed, run **Hisaab → Reset data** so the 11 seeded farmers and Indore rate card match expectations.
4. **Optional Gemini Key:** Decide whether you want `EXPO_PUBLIC_GEMINI_API_KEY` active (to show Gemini-first + offline fallback) or Airplane Mode ON (to prove zero-backend operation).
5. **Run On-Device Self-Test:** Open **Hisaab → स्व-जाँच (Self-test)** and keep a screenshot or run it live in 2 seconds to prove Hermes parity.

### 6.2 Crisp 3-Minute Live Demo Script
1. **Prove Zero-Backend Offline Power (15s):** Enable **Airplane Mode** (or mention offline mode) and run **Hisaab → Self-test** → all Golden Cases, Parser cases, SHA-256 vector, and SQLite round-trip show **PASS**.
2. **Voice-First Capture + Disambiguation (45s):** On **Aaj**, hold/tap the **Voice Orb** and say:
   `"Ramlal ka soyabean 42 quintal 30 kilo, bhav 4650, chaar hazaar nagad diya"`
   - Show live `TranscriptMirror` highlighting, `CheckStrip` (`42.30 q | ₹4,650 | ₹1,90,305`), and **Confirm disabled** because `"Ramlal"` matches two villages (`Depalpur` vs `Sanwer`). Tap `Ramlal Patidar (Depalpur)` → Confirm unlocks.
3. **Voice Correction & Read-Back Interruption (30s):** Tap **हिसाब सुनें (Read-Back)** so mentors hear the full itemized Hindi explanation; mid-playback, add `"bhav 4700 kar do"` in `Turn +` (or speak it) → **TTS stops immediately**, `draftVersion` bumps, and payable recalculates live.
4. **Off-Script Safety Proof (30s):** Type or speak `"Rakesh ka soyabean 10 q, bhav 4500, bhada 500"` → show that `Rakesh` is **never** silently matched to `Ramesh`, `bhada 500` is flagged, and **Confirm stays blocked**. Switch back or clear, confirm a valid deal (`पक्का करो`).
5. **Pakki Parchi Trust Pass & Tamper Test (35s):** On **Slip**, show A5/58 mm print/share + split UPI chunks (`₹1,00,000 + remaining`) + Ed25519 **Pakki Parchi QR**. Copy/scan the QR into **Verify** (or 2nd phone browser opening `docs/verify/index.html`) → **PAKKI PARCHI VERIFIED (ED25519)** → tap **Simulate ₹100 Alteration** → **VERIFICATION FAILED**.
6. **Payment Clock & Ask Your Khata (25s):** Return to **Aaj**, expand **Payment Clock** (showing elapsed hours & EOD Unpaid report) and **Ask Your Khata** (tap mic or ask `"Aaj kitni parchi bani?"` → speaks exact SQLite answer).

### 6.3 Tough Mentor Questions & Crisp Answers

| Mentor Question | Exact, Honest Answer Backed by Code |
|---|---|
| **"Is this just calling Gemini / an LLM API?"** | **No.** Money math uses `BigInt` integer paise (`money.ts`, `settlement.ts`). Our offline deterministic parser (`parseDeal.ts`, `1,896` lines + `darDictionary.ts` + `asrRefine.ts`) works 100% offline. Gemini is strictly an *optional* schema extractor with 4s timeout, PII redaction, Zod validation, and automatic offline fallback—it **never** computes money or invents `farmerId`s. |
| **"What happens if the phone has no internet in the mandi?"** | Phone STT auto-falls back to **on-device AI4Bharat IndicConformer ONNX** (`189 MB` int8 model via `react-native-sherpa-onnx`); parsing uses local `parseDeal()`; DB uses local **15-table SQLite**; Pakki Parchi signs offline with **Ed25519 in Android Keystore**; Ask Your Khata falls back to **BM25 keyword + deterministic SQLite queries**; TTS self-heals to phonetic Hinglish if Hindi TTS pack is missing. |
| **"What if the voice recognizer mishears a number or farmer name?"** | (1) `asrRefine.ts` repairs common mandi homophones (`हमारी`→`हमाली`, `कुंतल`→`क्विंटल`) and reranks N-best ASR alternatives. (2) `farmerMatch.ts` **never** auto-selects DL=1 fuzzy matches (`Rajesh` ≠ `Ramesh`, `Rohan` ≠ `Mohan`). (3) `mandiGuard.ts` flags mic confusables (`15/50`, `20/30`), bare numbers, unresolved numbers, and >25% bhav outliers. (4) Full spoken Read-Back lets the farmer hear every number before tapping Confirm. |
| **"Does 'Open UPI' mean the farmer is paid?"** | **No—and we explicitly disclose that.** Opening a UPI deep link only transitions the chunk to `INITIATED`. Marking paid requires explicit operator action (`MANUALLY_MARKED_PAID` or `UTR_RECORDED`), and manual UTR still prompts bank statement reconciliation (`RECONCILED`). |
| **"How do you stop rounding drift or floating-point bugs?"** | Zero floats in money or weights: everything is integer paise & integer grams, using `BigInt` `mulDivRound` half-up rounding, verified by 6 Golden Cases and a **1,000-case random property test** proving `gross - deductions - cashPaid - payable + roundOff + carryForward === 0`. |
| **"How can a farmer trust a slip if the app is offline on your phone?"** | Every confirmed slip is signed on-device with the firm's **Ed25519 private key** (stored in Android Keystore) into a **PII-minimised self-contained QR URL** (`?p=...&s=...`). Any second phone can scan it into `docs/verify/index.html` or the Verify tab and cryptographically verify the payload and signature offline—no server required—and voiding a slip re-signs a `VOID` payload. |
| **"Why not a full hands-free continuous voice loop?"** | On noisy mandi counters, background voices and TTS echo cause false triggers. We intentionally use **Hold/Tap-to-Speak + 8s silence auto-stop + spoken missing-field follow-up + instant TTS stop on edit**, and gate final ledger commitment behind an explicit **Pakka karo** tap for financial safety. |
