# Parchi-Pay Android: Product Requirements Document

**The voice-first mandi settlement slip and khata, as a native Android app. Same engine, same seed, same look as the web app, running fully on the phone.**

| | |
|---|---|
| Version | 3.0 (Android), supersedes the Round 2 web PRD for this repo |
| Stage | *India Runs on Voice* (Scaler x Wispr Flow), Top 500 |
| Track | 04 Small business |
| Platform | **Android only** (phones first, tablets supported). Not a web app, not iOS. |
| Stack | React Native with Expo (development build), TypeScript strict, Hermes, `expo-sqlite` |
| Backend | **None.** Everything runs on the device. |
| Reference repo | https://github.com/Jay-Dosi/Parchi-Pay (the working web app; read-only reference) |

> **Instruction to the implementing agent:** this file is the single source of truth. Build the **entire Android app in one pass**: monorepo, reused core, on-device data layer, every screen, native integrations, tests, build config, README. Where something is ambiguous, pick the simplest option that satisfies the acceptance criteria and record it in `DECISIONS.md`. Do not stop to ask questions. Do not leave TODO stubs for any P0 or P1 item. The web repo is available at `reference/Parchi-Pay-web/` (see 0.1); **port from it rather than re-inventing**.

---

## 0. Setup and ground rules

### 0.1 Repository setup (done before the agent starts)

```
mkdir parchi-pay-android && cd parchi-pay-android && git init
git clone --depth 1 https://github.com/Jay-Dosi/Parchi-Pay.git reference/Parchi-Pay-web
rm -rf reference/Parchi-Pay-web/.git
# place this PRD.md in the repo root
```

`reference/` is **read-only reference material**. Exclude it from workspaces, TypeScript, Vitest, lint and the Metro bundle. The agent's first action is:

```
mkdir -p packages && cp -R reference/Parchi-Pay-web/packages/core packages/core
```

`packages/core` is then owned by this repo (it is the shared engine; section 2).

### 0.2 What "100 percent functional" means here

Every feature of the web app that makes sense on a phone is implemented, on-device, and covered by an acceptance criterion in section 14. The parity matrix in section 5 is the checklist: **every P0 and P1 row must work**. Where Android needs a different mechanism (speech, printing, sharing, files), section 6 defines it.

It does **not** mean "works without any network". Honest boundaries: the optional AI assist, WhatsApp, the UPI app itself, and the mic when the device has no offline Hindi speech pack all depend on the device or the network. Everything else (parsing, settlement, slips, ledgers, reports, backup) works with the phone in airplane mode.

---

## 1. Product recap (unchanged from the web app)

### 1.1 Problem

When a mandi commission agent (arhtiya) pays a farmer, the settlement slip is still worked out by hand. Every deal mixes weight in quintals and kilos, an auction rate (bhav), deductions for hamali, tulai, aadhat and bardana, plus cash already advanced. It is written on a parchi and totalled on a calculator, which causes arithmetic and rounding errors, disputes, slow payment and a khata and cash book rewritten at night. Large payouts also exceed the usual per-transaction UPI limit.

### 1.2 Users

**Primary:** the arhtiya and his munim (clerk) at a counter in a grain mandi such as Indore, settling about 30 farmers a day with a queue waiting and both hands busy. **Secondary:** the farmer (receives the slip and the money).

### 1.3 The product

One spoken sentence becomes a complete, correct settlement slip:

*"Ramlal ka soyabean 42 quintal 30 kilo, bhav 4,650, hamali 8 rupaye quintal, tulai 2, aadhat ek pratishat, chaar hazaar nagad diya."*

The words land in a large text box (Wispr Flow or any voice keyboard, the in-app mic, or typing). A deterministic local parser fills a review table live, tags each figure as spoken, rate-card default or manually edited, flags anything missing and never guesses. On **Pakka karo** the app prints a bilingual slip (gross ₹1,96,695.00, deductions ₹2,389.95, payable ₹1,90,305), splits the payout into UPI chunks under the cap (₹1,00,000 + ₹90,305) with a payment link and QR for each, and updates the farmer's khata and the day book. All arithmetic is exact integer paise.

### 1.4 Why a native Android app

The munim is on a phone at the counter. Native Android gives: on-device Hindi speech recognition, a fully local database with no server to host, reliable share-sheet and print-to-PDF, direct UPI and WhatsApp intents, and a home-screen app that opens fast.

---

## 2. Source-of-truth map: reuse, port, new

| Layer | Treatment | Reference path | New path |
|---|---|---|---|
| **Engine and parser** (money, units, settlement, payout split, ledger posting, profiles, rate card, canonical JSON, voice parser, corrections, farmer match, number words, `speakNumbers`) | **Copy verbatim. Do not rewrite. Do not change behaviour.** | `packages/core/` (with its tests) | `packages/core/` |
| **Golden and property tests** | Copy verbatim; they must pass unchanged | `packages/core/test/` | `packages/core/test/` |
| **i18n dictionaries** (Hindi and English strings) | Copy verbatim; add new keys only in a separate `android.ts` dictionary file | `apps/web/src/i18n/{hi,en,index}.ts` | `apps/mobile/src/i18n/` |
| **Design tokens and visual language** | Port values exactly (section 9) | `apps/web/src/styles/tokens.css`, `base.css`, `layout.css`, `print.css` | `apps/mobile/src/theme/` |
| **Seed data** (settings, farmers, rate card, commodities, demo day, sample bolis) | **Identical content and identical ids** (section 7) | `apps/server/src/seed.ts`, `routes/demo.ts`, `apps/web/src/draft.ts` | `apps/mobile/src/data/seed.ts`, `demo.ts`, `draft.ts` |
| **Business logic that lived on the server** (confirm, void, chunks, store, reports, farmers, rate-card versions, verify, backup, CSV, AI assist) | **Port to on-device repositories** with the same semantics and error codes | `apps/server/src/{services,routes,csv.ts,assist.ts,migrations.ts,db.ts}` | `apps/mobile/src/data/` |
| **Screens and components** | Port screen by screen to React Native, same information hierarchy and microcopy | `apps/web/src/ui/**` | `apps/mobile/src/screens/**`, `src/components/**` |
| **Voice capture** | **New**: native speech recognition replaces the Web Speech API | `apps/web/src/voice/speech.ts` | `apps/mobile/src/voice/speech.ts` |
| **Print and share** | **New**: PDF via `expo-print`, share sheet, view capture | `apps/web/src/ui/slip/SlipView.tsx`, `styles/print.css` | `apps/mobile/src/share/` |

Rule: **if the web app and this app disagree on a number, the web app's `packages/core` is right and this app has a bug.**

---

## 3. Non-negotiables

1. **Money is integer paise; weight is integer grams.** No floating-point money anywhere. Never guess a missing value; flag it and block Confirm. (Enforced by the copied core.)
2. **Same engine.** `@parchi/core` is consumed unchanged. Any behaviour fix is made in `packages/core` with a test, and noted in `DECISIONS.md` so it can be mirrored to the web repo.
3. **Same seed.** Same firm, same 11 farmers with the same ids, same 11 commodities, same 30-head Indore sample rate card, same demo day (section 7). A tester who knows the web demo must recognise every record.
4. **Same look.** Warm paper, dark ink, one stamp-red accent, Plex fonts, ruled tables (section 9). It must feel like the web app, adapted to a phone.
5. **No backend.** No server, no Docker, no account, no analytics. All data in an on-device SQLite database.
6. **Android only.** Do not add iOS targets, web targets, `react-native-web`, or Capacitor.
7. **No secrets in the repo.** The only secret (an optional AI assist key) is typed by the user into Settings and stored in the Android keystore through `expo-secure-store`. Nothing is read from `EXPO_PUBLIC_*` for secrets.
8. **Honest labelling.** Seeded rates and profiles are illustrative and not legal advice (same notes as the web app).

---

## 4. Core user flows (same as web)

**Flow A: Settle a deal.** The input is ready. He speaks, types or taps a sample boli. The review table fills live with source tags. The check strip shows Tol, Bhav and Dene hain in large type. He says or taps **Pakka karo** (a confirm sheet appears when the setting and warnings require it). The slip, payout panel and both ledgers are created in one local transaction. He prints, shares to WhatsApp, or taps **Agla parchi**.

**Flow B: Correct by voice.** *"bhav 4,700 kar do"*, *"hamali hata do"*, *"nagad 5000 kar do"*, *"gaon Depalpur"*.

**Flow C: Pay out.** The payout panel splits the payable under the cap into chunks (greedy or equal), supports multiple recipients, per-chunk UPI link and QR, **Paid hua** with optional UTR, channel switch to Bank or Cash, daily-cap warning.

**Flow D: Void and reissue.** Reason required; reversing ledger entries; reissue links `supersedes`.

**Flow E: Close the day (Roj-naama).** Day table, day-book summary, pending UPI payouts, CSV export, last 20 utterances.

**Flow F: Configure.** Rate card with versions, commodity overrides, custom charges (also by voice), profile (`demo` or `mp`), firm details, caps, confirm step, language.

**Flow G (new on Android): Back up and move.** Export a JSON backup to Drive or WhatsApp through the share sheet; restore from a file. The format is **identical to the web app's backup**, so data can move between the web app and this app.

---

## 5. Feature parity matrix

Priority: **P0** must ship, **P1** should ship, **P2** if time remains. "Web source" is the file to port from under `reference/Parchi-Pay-web/`.

### 5.1 Aaj (today, voice and review)

| ID | Feature | Web source | Android implementation | Pri |
|---|---|---|---|---|
| AA1 | Large auto-focused multiline text input for the utterance. Works with Wispr Flow, Gboard voice typing and any voice keyboard. | `ui/aaj/AajView.tsx` | RN `TextInput`, `multiline`, `autoCorrect={false}`, `spellCheck={false}`, `autoCapitalize="none"`, min 6 lines, Devanagari-safe line height | P0 |
| AA2 | Live parse with debounce; Enter finalises | `AajView.tsx`, `draft.ts` | 120 ms debounce plus `useDeferredValue`. On the Android soft keyboard the Enter key inserts a newline (there is no Shift-Enter); finalising is done by the visible **Pakka karo** button. A hardware-keyboard Enter finalises and Shift-Enter inserts a newline. | P0 |
| AA3 | Mirrored transcript with matched, fuzzy and unparsed spans | `ui/aaj/TranscriptMirror.tsx` | Nested `Text` spans: matched = `mark` background plus underline; fuzzy = dotted underline; unparsed = dotted stamp underline | P0 |
| AA4 | "Understood" and "Not understood" chips | `AajView.tsx` | Same, as wrapped chips | P0 |
| AA5 | In-app mic | `voice/speech.ts` | Native Android speech recognition (6.1) | P0 |
| AA6 | Sample bolis (6) | `draft.ts` `SAMPLE_BOLIS` | Bottom-sheet or collapsible list; one tap fills the input | P0 |
| AA7 | Check strip (Tol, Bhav, Dene hain), Sunao read-aloud | `AajView.tsx`, `voice/readback.ts` | Three large mono metrics; **Sunao** uses `expo-speech` (`hi-IN`) with `speakCheckFigures` logic ported | P0 / P1 |
| AA8 | Review table with source tags, inline edit, missing-field prompts, sanity warnings, bag-count flag, profile notes | `ui/aaj/ReviewTable.tsx` | Ruled table component; tap a cell to edit with a numeric keyboard; tags as plain bracketed text | P0 |
| AA9 | Farmer picker, ambiguity chips with village, inline **Naya kisan jodo** form | `AajView.tsx` | Same, with a searchable farmer sheet | P0 |
| AA10 | Confirm step: `off`, `risky`, `always`; confirm sheet repeats the three figures | `AajView.tsx` | Modal bottom sheet with **Haan, sahi hai** and **Badlo** | P1 |
| AA11 | Missing-field follow-up prompts (spoken and shown) | `i18n` `missingFollowUp` | Show the prompt text; speak it when read-aloud is on | P1 |
| AA12 | Multi-recipient payout editor (name, amount, channel, destination; totals must equal payable) | `AajView.tsx` recipient drafts | Same validation and error strings | P1 |
| AA13 | Reissue flow (pre-fills from a voided slip, links `supersedes`) | `App.tsx`, `SlipRouteView.tsx` | Same | P0 |
| AA14 | Optional AI assist (parser second opinion) | `assist.ts`, `routes/assist.ts` | On-device call (6.8); disabled with **"AI assist: key not set"** | P1 |
| AA15 | Today's slips strip (tap to open slip) | `AajView.tsx` day-strip | `FlatList` rows | P0 |
| AA16 | Draft text survives app restart | `draft.ts` | Persist to `expo-sqlite/kv-store` | P1 |
| AA17 | Warnings: weight above 1,000 q; bhav 30% off 7-day average (needs 3+ points); deduction above 10% of gross; same farmer and weight within 2 minutes; negative balance; fuzzy or confusable number words | `AajView.tsx`, `bootstrap.ts` | Same thresholds | P1 |

### 5.2 Slip and payout

| ID | Feature | Web source | Android implementation | Pri |
|---|---|---|---|---|
| SL1 | Bilingual slip: header, slip no., date, farmer, produce, weight, ruled particulars, deductions, buyer-borne info line, net, cash, balance, round-off, payable, previous balance, recipients table, chunk line, signatures, verify QR and code, footers | `ui/slip/SlipView.tsx` | RN `SlipSheet` component (on screen) **and** an HTML twin (`slipHtml.ts`) for PDF; both fed by the same `Settlement` object | P0 |
| SL2 | VOID stamp, DUPLICATE banner (reprints), "Supersedes" line | `SlipView.tsx` | Same | P0 |
| SL3 | Print: A5 portrait and 58 mm thermal | `print.css` | `expo-print`: `printAsync` (system print dialog) and `printToFileAsync` (PDF) at A5 (about 420 x 595 pt) or 58 mm (about 164 pt wide); PDF shared through the share sheet | P0 |
| SL4 | Share PNG | `SlipView.tsx` | `react-native-view-shot` of the slip view, then `expo-sharing` | P1 |
| SL5 | WhatsApp text to the farmer (phone-aware, `91` prefix for 10-digit numbers) | `SlipView.tsx` | Open `whatsapp://send?phone=...&text=...` with fallback `https://wa.me/...`; same message lines as web | P1 |
| SL6 | Void with reason, reissue | `SlipView.tsx`, `void.ts` | Same | P0 |
| SL7 | Verify code (first 8 hex of SHA-256, uppercase) and Verify screen | `verifyCode.ts`, `routes/verify.ts`, `ui/verify/VerifyView.tsx` | `expo-crypto` SHA-256 (6.5); Verify screen takes slip no. and code; **P1: scan the slip's verify QR** with `expo-camera` barcode scanning | P0 / P1 |
| PY1 | Payout panel: remaining payable, greedy or equal split, cap label | `ui/slip/PayoutPanel.tsx` | Same | P0 |
| PY2 | Per chunk: UPI deep link, QR, **Open UPI**, **Paid hua** with optional UTR | `PayoutPanel.tsx` | `Linking.openURL(upiLink)` inside try/catch (no `canOpenURL`); QR via `react-native-qrcode-svg`; **copy VPA** fallback button via `expo-clipboard` for UPI apps that reject prefilled intents | P0 |
| PY3 | Missing VPA prompt and **Save VPA** | `PayoutPanel.tsx` | Same | P0 |
| PY4 | Channel switch per chunk (UPI, Bank, Cash) with UTR or note | `chunks.ts` | Same | P1 |
| PY5 | Daily UPI cap warning | `PayoutPanel.tsx` | Same string `dailyCapWarning` | P1 |
| PY6 | Fixed UPI-limits note | `i18n` `upiNote` | Same | P0 |

### 5.3 Khata, Dar, Hisaab, Verify

| ID | Feature | Web source | Android implementation | Pri |
|---|---|---|---|---|
| KH1 | Farmer list with search (name or village), add farmer, edit inline | `ui/khata/KhataView.tsx` | List then detail (stack) on phones; master-detail on tablets | P0 |
| KH2 | Ledger table (date, slip, memo, Dr, Cr, balance), date range, pending payout, combined value | `KhataView.tsx`, `routes/farmers.ts` | Port the query and the table | P0 |
| KH3 | Printable farmer statement | `KhataView.tsx` | HTML twin through `expo-print` | P1 |
| DR1 | Rate-card editor for all 30 heads: basis (7 kinds), rate, bearer, on/off, locked heads by profile | `ui/dar/DarView.tsx` | Ruled editable list; numeric inputs; locked rows explained | P0 |
| DR2 | Save as a new version with effective-from; version history | `routes/ratecard.ts` | Same | P0 |
| DR3 | Commodity overrides | `DarView.tsx` | Same | P1 |
| DR4 | Add a custom charge, including **by voice** ("local cess 2 percent farmer") | `DarView.tsx` | Same parser, voice via the same speech module | P1 |
| DR5 | Profile banners (demo and MP) and legal note | `DarView.tsx` | Same | P0 |
| HI1 | Roj-naama: day table with date picker, totals (valid and void), day-book summary | `ui/hisaab/HisaabView.tsx`, `routes/reports.ts` | Port the report builder | P0 |
| HI2 | Pending UPI payouts list | `HisaabView.tsx` | Same | P0 |
| HI3 | CSV export (slips, ledger), UTF-8 with BOM and formula-injection guard | `csv.ts`, `routes/reports.ts` | Write to cache with `expo-file-system`, share with `expo-sharing` | P0 |
| HI4 | Last 20 utterances today | `HisaabView.tsx` | Same | P1 |
| HI5 | Settings: firm, proprietor, licence, mandi, slip size, UPI cap, daily cap, split strategy, confirm step, profile, speech language, UI language | `HisaabView.tsx`, `routes/settings.ts` | Same fields; rupee inputs converted to paise | P0 |
| HI6 | Backup (download JSON) and restore | `routes/backup.ts` | Export through share sheet; restore through `expo-document-picker`; **same JSON format as web** | P0 |
| HI7 | **Load demo day** (12 slips) and **Reset data** | `routes/demo.ts` | On-device, same generator | P0 |
| HI8 | Language toggle (हिं / EN) in the top bar | `AppShell.tsx` | Same | P0 |
| HI9 | **Self-test screen** (new): runs the six golden cases, a parser sample set, a verify-code vector and a runtime-feature check on the device, and shows pass or fail | new | `screens/hisaab/SelfTest.tsx` (6.9) | P0 |
| HI10 | App lock with device biometric or PIN, off by default (new) | new | `expo-local-authentication`; lock on cold start and after 2 minutes in background when enabled | P1 |

---

## 6. Android-specific requirements

### 6.1 Voice capture (the in-app mic)

- Library: `expo-speech-recognition` (config plugin; **requires a development build, not Expo Go**). If the installed Expo SDK is incompatible or the library is unmaintained, pick the closest maintained native speech-recognition module and record it in `DECISIONS.md`. Verify exact API names in the library docs before use.
- Locale `hi-IN` by default, switchable to `en-IN` (Settings `speechLang`, and a small selector beside the mic as on the web). Interim results stream into the text input; `continuous` listening that auto-stops about 1.8 s after the last final result (same behaviour as the web `speech.ts`).
- **Offline preference:** a Settings toggle **"Offline mic (on-device)"**, default on when the device reports on-device recognition support for the chosen locale. If the Hindi model is not installed, show a one-line note and a button that triggers the library's offline-model download or opens the system speech settings. If on-device recognition is unavailable, fall back to the default recogniser, which may need internet, and say so in one line.
- Bias recognition toward the domain where the library supports it (contextual phrases: hamali, tulai, aadhat, bardana, bhav, nagad, quintal, kilo, the 11 commodity names, farmer names).
- **Permissions:** `RECORD_AUDIO` requested at first mic tap with a Hindi and English rationale. If denied, show the note and a button to open app settings. Typing and voice keyboards keep working.
- **Fallback:** if no recogniser exists on the device (no Google speech service), hide the mic and show the one-line note *"Mic is device par uplabdh nahi. Typing ya voice keyboard (Wispr Flow, Gboard) chalega."*
- States: *Sun raha hai* with a plain level bar (width change only). No animated blobs.
- Pass `fromMic: true` to `parseDeal` when text arrived from the in-app mic so confusable-number-word warnings (pandrah/pachaas and the rest) apply.
- Keep the screen awake while listening (`expo-keep-awake`).

### 6.2 Text-to-speech (Sunao and prompts)

`expo-speech`, language `hi-IN`. Port `voice/readback.ts` so figures are spoken using `speakNumbers` (Devanagari number words) for correct pronunciation. If no Hindi voice is installed, hide **Sunao** and show a one-line note.

### 6.3 Printing and sharing

- **PDF:** build an HTML string (`slipHtml.ts`) that reproduces the slip using the same data and the same labels as the RN component. Embed **IBM Plex Mono** and **Noto Serif Devanagari** as base64 `@font-face` (read from bundled assets once, cached in memory); Devanagari body text may use the system Noto Sans Devanagari. Use `Print.printToFileAsync({ html, width, height })`: A5 = 420 x 595 pt; 58 mm = 164 pt wide with a height computed from the line count. Share the file with `Sharing.shareAsync(uri, { mimeType: 'application/pdf' })`.
- **System print:** `Print.printAsync({ html })` opens Android's print dialog (any print service, Save as PDF).
- **PNG:** `captureRef` on the RN slip view at 2x scale.
- **Bluetooth thermal printing (ESC/POS):** **P2**, behind a Settings toggle, not part of acceptance. The 58 mm PDF is the supported path.
- All print output is monochrome-safe: VOID prints as a dark outlined rotated stamp.

### 6.4 UPI, WhatsApp, links

- UPI chunk links come from core (`upi://pay?pa=...&pn=...&am=...&cu=INR&tn=<slip no>`). Open with `Linking.openURL` in try/catch; on failure show *"UPI app nahi mila"* and offer **copy VPA**. Do **not** use `canOpenURL` (Android 11 package visibility).
- WhatsApp as in SL5.
- The app never claims a payment succeeded; **Paid hua** is a manual record.

### 6.5 Verification code on device

`computeVerifyCode(settlement)`: `canonicalJson(settlementVerifyPayload(settlement))` from core, hashed with `expo-crypto` `digestStringAsync(SHA256, payload, { encoding: HEX })`, first 8 characters, **uppercase**. Must equal the web server's code for the same settlement JSON. Include a hard-coded test vector (generate it by running the reference `verifyCode.ts` once, and store it in `packages/core/test/fixtures/verify-vector.json`; if Node cannot be run, compute with any SHA-256 tool and record how in `DECISIONS.md`).

### 6.6 IDs, dates, runtime guards

- **IDs:** `ulid`, with `react-native-get-random-values` imported first in the app entry file.
- **IST date:** compute the mandi date by fixed offset (UTC + 5:30; India has no daylight saving): `new Date(now.getTime() + 330 * 60000).toISOString().slice(0, 10)`. Do not depend on `Intl` time zones. Port `formatSlipDateCode` unchanged.
- **Runtime guard** (`runtimeGuard.ts`, run at startup and in the Self-test): `BigInt` works; `'a\u0301'.normalize('NFC') === '\u00e1'`; a Devanagari NFC round-trip works; `Array.prototype.at` and `Object.fromEntries` exist. If `normalize` is missing or wrong on Hermes, import a small normalisation polyfill before core loads. Fail loudly with a visible error screen, never silently mis-parse.

### 6.7 Files and backup

`expo-file-system` for cache files, `expo-sharing` to export, `expo-document-picker` to restore. Restore validates the schema, then replaces all tables inside one transaction; a failed restore changes nothing. Backup JSON shape must be byte-compatible with `reference/.../apps/server/src/routes/backup.ts` (same keys, same row shapes).

### 6.8 Optional AI assist (the only network-dependent feature besides the mic fallback)

- Settings section **AI assist**: enable toggle, automatic matching after speech toggle, configured Gemini connection, editable Gemini model (default `gemini-3.5-flash-lite`), and 4000 ms timeout. The API key is supplied through the app build or optional AI backend, not entered in the phone UI.
- Gemini is not called when AI assist is off, automatic matching is off, or no Gemini connection is configured; the local parser continues to work and the UI explains the blocking setting.
- After final speech transcription, the app may send redacted transcript text to the Gemini `generateContent` API directly or through `/api/assist-parse`. The validated suggestion fills the parchi draft; the operator reviews it and confirms the settlement. Money is always recomputed by the engine.
- Never log the API key or raw transcript/request body. Structured validated schema results may be logged for troubleshooting.

### 6.9 Self-test screen

In Hisaab. Runs on the device, under Hermes, and prints PASS or FAIL per item: the runtime guard; Golden Cases 1 to 6 (payable, round-off, chunks); 10 parser utterances (headline Latin, headline Devanagari, Hinglish number words, missing bhav flagged, bare number flagged, etc.); the verify-code vector; a database round trip (insert, read, void, restore). This is how Hermes and Vitest parity is proven without a laptop.

### 6.10 Android platform behaviour

- **Back button:** from Slip returns to Aaj; from a detail screen returns to its list; on Aaj with an unsaved draft, a first back shows a toast "Dobara dabayen: bahar", second exits.
- **Edge-to-edge and insets:** use `react-native-safe-area-context`; content and the bottom bar must clear the status bar, display cutout and gesture bar.
- **Keyboard:** `KeyboardAvoidingView` (behavior `height`) and a sticky action bar that stays above the keyboard on Aaj.
- **Orientation:** portrait on phones; tablets and foldables rotate freely.
- **Tablets and wide screens (width at least 840 dp):** a left rail replaces the bottom tabs and Aaj becomes two columns (speak on the left, settlement on the right), as on the web desktop layout. Khata becomes master-detail. (P1)
- **Light theme only:** `userInterfaceStyle: "light"`, disable Android force-dark (`android:forceDarkAllowed="false"` in the app theme) so paper never inverts. Status bar `dark-content` on paper.
- **Reduce motion:** respect `AccessibilityInfo.isReduceMotionEnabled`. No animation beyond a 120 ms opacity change on toasts.
- **Accessibility:** TalkBack labels on every control, `accessibilityRole`, `accessibilityLiveRegion="polite"` for the totals and mic state, touch targets at least 48 x 48 dp, text scales with system font size up to 130% without clipping.
- **Process death:** the draft (AA16) and the open route survive Android killing the app in the background.

---

## 7. Seed data (identical to the web app)

All values below come from `reference/.../apps/server/src/seed.ts` and `packages/core/src/ratecard.ts`. Copy them; do not invent or "improve" them.

### 7.1 Settings (`DEFAULT_SETTINGS`)

```
firmNameHi:  'श्री गणेश आढ़त (sample)'      firmNameEn: 'Sri Ganesh Aadhat (sample)'
proprietor:  'रामेश्वर पाटीदार (sample)'
mandiNameHi: 'कृषि उपज मंडी, इंदौर'          mandiNameEn: 'Krishi Upaj Mandi, Indore'
licenceNo:   'MP-IND-0421 (sample)'
uiLang: 'hi'   slipSize: 'a5'   speechLang: 'hi-IN'   confirmStep: 'risky'
profile: 'demo'   upiSplit: 'greedy'
upiCapPaise: 10_000_000 (₹1,00,000)   dailyUpiCapPaise: 20_000_000 (₹2,00,000)
```

Stored under key `'app'` in `settings`. Android-only additions live under separate keys (`android`): `offlineMic: false`, `appLock: false`, `aiAssistEnabled: true`, `aiAutoParseOnStt: true`, `aiModel: 'gemini-3.5-flash-lite'`, `thermalBluetooth: false`.

### 7.2 Farmers (`SEED_FARMERS`, 11 records, exact ids)

| id | nameHi | nameEn | alias | village | phone | upiVpa |
|---|---|---|---|---|---|---|
| f_01_ramlal_dep | रामलाल पाटीदार | Ramlal Patidar | ramlal | Depalpur | 9826011001 | ramlal.patidar@upi |
| f_02_ramlal_san | रामलाल वर्मा | Ramlal Verma | ramlal | Sanwer | 9826011002 | ramlal.verma@upi |
| f_03_kailash_mhow | कैलाश माली | Kailash Mali | kailash | Mhow | 9826011003 | kailash@upi |
| f_04_mohan_hatod | मोहन चौधरी | Mohan Choudhary | mohan | Hatod | 9826011004 | mohan@upi |
| f_05_suresh_gautam | सुरेश यादव | Suresh Yadav | suresh | Gautampura | 9826011005 | suresh.yadav@upi |
| f_06_mahesh_betma | महेश जाट | Mahesh Jat | mahesh | Betma | 9826011006 | mahesh@upi |
| f_07_ramesh_kampel | रमेश धाकड़ | Ramesh Dhakad | ramesh | Kampel | 9826011007 | ramesh@upi |
| f_08_dinesh_dep | दिनेश पटेल | Dinesh Patel | dinesh | Depalpur | 9826011008 | dinesh@upi |
| f_09_gopal_san | गोपाल शर्मा | Gopal Sharma | gopal | Sanwer | 9826011009 | gopal@upi |
| f_10_shankar_mhow | शंकर ठाकुर | Shankar Thakur | shankar | Mhow | 9826011010 | shankar@upi |
| f_11_babulal_hatod | बाबूलाल प्रजापत | Babulal Prajapat | babulal | Hatod | (empty) | (empty) |

Two Ramlals (Depalpur, Sanwer) exercise disambiguation. Babulal has no phone and no VPA to exercise the missing-VPA prompt.

### 7.3 Commodities and rate card

`DEFAULT_COMMODITIES` (11: soyabean, gehu, chana, makka, lehsun, pyaz, masoor, sarson, tuar, moong, urad, with aliases and `sampleBhavPaise`) and `DEFAULT_INDORE_RATE_CARD` (id `rc_indore_sample_v1`, `Indore (sample, editable)`, `effectiveFrom: '2026-11-01'`, rounding `nearest_rupee`, **30 heads** from hamali to `gst_rcm`) come from `packages/core/src/ratecard.ts`, unchanged. Enabled by default: hamali (₹8/q), tulai (₹2/q), aadhat (1% of gross), bardana (per bag, ₹0). Port the web seed's "upgrade an older stored card with missing heads" step too.

### 7.4 Sample bolis (6)

Port `SAMPLE_BOLIS` from `apps/web/src/draft.ts` exactly (headline Soyabean, Devanagari, Hinglish number words, Bardana bags, carry-forward advance, missing-bhav flag).

### 7.5 Demo day (12 slips, "Load demo day")

Same generator as `routes/demo.ts`, run through the on-device `confirmSettlement` so it exercises the real code path. Dates are 60 to 120 days before today (so today's report stays empty).

| # | Farmer | Commodity | Weight | Bhav | Cash | Days ago | Notes |
|---|---|---|---|---|---|---|---|
| 1 | f_01_ramlal_dep | soyabean | 42 q 30 kg | 4,650 | 4,000 | 120 | Golden 1; chunk 1 paid, UTR 633219847102 |
| 2 | f_03_kailash_mhow | gehu | 18 q | 2,500 | 0 | 105 | 40 bags at ₹18; chunk paid, UTR 633219847205 |
| 3 | f_04_mohan_hatod | chana | 7 q 5 kg | 5,400 | 3,500 | 90 | Golden 3 |
| 4 | f_02_ramlal_san | soyabean | 1 q | 4,000 | 5,000 | 75 | Golden 4, carry-forward ₹1,050 |
| 5 | f_05_suresh_gautam | makka | 15 q | 2,200 | 1,000 | 60 | **voided**: "Bhav galat tha (2250 karna tha)" |
| 6 | f_05_suresh_gautam | makka | 15 q | 2,250 | 1,000 | 60 | reissue of #5 (`supersedes`); chunk paid by Bank, UTR NEFT26112901 |
| 7 | f_06_mahesh_betma | sarson | 12 q 40 kg | 5,400 | 2,000 | 60 | |
| 8 | f_07_ramesh_kampel | lehsun | 4 q 20 kg | 9,500 | 0 | 75 | |
| 9 | f_08_dinesh_dep | pyaz | 28 q | 2,400 | 5,000 | 90 | |
| 10 | f_09_gopal_san | masoor | 9 q 50 kg | 6,200 | 0 | 105 | |
| 11 | f_10_shankar_mhow | tuar | 6 q | 7,800 | 3,000 | 120 | |
| 12 | f_11_babulal_hatod | moong | 3 q 50 kg | 7,400 | 0 | 60 | |

Raw utterances are the exact strings in `routes/demo.ts`. **Reset data** deletes every table and re-runs the first-launch seed.

---

## 8. On-device data layer

### 8.1 Database

`expo-sqlite`, file `parchi.db`, `PRAGMA journal_mode = WAL`, `foreign_keys = ON`. Schema **identical** to `apps/server/src/migrations.ts`: `settings`, `farmers`, `rate_cards`, `slip_counters`, `settlements`, `payout_chunks`, `ledger_entries`, `utterances`, plus the same four indexes. Run migrations and seed (`seedDatabaseIfEmpty`) on first launch before the first screen renders (splash stays up until ready).

### 8.2 Adapter, so it is testable in Node

Port the `DbAdapter` interface from `apps/server/src/db.ts` (`get`, `all`, `run`, `exec`, `transaction`) and provide two implementations:

- `ExpoSqliteAdapter` for the app (transactions through `withExclusiveTransactionAsync` or the SDK's current equivalent).
- `BetterSqliteAdapter` for **tests only** (`better-sqlite3`, a devDependency), so the same repository code and the ported server tests run under Vitest in Node.

### 8.3 Repository API (mirrors the web `api.ts` one to one)

Create `apps/mobile/src/data/api.ts` exporting an `api` object with the **same method names, parameters and return types** as `apps/web/src/api.ts` (`bootstrap`, `health`, `createFarmer`, `updateFarmer`, `getFarmerLedger`, `confirmSettlement`, `getSettlement`, `voidSettlement`, `updateChunk`, `verify`, `getDayReport`, `getUtterances`, `getRateCardVersions`, `saveRateCard`, `saveSettings`, `assistParse`, `getBackup`, `restoreBackup`, `seedDemoDay`, `resetDemo`, CSV builders). Implementations call the ported services directly (no HTTP). This lets screens be ported with minimal change. Errors use the same `ApiError` codes and messages (`payable_mismatch`, `bag_count_needed`, `payout_recipients_mismatch`, `payout_recipient_destination_required`, `cash_at_settlement_exceeds_payable`, `farmer_not_found`, `supersedes_not_found`, and the rest in the reference).

### 8.4 Confirm (the critical transaction)

Port `services/confirm.ts` exactly: inside **one exclusive transaction** it validates the farmer, increments the per-day `slip_counters` row, builds `PP-YYMMDD-NNN`, calls core `computeSettlement`, rejects a bag-count flag, **cross-checks `expectedPayablePaise`**, validates payout recipients, computes the verify code, inserts the settlement and chunks, posts ledger entries with core `postLedger`, logs the utterance, and links `supersedes`. A failure rolls everything back. Slip numbers stay gapless per day.

Likewise port `void.ts`, `chunks.ts`, `store.ts`, `bootstrap` (settings, active card, farmers, commodities, today's summaries, 7-day bhav averages), `reports.ts`, `farmers.ts`, `ratecard.ts`, `verify.ts`, `backup.ts`, `csv.ts`.

### 8.5 Draft state

`draft.ts` keeps the current utterance and recipient edits in `expo-sqlite/kv-store` so a restart or process death does not lose them (AA16).

---

## 9. Design system (identical look, adapted to RN)

### 9.1 Intent

The product should feel like a well-made printed ledger that happens to listen: calm, dense, exact. Warm paper, dark ink, one stamp-red accent. Hindi label large and bold with the English label small beneath. No decoration.

### 9.2 Tokens (`src/theme/tokens.ts`, the **only** file allowed to contain colour literals)

```ts
export const colors = {
  paper: '#F2EDE3', sheet: '#FFFCF6',
  ink: '#24231F', ink2: '#4D493F', ink3: '#6C6558',
  rule: '#D8CEBC', ruleStrong: '#786F61',
  stamp: '#A62B1F', stampHover: '#8E231A', stampSoft: '#F6EAE6', stampRule: '#D9B3AB',
  ok: '#2F6B3A', warn: '#8A5A00', warnSoft: '#F4EFDF', warnRule: '#D9C89B',
  mark: '#EFE0B6', focus: '#A62B1F',
  printBg: '#FFFFFF', printInk: '#000000',
} as const;
export const radius = { base: 4, input: 6, panel: 12 } as const;
export const gap = { g1: 4, g2: 8, g3: 12, g4: 16, g5: 20, g6: 24, g8: 32 } as const;
```

### 9.3 Typography

Bundled fonts (no network): **IBM Plex Sans Devanagari** 400 and 600 (UI, both scripts), **IBM Plex Mono** 400 and 600 (all numbers and money), **Noto Serif Devanagari** 600 (slip firm heading). Use the `@expo-google-fonts/*` packages and `expo-font`; hold the splash until fonts load. On Android use one font family name per weight (do not combine custom fonts with `fontWeight`). Base size 16 sp; Devanagari **line height 1.6** (matras clip when tighter) and **leave `includeFontPadding` at its default** for Devanagari text. Numbers: Plex Mono with `fontVariant: ['tabular-nums']`, right-aligned in columns, Indian digit grouping from core `formatINR`. The rupee sign is the text glyph.

### 9.4 Components (port of the web CSS classes)

| Web | RN component | Rules |
|---|---|---|
| `.panel` | `Panel` | `sheet` fill, 1 px `rule` border, radius 12, padding 20; header row with a bottom `rule` line |
| `button.btn-primary` | `Button variant="primary"` | `stamp` fill, `sheet` text, border `stamp`; disabled: `stampSoft` fill, `stamp` text, `stampRule` border |
| `.btn-secondary` | `secondary` | `sheet` fill, `ink` text, 1 px `ruleStrong` border |
| `.btn-danger` | `danger` | `stampSoft` fill, `stamp` text, `stampRule` border |
| `.btn-ghost` | `ghost` | transparent, `rule` border, `ink2` text |
| inputs | `Field` | `sheet` fill, 1 px `rule` border, radius 6, min height 48, caret `stamp`; focus border `focus` (2 px) |
| `.ruled-table` | `RuledTable` | header bold; rows with 1 px `rule` bottom; `row-subtotal` and `row-total` heavier; `row-missing` first cell gets a 3 px `stamp` left border |
| `.check-strip` | `CheckStrip` | three metrics, small uppercase `ink3` label, value Plex Mono 600 at 24 sp on phones, 28 sp on tablets |
| source tags | `SourceTag` | small plain bracketed text (*boli se*, *dar-patra se*, *haath se*, *AI se (check karo)*), not coloured badges |
| `.confirm-sheet` | `ConfirmSheet` | bottom sheet built with RN `Modal` |
| `.offline-banner` | `Banner` | `warnSoft` fill, `warnRule` border, `warn` text |
| nav item | `TabBarItem` | Hindi label bold, English small beneath; active = `stamp` colour, bold, no fill |

### 9.5 Bans (enforced by `scripts/check-bans.mjs` in `npm test`)

No gradients (`expo-linear-gradient`, `LinearGradient`), no blur or glass (`expo-blur`, `BlurView`), no soft shadows (`shadow*` props, `elevation` above 0), no emoji characters anywhere in `src/`, no colour literals (`#hex`, `rgb(`, `rgba(`, `hsl(`) outside `src/theme/tokens.ts`, no blue, purple or teal in tokens, no animation libraries (Reanimated is allowed only if a dependency requires it; do not animate with it), no icon fonts (hand-written `react-native-svg` icons with a 1.5 px stroke, ported from `Icons.tsx`), no UI kits (no React Native Paper, NativeBase, Tamagui, Gluestack).

### 9.6 Screens and navigation

**Shell:** a top bar (mandi and firm, IST date in mono, "आज: N पर्ची", language toggle **हिं | EN**), the screen, and a **bottom tab bar** with four items, Hindi primary and English secondary: **Aaj**, **Khata**, **Dar**, **Hisaab**. On width at least 840 dp the tab bar becomes a left rail. Slip and Verify are stack screens above their tabs (Slip belongs to Aaj, Verify to Hisaab). Use React Navigation (`bottom-tabs` with a **custom tab bar** matching the web nav, plus `native-stack`).

**Aaj (phone), in order:** a Panel "बोलिए / SPEAK" with the text input, the mic row (**Bolo**, the `hi-IN` or `en-IN` selector, **Saaf karo**), the mirrored transcript, the Understood and Not-understood chips, the AI-assist line (disabled with "key not set" when unconfigured), farmer ambiguity chips and the inline add-farmer form, and the collapsible sample bolis. Then a Panel "हिसाब / SETTLEMENT": check strip, review table, recipient editor, warnings. A **sticky action bar** (Pakka karo primary, Saaf karo secondary) sits above the tab bar and above the keyboard. Below: "Aaj ke parchi" rows. After confirm, navigate to the Slip screen.

**Slip screen:** the slip sheet, then the payout panel, then a sticky bar: Print, Share PNG, WhatsApp, Void or Reissue, **Agla parchi**.

**Khata, Dar, Hisaab, Verify:** ported per section 5.3. Hisaab sections in order: Roj-naama, Day-book summary, Pending UPI payouts, Settings, Backup and Demo, Self-test, Last 20 utterances.

### 9.7 The slip (RN and HTML twin)

Content and wording exactly as `SlipView.tsx`. Visual rules: `sheet` background on screen and white for print; 1 px `ink` border; the **top edge is a dashed 1 px rule drawn as an SVG line** (Android does not render mixed-side dashed borders reliably); VOID stamp rotated -18 degrees, 3 px `stamp` border, `stamp` text, centred at about 42% height; "DUPLICATE / प्रतिलिपि" banner on reprints; QR plus 8-character code at the bottom right; signatures labels at the bottom; footer "Computer generated. Verify code XXXXXXXX in Parchi-Pay." plus "Illustrative rate card" when the profile is `demo`. The thermal 58 mm variant drops the border and the QR if it will not fit, and uses 11 sp type.

The **verify QR** encodes `parchipay://verify?slip=<slipNo>&code=<code>`. Register the `parchipay` URL scheme; opening it routes to the Verify screen with fields pre-filled (works when the slip is in this device's database).

### 9.8 Microcopy

Reuse the i18n dictionaries verbatim. New Android-only strings go in `src/i18n/android.ts` in Hindi and English (mic permission rationale, offline-model note, back-to-exit toast, app lock, self-test labels, copy VPA, UPI app not found).

---

## 10. Architecture and repository layout

### 10.1 Stack

| Concern | Choice |
|---|---|
| Framework | Expo (the current stable SDK; pin exact versions; record them in `DECISIONS.md`), React Native, **development build** (not Expo Go), Hermes, New Architecture default |
| Language | TypeScript, `strict: true`, `noUncheckedIndexedAccess` (same as the web repo's `tsconfig.base.json`) |
| Navigation | `@react-navigation/native`, `bottom-tabs`, `native-stack`, `react-native-screens`, `react-native-safe-area-context` |
| Database | `expo-sqlite` (+ `expo-sqlite/kv-store` for drafts) |
| Speech | `expo-speech-recognition` (input), `expo-speech` (output) |
| Print and share | `expo-print`, `expo-sharing`, `react-native-view-shot`, `expo-file-system`, `expo-document-picker`, `expo-clipboard` |
| Crypto and ids | `expo-crypto`, `ulid`, `react-native-get-random-values` |
| QR | `react-native-qrcode-svg` with `react-native-svg` |
| Secrets and lock | `expo-secure-store`, `expo-local-authentication` |
| Camera (P1, verify scan) | `expo-camera` barcode scanning |
| Validation | `zod` (AI assist only) |
| State | React state, `useReducer` and a small context; no state library required |
| Tests | Vitest (core, data layer in Node via `BetterSqliteAdapter`), `jest-expo` plus `@testing-library/react-native` (key components, P1), Maestro flows (P1) |

If a named library does not support the installed SDK, use the closest maintained alternative and record it.

### 10.2 Layout

```
/ (PRD.md already here)
  README.md  DECISIONS.md  .gitignore  .env.example
  package.json            (npm workspaces: packages/core, apps/mobile)
  tsconfig.base.json  vitest.config.ts
  scripts/   check-bans.mjs  make-icons.mjs
  .github/workflows/ci.yml
  .maestro/  settle-headline.yaml  void-reissue.yaml  backup-restore.yaml
  packages/core/                 (copied verbatim from reference)
  apps/mobile/
    app.config.ts  eas.json  babel.config.js  metro.config.js  tsconfig.json  package.json
    index.ts                     (imports react-native-get-random-values first, then the app)
    assets/    icon.png  adaptive-icon.png  splash.png  fonts/  (generated by scripts/make-icons.mjs)
    src/
      App.tsx  navigation/  theme/  components/  i18n/  state/
      data/    db.ts  adapters/  migrations.ts  seed.ts  demo.ts  api.ts  csv.ts  backup.ts
               config.ts  assist.ts  services/{confirm,void,chunks,store,verifyCode}.ts
               repo/{bootstrap,farmers,ratecard,reports,verify}.ts
      voice/   speech.ts  readback.ts
      share/   slipHtml.ts  exportFile.ts  whatsapp.ts  fonts.ts
      screens/ aaj/  khata/  dar/  hisaab/  slip/  verify/
      runtimeGuard.ts  selfTest.ts
    __tests__/
  reference/Parchi-Pay-web/      (read-only; excluded everywhere)
```

### 10.3 Consuming the core in Metro

`packages/core` builds to `dist/` with `tsc` (it already does: `main` and `exports` point to `dist/index.js`). Add `postinstall` and a `prestart` script that run `npm run build -w packages/core`, and configure Metro for the monorepo (`watchFolders`, `nodeModulesPaths`). Do not point Metro at the `.ts` sources, because the core's imports use `.js` extensions. If Hermes or Metro rejects any core syntax, fix the Babel config, never the core.

### 10.4 Module contracts

- `packages/core` is pure TypeScript with no React Native, Node or DOM APIs. It stays that way.
- The data layer talks only to `DbAdapter`. Screens talk only to `api` (8.3) and `state`.
- Screens never compute money. They call core functions (for preview) or the repository (for confirm).

---

## 11. Performance and reliability

| Metric | Target (verify on a mid-range Android device) |
|---|---|
| Cold start to interactive Aaj | at most 2.5 s with the seed already loaded |
| First launch with seeding | at most 4 s, showing the splash only |
| Parse plus recompute, typical utterance | under 10 ms (hard limit 50 ms) |
| Keystroke to updated review table | under 150 ms perceived |
| Confirm to slip visible | under 400 ms |
| Release APK size | at most 70 MB |
| Day list | `FlatList`, at most 50 rows rendered initially, memoised rows |

Reliability: all writes are transactional; a crash mid-confirm leaves no partial slip; restore is atomic; the draft survives process death. No network call is made on app start.

---

## 12. Testing and QA

1. **Core tests** (copied): golden, property, ledger, parser, corrections, payout, numbers. Run in Vitest in Node.
2. **Data-layer tests** (ported from `apps/server/test/*`): confirm, tamper (409 payable mismatch), void and reissue, chunk updates, ledger invariants, bootstrap, reports, backup and restore, CSV, demo-day. Run in Vitest against `BetterSqliteAdapter`.
3. **Parity tests:** verify-code vector equals the web value; a backup produced by the reference code restores into this app's repository (fixture file); `confirmSettlement` output for the six golden cases equals the core output.
4. **On-device Self-test** (6.9) as a P0 screen.
5. **Component tests (P1):** TextInput to review table; ConfirmSheet; PayoutPanel split; missing-field blocking; AI assist disabled state.
6. **Maestro flows (P1):** headline sample boli to confirm to slip; void and reissue; backup then reset then restore.
7. **`docs/QA-CHECKLIST.md`:** a manual checklist for a real phone: airplane-mode settlement, offline mic, permission denied, share PDF, UPI chip, WhatsApp, back button, rotation, TalkBack, font scale, app lock.
8. **`scripts/check-bans.mjs`** (section 9.5) runs in `npm test`.

---

## 13. Build, config and release

- **`app.config.ts`:** name "Parchi-Pay", slug `parchi-pay`, scheme `parchipay`, `android.package` `com.parchipay.app`, `userInterfaceStyle: "light"`, portrait on phones, splash and adaptive-icon background `#F2EDE3` taken from `tokens.ts`, permissions limited to `RECORD_AUDIO` (plus those Expo modules add), the speech-recognition config plugin, `expo-font`, `expo-camera` (P1) and `expo-local-authentication` (P1) plugins.
- **`eas.json`:** profiles `development` (dev client), `preview` (installable **APK**, internal distribution), `production` (AAB). No credentials in the repo.
- **Local build path (no Expo account needed):** document `npx expo prebuild --platform android` then `./gradlew assembleRelease`, with notes on signing (keystore outside the repo, referenced through environment variables or `gradle.properties` not committed).
- **Scripts (root):** `typecheck`, `test`, `android` (`expo run:android`), `start` (dev client), `build:apk`, `build:core`, `lint-bans`.
- **Icons:** `scripts/make-icons.mjs` renders a simple wordmark ("प" in ink on paper, a small stamp-red corner mark, no gradient) to `icon.png`, `adaptive-icon.png` and `splash.png` with `sharp`.
- **`.env.example`:** committed, listing only the non-secret optional build variables (for example `EXPO_PUBLIC_DEMO_TOOLS=true`), with a comment that **no secret is ever read from the environment**. `.env` is git-ignored.
- **CI:** `.github/workflows/ci.yml` runs install, `typecheck`, `test` (Vitest and bans) and `expo-doctor` on every push.

---

## 14. Acceptance criteria

| ID | Criterion |
|---|---|
| AC-1 | `npm install`, `npm run typecheck` and `npm test` pass with no TypeScript errors; the core's golden and property tests pass **unchanged**. |
| AC-2 | A development build installs and opens on an Android phone and shows Aaj with the seeded firm, **11 farmers with the exact ids in 7.2**, 11 commodities and the 30-head card, with the phone in airplane mode. |
| AC-3 | The headline sample boli (Latin) yields exactly Golden Case 1 (payable ₹1,90,305, round-off -0.05, UPI chunks 1,00,000 + 90,305); the Devanagari version yields the identical settlement. |
| AC-4 | Golden Cases 1 to 6 pass on the device in the Self-test screen (Hermes), not just in Node. |
| AC-5 | Missing bhav, farmer, commodity or weight blocks Pakka karo and highlights the field; a bare number with no unit is flagged ambiguous; nothing is guessed. |
| AC-6 | Confirm runs in one transaction and posts balanced ledgers; the farmer balance after full payment is 0 (or the carry-forward); a forced mid-confirm failure leaves no partial slip. |
| AC-7 | A tampered `expectedPayablePaise` is rejected with `payable_mismatch` and stores nothing. |
| AC-8 | Void posts reversing entries; day totals exclude the voided slip; reissue links `supersedes`. |
| AC-9 | Changing the rate card creates a new version and never alters stored settlements. |
| AC-10 | Profile `mp` blocks farmer-side aadhat, shows the explanatory note and matches Golden Case 6. |
| AC-11 | The verify code of a settlement equals the web server's code for the same JSON (vector test); the Verify screen reports VALID for an untouched slip and INVALID after a stored amount is altered in a test. |
| AC-12 | A JSON backup exported by the reference web app restores correctly into this app, and a backup from this app restores into the repository tests; a failed restore changes nothing. |
| AC-13 | **Load demo day** creates exactly the 12 slips in 7.5 (including one void, one reissue, one carry-forward, one split UPI) and leaves today's report empty; **Reset data** restores the first-launch state. |
| AC-14 | The in-app mic produces text in the input on a supported device (online or with the offline Hindi pack); when permission is denied or no recogniser exists, the mic is hidden or explained and typing, voice keyboards and sample bolis still complete a settlement. |
| AC-15 | **Sunao** speaks Tol, Bhav and Dene hain in Hindi when a Hindi voice is available, and hides gracefully when not. |
| AC-16 | Print produces a correct A5 PDF and a 58 mm PDF, shareable through the Android share sheet; Devanagari matras render correctly; VOID and DUPLICATE marks appear when applicable. |
| AC-17 | UPI chunk links open the UPI app chooser; with no UPI app a clear message and **copy VPA** appear; QR codes render; **Paid hua** with UTR is recorded and survives restart. |
| AC-18 | WhatsApp and PNG share work from the Slip screen. |
| AC-19 | CSV exports open in a spreadsheet with correct Devanagari (BOM) and cells beginning with `=`, `+`, `-` or `@` are neutralised. |
| AC-20 | With no AI key, the Aaj control reads **"AI assist: key not set"** and is disabled; a placeholder key behaves the same; with a valid key suggestions need a tap each and never change money by themselves. |
| AC-21 | The ban script finds no gradients, blur, shadows, elevation above 0, emoji, UI kits or colour literals outside `tokens.ts`. |
| AC-22 | Layout works from 360 x 640 dp phones to 840 dp and wider tablets with no clipped text at 130% font scale; touch targets are at least 48 dp; TalkBack announces all controls. |
| AC-23 | The Android back button, edge-to-edge insets, keyboard avoidance (sticky action bar above the keyboard) and process-death draft recovery behave as in 6.10. |
| AC-24 | The release APK builds (`eas build --profile preview` or the local Gradle path), installs, and is at most 70 MB. |

---

## 15. Build order for the implementing agent

Work in phases; finish and test each before the next. Generate the whole repository, not a subset.

0. **Scaffold:** workspaces, `tsconfig.base.json`, copy `packages/core` from the reference, build core, Expo app skeleton, Metro monorepo config, fonts, tokens, `check-bans.mjs`, `.gitignore`, `.env.example`. Core tests green.
1. **Runtime guard and Self-test skeleton:** `runtimeGuard.ts`, `selfTest.ts` with the golden cases.
2. **Data layer:** `DbAdapter` plus both adapters, migrations, seed, services, repositories, `api.ts` facade, CSV, backup, demo. Port and run the server tests against `BetterSqliteAdapter`. All green.
3. **Theme and components:** tokens, typography, Panel, Button, Field, RuledTable, CheckStrip, Banner, tab bar, icons.
4. **Shell and navigation:** top bar, tabs and rail, stack routes, language toggle, i18n.
5. **Aaj:** input, live parse, mirrored transcript, chips, farmer picker and add form, review table with inline edit, warnings, check strip, sample bolis, confirm sheet, recipients, today's strip, draft persistence.
6. **Voice:** speech module with permissions, offline preference and fallbacks; readback and Sunao.
7. **Slip and payout:** `SlipSheet`, HTML twin, PDF print and share, PNG, WhatsApp, void and reissue, payout panel with QR, UPI intents, copy VPA, UTR, channel switch, verify QR and screen.
8. **Khata, Dar, Hisaab:** ledger and statement, rate-card editor and versions, overrides, custom charges (voice), Roj-naama, exports, settings, backup and restore, demo tools, utterances, Self-test screen, AI assist settings.
9. **Android polish:** back button, insets, keyboard, tablets, accessibility, app lock, keep-awake, process-death recovery.
10. **Build and docs:** `app.config.ts`, `eas.json`, icons, CI, Maestro flows, `docs/QA-CHECKLIST.md`, README, DECISIONS.md. Run `npm install`, `typecheck`, `test`; build a dev APK if the environment allows.

---

## 16. Risks and open questions

| Risk | Mitigation or default |
|---|---|
| **A wrong figure that looks right** (a misheard digit confirmed in a hurry) | Check strip in large type, Sunao read-back, confirm sheet when warnings exist, sanity flags, fuzzy and confusable-word marks (copied from core). |
| Hindi speech quality and offline availability vary by device and Android version | The core never depends on the mic; typing and voice keyboards are first-class; on-device preference plus model-download helper; honest one-line notes. |
| Hermes may differ from Node (`normalize`, `BigInt`, `Intl`) | Runtime guard at startup, on-device Self-test, polyfill fallback, fixed-offset IST date. |
| Expo Go cannot load the native speech module | Development build is required; README explains. |
| Some UPI apps reject prefilled intents | Copy-VPA fallback and a clear message; the app never claims payment. |
| Which party bears each charge, and UPI limits, differ by state and bank | Profiles `demo` and `mp`, bearer locks, configurable caps, per-chunk Bank or Cash, fixed notes; not legal advice. |
| Data lives only on the phone (loss, theft, reset) | JSON backup and restore through the share sheet, backup reminder after 7 days without a backup (P1), optional app lock. |
| OEM battery managers killing the app mid-draft | Draft persisted to SQLite key-value storage on every change. |
| Core drift between the web and Android repos | Core is copied verbatim; any fix is logged in `DECISIONS.md` for mirroring; parity tests guard the numbers. |

## 17. Out of scope

iOS, real payment execution or bank APIs, multi-device sync, user accounts, a cloud backend, auction and buyer billing, GST invoicing, statutory mandi forms, Bluetooth ESC/POS printing (P2 only), Play Store listing assets.

## 18. README requirements

What it is and for whom; screenshots (placeholder paths are fine); prerequisites (Node 22, JDK 17, Android SDK); install, run on a device or emulator (`npm run android`), run tests; how to build an APK (EAS and local Gradle); the first-launch seed and how to **Load demo day** and **Reset data**; how to demo without a mic (sample bolis); mic setup (permission, offline Hindi pack, voice keyboards such as Wispr Flow and Gboard); what works offline and what does not (section 0.2); the AI assist key (typed in Settings, never committed); backup and restore, including moving data from the web app; the parser grammar summary and golden table (copy from the web README); limitations (section 17, not legal advice, illustrative rates); and a short **"Built by voice"** section stating the project was developed by dictating specifications and prompts with Wispr Flow.

## 19. Glossary

Same as the web app: Arhtiya (commission agent), Aadhat (his commission), Munim (clerk), Parchi (slip), Bhav (rate per quintal), Quintal (100 kg), Bardana or bori (bags), Hamali (labour), Tulai (weighing), Nagad (cash), Khata (ledger), Roker (cash book), Roj-naama (day summary), Kasar (round-off), Baaki (balance), Vyapari (buyer).