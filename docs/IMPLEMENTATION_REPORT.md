# Parchi-Pay Android — Implementation Report

**Date:** 2026-12-08  
**Architecture:** Expo SDK 58 React Native (Android-only, Hermes, TypeScript strict, offline SQLite, zero backend)

---

## 1. Status Classification (Strict Honesty Matrix)

### Implemented and Tested (Verified in Automated Suites)
1. **Parser & Financial Bug Fixes (`packages/core/src/voice/` & `packages/core/test/parserRegression.test.ts` — 17 tests):**
   - `"paanch hazaar chaar sau"` -> ₹5,400 (`540000` paise) & `"saade teen hazaar nagad diya"` -> ₹3,500 (`350000` paise) in Latin and Devanagari.
   - Blocked silent single-edit fuzzy farmer mis-resolution (`Rajesh`, `Rakesh` -> never resolves to `Ramesh`; `Rohan` -> never resolves to `Mohan`).
   - Added spoken shorthand `"rate chhiyalis pachaas"` -> ₹4,650 (never ₹46), `"nagad hata do"` removal without `"do"` = ₹2, `"43 quintal 20 kilo kar do"` -> 4,320,000 g, `"bina hamali ke"` removal, `"bhav 4650 nahi 4700"` replacement, `"bhada 500"` and `"pichhla 5000 baaki"` surfacing/blocking, multi-line `parseDeal`, non-comma numbers, self-correction deduplication, and new mandi vocabulary (`कुंटल`, `क्विंटल`, `kuntal`, `गेहूँ`, `katta`, `bori`, `ke bhav se`, `mandi fee`, trailing honorifics `ji`/`bhai`/`seth`).
2. **Conversational Transaction Engine (`packages/core/src/voice/conversation.ts` — 2 multi-turn tests):**
   - 11 intents (`NEW_TRANSACTION`, `CORRECT_FARMER`, `CORRECT_WEIGHT`, `CORRECT_RATE`, `CORRECT_ADVANCE`, `REMOVE_DEDUCTION`, `SET_DEDUCTION`, `ANSWER_CLARIFICATION`, `ASK_TRANSACTION_QUESTION`, `CONFIRM_TRANSACTION`, `CANCEL_TRANSACTION`), monotonic `draftVersion`, `readBackVersion` approval invalidation, and clean isolation between consecutive transactions.
3. **Full Spoken Read-Back & 3-Layer Mandi Guard (`packages/core/src/voice/speakNumbers.ts`, `packages/core/src/mandiGuard.ts`, `apps/mobile/src/components/MandiGuardCard.tsx` — 3 core + 2 component tests):**
   - Full Hindi/English read-back text covering farmer, village, commodity, weight, bhav, gross, itemized deductions + basis, advance, net payable, channel, and remaining balance; active TTS stops immediately on draft changes in `AajScreen.tsx`.
   - 3-layer Mandi Guard (Speech transparency with `acousticConfidenceAvailable: false`, Parse checks, Business validation + audited operator overrides).
4. **Jurisdiction Rules & Audit Log (`packages/core/src/jurisdiction.ts`, `apps/mobile/src/data/repo/settings.ts`):**
   - Configurable state, mandi, business role, payout window hours, charge policy, MP Mandi Act Sections 32/36/37 caution, and SQLite `audit_log`.
5. **Payment States & Multi-Channel Validation (`packages/core/src/payment.ts`, `apps/mobile/src/data/services/chunks.ts`, `apps/mobile/src/screens/slip/PayoutPanel.tsx`):**
   - Explicit `PENDING`, `INITIATED`, `MANUALLY_MARKED_PAID`, `UTR_RECORDED`, `RECONCILED`, `FAILED`, `PARTIALLY_PAID` states across `UPI`, `NEFT`, `RTGS`, `Bank`, `Cash`, and `Other`; IFSC & account masking (`XXXX1234`), cash acknowledgement receipts, and explicit UPI/UTR honesty banners.
6. **Pakki Parchi Signed Record (`packages/core/src/pakkiParchi.ts`, `apps/mobile/src/data/signingKeys.ts`, `apps/mobile/src/data/services/confirm.ts`, `apps/mobile/src/data/services/void.ts`, `apps/mobile/src/data/repo/verify.ts`, `docs/verify/index.html` — 4 core + integration tests):**
   - Ed25519 signing/verification via `@noble/ed25519` v3 (`@noble/hashes/sha2.js`), private keys stored in Keystore (`expo-secure-store` with test fallback), PII-minimised QR URLs (no phone/VPA), tamper rejection, revoked/unregistered key rejection, void re-signing, and farmer acknowledge/discrepancy persistence.
7. **Payment Clock, Ask Your Khata, CSV Import, Encrypted Backups (`paymentClock.ts`, `khataQa.ts`, `csvImport.ts`, `backupCrypto.ts` — integration tests):**
   - On-device Payment Clock snapshot + EOD unpaid report, deterministic SQLite Khata Q&A, validated non-overwriting CSV farmer import with opening balance/advance posting, and PBKDF2-SHA256 + AES-256-GCM encrypted backup/restore.

### Implemented but Not Device-Tested
- Live Android microphone capture (`expo-speech-recognition`), offline `hi-IN` model check/download, live Android TTS playback (`expo-speech`), Android Keystore hardware backing via `expo-secure-store` on device, physical camera QR scan (`expo-camera`), Android Print/Share sheets (`expo-print`, `expo-sharing`, `react-native-view-shot`), real UPI/WhatsApp app intent launches, biometric/PIN app lock, and `.maestro/*.yaml` UI automation flows.
  - **Reason:** Android SDK (`ANDROID_HOME`/`adb`), Android emulator, and Maestro CLI are not installed in this Windows environment; EAS cloud build (`@parchi-pay/parchi-pay`) was linked and queued cleanly.
- Cross-browser/2nd-phone camera scan opening `docs/verify/index.html` when hosted on GitHub Pages (HTML verification logic shares canonical JSON + Ed25519 spec with tested core implementation; static page itself has not been opened from a hosted URL on two physical phones yet).

### Partially Implemented
- **Aaj Live Voice Conversation Loop UX:** Multi-turn updates work deterministically via inline edit, follow-up `Turn +` bar, and newline multi-turn text/dictation in `AajScreen.tsx`, while continuous hands-free wake-word/auto-barge-in audio duplexing is intentionally manual tap-to-speak (`Bolo`) + automatic TTS stop on transcript/edit due to Android recognizer constraints.
- **Public Key Registry for External Phones:** Local SQLite stores `trusted_issuer_keys` (`pakki_records` verifies embedded firm keys offline too), whereas cross-device public-key directory lookup relies on the QR issuer metadata / future hosted registry for non-prototype production scale.

### Not Implemented (Out of Scope / Deferred)
- Real automated bank/NPCI/UPI payment execution or bank statement API reconciliation.
- Multi-device cloud sync, remote accounts, GST billing, or iOS build targets.
- Bluetooth ESC/POS direct thermal driver (58 mm PDF via `expo-print` + Android share sheet is implemented instead).

### Requires Legal / Business Validation
- State-specific statutory charge deductibility (especially **Madhya Pradesh Krishi Upaj Mandi Adhiniyam Sections 32, 36, 37**), licensed-trader vs arhtiya rules, and statutory late-payment penalty rules must be validated by qualified legal counsel or local Mandi Samiti before real-world trading use.

### Requires External Infrastructure
- Static hosting (e.g., GitHub Pages serving `docs/verify/index.html`) for farmers' second-phone camera links to resolve over HTTPS, plus EAS / Play Console signing infrastructure for APK/AAB distribution and an Android 11+ device for live hardware validation.

---

## 2. Final Verification Results

Run after all final source and test edits:
- **Core build (`npm run build:core`):** Pass (`0` errors)
- **Expo config introspection (`npx expo config --type introspect --json`):** Pass (`exit 0`)
- **TypeScript strict (`npm run typecheck`):** Pass (`0` errors across `@parchi/core` and `@parchi/mobile`)
- **Vitest + Ban check (`npm test`):** Pass (`17` test files, `90` tests passed; `Ban check passed (76 files checked)`)
- **Jest Component Tests (`npm run test:components`):** Pass (`1` suite, `7` tests passed)

---

## 3. Manual Device QA & 3-Minute Demo Script

- Manual device verification steps: [`docs/QA-CHECKLIST.md`](QA-CHECKLIST.md)
- Architectural decisions & library choices: [`DECISIONS.md`](../DECISIONS.md)
- 3-minute hackathon demonstration walkthrough: [`README.md`](../README.md#3-minute-hackathon-demo-script)
