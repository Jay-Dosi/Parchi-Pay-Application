export interface AndroidDict {
  micUnavailableDevice: string;
  micPermissionRationale: string;
  micPermissionDenied: string;
  openAppSettings: string;
  offlineModelMissing: string;
  downloadOfflineModel: string;
  onlineFallbackNote: string;
  offlineMicLabel: string;
  micModeOffline: string;
  micModeOnline: string;
  offlineModelHint: string;
  micNoSpeechNote: string;
  indicTranscribing: string;
  indicFallbackUsed: string;
  androidOfflineFallbackUsed: string;
  ttsUnavailableNote: string;
  backExitToast: string;
  aiKeyNotSet: string;
  aiSettingsTitle: string;
  aiToggleLabel: string;
  aiApiKeyLabel: string;
  aiApiKeyPh: string;
  aiModelLabel: string;
  aiKeySaved: string;
  appLockLabel: string;
  appLockTitle: string;
  appLockPrompt: string;
  appLockUnlock: string;
  appLockFailed: string;
  copyVpa: string;
  vpaCopied: string;
  upiAppNotFound: string;
  whatsappAppNotFound: string;
  sharePdfA5: string;
  sharePdf58: string;
  systemPrint: string;
  scanVerifyQr: string;
  cameraPermissionNeeded: string;
  scanningQrHint: string;
  selfTestTitle: string;
  selfTestSub: string;
  selfTestRun: string;
  selfTestRunning: string;
  selfTestPassed: string;
  selfTestFailed: string;
  backupReminder: string;
  thermalBluetoothLabel: string;
  printStatement: string;
  verifyLink: string;
  restoreSuccess: string;
  restoreFailed: string;
  demoLoaded: string;
  dataReset: string;
}

export const ANDROID_HI: AndroidDict = {
  micUnavailableDevice: 'माइक उपलब्ध नहीं है। टाइपिंग या वॉइस कीबोर्ड का उपयोग करें।',
  micPermissionRationale: 'बोली सुनने के लिए माइक्रोफ़ोन अनुमति चाहिए।',
  micPermissionDenied: 'माइक्रोफ़ोन अनुमति नहीं मिली।',
  openAppSettings: 'सेटिंग्स खोलें',
  offlineModelMissing: 'फ़ोन ऑफ़लाइन हिंदी पैक नहीं है — डाउनलोड करें या AI4Bharat ऑफ़लाइन पैक उपयोग करें।',
  downloadOfflineModel: 'फ़ोन ऑफ़लाइन पैक डाउनलोड करें',
  onlineFallbackNote: 'ऑफ़लाइन पैक उपलब्ध नहीं; मुख्य फ़ोन माइक चालू है।',
  offlineMicLabel: 'ऑफ़लाइन माइक (AI4Bharat / पैक)',
  micModeOffline: 'ऑफ़लाइन',
  micModeOnline: 'फ़ोन माइक',
  offlineModelHint: 'ऑफ़लाइन मोड चालू है।',
  micNoSpeechNote: 'आवाज़ साफ़ नहीं मिली — पास बोलें, या हिसाब टैब में AI4Bharat पैक डाउनलोड करें।',
  indicTranscribing: 'ऑफ़लाइन AI4Bharat बोली लिख रहा है…',
  indicFallbackUsed: 'ऑफ़लाइन AI4Bharat फ़ॉलबैक सक्रिय।',
  androidOfflineFallbackUsed: 'ऑफ़लाइन फ़ोन पैक फ़ॉलबैक सक्रिय।',
  ttsUnavailableNote: 'इस डिवाइस पर हिंदी आवाज़ उपलब्ध नहीं है।',
  backExitToast: 'दोबारा दबाएँ: बाहर',
  aiKeyNotSet: 'AI assist: key not set',
  aiSettingsTitle: 'AI सहायता (वैकल्पिक)',
  aiToggleLabel: 'AI सहायता चालू करें',
  aiApiKeyLabel: 'Anthropic API कुंजी (डिवाइस कीस्टोर में सुरक्षित)',
  aiApiKeyPh: 'sk-ant-...',
  aiModelLabel: 'AI मॉडल',
  aiKeySaved: 'AI कुंजी सुरक्षित सहेजी गई।',
  appLockLabel: 'ऐप लॉक (बायोमेट्रिक / पिन)',
  appLockTitle: 'पर्ची-पे लॉक है',
  appLockPrompt: 'पर्ची-पे खोलने के लिए प्रमाणित करें',
  appLockUnlock: 'अनलॉक करें',
  appLockFailed: 'प्रमाणीकरण असफल। पुनः प्रयास करें।',
  copyVpa: 'VPA कॉपी करें',
  vpaCopied: 'VPA कॉपी हो गया',
  upiAppNotFound: 'UPI ऐप नहीं मिला — नीचे से VPA कॉपी करें।',
  whatsappAppNotFound: 'WhatsApp नहीं मिला।',
  sharePdfA5: 'PDF शेयर (A5)',
  sharePdf58: 'PDF शेयर (58mm)',
  systemPrint: 'सिस्टम प्रिंट',
  scanVerifyQr: 'QR स्कैन करें',
  cameraPermissionNeeded: 'QR स्कैन करने के लिए कैमरा अनुमति चाहिए।',
  scanningQrHint: 'पर्ची के सत्यापन QR पर कैमरा रखें',
  selfTestTitle: 'स्व-जाँच (Self-test)',
  selfTestSub: 'Hermes पर गोल्डन केस, पार्सर, SHA-256 व SQLite जाँच',
  selfTestRun: 'सभी जाँच चलाएँ',
  selfTestRunning: 'जाँच चल रही है…',
  selfTestPassed: 'सभी जाँच सफल',
  selfTestFailed: 'कुछ जाँच असफल',
  backupReminder: '7 दिन से अधिक समय से बैकअप नहीं लिया गया। कृपया JSON बैकअप सहेजें।',
  thermalBluetoothLabel: 'ब्लूटूथ थर्मल प्रिंटर (बीटा)',
  printStatement: 'खाता प्रिंट / PDF',
  verifyLink: 'पर्ची जाँच (Verify)',
  restoreSuccess: 'बैकअप सफलतापूर्वक रीस्टोर हुआ।',
  restoreFailed: 'अमान्य बैकअप फ़ाइल। डेटा नहीं बदला गया।',
  demoLoaded: '12 डेमो पर्ची लोड हो गईं।',
  dataReset: 'डेटा रीसेट हो गया।',
};

export const ANDROID_EN: AndroidDict = {
  micUnavailableDevice: 'Mic unavailable on this device. Use typing or a voice keyboard.',
  micPermissionRationale: 'Microphone permission is needed to listen.',
  micPermissionDenied: 'Microphone permission denied.',
  openAppSettings: 'Open settings',
  offlineModelMissing: 'Phone offline Hindi pack missing — download below or use AI4Bharat offline.',
  downloadOfflineModel: 'Download phone offline pack',
  onlineFallbackNote: 'On-device phone pack unavailable; using main recogniser.',
  offlineMicLabel: 'Offline mic (AI4Bharat / Pack)',
  micModeOffline: 'Offline',
  micModeOnline: 'Phone Mic',
  offlineModelHint: 'Offline mode active.',
  micNoSpeechNote: 'No speech detected — speak closer or download AI4Bharat offline in Hisaab.',
  indicTranscribing: 'AI4Bharat offline transcribing…',
  indicFallbackUsed: 'Switched to AI4Bharat offline fallback.',
  androidOfflineFallbackUsed: 'Switched to Android Offline Pack fallback.',
  ttsUnavailableNote: 'No Hindi voice installed on this device for read-aloud.',
  backExitToast: 'Dobara dabayen: bahar (Press back again to exit)',
  aiKeyNotSet: 'AI assist: key not set',
  aiSettingsTitle: 'AI Assist (Optional)',
  aiToggleLabel: 'Enable AI assist',
  aiApiKeyLabel: 'Anthropic API Key (stored in Android Keystore)',
  aiApiKeyPh: 'sk-ant-...',
  aiModelLabel: 'AI model',
  aiKeySaved: 'AI key saved securely.',
  appLockLabel: 'App lock (biometric / PIN)',
  appLockTitle: 'Parchi-Pay is locked',
  appLockPrompt: 'Authenticate to open Parchi-Pay',
  appLockUnlock: 'Unlock',
  appLockFailed: 'Authentication failed. Please try again.',
  copyVpa: 'Copy VPA',
  vpaCopied: 'VPA copied',
  upiAppNotFound: 'UPI app nahi mila — copy VPA below.',
  whatsappAppNotFound: 'WhatsApp app not found.',
  sharePdfA5: 'Share PDF (A5)',
  sharePdf58: 'Share PDF (58mm)',
  systemPrint: 'System Print',
  scanVerifyQr: 'Scan Verify QR',
  cameraPermissionNeeded: 'Camera permission is needed to scan the verify QR.',
  scanningQrHint: 'Point camera at the slip verify QR code',
  selfTestTitle: 'On-device Self-test',
  selfTestSub: 'Runs golden cases, parser, SHA-256 & SQLite round-trip under Hermes',
  selfTestRun: 'Run Self-test',
  selfTestRunning: 'Running checks…',
  selfTestPassed: 'All checks passed',
  selfTestFailed: 'Some checks failed',
  backupReminder: 'No backup exported in over 7 days. Export a JSON backup to protect your records.',
  thermalBluetoothLabel: 'Bluetooth thermal printing (beta)',
  printStatement: 'Print Statement PDF',
  verifyLink: 'Verify Slip',
  restoreSuccess: 'Backup restored successfully.',
  restoreFailed: 'Invalid backup file. Existing data unchanged.',
  demoLoaded: '12 demo slips loaded.',
  dataReset: 'Database reset to initial seed.',
};

export function getAndroidDict(lang: 'hi' | 'en'): AndroidDict {
  return lang === 'en' ? ANDROID_EN : ANDROID_HI;
}
