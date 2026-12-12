# Parchi-Pay Android Manual QA Checklist

Run on a physical Android phone (Android 11+) and a tablet (>= 840 dp).

## Offline & Startup
- [ ] Enable Airplane Mode before launching the app.
- [ ] Confirm splash holds briefly, Aaj opens with seeded firm ("श्री गणेश आढ़त (sample)"), 11 farmers, 11 commodities, 30-head Indore rate card.
- [ ] Open Hisaab -> **Self-test**: confirm all checks (Runtime Guard, Golden Cases 1–6, 10 Parser Utterances, Verify Vector, SQLite Round-trip) show **PASS**.

## Voice, Mic & Permissions
- [ ] Tap **Bolo** for the first time; verify `RECORD_AUDIO` rationale and prompt appear.
- [ ] Deny permission: confirm clear message + **Open app settings** button appear; sample bolis and typing/Wispr Flow still work.
- [ ] Grant permission and speak Hindi/Hinglish: interim words stream into box, auto-stops ~1.8 s after last final result, screen stays awake while listening.
- [ ] Toggle **Offline mic (on-device)** in Hisaab Settings; if Hindi pack is missing, confirm download button opens Google speech model download or settings.
- [ ] Tap **Sunao**: verify Tol, Bhav, Dene hain are spoken in Hindi (`hi-IN`).

## Settlement, Print, Share & Payout
- [ ] Tap Sample Boli #1 (headline Soyabean): Check strip shows `42.30 q`, `4,650`, `₹1,90,305`; confirm missing fields block **Pakka karo**.
- [ ] Tap **Pakka karo**: Slip screen renders with dashed SVG top border, Noto Serif firm heading, Verify QR + 8-hex code.
- [ ] Tap **Share PDF (A5)** and **Share PDF (58mm)**: inspect PDFs in viewer — Devanagari matras intact, Plex Mono columns aligned, VOID/DUPLICATE marks render when applicable.
- [ ] Tap **Share PNG** and **WhatsApp**: confirm system share sheet / WhatsApp opens with prefilled bilingual slip summary.
- [ ] On Payout panel: tap **Open UPI** (verify chooser or *"UPI app nahi mila"* + **Copy VPA** fallback), verify QR renders, enter UTR and tap **Paid hua**, restart app and confirm Paid state persists.

## Android Platform & Accessibility
- [ ] Hardware Back button: Slip -> Aaj; Khata detail -> Farmer list; Aaj with unsaved draft -> *"Dobara dabayen: bahar"* toast on 1st press, exit on 2nd.
- [ ] Force-kill app mid-draft; reopen and confirm draft text and active route restore.
- [ ] Enable Android Dark Mode: verify paper/sheet colours remain light (no force-dark inversion).
- [ ] Set system font scale to 130% and enable TalkBack: verify no clipped labels and all touch targets >= 48 dp.
- [ ] Test on tablet (>= 840 dp) in landscape/portrait: left navigation rail, two-column Aaj, master-detail Khata.
- [ ] Enable **App lock** in Hisaab Settings: cold start and >2 min background return prompt biometric/PIN gate.

## Pakki Parchi, Mandi Guard & Platform Upgrades
- [ ] **Conversational multi-turn:** Speak/type `"Ramlal ka soyabean 42 quintal 30 kilo, bhav 4650"`, choose Depalpur, add turn `"bhav 4700 kar do"` while Read-Back is playing — verify TTS stops immediately, draft bumps version, and approval resets.
- [ ] **Mandi Guard:** Dictate `"Rakesh ka soyabean 10 quintal, bhav 4500, bhada 500"` — verify Confirm is blocked (`Rajesh`/`Rakesh` never resolve to Ramesh, `bhada 500` flagged). Test outlier rate (`bhav 9000`), verify warning explanation and operator override audit entry in Hisaab → Audit Log.
- [ ] **Pakki Parchi QR on 2nd phone:** Confirm slip, scan signed Pakki Parchi QR with a second phone camera opening `docs/verify/` (or scan in Verify tab), verify Ed25519 signature PASS, tap **Simulate ₹100 Alteration** to verify signature FAIL, test Farmer Acknowledge and Report Discrepancy actions.
- [ ] **Payment Clock & Extended Channels:** Verify pending slip appears in Aaj Payment Clock with elapsed time; test UPI `Open UPI` transitions state only to `INITIATED` (never "Payment successful"), test NEFT/RTGS masked bank beneficiary + Reconcile.
- [ ] **Ask Your Khata & Encrypted Backup:** Ask `"Aaj kitni parchi bani?"` / `"Mohan ka kitna baaki hai?"` in Khata/Aaj; test CSV farmer import validation; export & restore password-encrypted backup (`AES-256-GCM`) and verify wrong passphrase is rejected.
