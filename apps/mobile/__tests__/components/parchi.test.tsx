import React from 'react';
import { act, fireEvent, render } from '@testing-library/react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import {
  computeSettlement,
  DEFAULT_COMMODITIES,
  DEFAULT_INDORE_RATE_CARD,
  parseDeal,
} from '@parchi/core';
import { ConfirmSheet } from '../../src/components/ConfirmSheet';
import { MandiGuardCard } from '../../src/components/MandiGuardCard';
import { TopBar } from '../../src/components/TopBar';
import { api } from '../../src/data/api';
import { DEFAULT_SETTINGS, SEED_FARMERS } from '../../src/data/seed';
import { getAndroidDict, getDict } from '../../src/i18n';
import * as Speech from 'expo-speech';
import { AajScreen } from '../../src/screens/aaj/AajScreen';
import { AuthScreen } from '../../src/screens/auth/AuthScreen';
import { ReviewTable } from '../../src/screens/aaj/ReviewTable';
import { PayoutPanel } from '../../src/screens/slip/PayoutPanel';
import { buildSlipWhatsAppText } from '../../src/share/whatsapp';
import { ExpoSpeechRecognitionModule, useSpeechRecognitionEvent } from 'expo-speech-recognition';
import { resetReadbackVoiceCache, speakCheckFigures, speakFullReadBack } from '../../src/voice/readback';
import { SILENCE_AUTO_STOP_MS } from '../../src/voice/speech';

jest.mock('@react-navigation/native', () => ({
  useNavigation: () => ({
    navigate: jest.fn(),
    isFocused: () => true,
  }),
  useRoute: () => ({ params: {} }),
}));

jest.mock('expo-speech-recognition', () => ({
  ExpoSpeechRecognitionModule: {
    isRecognitionAvailable: () => false,
    supportsOnDeviceRecognition: () => false,
    getSupportedLocales: async () => ({ locales: [], installedLocales: [] }),
    getPermissionsAsync: async () => ({ granted: false, canAskAgain: true }),
    requestPermissionsAsync: async () => ({ granted: false, canAskAgain: true }),
    start: jest.fn(),
    stop: jest.fn(),
  },
  useSpeechRecognitionEvent: jest.fn(),
}));

jest.mock('expo-speech', () => ({
  getAvailableVoicesAsync: async () => [],
  speak: jest.fn(),
  stop: async () => {},
}));

jest.mock('expo-keep-awake', () => ({
  activateKeepAwakeAsync: async () => {},
  deactivateKeepAwake: jest.fn(),
}));

jest.mock(
  'react-native-sherpa-onnx/stt',
  () => ({
    createSTT: jest.fn(),
  }),
  { virtual: true },
);

jest.mock(
  'react-native-sherpa-onnx/audio',
  () => ({
    createPcmLiveStream: jest.fn(() => ({
      start: jest.fn(async () => {}),
      stop: jest.fn(async () => {}),
      onData: jest.fn(() => () => {}),
      onError: jest.fn(() => () => {}),
    })),
  }),
  { virtual: true },
);

jest.mock('expo-file-system', () => ({
  Paths: { document: 'file:///tmp/doc' },
  Directory: class MockDir {
    exists = true;
    create() {}
  },
  File: class MockFile {
    exists = false;
    size = 0;
    uri = 'file:///tmp/doc/mock.bin';
    delete() {}
    async move() {}
  },
  DownloadTask: class MockDownloadTask {
    downloadAsync = async () => null;
    cancel() {}
    release() {}
  },
}));

jest.mock('expo-clipboard', () => ({
  setStringAsync: async () => true,
}));

jest.mock('expo-sqlite/kv-store', () => ({
  __esModule: true,
  default: {
    getItemSync: () => null,
    setItemSync: jest.fn(),
  },
}));

jest.mock('react-native-qrcode-svg', () => {
  const ReactActual = require('react');
  const { Text } = require('react-native');
  return function MockQRCode({ value }: { value: string }) {
    return ReactActual.createElement(Text, null, `QR:${value}`);
  };
});

const mockFarmers = SEED_FARMERS.map((f) => ({ ...f, createdAt: '2026-11-29T00:00:00Z' }));

const mockAppState = {
  ready: true,
  runtimeGuard: { ok: true, checks: [] },
  initError: null,
  boot: {
    today: '2026-12-07',
    settings: DEFAULT_SETTINGS,
    rateCard: DEFAULT_INDORE_RATE_CARD,
    farmers: mockFarmers,
    commodities: DEFAULT_COMMODITIES,
    todaySettlements: [],
    bhavAverages: {},
    llm: { configured: false },
    demoRoutesEnabled: true,
  },
  androidSettings: {
    offlineMic: true,
    appLock: false,
    aiAssistEnabled: false,
    aiModel: 'claude-haiku-5-5',
    thermalBluetooth: false,
  },
  llmConfigured: false,
  supersedesTarget: null,
  toastMessage: null,
  locked: false,
  setLocked: jest.fn(),
  authAccount: {
    id: 'acct_demo',
    name: 'Demo Trader',
    phone: '9826000000',
    firmNameHi: DEFAULT_SETTINGS.firmNameHi,
    firmNameEn: DEFAULT_SETTINGS.firmNameEn,
    mandiName: DEFAULT_SETTINGS.mandiNameEn,
    createdAt: '2026-12-07T00:00:00Z',
  },
  signIn: jest.fn(async () => ({})),
  signUp: jest.fn(async () => ({})),
  signInDemo: jest.fn(async () => ({})),
  signOut: jest.fn(async () => {}),
  hasUnsavedDraftRef: { current: false },
  reloadBootstrap: jest.fn(),
  patchSettings: jest.fn(),
  patchAndroidSettings: jest.fn(),
  setRateCard: jest.fn(),
  onFarmerCreated: jest.fn(),
  onFarmerUpdated: jest.fn(),
  onCommodityAdded: jest.fn(),
  onSettlementConfirmed: jest.fn(),
  onSettlementUpdated: jest.fn(),
  setSupersedesTarget: jest.fn(),
  showToast: jest.fn(),
};

jest.mock('../../src/state/AppStateContext', () => ({
  useAppState: () => mockAppState,
}));

jest.setTimeout(15000);

describe('Parchi-Pay Component Tests', () => {
  it('parses TextInput utterance and fills parchi fields (AI is always-on with local fallback)', async () => {
    const { getByLabelText, getByText, getByTestId, queryByText } = await render(<AajScreen />);

    const input = getByLabelText('बोलिए');
    await fireEvent.changeText(
      input,
      'Ramlal Depalpur wale ka soyabean 42 quintal 30 kilo, bhav 4,650, chaar hazaar nagad diya.',
    );
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 160));
    });

    expect(getByText('₹1,90,305')).toBeTruthy();
    expect(queryByText(/मंडी गार्ड जांच|Mandi Guard/)).toBeNull();

    const confirmBtn = getByTestId('confirm-slip-btn');
    expect(confirmBtn.props.accessibilityState.disabled).toBe(false);
  });

  it('allows confirming a complete slip when the farmer has no UPI destination', async () => {
    const previousFarmers = mockAppState.boot.farmers;
    mockAppState.boot.farmers = mockFarmers.map((farmer) => ({ ...farmer, upiVpa: '' }));

    try {
      const { getByLabelText, getByTestId, getByText } = await render(<AajScreen />);
      await fireEvent.changeText(
        getByLabelText('बोलिए'),
        'Ramlal Depalpur wale ka soyabean 42 quintal 30 kilo, bhav 4,650, chaar hazaar nagad diya.',
      );
      await act(async () => {
        await new Promise((resolve) => setTimeout(resolve, 160));
      });

      expect(getByTestId('confirm-slip-btn').props.accessibilityState.disabled).toBe(false);
      expect(getByText(getDict('hi').aaj.recipientDestinationDeferred)).toBeTruthy();
    } finally {
      mockAppState.boot.farmers = previousFarmers;
    }
  });

  it('blocks Pakka karo when bhav is missing', async () => {
    const { getByLabelText, getByTestId, getAllByText } = await render(<AajScreen />);
    const input = getByLabelText('बोलिए');
    await fireEvent.changeText(input, 'Suresh ka makka 15 quintal 20 kilo, 2000 nagad diya.');
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 160));
    });

    expect(getAllByText(/भाव बोलिए/).length).toBeGreaterThan(0);
    const confirmBtn = getByTestId('confirm-slip-btn');
    expect(confirmBtn.props.accessibilityState.disabled).toBe(true);
  });

  it('renders ReviewTable missing flags accurately', async () => {
    const dict = getDict('hi');
    const parsed = parseDeal('Suresh ka makka 15 quintal', {
      rateCard: DEFAULT_INDORE_RATE_CARD,
      profile: 'demo',
      farmers: mockFarmers,
      commodities: DEFAULT_COMMODITIES,
    });
    const { getByText } = await render(
      <ReviewTable
        dict={dict}
        uiLang="hi"
        profile="demo"
        parsed={parsed}
        settlement={null}
        farmers={mockFarmers}
        commodities={DEFAULT_COMMODITIES}
        selectedFarmer={mockFarmers[4]}
        commodityKey="makka"
        grams={1_500_000}
        bhavPaise={undefined}
        cashPaise={0}
        sources={{}}
        onEditFarmer={jest.fn()}
        onEditCommodity={jest.fn()}
        onEditWeight={jest.fn()}
        onEditBhav={jest.fn()}
        onEditBags={jest.fn()}
        onEditCash={jest.fn()}
        onEditDeductionRate={jest.fn()}
        onToggleDeductionRemoved={jest.fn()}
      />,
    );
    expect(getByText(dict.aaj.missingBhav)).toBeTruthy();
  });

  it('renders ConfirmSheet and invokes confirm/cancel callbacks', async () => {
    const dict = getDict('en');
    const onConfirm = jest.fn();
    const onCancel = jest.fn();
    const { getByText } = await render(
      <ConfirmSheet
        visible
        dict={dict}
        grams={4_230_000}
        bhavPaise={465_000}
        payablePaise={19_030_500}
        busy={false}
        onConfirm={onConfirm}
        onCancel={onCancel}
      />,
    );

    expect(getByText(dict.aaj.confirmAsk)).toBeTruthy();
    await fireEvent.press(getByText(dict.aaj.confirmYes));
    expect(onConfirm).toHaveBeenCalledTimes(1);
    await fireEvent.press(getByText(dict.aaj.confirmChange));
    expect(onCancel).toHaveBeenCalledTimes(1);
  });

  it('renders PayoutPanel split chunks and copy VPA fallback', async () => {
    const s = computeSettlement(
      {
        farmerId: 'f_01_ramlal_dep',
        commodity: 'soyabean',
        grams: 4_230_000,
        bhavPaisePerQuintal: 465_000,
        cashAdvancesPaise: [400_000],
        overrides: {},
      },
      DEFAULT_INDORE_RATE_CARD,
      'demo',
      { upiCapPaise: 10_000_000, upiSplit: 'greedy' },
    );
    const { getByText, getAllByText } = await render(
      <PayoutPanel
        settlement={s}
        farmer={mockFarmers[0]}
        settings={DEFAULT_SETTINGS}
        todayUpiTotalPaise={19_030_500}
        onSettlementUpdated={jest.fn()}
        onFarmerUpdated={jest.fn()}
        onToast={jest.fn()}
      />,
    );

    expect(getByText('#1 ₹1,00,000.00')).toBeTruthy();
    expect(getByText('#2 ₹90,305.00')).toBeTruthy();
    expect(getAllByText('VPA कॉपी करें')).toHaveLength(2);
  });

  it('blocks Pakka karo in AajScreen when Rakesh (uncertain farmer) or bhada 500 is unresolved', async () => {
    const { getByLabelText, getByTestId } = await render(<AajScreen />);
    const input = getByLabelText('बोलिए');
    await fireEvent.changeText(input, 'Rakesh ka soyabean 10 quintal, bhav 4500, bhada 500');
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 160));
    });

    const confirmBtn = getByTestId('confirm-slip-btn');
    expect(confirmBtn.props.accessibilityState.disabled).toBe(true);
  });

  it('renders MandiGuardCard alerts and invokes override acknowledgement callback', async () => {
    const onAck = jest.fn();
    const { getByText } = await render(
      <MandiGuardCard
        uiLang="en"
        acknowledgedIds={new Set()}
        onToggleAcknowledge={onAck}
        report={{
          canProceed: true,
          requiresOverride: true,
          speechCheck: {
            layer: 'speech',
            status: 'ok',
            fromMic: false,
            acousticConfidenceAvailable: false,
            noteHi: '',
            noteEn: 'Typed input active.',
          },
          parseCheck: {
            layer: 'parse',
            status: 'ok',
            missingFields: [],
            fuzzyTokens: [],
            confusableWarnings: [],
            ambiguities: [],
          },
          businessCheck: { layer: 'business', status: 'warn', alertCount: 1 },
          alerts: [
            {
              id: 'biz_bhav_outlier',
              checkLayer: 'business',
              severity: 'warn',
              field: 'bhav',
              whatHi: '',
              whatEn: 'Spoken rate differs from 7-day average.',
              whyHi: '',
              whyEn: 'Outlier rate risk.',
              actionHi: '',
              actionEn: 'Confirm rate explicitly.',
              overridable: true,
            },
          ],
        }}
      />,
    );

    expect(getByText('REVIEW WARNINGS')).toBeTruthy();
    await fireEvent.press(getByText('Acknowledge & Log Override'));
    expect(onAck).toHaveBeenCalledWith('biz_bhav_outlier');
  });

  it('renders AuthScreen Login & Sign Up tabs and triggers demo/signup handlers', async () => {
    mockAppState.signInDemo.mockClear();
    mockAppState.signUp.mockClear();
    const { getByText, getByPlaceholderText, getAllByPlaceholderText } = await render(
      <SafeAreaProvider
        initialMetrics={{
          frame: { x: 0, y: 0, width: 390, height: 844 },
          insets: { top: 24, left: 0, right: 0, bottom: 16 },
        }}
      >
        <AuthScreen />
      </SafeAreaProvider>,
    );
    expect(getByText('लॉग इन करें')).toBeTruthy();

    await fireEvent.press(getByText('डेमो खाता खोलें'));
    expect(mockAppState.signInDemo).toHaveBeenCalledTimes(1);

    await fireEvent.press(getByText('नया खाता (Sign Up)'));
    expect(getByText('खाता बनाएँ और शुरू करें')).toBeTruthy();
    await fireEvent.changeText(getByPlaceholderText('जैसे: रामेश्वर पाटीदार'), 'रामू सेठ');
    await fireEvent.changeText(getByPlaceholderText('9826011001'), '9826077777');
    await fireEvent.changeText(getByPlaceholderText('जैसे: श्री गणेश आढ़त'), 'सेठ ट्रेडर्स');
    const pinInputs = getAllByPlaceholderText('••••');
    await fireEvent.changeText(pinInputs[0]!, '4321');
    await fireEvent.changeText(pinInputs[1]!, '4321');
    await fireEvent.press(getByText('खाता बनाएँ और शुरू करें'));
    expect(mockAppState.signUp).toHaveBeenCalledWith(
      expect.objectContaining({
        name: 'रामू सेठ',
        phone: '9826077777',
        firmNameHi: 'सेठ ट्रेडर्स',
        password: '4321',
      }),
    );
  });

  it('formats complete itemized WhatsApp/share receipt for final parchi', () => {
    const s = computeSettlement(
      {
        farmerId: mockFarmers[0]!.id,
        commodity: 'soyabean',
        grams: 4_230_000,
        bhavPaisePerQuintal: 465_000,
        cashAdvancesPaise: [400_000],
        overrides: {},
      },
      DEFAULT_INDORE_RATE_CARD,
      'demo',
      { farmerName: mockFarmers[0]!.nameEn, farmerVpa: mockFarmers[0]!.upiVpa },
    );
    const txt = buildSlipWhatsAppText(s, mockFarmers[0], DEFAULT_COMMODITIES, DEFAULT_SETTINGS);
    expect(txt).toContain(s.slipNo);
    expect(txt).toContain('हमाली');
    expect(txt).toContain('₹1,90,305.00');
    expect(txt).toContain(`Verify Code: ${s.slipNo} / ${s.verifyCode}`);
  });

  it('queues all TTS clauses in bare hi/en language codes to avoid Android IllformedLocaleException', async () => {
    const speakMock = Speech.speak as jest.Mock;
    speakMock.mockClear();
    speakFullReadBack(['पहला वाक्य।', 'दूसरा वाक्य।', 'तीसरा वाक्य।'], 'hi-IN');
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 20));
    });
    expect(speakMock).toHaveBeenCalledTimes(3);
    expect(speakMock.mock.calls[0]?.[1]).toEqual(expect.objectContaining({ language: 'hi' }));

    speakMock.mockClear();
    speakCheckFigures(4_230_000, 465_000, 19_030_500, 'en-IN');
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 20));
    });
    expect(speakMock).toHaveBeenCalledTimes(1);
    expect(speakMock.mock.calls[0]?.[1]).toEqual(expect.objectContaining({ language: 'en' }));

    // When Android TTS (like Samsung SMT) only reports English voices (plus -null Hindi/India stubs),
    // hi-IN falls back cleanly to Hinglish via en-IN using the installed voice (e.g. eng-GBR-default)
    resetReadbackVoiceCache();
    const voicesSpy = jest.spyOn(Speech, 'getAvailableVoicesAsync').mockResolvedValue([
      { identifier: 'hin-IND-null', name: 'hin-IND-null', language: 'hi-IN', quality: 'Default' as Speech.VoiceQuality },
      { identifier: 'eng-IND-null', name: 'eng-IND-null', language: 'en-IN', quality: 'Default' as Speech.VoiceQuality },
      { identifier: 'eng-GBR-default', name: 'eng-GBR-default', language: 'en-GB', quality: 'Default' as Speech.VoiceQuality },
    ]);
    speakMock.mockClear();
    speakFullReadBack(['पहला वाक्य।'], 'hi-IN', undefined, ['Pehla vaakya.']);
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 20));
    });
    expect(speakMock).toHaveBeenCalledTimes(1);
    expect(speakMock.mock.calls[0]?.[0]).toBe('Pehla vaakya.');
    expect(speakMock.mock.calls[0]?.[1]).toEqual(
      expect.objectContaining({ language: 'en', voice: 'eng-GBR-default' }),
    );
    voicesSpy.mockRestore();

    // Runtime self-heal when voices=[] initially and Android skips Devanagari in <20ms/char
    resetReadbackVoiceCache();
    speakMock.mockImplementationOnce((_text, opts) => {
      opts?.onStart?.();
      opts?.onDone?.();
    });
    speakMock.mockClear();
    speakFullReadBack(
      ['रामलाल पाटीदार जी की पर्ची का हिसाब सुनिए।'],
      'hi-IN',
      undefined,
      ['Ramlal Patidar ji ki parchi ka hisaab suniye.'],
    );
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 40));
    });
    expect(speakMock).toHaveBeenCalledTimes(2);
    expect(speakMock.mock.calls[1]?.[0]).toBe('Ramlal Patidar ji ki parchi ka hisaab suniye.');
    expect(speakMock.mock.calls[1]?.[1]).toEqual(expect.objectContaining({ language: 'en' }));
  });

  it('resolves missing commodity, weight, and 7-day average bhav in 1 tap on AajScreen', async () => {
    const prevAverages = mockAppState.boot.bhavAverages;
    mockAppState.boot.bhavAverages = { soyabean: { avgPaise: 472_500, count: 4 } };
    try {
      const { getByLabelText, getByTestId, getByText } = await render(<AajScreen />);
      const input = getByLabelText('बोलिए');
      await fireEvent.changeText(input, 'Suresh ka');
      await act(async () => {
        await new Promise((resolve) => setTimeout(resolve, 160));
      });

      const confirmBtn = getByTestId('confirm-slip-btn');
      expect(confirmBtn.props.accessibilityState.disabled).toBe(true);

      // Step 1: 1-tap missing commodity
      await fireEvent.press(getByText('सोयाबीन'));
      // Step 2: 1-tap missing weight
      await fireEvent.press(getByText('10 q'));
      // Step 3: 1-tap 7-day average bhav
      await fireEvent.press(getByText('₹4725 (औसत)'));

      expect(getByTestId('confirm-slip-btn').props.accessibilityState.disabled).toBe(false);
    } finally {
      mockAppState.boot.bhavAverages = prevAverages;
    }
  });

  it('keeps secondary sections collapsed cleanly and expands on tap', async () => {
    const dict = getDict('hi');
    const { getByText, queryByText } = await render(<AajScreen />);

    // todaySlips and AskKhata sections moved to KhataScreen
    expect(queryByText(`${dict.aaj.todaySlips} (0)`)).toBeNull();
    expect(queryByText('खाता पूछें (Ask Khata)')).toBeNull();
    // main panels remain visible in AajScreen
    expect(getByText(dict.aaj.speakTitle)).toBeTruthy();
    expect(getByText(dict.aaj.settlementTitle)).toBeTruthy();
  });

  it('supports tap-to-toggle mic and 5-second silence auto-stop threshold (native STT)', async () => {
    expect(SILENCE_AUTO_STOP_MS).toBe(5_000);

    const prevOffline = mockAppState.androidSettings.offlineMic;
    mockAppState.androidSettings.offlineMic = false;
    const availSpy = jest.spyOn(ExpoSpeechRecognitionModule, 'isRecognitionAvailable').mockReturnValue(true);
    const permSpy = jest
      .spyOn(ExpoSpeechRecognitionModule, 'getPermissionsAsync')
      .mockResolvedValue({ granted: true, canAskAgain: true } as never);
    const startMock = ExpoSpeechRecognitionModule.start as jest.Mock;
    const stopMock = ExpoSpeechRecognitionModule.stop as jest.Mock;
    startMock.mockClear();
    stopMock.mockClear();

    const listeners: Record<string, (ev?: unknown) => void> = {};
    const eventHookMock = useSpeechRecognitionEvent as jest.Mock;
    eventHookMock.mockImplementation((name: string, cb: (ev?: unknown) => void) => {
      listeners[name] = cb;
    });

    try {
      const { getByTestId } = await render(<AajScreen />);
      const micBtn = getByTestId('mic-hero-btn');

      // Short tap keeps listening; 5s silence stops automatically
      jest.useFakeTimers();
      await act(async () => {
        fireEvent(micBtn, 'pressIn');
      });
      await act(async () => {
        await Promise.resolve();
        await Promise.resolve();
      });
      await act(async () => {
        fireEvent(micBtn, 'pressOut');
      });
      expect(startMock).toHaveBeenCalledTimes(1);
      await act(async () => {
        listeners['start']?.();
        listeners['speechstart']?.();
        listeners['result']?.({
          results: [{ transcript: 'Mohan ka' }],
          isFinal: false,
        });
        listeners['speechend']?.();
        listeners['volumechange']?.({ value: 8 });
      });

      // After 3 seconds (less than 8s), it must NOT stop
      await act(async () => {
        jest.advanceTimersByTime(3_000);
      });
      expect(stopMock).not.toHaveBeenCalled();
      await act(async () => {
        listeners['result']?.({
          results: [{ transcript: 'Mohan ka' }],
          isFinal: false,
        });
        listeners['volumechange']?.({ value: 8 });
      });

      // After 8 full seconds of silence, auto-stop triggers
      await act(async () => {
        jest.advanceTimersByTime(8_100);
      });
      expect(stopMock).toHaveBeenCalledTimes(1);
      await act(async () => {
        listeners['end']?.();
      });

      // Tap-to-toggle: pressing while mic is off starts it; pressing while on stops it
      startMock.mockClear();
      stopMock.mockClear();
      await act(async () => {
        fireEvent(micBtn, 'pressIn');
      });
      await act(async () => {
        await Promise.resolve();
        await Promise.resolve();
      });
      // Releasing after a long hold does NOT stop — mic stays on
      await act(async () => {
        jest.advanceTimersByTime(450);
      });
      await act(async () => {
        fireEvent(micBtn, 'pressOut');
      });
      expect(startMock).toHaveBeenCalledTimes(1);
      expect(stopMock).not.toHaveBeenCalled();
      // Second tap (pressIn while active) stops the mic
      await act(async () => {
        fireEvent(micBtn, 'pressIn');
        fireEvent(micBtn, 'pressOut');
      });
      expect(stopMock).toHaveBeenCalledTimes(1);
    } finally {
      jest.useRealTimers();
      eventHookMock.mockReset();
      availSpy.mockRestore();
      permSpy.mockRestore();
      mockAppState.androidSettings.offlineMic = prevOffline;
    }
  });

  it.each([
    ['hi-IN', 'तौल नहीं मिली', 'पुष्टि के लिए तौल और इकाई बोलें', 'hi'],
    ['en-IN', 'Weight is missing', 'Please say the weight and unit to confirm', 'en'],
  ] as const)(
    'speaks the missing-field follow-up in %s after recognition ends',
    async (speechLang, missingText, promptText, ttsLang) => {
      const prevOffline = mockAppState.androidSettings.offlineMic;
      const prevSettings = mockAppState.boot.settings;
      mockAppState.androidSettings.offlineMic = false;
      mockAppState.boot.settings = { ...prevSettings, speechLang };
      const availSpy = jest.spyOn(ExpoSpeechRecognitionModule, 'isRecognitionAvailable').mockReturnValue(true);
      const permSpy = jest
        .spyOn(ExpoSpeechRecognitionModule, 'getPermissionsAsync')
        .mockResolvedValue({ granted: true, canAskAgain: true } as never);
      resetReadbackVoiceCache();
      const voicesSpy = jest.spyOn(Speech, 'getAvailableVoicesAsync').mockResolvedValue([
        {
          identifier: 'hin-IND-default',
          name: 'Hindi',
          language: 'hi-IN',
          quality: 'Default' as Speech.VoiceQuality,
        },
      ]);
      const listeners: Record<string, (ev?: unknown) => void> = {};
      const eventHookMock = useSpeechRecognitionEvent as jest.Mock;
      const speakMock = Speech.speak as jest.Mock;
      eventHookMock.mockImplementation((name: string, cb: (ev?: unknown) => void) => {
        listeners[name] = cb;
      });
      speakMock.mockClear();

      try {
        const { getByTestId } = await render(<AajScreen />);
        const micBtn = getByTestId('mic-hero-btn');
        await act(async () => {
          fireEvent(micBtn, 'pressIn');
          await Promise.resolve();
          await Promise.resolve();
        });
        await act(async () => {
          fireEvent(micBtn, 'pressOut');
        });
        await act(async () => {
          listeners['start']?.();
          listeners['result']?.({
            results: [{ transcript: 'Suresh ka soyabean' }],
            isFinal: true,
          });
          listeners['end']?.();
          await new Promise((resolve) => setTimeout(resolve, 40));
        });

        const spokenText = speakMock.mock.calls.map(([text]) => String(text)).join(' ');
        expect(spokenText).toContain(missingText);
        expect(spokenText).toContain(promptText);
        expect(speakMock).toHaveBeenCalledWith(
          expect.stringContaining(missingText),
          expect.objectContaining({ language: ttsLang }),
        );
      } finally {
        eventHookMock.mockReset();
        availSpy.mockRestore();
        permSpy.mockRestore();
        voicesSpy.mockRestore();
        resetReadbackVoiceCache();
        mockAppState.androidSettings.offlineMic = prevOffline;
        mockAppState.boot.settings = prevSettings;
      }
    },
  );

  it('calls Gemini 3.5 Flash-Lite first on final STT and falls back offline cleanly on error', async () => {
    const prevOffline = mockAppState.androidSettings.offlineMic;
    const prevLlm = mockAppState.llmConfigured;
    const prevSettings = mockAppState.androidSettings;
    mockAppState.androidSettings = {
      ...prevSettings,
      offlineMic: false,
      aiAssistEnabled: true,
      aiModel: 'gemini-3.5-flash-lite',
      aiAutoParseOnStt: true,
    } as typeof prevSettings;
    mockAppState.llmConfigured = true;

    const availSpy = jest.spyOn(ExpoSpeechRecognitionModule, 'isRecognitionAvailable').mockReturnValue(true);
    const permSpy = jest
      .spyOn(ExpoSpeechRecognitionModule, 'getPermissionsAsync')
      .mockResolvedValue({ granted: true, canAskAgain: true } as never);
    const assistSpy = jest.spyOn(api, 'assistParse').mockResolvedValueOnce({
      provider: 'gemini',
      model: 'gemini-3.5-flash-lite',
      suggestion: {
        farmerId: 'f_01_ramlal_dep',
        farmerName: 'रामलाल पाटीदार',
        village: 'Depalpur',
        commodity: 'soyabean',
        quintals: 10,
        bhavRupees: 4600,
        deductions: [{ key: 'dharmakanta', action: 'set', basis: 'flat', rate: 100 }],
      },
    });

    const listeners: Record<string, (ev?: unknown) => void> = {};
    const eventHookMock = useSpeechRecognitionEvent as jest.Mock;
    eventHookMock.mockImplementation((name: string, cb: (ev?: unknown) => void) => {
      listeners[name] = cb;
    });

    try {
      const { getByTestId, findAllByText, findByText, getAllByText } = await render(<AajScreen />);
      const micBtn = getByTestId('mic-hero-btn');
      await act(async () => {
        fireEvent(micBtn, 'pressIn');
        await Promise.resolve();
        await Promise.resolve();
      });
      await act(async () => {
        fireEvent(micBtn, 'pressOut');
      });
      await act(async () => {
        listeners['start']?.();
        listeners['result']?.({
          results: [{ transcript: 'रामलाल देपालपुर सोयाबीन 10 क्विंटल भाव 4600 धर्मकांटा 100' }],
          isFinal: true,
        });
        listeners['end']?.();
      });

      expect(assistSpy).toHaveBeenCalledTimes(1);
      const aiTags = await findAllByText(`[${getDict('hi').aaj.srcAi}]`);
      expect(aiTags.length).toBeGreaterThanOrEqual(4);
      expect(getAllByText('धर्मकांटा').length).toBeGreaterThanOrEqual(1);
      expect(getAllByText('₹100 flat').length).toBe(1);

      // Now simulate Gemini offline / API error and verify deterministic offline parser fallback
      assistSpy.mockRejectedValueOnce(new Error('offline'));
      await act(async () => {
        fireEvent(micBtn, 'pressIn');
        await Promise.resolve();
        await Promise.resolve();
      });
      await act(async () => {
        fireEvent(micBtn, 'pressOut');
      });
      await act(async () => {
        listeners['start']?.();
        listeners['result']?.({
          results: [{ transcript: 'Ramlal Depalpur ka soyabean 12 quintal, bhav 4600, chhanai 6' }],
          isFinal: true,
        });
        listeners['end']?.();
        await new Promise((resolve) => setTimeout(resolve, 60));
      });

      expect(await findByText(getAndroidDict('hi').aiOfflineFallback, { exact: false })).toBeTruthy();
      expect(getAllByText('छनाई / सफाई').length).toBeGreaterThanOrEqual(1);
      expect(getAllByText('₹6/q').length).toBe(1);
    } finally {
      eventHookMock.mockReset();
      availSpy.mockRestore();
      permSpy.mockRestore();
      assistSpy.mockRestore();
      mockAppState.llmConfigured = prevLlm;
      mockAppState.androidSettings = prevSettings;
      mockAppState.androidSettings.offlineMic = prevOffline;
    }
  });

  it('calls Gemini automatically on final STT when llmConfigured (aiAutoParseOnStt setting removed)', async () => {
    const previousSettings = mockAppState.androidSettings;
    const previousLlm = mockAppState.llmConfigured;
    mockAppState.androidSettings = {
      ...previousSettings,
      offlineMic: false,
      aiAssistEnabled: true,
    } as typeof previousSettings;
    mockAppState.llmConfigured = true;

    const availSpy = jest.spyOn(ExpoSpeechRecognitionModule, 'isRecognitionAvailable').mockReturnValue(true);
    const permSpy = jest
      .spyOn(ExpoSpeechRecognitionModule, 'getPermissionsAsync')
      .mockResolvedValue({ granted: true, canAskAgain: true } as never);
    const assistSpy = jest.spyOn(api, 'assistParse').mockResolvedValueOnce({
      provider: 'gemini',
      model: 'gemini-3.5-flash-lite',
      suggestion: { commodity: 'soyabean', quintals: 10, bhavRupees: 4600 },
    });
    const listeners: Record<string, (ev?: unknown) => void> = {};
    const eventHookMock = useSpeechRecognitionEvent as jest.Mock;
    eventHookMock.mockImplementation((name: string, cb: (ev?: unknown) => void) => {
      listeners[name] = cb;
    });

    try {
      const { getByTestId } = await render(<AajScreen />);
      const micBtn = getByTestId('mic-hero-btn');
      await act(async () => {
        fireEvent(micBtn, 'pressIn');
        await Promise.resolve();
        await Promise.resolve();
      });
      await act(async () => {
        fireEvent(micBtn, 'pressOut');
      });
      await act(async () => {
        listeners['start']?.();
        listeners['result']?.({
          results: [{ transcript: 'Ramlal Depalpur ka soyabean 10 quintal bhav 4600' }],
          isFinal: true,
        });
        listeners['end']?.();
        await new Promise((resolve) => setTimeout(resolve, 40));
      });

      // AI always runs on STT — assistParse should have been called
      expect(assistSpy).toHaveBeenCalledTimes(1);
    } finally {
      eventHookMock.mockReset();
      availSpy.mockRestore();
      permSpy.mockRestore();
      assistSpy.mockRestore();
      mockAppState.llmConfigured = previousLlm;
      mockAppState.androidSettings = previousSettings;
    }
  });

  it('renders TopBar with separate firm and mandi lines without merging them into one truncated string', async () => {
    const onToggleLang = jest.fn();
    const { getByText, getByLabelText } = await render(
      <SafeAreaProvider
        initialMetrics={{
          frame: { x: 0, y: 0, width: 360, height: 800 },
          insets: { top: 24, left: 0, right: 0, bottom: 0 },
        }}
      >
        <TopBar
          settings={DEFAULT_SETTINGS}
          todayDate="2026-12-12"
          todayCount={0}
          isDemo={true}
          onToggleLang={onToggleLang}
        />
      </SafeAreaProvider>,
    );

    expect(getByText(DEFAULT_SETTINGS.firmNameHi)).toBeTruthy();
    expect(getByText(DEFAULT_SETTINGS.mandiNameHi)).toBeTruthy();
    expect(getByText('2026-12-12')).toBeTruthy();
    expect(getByText('Demo')).toBeTruthy();

    fireEvent.press(getByLabelText('English'));
    expect(onToggleLang).toHaveBeenCalledWith('en');
  });

  it('renders TopBar in English with MP Strict badge', async () => {
    const onToggleLang = jest.fn();
    const { getByText } = await render(
      <SafeAreaProvider
        initialMetrics={{
          frame: { x: 0, y: 0, width: 360, height: 800 },
          insets: { top: 24, left: 0, right: 0, bottom: 0 },
        }}
      >
        <TopBar
          settings={{ ...DEFAULT_SETTINGS, uiLang: 'en', profile: 'mp' }}
          todayDate="2026-12-12"
          todayCount={1}
          onToggleLang={onToggleLang}
        />
      </SafeAreaProvider>,
    );

    expect(getByText(DEFAULT_SETTINGS.firmNameEn)).toBeTruthy();
    expect(getByText(DEFAULT_SETTINGS.mandiNameEn)).toBeTruthy();
    expect(getByText('MP Strict')).toBeTruthy();
  });
});
