# Parchi-Pay Android (पर्ची-पे)

**BOLI → HISAAB → BHAROSA · BOLO. JAANCHO. PAKKA KARO.**

**A voice-native mandi settlement slip, Mandi Guard safety engine, Ed25519-signed Pakki Parchi, Payment Clock, and Khata Android app — running 100% on-device with no backend.**

Built for *India Runs on Voice* (Scaler × Wispr Flow, Track 04: Small Business).

---

## Download Android App (Auto-Updated)

- **Direct APK Download (always latest `main` build):** [**Download `parchi-pay-release.apk`**](https://github.com/Jay-Dosi/Parchi-Pay-app/releases/latest/download/parchi-pay-release.apk)
- **All Release Files & Notes:** [GitHub Releases (`latest`)](https://github.com/Jay-Dosi/Parchi-Pay-app/releases/latest) *(republished automatically by [build-apk.yml](.github/workflows/build-apk.yml) whenever code is pushed to `main`; CI build artifacts are also available under [Actions → Build Android APK](https://github.com/Jay-Dosi/Parchi-Pay-app/actions/workflows/build-apk.yml)).*

---

## Core Architecture & Capabilities

- **Voice-First Multi-Turn Engine (`packages/core/src/voice/conversation.ts`):** Handles 11 intents (`NEW_TRANSACTION`, corrections for farmer/weight/rate/advance/deductions, clarification replies, read-back approval/cancellation), enforces `draftVersion` tracking, cancels outdated TTS read-back immediately when edited, and invalidates stale approvals.
- **3-Layer Mandi Guard (`packages/core/src/mandiGuard.ts`):** Combines honest speech transparency (never fabricates acoustic confidence scores), parsing confidence/ambiguity checks (hard-blocking unparsed numbers like `bhada 500`, `pichhla 5000 baaki`, and similar names like `Rajesh`/`Rakesh`/`Rohan`), and firm-history business validation with audited overrides.
- **Spoken Read-Back (`packages/core/src/voice/speakNumbers.ts`):** Reads farmer, village, commodity, weight, bhav, gross, itemized deductions + basis, advance, net payable, channel, and remaining balance aloud before confirming.
- **Pakki Parchi Trust Pass (`packages/core/src/pakkiParchi.ts`, `docs/verify/index.html`):** Offline Ed25519 signatures backed by Keystore-stored keys (`expo-secure-store`), PII-minimised QR payload (`https://.../verify/?p=...&s=...`), standalone static verification page (works on any second phone camera without installing Parchi-Pay), tamper test, void/reissue lineage, and explicit trust-boundary disclosures.
- **Jurisdiction-Aware Rules (`packages/core/src/jurisdiction.ts`):** Configurable state, mandi, role, payout window, and MP Krishi Upaj Mandi Adhiniyam (Sections 32, 36, 37) caution with buyer-vs-seller charge separation and config audit log.
- **Payment Clock & Multi-Channel Safety (`apps/mobile/src/data/repo/paymentClock.ts`, `packages/core/src/payment.ts`):** Explicit `PENDING`, `INITIATED`, `MANUALLY_MARKED_PAID`, `UTR_RECORDED`, `RECONCILED`, `FAILED`, and `PARTIALLY_PAID` states across UPI, NEFT, RTGS, Bank, Cash, and Other channels; EOD unpaid report export.
- **Ask Your Khata, Onboarding, CSV Import & Encrypted Backup:** Deterministic SQLite Q&A + TTS, guided trader setup wizard, validated non-overwriting farmer CSV import, and AES-256-GCM + PBKDF2-SHA256 encrypted backup export/restore.

---

## Screenshots

- **Aaj** (Today — voice dictation, mirrored transcript, check strip, live review table): `docs/screenshots/aaj.png` *(placeholder path)*
- **Slip & Payout** (Bilingual A5 / 58 mm slip, split UPI links & QR, Paid/UTR): `docs/screenshots/slip.png` *(placeholder path)*
- **Khata & Dar** (Farmer ledger, 30-head Indore rate card, Roj-naama): `docs/screenshots/khata.png` *(placeholder path)*

---

## Prerequisites

- **Node.js** 22+
- **JDK 17** (for local Android Gradle builds)
- **Android SDK** (platform-tools / `adb`, build-tools) & an Android 11+ device or emulator
- **Development build required:** `expo-speech-recognition` includes native Android modules and cannot run in Expo Go.

---

## Install & Run

```bash
npm install
npm run typecheck
npm test              # Vitest (core + on-device SQLite data layer + parity) + scripts/check-bans.mjs
npm run test:components # Jest + React Native Testing Library component tests
```

Run on a connected Android phone or emulator (development build):

```bash
npm run android
```

Start the Metro dev server for an already-installed dev client:

```bash
npm start
```

### USB Live Testing & Logs (Recommended for Fast Iteration)

Connect an Android phone over USB (`adb`) to get 1–2s Fast Refresh updates and live JS + native AI4Bharat/`SpeechRecognizer` logs without rebuilding APKs every time:

```bash
npm run usb:devices   # check phone USB connection
npm run usb:start     # bind adb reverse tcp:8081 + start Metro on localhost
npm run usb:logs      # stream ReactNativeJS, sherpa-onnx, SpeechRecognizer & crash logs
```

See the full step-by-step setup and test checklist in [**docs/USB_TESTING.md**](docs/USB_TESTING.md).

### Docker Workflow (Zero Local Tooling Setup for Teammates)

Teammates only need **Docker Desktop / Docker Engine** (no local Node 22, JDK 17, Android SDK, NDK, or CMake required):

```bash
# 1. Build the dev image once (Node 22 + JDK 17 + Gradle 9.4.1 + Android SDK 36/37 + NDK 27.1 + CMake 3.22.1)
docker compose build test

# 2. Run build, typecheck, Vitest + ban check, and Jest component tests inside Docker
docker compose run --rm test

# 3. Start interactive Metro dev server in Docker for USB (`adb reverse tcp:8081 tcp:8081`) or Wi-Fi
#    (--service-ports lets you press `r` to reload and `m` for the Dev Menu directly inside this terminal)
docker compose run --rm --service-ports metro

# 4. Open an interactive Linux shell inside the preconfigured environment
docker compose run --rm shell
```

Note for USB testing with Docker Metro on Windows/macOS: run `adb reverse tcp:8081 tcp:8081` and `npm run usb:logs` (`adb logcat`) directly on the host machine (USB passthrough isn't needed for Docker Desktop), while Metro compiles & serves JS on `localhost:8081` from inside the container.

---

## Building an APK

### Option A: EAS Build (Preview APK / Production AAB)

```bash
npm run build:apk     # runs eas build --platform android --profile preview
```

Profiles in `apps/mobile/eas.json`:
- `development`: Dev client APK for testing
- `preview`: Installable release APK (`internal` distribution)
- `production`: Play Store AAB

### Option B: Local Gradle Build (no Expo account required)

```bash
npm run build:core
cd apps/mobile
npx expo prebuild --platform android
cd android
./gradlew assembleRelease
```

The release APK is written to `apps/mobile/android/app/build/outputs/apk/release/app-release.apk`. Keep any release keystore **outside** the repository and configure signing via environment variables or untracked `~/.gradle/gradle.properties`.

### Option C: Docker APK Build (Zero Local Android SDK Required)

```bash
docker compose run --rm apk-debug     # writes dist-apk/parchi-pay-debug.apk (for USB live reload)
docker compose run --rm apk-release   # writes dist-apk/parchi-pay-release.apk (standalone app)
```

Gradle artifacts are cached in the `parchi_gradle_cache` Docker volume so subsequent builds reuse downloaded dependencies.

### Option D: Download Prebuilt APK from GitHub Actions

1. Open **Actions → Build Android APK** on GitHub and select the latest green run on `main` (or trigger **Run workflow** choosing `release`, `debug`, or `both`).
2. Download **`parchi-pay-android-apk`** (`app-release.apk` — standalone app) or **`parchi-pay-dev-client-apk`** (`app-debug.apk` — USB live-reload shell).
3. Install on your Android phone (if switching between Debug and Release builds, run `adb uninstall --user 0 com.parchipay.app` first):
   ```powershell
   adb install --user 0 "C:\path\to\app-release.apk"
   ```

---

## First-Launch Seed, Demo Day & Reset

On first launch, `parchi.db` is created and seeded before the splash hides:
- **Firm**: `श्री गणेश आढ़त (sample)` / `Sri Ganesh Aadhat (sample)`, Indore Mandi
- **11 Farmers**: exact IDs (`f_01_ramlal_dep` … `f_11_babulal_hatod`), including two Ramlals (Depalpur, Sanwer) for disambiguation and Babulal (no phone/VPA) for the missing-VPA prompt
- **11 Commodities** and the **30-head Indore sample rate card** (`rc_indore_sample_v1`, Hamali ₹8/q, Tulai ₹2/q, Aadhat 1%, Bardana ₹0)

In **Hisaab → Backup & Demo**:
- **Load demo day (12 slips)** inserts 12 settlements across dates 60–120 days before today (including 1 voided slip, 1 reissue linking `supersedes`, 1 carry-forward advance, and 1 split UPI), keeping today's report empty.
- **Reset data** clears all tables and restores the initial seed.

---

## How to Demo Without a Mic

1. On **Aaj**, tap **उदाहरण बोली ▸ (Sample utterances)** and select any of the 6 seeded utterances.
2. Or type / dictate into the input box using **Wispr Flow**, **Gboard voice typing**, or any Android voice keyboard.
3. Run **Hisaab → स्व-जाँच (Self-test)** to verify all 6 golden cases, 10 parser utterances, the SHA-256 verify vector, runtime guard, and SQLite round-trip directly under Hermes on the device.

---

## Mic Setup & Offline vs Online Boundaries

- **Permissions**: `RECORD_AUDIO` is requested when you first tap **बोलो (Bolo)**. If denied, typing and voice keyboards continue to work, and a button opens Android App Settings.
- **Built-in Phone Mic (Main) + AI4Bharat Offline Fallback**: Built-in phone speech recognition runs first; if offline or unavailable, it falls back automatically to on-device **AI4Bharat IndicConformer** (`react-native-sherpa-onnx`, downloadable ~189 MB in **Hisaab → Settings**) or Android's offline pack.
- **Works in Airplane Mode**: Voice/text parsing (`@parchi/core`), AI4Bharat IndicConformer offline STT (once downloaded), settlement calculations, slips, Khata, Dar, Roj-naama, CSV exports, JSON backup/restore, SHA-256 verification, and on-device TTS.
- **Requires Device/Network**: Online phone speech recognition (when offline models are not downloaded), optional AI assist, opening WhatsApp, and opening the UPI app.

---

## Optional AI Assist Key

No secret is ever bundled or read from `.env`. To use the optional AI parser second opinion:
1. Open **Hisaab → Settings → AI Assist**.
2. Toggle **Enable AI assist** on and paste your Anthropic API key (stored in the Android Keystore via `expo-secure-store`).
3. Without a key (or with a placeholder key), the Aaj control is disabled and displays **`AI assist: key not set`**.
4. When enabled, tapping **AI से पूछो (Ask AI assist)** confirms external transmission, then displays tap-to-apply suggestions tagged **`[AI से (जाँच करें)]`**; money is always recomputed by the deterministic engine.

---

## Backup, Restore & Moving Data from the Web App

- **Export**: **Hisaab → Download JSON Backup** writes the exact same v1 JSON format as the web app and opens the Android share sheet (save to Drive, WhatsApp, or device storage).
- **Restore**: **Hisaab → Restore JSON** opens the Android document picker, validates the JSON schema, and atomically replaces all tables in one SQLite transaction. A malformed file leaves existing data untouched.

---

## Voice Parser Grammar Summary

`raw text → normalise → tokenise → number-phrase & lexicon tagging → slot filling → farmer match → ParsedDeal`

- **Numbers (0–99 + multipliers + fractions):** Latin & Devanagari words (`bayalis`, `बयालीस`, `chaar hazaar chhe sau pachaas`, `ek lakh nabbe hazaar...`), Devanagari & Latin digits (`४,६५०`, `1,25,000`), fractions (`dedh`, `dhai`, `sava`, `saade`, `paune`, `aadha`), percentages (`ek pratishat`, `1.5%`).
- **Slots:** Farmer (transliteration-tolerant fuzzy matching + village disambiguation), Commodity (11 seeded crops), Weight (`quintal` + `kilo`; bare numbers flagged ambiguous), Bhav (`bhav/rate/dar`), Deductions (`hamali`, `tulai`, `aadhat`, `bardana` + bag count, `mandi_fee`, plus `nahi`/`mat lagao` removal), Cash advances (`nagad/cash/advance/peshgi`), UPI hint.
- **Corrections (Flow B):** `bhav 4,700 kar do`, `hamali hata do`, `nagad 5000 kar do`, `gaon Depalpur`.
- **Transparency:** Matched spans are highlighted in the mirrored transcript; unparsed tokens appear as chips. Missing required fields block **पक्का करो (Confirm)** and are never guessed.

---

## Golden Test Cases (verified in `packages/core/test/settlement.golden.test.ts` & on-device Self-test)

All cases use Indore sample rates (Hamali ₹8/q, Tulai ₹2/q, Aadhat 1%, profile `demo`) unless noted:

| # | Input | Gross (₹) | Deductions (₹) | Net (₹) | Cash Paid (₹) | Payable (₹) | Round-off / Notes |
|---|---|---|---|---|---|---|---|
| 1 | 42 q 30 kg @ 4,650, cash 4,000 | 1,96,695.00 | 2,389.95 | 1,94,305.05 | 4,000.00 | **1,90,305** | -0.05 · UPI 1,00,000 + 90,305 |
| 2 | 18 q @ 2,500, 40 bags × ₹18 | 45,000.00 | 1,350.00 | 43,650.00 | 0 | **43,650** | 0.00 · per-bag bardana |
| 3 | 7 q 5 kg @ 5,400, cash 3,500 | 38,070.00 | 451.20 | 37,618.80 | 3,500.00 | **34,119** | +0.20 · half-up rupee |
| 4 | 1 q @ 4,000, cash 5,000 | 4,000.00 | 50.00 | 3,950.00 | 5,000.00 | **0** | carry-forward ₹1,050.00 |
| 5 | 3 q 7 kg @ 4,333, aadhat 1.5% | 13,302.31 | 230.23 | 13,072.08 | 0 | **13,072** | -0.08 · half-up on paise |
| 6 | Case 1 under profile `mp` | 1,96,695.00 | 423.00 | 1,96,272.00 | 4,000.00 | **1,92,272** | aadhat ₹1,966.95 buyer-borne |

---

## Limitations

- **Android only**: No iOS, web, or multi-device cloud backend sync.
- **No automated bank/UPI payment execution**: Generates `upi://pay` intents (moving status only to `INITIATED`, never "Payment successful"), bank/NEFT/RTGS masked beneficiary tracking, and manual UTR / Reconcile states.
- **Bluetooth thermal printing (ESC/POS)** is a P2 experimental toggle; 58 mm and A5 PDF via `expo-print` + Android's share sheet is the supported print path.
- **Illustrative rates & legal guidance disclaimer**: Seeded mandi rates and `demo` / `mp` profiles are samples, and software settings are not legal compliance certification — verify applicable Sections (e.g., MP Mandi Act 32, 36, 37) with your Mandi Samiti or counsel.
- **Public Verification Page (`docs/verify/index.html`)**: Uses browser native WebCrypto Ed25519 (Chrome 113+) offline, with ESM `@noble/ed25519` fallback when network is present on older browsers; signed payload creation runs 100% offline on device.

---

## 3-Minute Hackathon Demo Script

1. Enable **Airplane Mode** on Android device (`Hisaab → Self-test` passes offline).
2. On **Aaj**, dictate a mandi deal (or select Sample Boli): `"Ramlal ka soyabean 42 quintal 30 kilo, bhav 4650, chaar hazaar nagad diya"`.
3. Demonstrate **farmer ambiguity**: pick `Ramlal Patidar (Depalpur)` vs `Sanwer`.
4. Add a second conversational turn: `"bhav 4700 kar do"` (observes `draftVersion` bump & stale approval reset).
5. Trigger a **Mandi Guard** warning (e.g., outlier rate or demo farmer-side commission caution) and inspect the What/Why/Action explanation + override log.
6. Tap **Full Read-Back (पूरा हिसाब सुनें)** and hear farmer, weight, bhav, gross, itemized deductions, advance, net payable, and channel spoken aloud.
7. Approve & tap **पक्का करो (Confirm)** to persist the slip in SQLite.
8. View the **Pakki Parchi** signed QR on the Slip screen (plus trust-boundary disclosures).
9. Scan the QR code with a **second phone** to open `docs/verify/index.html` (or scan inside Parchi-Pay's **Verify** tab).
10. Observe **PAKKI PARCHI VERIFIED (ED25519)** with Key ID & settlement details.
11. Tap **Simulate ₹100 Alteration** to watch cryptographic verification **FAIL** live.
12. Return to **Aaj** and show the **Payment Clock** tracking pending payout, elapsed time, and EOD unpaid report.

---

## Built by Voice (Honest Development Story)

Parchi-Pay was engineered using **Wispr Flow** for hands-free voice dictation of specifications, Hindi/Hinglish grammar edge cases, and engineering prompts during development. **In-app Android voice capture uses Android/Google on-device speech recognition (`expo-speech-recognition`) and Android TTS (`expo-speech`) directly — the app does not call a Wispr Flow runtime API.**
