# USB Live Testing & Debugging Guide (Android)

Use **USB Live Reload (`expo-dev-client` + `adb`)** to test code edits on your phone in 1–2 seconds with full JS and native Android logs — without installing Android Studio or waiting on a full APK rebuild for every change.

---

## 1. One-Time PC Setup (Windows)

Install **Android Platform-Tools (`adb`)** (~15 MB):

```powershell
winget install --id Google.PlatformTools --exact --accept-source-agreements --accept-package-agreements
```

Open a **fresh** PowerShell window (so the updated `PATH` loads) and verify:

```powershell
adb version
```

---

## 2. One-Time Phone Setup (Android)

1. Open **Settings → About phone** (or **Software information**) and tap **Build number** **7 times** until *"You are now a developer!"* appears. *(On Xiaomi/Redmi/Poco, tap **MIUI / HyperOS version** 7 times.)*
2. Open **Settings → System → Developer options** (or **Additional settings → Developer options**):
   - Turn **USB debugging** **ON**.
   - *(Xiaomi/Redmi/Poco only)* Also turn ON **Install via USB** and **USB debugging (Security settings)**.
3. Plug the phone into your PC using a **data-capable USB cable**, unlock the screen, set USB mode to **File Transfer (MTP)**, and tap **Allow** on *"Allow USB debugging?"*.
4. Confirm connection from the repo root:
   ```powershell
   npm run usb:devices
   ```
   Expected output: `<serial>    device` (not `unauthorized`).

---

## 3. Install the Dev-Client APK Once Over USB

A **Release** APK locks the JavaScript bundle inside the APK. For USB live reload, install the **Debug Dev-Client** APK once:

1. On GitHub, go to **Actions → Build Android APK → Run workflow**, keep `variant: debug`, and run it.
2. Download the **`parchi-pay-dev-client-apk`** artifact and extract `app-debug.apk`.
3. If an older Release build of Parchi-Pay is installed on the phone, uninstall it first (Release and Debug APKs use different signing keys):
   ```powershell
   adb uninstall --user 0 com.parchipay.app
   ```
   *(Always pass `--user 0` on Samsung phones if Secure Folder / Dual Messenger `user 150` is active.)*
4. Install `app-debug.apk`:
   ```powershell
   adb install --user 0 "C:\path\to\app-debug.apk"
   ```
   *(You only need to rebuild/reinstall `app-debug.apk` if native packages in `package.json` or `app.config.ts` change.)*

---

## 3B. Download & Install the Actual Standalone App (Release APK — No PC/Metro Required)

Once you want the standalone app that works completely offline without connecting to your PC/Metro:

### Option 1 — Download Prebuilt Release APK from GitHub Actions
1. Open your GitHub repository → **Actions → Build Android APK**.
2. Click the latest green run on `main` (or click **Run workflow** and pick `variant: release` or `both`).
3. Under **Artifacts**, download **`parchi-pay-android-apk`** and extract **`app-release.apk`**.

### Option 2 — Build Release APK Locally with Docker (No Android Studio Required)
```powershell
docker compose run --rm apk-release
```
This writes the standalone APK to **`dist-apk/parchi-pay-release.apk`**.

### Install on Android Phone
- **Via Phone Browser / File Manager:** Copy `app-release.apk` to your phone and tap it to install *(if a Debug dev-client build is already installed, uninstall it first because Debug and Release APKs have different signing keys)*.
- **Via USB (`adb`):**
  ```powershell
  adb uninstall --user 0 com.parchipay.app
  adb install --user 0 "C:\path\to\app-release.apk"
  ```

---

## 4. Daily USB Live-Reload Workflow & Viewing Logs

### Terminal 1 — Live Metro Server (Docker or Local)

**Using Docker (Recommended for Teammates — Zero Local Node/SDK Setup):**
```powershell
adb devices                       # confirm phone says "device" (tap Allow on phone if "unauthorized")
adb reverse tcp:8081 tcp:8081     # forward phone's port 8081 -> PC's port 8081
docker compose run --rm --service-ports metro
```
Press **`r`** directly inside Terminal 1 to reload the app, or **`m`** to open the Expo Dev Menu on the phone.

**Or Using Local Node/npm (Without Docker):**
```powershell
npm run usb:start
```
This runs `adb reverse tcp:8081 tcp:8081`, builds `@parchi/core`, and starts `expo start --dev-client --localhost` (press **`r`** to reload, **`j`** for DevTools).

- Open **Parchi-Pay** on your phone.
- On the Dev-Client screen, tap **`http://localhost:8081`** (or choose **Enter URL manually** → `http://localhost:8081` → **Connect**).
- Note: Wait a few seconds on the very first load while Metro compiles the bundle; if the *"This is the developer menu"* popup appears, tap **Continue**.

### Terminal 2 — Native Android, Mic & AI4Bharat C++ Logs (Always Run on Host PC)
```powershell
npm run usb:logs
```
*(Or without Node installed locally: `adb logcat -s ReactNativeJS sherpa-onnx SpeechRecognizer AndroidRuntime:E`)*

Filters `adb logcat` for `ReactNativeJS`, `sherpa-onnx` (AI4Bharat IndicConformer), `SpeechRecognizer`, and `AndroidRuntime:E`.

Useful extra commands in Terminal 2:
- Clear old logs before testing a scenario: `adb logcat -c`
- Dump all native errors: `adb logcat *:E`
- Re-bind USB tunnel if you unplugged & replugged the cable: `adb reverse tcp:8081 tcp:8081`
- Trigger reload/Dev Menu anytime via `adb`: `adb shell input text "RR"` / `adb shell input keyevent 82`
- Rebuild `@parchi/core` after editing `packages/core/src/*`: `docker compose run --rm shell -c "npm run build:core"` (or `npm run build:core` on host)

---

## 5. Full-App End-to-End Test Checklist

1. **Login & Sign Up (`AuthScreen` & `Hisaab`):**
   - On launch, test **नया खाता (Sign Up)**: create a trader account (Name, 10-digit Mobile, Firm Name, Mandi, 4+ char PIN) and confirm it logs in and updates the Firm header.
   - Open **हिसाब (Hisaab) → व्यापारी खाता (Trader Account)** → tap **लॉग आउट (Log Out)**.
   - Test **लॉग इन (Login)** with wrong PIN (confirm error banner) and then the right PIN, or tap **डेमो खाता खोलें (`9826000000` / `1234`)**.
2. **On-Device Self-Test (`हिसाब / Hisaab`):** Run **स्व-जाँच (`On-device Self-test`)** to verify SQLite, SHA-256 signing, golden math, and parser checks under Hermes.
3. **Offline AI4Bharat Voice (`आज / Aaj`):**
   - In **Hisaab**, download **AI4Bharat IndicConformer (~189 MB)** if not installed yet.
   - Turn **Flight Mode ON** (or toggle the mic pill to **`ऑफ़लाइन`**), tap **`बोलो`**, dictate a full deal (e.g., *"42 quintal soyabean Ramlal Depalpur wale ka, 4650 rupaye quintal, 8 rupaye hamali, nagad mein 5000 diye"*), and tap **`रोकें`**.
   - Check `[AI4Bharat] Transcribed ...` in Metro/logcat and confirm all Review Table slots populate accurately.
4. **Online Phone Mic (`फ़ोन माइक`):** Turn **Flight Mode OFF**, switch pill to **`फ़ोन माइक`**, dictate `"Mohan ka gehu 10 quintal, bhav 2550, bina hamali ke"`, and verify Hamali marks removed.
5. **Natural Mandi "Hisaab Sunao", Corrections & Guard:**
   - Add `"bhav 2600 kar do"` via the follow-up bar and verify missing `bhav` or `bhada 500` blocks **`पक्का करो`**.
   - Tap **`सुनो`** on the Check Strip and **`पूरा हिसाब सुनें (Read-Back)`**: listen for natural Indian mandi speech in **हज़ार, लाख, रुपये, पैसे** with clause pauses (no raw currency symbols spoken aloud), and tap again while playing to verify immediate stop.
6. **Final Parchi Sharing Anywhere & Slip Lifecycle (`SlipScreen`):**
   - Tap **`पक्का करो`** → confirm slip → test the **अंतिम पर्ची भेजें (WhatsApp या कहीं भी)** panel:
     - **`पर्ची फोटो भेजें (WhatsApp / कहीं भी)`**: confirm Android share chooser sends the stamped Parchi PNG to WhatsApp, Telegram, Gmail, Drive, or Quick Share.
     - **`WhatsApp (सीधे किसान को)`**: confirm direct WhatsApp chat opens prefilled with itemized deductions, payable, and verify code.
     - **`टेक्स्ट भेजें (SMS / ऐप)`**: confirm system text share works across SMS/notes/chat apps.
   - Also test **PDF (A5 & 58mm)**, **System Print**, **Open UPI / Copy VPA**, **Mark paid**, **Void + Reissue**, and **Verify Slip** in Hisaab.
7. **Rate Card (`दर`) & Ledger (`खाता`):** Verify farmer Dr/Cr ledger updates, edit/save a new rate card version, verify **MP** profile locks Aadhat to buyer-borne, and tap past slip numbers in Khata/Roj-naama to reopen & share any final parchi.
8. **Exports & Encrypted Backup (`हिसाब`):** Export **Slips CSV** / **Ledger CSV**, export an **Encrypted Backup** (6+ char passphrase), and verify **Download JSON Backup → Reset data → Restore JSON**.

For the full in-depth combination matrix covering speech variations, sentence-order changes, Devanagari/Hinglish spellings, numbers, ASR homophones, multi-turn corrections, and Mandi Guard negative tests, see [SPEECH_AND_PARSER_TEST_MATRIX.md](./SPEECH_AND_PARSER_TEST_MATRIX.md).
