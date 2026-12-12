export interface Dict {
  nav: {
    aaj: { hi: string; en: string };
    khata: { hi: string; en: string };
    dar: { hi: string; en: string };
    hisaab: { hi: string; en: string };
    verify: { hi: string; en: string };
  };
  common: {
    save: string;
    cancel: string;
    edit: string;
    update: string;
    remove: string;
    print: string;
    send: string;
    verify: string;
  };
  aaj: {
    speakTitle: string;
    speakSub: string;
    settlementTitle: string;
    settlementSub: string;
    placeholder: string;
    micStart: string;
    micStop: string;
    listening: string;
    micUnsupported: string;
    clear: string;
    understood: string;
    notUnderstood: string;
    aiAsk: string;
    aiNotice: string;
    aiUnavailable: string;
    aiTapToApply: string;
    sampleBolis: string;
    tol: string;
    bhav: string;
    payable: string;
    sunao: string;
    confirm: string;
    confirmAsk: string;
    confirmYes: string;
    confirmChange: string;
    nextSlip: string;
    colItem: string;
    colDetails: string;
    colAmount: string;
    selectFarmer: string;
    selectCommodity: string;
    farmer: string;
    produce: string;
    rate: string;
    gross: string;
    totalDeductions: string;
    net: string;
    cashPaid: string;
    balance: string;
    roundOff: string;
    upiPayable: string;
    missingFarmer: string;
    missingCommodity: string;
    missingWeight: string;
    missingBhav: string;
    missingFollowUp: {
      farmer: string;
      farmerAmbiguous: string;
      newFarmer: string;
      commodity: string;
      weight: string;
      bhav: string;
    };
    bagCountNeeded: string;
    bagsUnit: string;
    addFarmer: string;
    saveFarmer: string;
    nameHiPh: string;
    nameEnPh: string;
    villagePh: string;
    phonePh: string;
    vpaPh: string;
    matchedFarmersNote: string;
    reissuingNote: string;
    todaySlips: string;
    todaySlipsHint: string;
    emptyDay: string;
    upiPendingTag: string;
    paidTag: string;
    voidTag: string;
    serverDown: string;
    srcVoice: string;
    srcRateCard: string;
    srcManual: string;
    srcAi: string;
    recipientTitle: string;
    defaultRecipient: string;
    addRecipient: string;
    recipientName: string;
    recipientAmount: string;
    recipientChannel: string;
    recipientDestination: string;
    recipientTotal: string;
    recipientAllocationExceeded: string;
    recipientFieldsRequired: string;
    recipientDestinationDeferred: string;
    upiDestinationPh: string;
    bankDestinationPh: string;
  };
  slip: {
    duplicate: string;
    voidStamp: string;
    voidAction: string;
    voidReasonPrompt: string;
    voidReasonPh: string;
    reissue: string;
    print: string;
    sharePng: string;
    shareWhatsApp: string;
    payoutTitle: string;
    remainingPayable: string;
    greedySplit: string;
    equalSplit: string;
    capLabel: string;
    markPaid: string;
    paid: string;
    pending: string;
    openUpi: string;
    utrPlaceholder: string;
    missingVpaNote: string;
    saveVpa: string;
    upiNote: string;
    illustrativeNote: string;
    mpAadhatNote: string;
    mpBuyerInfo: string;
    prevBalance: string;
    carryForwardMsg: string;
    dailyCapWarning: string;
  };
  khata: {
    title: string;
    farmersCount: string;
    addNew: string;
    searchPlaceholder: string;
    selectFarmerPrompt: string;
    noPhone: string;
    noVpa: string;
    from: string;
    to: string;
    recordDates: string;
    allDates: string;
    combinedValue: string;
    ledgerLoadError: string;
    pendingPayout: string;
    noEntries: string;
    colDate: string;
    colSlip: string;
    colMemo: string;
    colDr: string;
    colCr: string;
    colBalance: string;
  };
  dar: {
    demoBanner: string;
    mpBanner: string;
    legalNote: string;
    title: string;
    immutableNote: string;
    saveNewVersion: string;
    savedMsg: string;
    mandiName: string;
    effectiveFrom: string;
    rounding: string;
    roundingNearest: string;
    roundingNone: string;
    colHead: string;
    colBasis: string;
    colRate: string;
    colBearer: string;
    colOn: string;
    basisQuintal: string;
    basisPercent: string;
    basisBag: string;
    basisFlat: string;
    basisBagWeight: string;
    basisWeightPercent: string;
    basisFlatWeight: string;
    bearerFarmer: string;
    bearerBuyer: string;
    lockedPrefix: string;
    overridesTitle: string;
    customTitle: string;
    customName: string;
    customBasis: string;
    customRate: string;
    customBearer: string;
    customAdd: string;
    customMic: string;
    customListening: string;
    customVoiceHint: string;
    commodity: string;
    head: string;
    rateLabel: string;
    addOverride: string;
    historyTitle: string;
    createdAt: string;
  };
  hisaab: {
    rojNaamaTitle: string;
    rojNaamaSub: string;
    slipsCsv: string;
    ledgerCsv: string;
    colSlipNo: string;
    colFarmer: string;
    colProduce: string;
    colWeight: string;
    colGross: string;
    colDed: string;
    colCash: string;
    colPayable: string;
    colStatus: string;
    noSlipsOnDate: string;
    totalWord: string;
    validWord: string;
    voidWord: string;
    dayBookTitle: string;
    pendingPayoutsTitle: string;
    nonePending: string;
    settingsTitle: string;
    saveSettings: string;
    saving: string;
    settingsSaved: string;
    firmNameHi: string;
    firmNameEn: string;
    proprietor: string;
    licenceNo: string;
    mandiHi: string;
    mandiEn: string;
    slipSize: string;
    slipA5: string;
    slipThermal58: string;
    upiCap: string;
    dailyUpiCap: string;
    upiSplit: string;
    splitGreedy: string;
    splitEqual: string;
    confirmStep: string;
    confirmRisky: string;
    confirmAlways: string;
    confirmOff: string;
    profile: string;
    profileDemo: string;
    profileMp: string;
    backupTitle: string;
    downloadBackup: string;
    restoreBackup: string;
    loadDemoDay: string;
    resetData: string;
    utterancesTitle: string;
    noUtterances: string;
  };
  verify: {
    title: string;
    sub: string;
    slipNoLabel: string;
    codeLabel: string;
    submit: string;
    validStatus: string;
    invalidStatus: string;
  };
}

export const HI_DICT: Dict = {
  nav: {
    aaj: { hi: 'आज', en: 'Aaj' },
    khata: { hi: 'खाता', en: 'Khata' },
    dar: { hi: 'दर', en: 'Dar' },
    hisaab: { hi: 'हिसाब', en: 'Hisaab' },
    verify: { hi: 'जाँचें', en: 'Verify' },
  },
  common: {
    save: 'सहेजें',
    cancel: 'रद्द करें',
    edit: 'बदलें',
    update: 'अपडेट करें',
    remove: 'हटाएँ',
    print: 'प्रिंट',
    send: 'भेजें',
    verify: 'जाँचें',
  },
  aaj: {
    speakTitle: 'बोलिए',
    speakSub: 'SPEAK',
    settlementTitle: 'हिसाब',
    settlementSub: 'SETTLEMENT',
    placeholder: 'उदा. रामलाल का सोयाबीन 42 क्विंटल, भाव 4650, नकद 4000',
    micStart: 'बोलो',
    micStop: 'रोकें',
    listening: 'सुन रहा है',
    micUnsupported: 'माइक उपलब्ध नहीं — टाइप करें।',
    clear: 'साफ़ करो',
    understood: 'समझा गया',
    notUnderstood: 'समझ नहीं आया',
    aiAsk: 'AI से पूछो',
    aiNotice: 'बाहरी AI पर भेजा जाएगा',
    aiUnavailable: 'AI सहायता उपलब्ध नहीं',
    aiTapToApply: 'AI सुझाव (टैप कर लागू करें):',
    sampleBolis: 'उदाहरण बोली',
    tol: 'तौल',
    bhav: 'भाव',
    payable: 'देने हैं',
    sunao: 'सुनाओ',
    confirm: 'पक्का करो',
    confirmAsk: 'क्या यह तीनों आंकड़े सही हैं?',
    confirmYes: 'हाँ, सही है',
    confirmChange: 'बदलो',
    nextSlip: 'अगला पर्ची',
    colItem: 'मद',
    colDetails: 'विवरण',
    colAmount: 'राशि (₹)',
    selectFarmer: '-- किसान चुनें --',
    selectCommodity: '-- फसल चुनें --',
    farmer: 'किसान',
    produce: 'माल',
    rate: 'भाव',
    gross: 'कुल रकम',
    totalDeductions: 'कुल कटौती',
    net: 'शुद्ध देय',
    cashPaid: 'नकद दिया',
    balance: 'बाकी',
    roundOff: 'राउंड ऑफ़',
    upiPayable: 'UPI देना',
    missingFarmer: 'किसान चुनें',
    missingCommodity: 'फसल बोलिए',
    missingWeight: 'तौल बोलिए',
    missingBhav: 'भाव बोलिए',
    missingFollowUp: {
      farmer: 'किसान का नाम नहीं मिला। पुष्टि के लिए किसान का नाम बोलें।',
      farmerAmbiguous: 'किसान का नाम स्पष्ट नहीं है। पुष्टि के लिए गाँव का नाम बोलें।',
      newFarmer: '{name} किसान सूची में नहीं हैं। पुष्टि के लिए किसान का नाम बोलें, या नीचे जोड़ें।',
      commodity: 'फसल नहीं मिली। पुष्टि के लिए फसल का नाम बोलें।',
      weight: 'तौल नहीं मिली। पुष्टि के लिए तौल और इकाई बोलें।',
      bhav: 'भाव नहीं मिला। पुष्टि के लिए प्रति क्विंटल भाव बोलें।',
    },
    bagCountNeeded: 'बोरी गिनती चाहिए',
    bagsUnit: 'बोरी',
    addFarmer: 'नया किसान जोड़ो',
    saveFarmer: 'किसान सहेजें',
    nameHiPh: 'नाम (हिंदी)',
    nameEnPh: 'नाम (अंग्रेज़ी)',
    villagePh: 'गाँव',
    phonePh: 'फ़ोन नंबर',
    vpaPh: 'UPI आईडी (name@upi)',
    matchedFarmersNote: 'किसान मिले — गाँव चुनें:',
    reissuingNote: 'पुनः जारी',
    todaySlips: 'आज की पर्चियाँ',
    todaySlipsHint: 'टैप कर देखें',
    emptyDay: 'आज कोई पर्ची नहीं।',
    upiPendingTag: 'बाकी',
    paidTag: 'भुगतान हुआ',
    voidTag: 'रद्द',
    serverDown: 'सर्वर से जुड़ नहीं पाए। पर्ची पक्का करने के लिए कनेक्शन चाहिए।',
    srcVoice: 'बोली से',
    srcRateCard: 'दर-पत्र से',
    srcManual: 'हाथ से',
    srcAi: 'AI से (जाँच करें)',
    recipientTitle: 'भुगतान प्राप्तकर्ता',
    defaultRecipient: 'किसान',
    addRecipient: '+ प्राप्तकर्ता जोड़ें',
    recipientName: 'नाम',
    recipientAmount: 'राशि (₹)',
    recipientChannel: 'माध्यम',
    recipientDestination: 'UPI ID / बैंक विवरण',
    recipientTotal: 'प्राप्तकर्ताओं का कुल',
    recipientAllocationExceeded: 'प्राप्तकर्ता की कुल राशि देय से अधिक नहीं हो सकती।',
    recipientFieldsRequired: 'हर प्राप्तकर्ता का नाम, राशि और भुगतान विवरण भरें।',
    recipientDestinationDeferred: 'भुगतान विवरण पर्ची खोलकर बाद में जोड़ सकते हैं।',
    upiDestinationPh: 'name@upi',
    bankDestinationPh: 'खाता नंबर / IFSC',
  },
  slip: {
    duplicate: 'DUPLICATE / प्रतिलिपि',
    voidStamp: 'VOID / रद्द',
    voidAction: 'पर्ची रद्द करो',
    voidReasonPrompt: 'रद्द करने का कारण लिखें',
    voidReasonPh: 'जैसे: भाव गलत था',
    reissue: 'नयी पर्ची बनाएं (Reissue)',
    print: 'प्रिंट',
    sharePng: 'PNG शेयर',
    shareWhatsApp: 'WhatsApp',
    payoutTitle: 'भुगतान पैनल',
    remainingPayable: 'बाकी देय',
    greedySplit: 'अधिकतम सीमा पहले',
    equalSplit: 'बराबर किश्तें',
    capLabel: 'सीमा',
    markPaid: 'Paid हुआ',
    paid: 'भुगतान हो गया',
    pending: 'बाकी',
    openUpi: 'UPI खोलें',
    utrPlaceholder: 'UTR / नोट (वैकल्पिक)',
    missingVpaNote: 'किसान का UPI VPA नहीं है — लिंक व QR के लिए जोड़ें',
    saveVpa: 'VPA सहेजें',
    upiNote: 'बड़ी रकम के लिए NEFT/IMPS/RTGS उपयोग करें।',
    illustrativeNote: 'डेमो दर-पत्र',
    mpAadhatNote: 'MP नियम: आढ़त व्यापारी से देय, किसान से नहीं।',
    mpBuyerInfo: 'व्यापारी से वसूली, किसान के नेट में नहीं',
    prevBalance: 'पिछला बाकी',
    carryForwardMsg: 'नकद अग्रिम ज़्यादा है — किसान पर बाकी रहेगा:',
    dailyCapWarning: 'आज का कुल UPI दैनिक सीमा से अधिक है। किसी किश्त को Bank (NEFT/IMPS/RTGS) या Cash में बदलें।',
  },
  khata: {
    title: 'किसान खाता',
    farmersCount: 'किसान',
    addNew: '+ नया',
    searchPlaceholder: 'नाम या गाँव खोजें…',
    selectFarmerPrompt: 'किसान चुनें',
    noPhone: 'फ़ोन नहीं',
    noVpa: 'UPI VPA नहीं',
    from: 'से',
    to: 'तक',
    recordDates: 'हिसाब की तारीखें',
    allDates: 'सभी तारीखें',
    combinedValue: 'कुल जोड़ (जमा - नामे)',
    ledgerLoadError: 'खाता लोड नहीं हो सका।',
    pendingPayout: 'लंबित भुगतान',
    noEntries: 'खाते में कोई प्रविष्टि नहीं।',
    colDate: 'दिनांक',
    colSlip: 'पर्ची',
    colMemo: 'विवरण',
    colDr: 'नामे (Dr)',
    colCr: 'जमा (Cr)',
    colBalance: 'बाकी',
  },
  dar: {
    demoBanner: 'डेमो दर-पत्र',
    mpBanner: 'MP प्रोफ़ाइल (धारा 37(4)): आढ़त व्यापारी से देय।',
    legalNote: 'स्थानीय मंडी नियम से सत्यापित करें।',
    title: 'दर-पत्र',
    immutableNote: 'दर बदलने से पुराने पर्ची नहीं बदलेंगे।',
    saveNewVersion: 'नया संस्करण सहेजें',
    savedMsg: 'दर-पत्र का नया संस्करण सहेजा गया।',
    mandiName: 'मंडी का नाम',
    effectiveFrom: 'प्रभावी तिथि',
    rounding: 'राउंडिंग',
    roundingNearest: 'निकटतम रुपया (half-up)',
    roundingNone: 'कोई नहीं (सटीक पैसे)',
    colHead: 'मद',
    colBasis: 'आधार',
    colRate: 'दर (₹ या %)',
    colBearer: 'देय किस पर',
    colOn: 'चालू',
    basisQuintal: 'प्रति क्विंटल (₹/q)',
    basisPercent: 'कुल रकम का %',
    basisBag: 'प्रति बोरी (₹/बोरी)',
    basisFlat: 'निश्चित राशि (₹)',
    basisBagWeight: 'प्रति बोरी (ग्राम/बोरी)',
    basisWeightPercent: 'वजन का प्रतिशत (%)',
    basisFlatWeight: 'निश्चित वजन (ग्राम)',
    bearerFarmer: 'किसान',
    bearerBuyer: 'व्यापारी',
    lockedPrefix: 'लॉक:',
    overridesTitle: 'फसल-वार विशेष दर',
    customTitle: 'नई कटौती / शुल्क जोड़ें',
    customName: 'कटौती / शुल्क का नाम',
    customBasis: 'आधार',
    customRate: 'दर',
    customBearer: 'किस पर',
    customAdd: 'नई लाइन जोड़ें',
    customMic: 'बोलें',
    customListening: 'सुन रहा है…',
    customVoiceHint: 'उदाहरण: स्थानीय उपकर दो प्रतिशत किसान',
    commodity: 'फसल',
    head: 'मद',
    rateLabel: 'दर (₹ या %)',
    addOverride: 'विशेष दर जोड़ें',
    historyTitle: 'संस्करण इतिहास',
    createdAt: 'बनाया गया',
  },
  hisaab: {
    rojNaamaTitle: 'रोजनामा',
    rojNaamaSub: 'दैनिक पर्ची सारांश व रोकड़ बही',
    slipsCsv: 'पर्ची CSV',
    ledgerCsv: 'खाता CSV',
    colSlipNo: 'पर्ची नं.',
    colFarmer: 'किसान',
    colProduce: 'फसल',
    colWeight: 'तौल',
    colGross: 'कुल रकम',
    colDed: 'कटौती',
    colCash: 'नकद',
    colPayable: 'देय',
    colStatus: 'स्थिति',
    noSlipsOnDate: 'इस दिनांक को कोई पर्ची नहीं।',
    totalWord: 'कुल',
    validWord: 'मान्य',
    voidWord: 'रद्द',
    dayBookTitle: 'रोकड़ व खाते सारांश',
    pendingPayoutsTitle: 'बाकी UPI किश्तें',
    nonePending: 'कोई किश्त बाकी नहीं।',
    settingsTitle: 'सेटिंग्स',
    saveSettings: 'सहेजें',
    saving: 'सहेजा जा रहा है…',
    settingsSaved: 'सेटिंग्स सहेजी गईं।',
    firmNameHi: 'फ़र्म का नाम (हिंदी)',
    firmNameEn: 'फ़र्म का नाम (अंग्रेज़ी)',
    proprietor: 'प्रोपराइटर',
    licenceNo: 'लाइसेंस नं.',
    mandiHi: 'मंडी (हिंदी)',
    mandiEn: 'मंडी (अंग्रेज़ी)',
    slipSize: 'पर्ची प्रिंट आकार',
    slipA5: 'A5 पोर्ट्रेट',
    slipThermal58: '58 mm थर्मल',
    upiCap: 'UPI प्रति लेनदेन सीमा (₹)',
    dailyUpiCap: 'दैनिक UPI सीमा (₹)',
    upiSplit: 'UPI विभाजन तरीका',
    splitGreedy: 'अधिकतम सीमा पहले',
    splitEqual: 'बराबर किश्तें',
    confirmStep: 'पक्का करने से पहले पुष्टि',
    confirmRisky: 'चेतावनी होने पर ही',
    confirmAlways: 'हमेशा',
    confirmOff: 'बंद',
    profile: 'अनुपालन प्रोफ़ाइल',
    profileDemo: 'डेमो (उदाहरण)',
    profileMp: 'मध्य प्रदेश (आढ़त व्यापारी पर)',
    backupTitle: 'बैकअप व डेमो',
    downloadBackup: 'JSON बैकअप डाउनलोड',
    restoreBackup: 'JSON रीस्टोर करें',
    loadDemoDay: 'डेमो दिन लोड करें (12 पर्ची)',
    resetData: 'डेटा रीसेट करें',
    utterancesTitle: 'आज की अंतिम 20 बोलियाँ',
    noUtterances: 'आज कोई बोली दर्ज नहीं है।',
  },
  verify: {
    title: 'पर्ची सत्यापन',
    sub: 'संग्रहीत पर्ची से SHA-256 जाँच',
    slipNoLabel: 'पर्ची नं.',
    codeLabel: 'सत्यापन कोड (8 hex)',
    submit: 'सत्यापित करें',
    validStatus: 'सत्यापित / VALID',
    invalidStatus: 'अमान्य / INVALID',
  },
};
