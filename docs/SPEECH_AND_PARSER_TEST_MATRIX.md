# In-Depth Human Test Matrix: Speech, Sentence Variance & Parser QA

Use this guide to systematically test **every spoken phrasing, script variation, word-order change, ASR slip, correction flow, and safety block** on a real Android phone over USB (`npm run usb:start` + `npm run usb:logs`).

---

## 0. How to Run Each Test

Test critical cases across all **three input modes** on the **आज / Aaj** tab:

1. **Mode A — Typed / Pasted (Pure Parser Check):** Paste/type directly into **बोलिए** to verify deterministic parsing independently of the microphone.
2. **Mode B — Phone Mic (`फ़ोन माइक`, Internet ON):** Test both `hi-IN` and `en-IN` pills by speaking naturally.
3. **Mode C — Offline AI4Bharat IndicConformer (`ऑफ़लाइन` pill or Flight Mode ON):** Tap **बोलो**, speak the full sentence, tap **रोकें (Stop)**, and check Terminal 1 (`[AI4Bharat] Transcribed ...`) to verify what the offline model heard vs what the parser extracted.

> **Before starting:** Reset or load demo data in **हिसाब → Load demo day** so your farmer list matches the Seeded Reference Data below.

---

## 1. Seeded Reference Data (Expected Matches)

| Farmer Name (Hi / En) | Village | Phone | UPI VPA | Expected Behaviour |
|---|---|---|---|---|
| रामलाल पाटीदार / Ramlal Patidar | `Depalpur` | `9826011001` | `ramlal.patidar@upi` | Matches only if Depalpur given (ambiguity otherwise) |
| रामलाल वर्मा / Ramlal Verma | `Sanwer` | `9826011002` | `ramlal.verma@upi` | Matches only if Sanwer given (ambiguity otherwise) |
| कैलाश माली / Kailash Mali | `Mhow` | `9826011003` | `kailash@upi` | Matches unambiguously |
| मोहन चौधरी / Mohan Choudhary | `Hatod` | `9826011004` | `mohan@upi` | Matches unambiguously |
| सुरेश यादव / Suresh Yadav | `Gautampura` | `9826011005` | `suresh.yadav@upi` | Matches unambiguously |
| महेश जाट / Mahesh Jat | `Betma` | `9826011006` | `mahesh@upi` | Matches unambiguously |
| रमेश धाकड़ / Ramesh Dhakad | `Kampel` | `9826011007` | `ramesh@upi` | Matches unambiguously |
| दिनेश पटेल / Dinesh Patel | `Depalpur` | `9826011008` | `dinesh@upi` | Matches unambiguously |
| गोपाल शर्मा / Gopal Sharma | `Sanwer` | `9826011009` | `gopal@upi` | Matches unambiguously |
| शंकर ठाकुर / Shankar Thakur | `Mhow` | `9826011010` | `shankar@upi` | Matches unambiguously |
| बाबूलाल प्रजापत / Babulal Prajapat | `Hatod` | *(empty)* | *(empty)* | Matches farmer; Slip Payout prompts for missing VPA |

**Default Indore Rate Card (Demo Profile):**
- `Hamali`: ₹8 / quintal (`farmer`)
- `Tulai`: ₹2 / quintal (`farmer`)
- `Aadhat`: `1%` of gross (`farmer` in Demo, **locked `buyer` in MP profile**)
- `Bardana`: ₹0 / bag (active once bags count spoken)

---

## 2. Sentence Order & Grammar Variance

| ID | Phrasing / What to Say | Variance Tested | Expected Parsed Output |
|---|---|---|---|
| **S01** | `Ramlal Depalpur wale ka soyabean 42 quintal 30 kilo, bhav 4650, chaar hazaar nagad diya` | Standard canonical order | Ramlal (Depalpur), Soyabean, 42.30 q, ₹4,650, Nagad ₹4,000, Payable **₹1,90,305** |
| **S02** | `42 quintal soyabean Ramlal Depalpur wale ka, 4650 rupaye quintal, 8 rupaye hamali, nagad mein 5000` | Weight-first, farmer in middle, inferred bhav, reverse hamali, `mein` connector | Ramlal (Depalpur), Soyabean, 42.00 q, ₹4,650, Hamali ₹8, Cash ₹5,000 |
| **S03** | `bhav hai 4700, 10 quintal gehu Mohan ka, 2 rupaye tulai` | Bhav-first (`bhav hai`), farmer at end | Mohan, Gehu, 10.00 q, ₹4,700, Tulai ₹2 |
| **S04** | `Mohan bhai ko soyabean 10 quintal, 4650 ke bhav se` | Postposition `ko` + honorific `bhai` + `ke bhav se` | Mohan, Soyabean, 10.00 q, ₹4,650 |
| **S05** | `Ramlal ji ne chana 15 quintal becha, gaon Sanwer, rate 5800` | `ji` + `ne` + `gaon <village>` placed later | Ramlal Verma (Sanwer), Chana, 15.00 q, ₹5,800 |
| **S06** | `रामलाल देपालपुरवाले का गेहु दस क्विंटल, भाव लगा 2550` | Joined `देपालपुरवाले` + `भाव लगा` | Ramlal Patidar (Depalpur), Gehu, 10.00 q, ₹2,550 |
| **S07** | `राम लाल को सोया बीन 10 क्विंटल गांव देपालपुर भाव 4650` | Split first name (`राम लाल`) + split crop (`सोया बीन`) + no commas | Ramlal Patidar (Depalpur), Soyabean, 10.00 q, ₹4,650 |
| **S08** | `फसल है गेहूं` | Standalone crop follow-up sentence | Crop = Wheat (`gehu`), zero unparsed tokens |
| **S09** | `चार हजार छः सौ पचास रुपये कुवंटल और आठ रुपये हम्माली` | Standalone rate + deduction without weight spoken yet | Bhav ₹4,650, Hamali ₹8 |
| **S10** | `हातोद वाले मोहन का मक्का 12 क्विंटल, भाव 2250` | Village before farmer name (`हातोद वाले मोहन`) | Mohan Choudhary (Hatod), Makka, 12.00 q, ₹2,250 |

---

## 3. Script, Loanword & Attached-Symbol Variance

| ID | Phrasing / What to Say | Variance Tested | Expected Parsed Output |
|---|---|---|---|
| **L01** | `मोहन का गेहूँ १० कुंटल, ४६५० के भाव से, बिना हमाली के` | Pure Devanagari digits (`१०`, `४६५०`) | Mohan, Gehu, 10.00 q, ₹4,650, Hamali removed |
| **L02** | `Mohan ka soyabean 12kg, @4650/q, aadhat 1%, nagad ₹4,000/-` | Attached `kg`, `@`, `/q`, `%`, `₹`, `,`, `/-` | Mohan, Soyabean, 0.12 q (12 kg), ₹4,650, Aadhat 1%, Nagad ₹4,000 |
| **L03** | `Mohan ka soyabean forty-two quintal, bhav four thousand six hundred fifty` | English compound numbers mixed with Hinglish | Mohan, Soyabean, 42.00 q, ₹4,650 |
| **L04** | `मोहन का सोयाबीन बारह किलो चार हज़ार छः सौ पचास रुपये क्विंटल आढ़त एक पर्सेंट और नगद चार हज़ार रुपये` | Devanagari English loanwords (`पर्सेंट`) + AI4Bharat continuous speech | Mohan, Soyabean, 12 kg, ₹4,650, Aadhat 1%, Nagad ₹4,000 |
| **L05** | `दिनेश का चना 8 क्विंटल, प्राइस 5800, कैश 2000, कमीशन 1 परसेंट` | Transliterated English terms (`प्राइस`, `कैश`, `कमीशन`, `परसेंट`) | Dinesh, Chana, 8.00 q, ₹5,800, Cash ₹2,000, Aadhat 1% |
| **L06** | `कैलाश का ग्राम देपालपुर नहीं — कैलाश का ग्राम पंद्रह क्विंटल, भाव 5800` | `gram` as **chana** (followed by number) vs `gram Depalpur` as **village** | Check `"कैलाश ग्राम पंद्रह क्विंटल"` → Chana; `"कैलाश ग्राम देपालपुर का सोयाबीन 10 क्विंटल"` → Village Depalpur + Soyabean |

---

## 4. Number, Fraction & Decimal Variance

| ID | Phrasing / What to Say | Variance Tested | Expected Parsed Output |
|---|---|---|---|
| **N01** | `Mohan ka gehu 2 quintal 50 kilo, bhav 2550` | Combined quintal + kilo | Weight = `2.50 q` (250 kg) |
| **N02** | `Mohan ka gehu dedh quintal, bhav 2550` | Standalone `dedh` (1.5) | Weight = `1.50 q` |
| **N03** | `Mohan ka gehu dhai quintal, bhav 2550` | Standalone `dhai` (2.5) | Weight = `2.50 q` |
| **N04** | `Mohan ka gehu saade baara quintal, bhav 2550, saade teen hazaar nagad` | Prefix `saade` (`12.5` q + `3500` nagad) | Weight = `12.50 q`, Cash = ₹3,500 |
| **N05** | `Mohan ka gehu sava das quintal, paune chaar hazaar nagad` | Prefix `sava` (`10.25`) + `paune` before multiplier (`3.75 × 1000`) | Weight = `10.25 q`, Cash = ₹3,750 |
| **N06** | `बयालीस पॉइंट पाँच क्विंटल सोयाबीन मोहन का भाव 4650` | Spoken Hindi decimal (`पॉइंट`) | Weight = `42.50 q` |
| **N07** | `Mohan ka soyabean 10 quintal, rate chhiyalis pachaas` | 2-digit shorthand rate (`46` + `50` → 4650) | Bhav = ₹4,650 |
| **N08** | `मोहन का सोयाबीन १० क्विंटल, भाव ४६५०, नकद पांच सो` | `पांच सो` (ASR missing `सौ` → `सो`) + Devanagari digits | Cash = ₹500 |
| **N09** | `मोहन का सोयाबीन १० क्विंटल, भाव ४६५०, नकद पाच हजार दी` | Dropped chandrabindu (`पाच`) + short past verb (`दी`) | Cash = ₹5,000 |
| **N10** | `Ramlal Depalpur ka soyabean 20 quintal, bhav 5000, ek lakh nagad` | Large Indian multiplier (`lakh`) | Cash = ₹1,00,000 (carry-forward handled cleanly if net < cash) |

---

## 5. All 11 Commodities & Spoken Spelling Matrix

Test each crop in `"Mohan ka <CROP> 5 quintal, bhav 5000"` (switch between Phone Mic & Offline AI4Bharat):

| Commodity Key | Try Speaking These Variants | Expected Crop |
|---|---|---|
| `soyabean` | `सोयाबीन`, `सोया बीन`, `सोया बिन`, `सोया`, `soybean`, `soya bean` | Soyabean |
| `gehu` | `गेहूं`, `गेहूँ`, `गेहू`, `गेंहू`, `कनक`, `wheat`, `gehun`, `व्हीट` | Wheat |
| `chana` | `चना`, `चने`, `डॉलर चना`, `देशी चना`, `dollar chana`, `gram` (followed by qty) | Gram |
| `makka` | `मक्का`, `मक्की`, `मकई`, `भुट्टा`, `maize`, `corn` | Maize |
| `lehsun` | `लहसुन`, `लहसून`, `लसुन`, `garlic` | Garlic |
| `pyaz` | `प्याज`, `प्याज़`, `कांदा`, `कंदा`, `onion` | Onion |
| `masoor` | `मसूर`, `मसुर`, `lentil` | Lentil |
| `sarson` | `सरसों`, `सरसो`, `राई`, `रायड़ा`, `mustard` | Mustard |
| `tuar` | `तुअर`, `तूर`, `अरहर`, `तुवर` | Pigeon pea |
| `moong` | `मूंग`, `मूँग`, `मूग`, `mung` | Moong |
| `urad` | `उड़द`, `उदड़`, `उड़त`, `urad` | Urad |

---

## 6. Deductions, Bags, Removals & Cash / UPI

| ID | Phrasing / What to Say | Scenario Tested | Expected Result |
|---|---|---|---|
| **D01** | `Mohan ka soyabean 10 q, bhav 4650, hamali 10, tulai 3, aadhat dedh pratishat` | Custom deduction overrides + fractional % | Hamali ₹10/q, Tulai ₹3/q, Aadhat 1.5% |
| **D02** | `Mohan ka soyabean 10 q, bhav 4650, 12 rupaye hamali, 1 percent aadhat` | Reverse deduction order (`<num> <unit> <head>`) | Hamali ₹12/q, Aadhat 1% |
| **D03** | `Mohan ka soyabean 10 quintal, bhav 4650, 40 bori 18 rupaye bori` | Bag count + per-bag rate | Bags = 40, Bardana = ₹18/bag (₹720) |
| **D04** | `Mohan bhai ka gehu 10 katta, bhav 2500, mandi fee 375` | `katta` bags + multi-word `mandi fee` (enable `mandi_fee` in Dar or check override) | Bags = 10, Mandi Fee ₹375 |
| **D05** | `Mohan ka soyabean 10 quintal, bhav 4650, hamali nahi, tulai mat lagao, aadhat ke bina` | Multiple removal phrasings (`nahi`, `mat lagao`, `ke bina`) | Hamali, Tulai, Aadhat all marked **removed** |
| **D06** | `Mohan ka soyabean 10 q, bhav 4650, do hazaar nagad diya, 1500 advance diya` | Multiple cash advances | Cash advances sum to ₹3,500 |
| **D07** | `Mohan ka soyabean 10 q, bhav 4650, nagad 5000, phonepe se dena` | UPI / PhonePe / GPay / Paytm / `यूपीआई` hint | UPI hint active |
| **D08** | `Mohan ka soyabean 10 q, bhav 4650, bina nagad` / `nagad hata do` | Cash removal (never turns `"hata do"` into ₹2) | Cash = ₹0 |

---

## 7. ASR Slips, Homophones & Real-World Noise (Offline Stress Tests)

Speak or paste these exact real-world Hindi ASR outputs (matching what IndicConformer / Google STT actually produce in noisy mandis):

| ID | Raw Transcript | Stress Tested | Expected Result |
|---|---|---|---|
| **A01** | `बयालीस कुंटल सोयाबीन रामलाल देपालपुर वाले का चार हज़ार छः सौ पचास रुपय कवंटल आठ रुपये हम्माली नगद में पाँच हज़ार दिए` | AI4Bharat phonetic `कुंटल`, `रुपय`, `कवंटल`, `हम्माली` | All 6 slots filled accurately, zero ambiguities |
| **A02** | `बयालीस क्विंटल सोयाबीन रामलाल देपाल पुरवाले का चार हजार छः सौ पचास रुपये क्विंटल आठ रुपये हम्माली नगद में पाच हजार दिए` | Split `देपाल पुरवाले` + dropped chandrabindu `पाच` | Ramlal (Depalpur), 42 q, ₹4,650, Hamali ₹8, Cash ₹5,000 |
| **A03** | `मोहन का गेहू दस क्विंटल भाव दो हज़ार पाँच सौ पचास बिना हमाली के` | Missing nasal dot `गेहू` | Mohan, Wheat (`gehu`), 10 q, ₹2,550, Hamali removed |
| **A04** | `मोहन का सोयाबीन १० क्विंटल, भाओ ४६५०, हमारी ८, दुलाई २, आदत १%, नकद पांच सो` | Acoustic homophones (`भाओ`, `हमारी`, `दुलाई`, `आदत`, `पांच सो`) | Rate ₹4,650, Hamali ₹8, Tulai ₹2, Aadhat 1%, Cash ₹500 |
| **A05** | `अदालत 1 प्रतिशत मोहन का सोयाबीन 10 क्विंटल भाव 4650` | Contextual `"अदालत 1 प्रतिशत"` → `aadhat` | Aadhat = 1% |
| **A06** | `haan toh matlab achha um Mohan ka soyabean 10 quintal aur bhav 4650` | Heavy conversational fillers + `aur` | Mohan, Soyabean, 10 q, ₹4,650 |
| **A07** | Speak normally from arm's length (~50 cm) in **Flight Mode** | Soft-mic gain boost in `indicConformerOffline.ts` | Non-empty Devanagari transcript in Metro logs |
| **A08** | Start with **Phone Mic** ON while turning **Flight Mode ON** | Mid-session automatic fallback from Google STT (`network`) to AI4Bharat | Automatically hands off to AI4Bharat without freezing |

---

## 8. Multi-Turn & Inline Self-Correction Tests

| ID | Base Utterance → Follow-Up / Correction | Tested Via | Expected Result |
|---|---|---|---|
| **C01** | `Mohan ka soyabean 10 quintal, bhav 4650 nahi 4700` | Single utterance | Bhav = ₹4,700 (not 4650) |
| **C02** | `Mohan ka soyabean 10 quintal, bhav 4650, nagad 3000 nahi 4000` | Single utterance | Cash = ₹4,000 (not duplicate 7000) |
| **C03** | Line 1: `Mohan ka soyabean 42 quintal 30 kilo` → Turn+: `bhav 4650` → Turn+: `bhav 4700 kar do` → Turn+: `hamali hata do` | `जोड़ें` (`Turn +`) bar or multi-line paste | Weight 42.30 q, Bhav ₹4,700, Hamali removed |
| **C04** | Line 1: `Ramlal ka soyabean 10 quintal, bhav 4650` → Turn+: `gaon Depalpur` | Village clarification on 2nd turn | Ramlal ambiguity clears → locks `Ramlal Patidar (Depalpur)` |
| **C05** | Dictate `"Mohan ka soyabean 10 quintal"` (omit bhav) | Follow-up TTS prompt | App prompts aloud for rate (`भाव`), next mic dictation `"4650"` or `"bhav 4650"` fills missing field |

---

## 9. Financial Safety, Guard & Negative Tests (Must Block / Never Guess)

| ID | Input to Test | Safety Rule Verified | Expected Behaviour |
|---|---|---|---|
| **G01** | `Ramlal ka soyabean 10 quintal, bhav 4650` *(no village)* | Ambiguous farmer | Warning banner + buttons to pick **Depalpur** vs **Sanwer**; **`पक्का करो` disabled** |
| **G02** | `Rajesh ka soyabean 10 q, bhav 4500` *(not in seed)* | Similar name (`Rajesh` ≠ `Ramesh`) | Must **not** auto-select Ramesh Dhakad; **`पक्का करो` blocked** until matched or added |
| **G03** | `Rohan ka gehu 10 q, bhav 2550` *(not in seed)* | Similar name (`Rohan` ≠ `Mohan`) | Must **not** auto-select Mohan Choudhary; **`पक्का करो` blocked** |
| **G04** | `Mohan ka soyabean 10 quintal, bhav 4500, bhada 500` | Unhandled freight charge (`bhada`) | Mandi Guard blocks/flags `bhada`; **never silently dropped** |
| **G05** | `Mohan ka soyabean 10 quintal, bhav 4500, pichhla 5000 baaki` | Previous arrears (`prev_balance`) | Guard flags `previous_balance`; **never silently deducted** |
| **G06** | `Mohan ka soyabean 42, bhav 4650` | Bare number with no unit (`42` q or kg?) | Weight stays empty + asks `"क्विंटल है या किलो?"`; **`पक्का करो` disabled** |
| **G07** | `Mohan ka soyabean 10 quintal, bhav 4500, tractor kharab` | Unknown words | `tractor`, `kharab` shown in **Not understood**; valid slots stay intact |
| **G08** | Dictate via mic: `Ramlal Depalpur ka soyabean bees quintal, bhav 4500` or `pachaas` / `pandrah` | Confusable numbers (`bees`/`tees`, `pandrah`/`pachaas`, `chhe`/`chaar`, `sattar`/`saath`) | Mandi Guard raises yellow **Speech / Confusable** confirmation check |
| **G09** | Dictate `"Mohan ka soyabean 2 4650 8 5000"` *(no units)* | Multiple unresolved numbers at once | Multiple `unresolved_amount` blocks shown cleanly with **zero duplicate React key errors** in logs |
| **G10** | Confirm a **duplicate** deal for same farmer + same crop + same weight twice today | Duplicate slip protection in Mandi Guard | Warning raised requiring explicit override acknowledgement |

---

## 10. Reporting Any Failure Back for Instant Fix

If any test fails, copy-paste these 4 items:
1. **Test ID or Exact Spoken Phrase**
2. **Mode:** `Typed` / `Phone Mic (hi-IN or en-IN)` / `Offline AI4Bharat`
3. **Log Line from Metro / `npm run usb:logs`:** especially `[AI4Bharat] Transcribed ...: "..."`
4. **What Happened vs Expected** (e.g., *"Crop stayed blank"* or *"Bhav went into unresolved amount"*).
