import React, { useEffect, useState } from 'react';
import { BackHandler, Modal, StyleSheet, Text, View } from 'react-native';
import { useNavigation, useRoute, type RouteProp } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { CameraView, useCameraPermissions } from 'expo-camera';
import {
  decodePakkiParchiQrUrl,
  formatINR,
  formatWeightEn,
  PAKKI_PARCHI_TRUST_BOUNDARIES,
  verifyPakkiParchi,
  type PakkiParchiVerificationResult,
} from '@parchi/core';
import { Banner } from '../../components/Banner';
import { Button } from '../../components/Button';
import { Field } from '../../components/Field';
import { QrScanIcon } from '../../components/Icons';
import { KeyboardAwareScrollView } from '../../components/KeyboardAwareScrollView';
import { Panel } from '../../components/Panel';
import { api, type VerifySlipResult } from '../../data/api';
import { getAndroidDict, getDict } from '../../i18n';
import type { VerifyStackParamList } from '../../navigation/types';
import { useAppState } from '../../state/AppStateContext';
import { colors, gap } from '../../theme/tokens';
import { textStyles } from '../../theme/typography';

export interface ForeignQrData {
  farmerDisplay?: string;
  commodity?: string;
  payablePaise?: number;
  traderName?: string;
}

export function parseVerifyQrPayload(raw: string): { slipNo?: string; code?: string; foreign?: ForeignQrData } | null {
  try {
    const trimmed = raw.trim();
    const qIdx = trimmed.indexOf('?');
    if (qIdx !== -1) {
      const sp = new URLSearchParams(trimmed.slice(qIdx + 1));
      const slipNo = sp.get('slip') ?? sp.get('slipNo') ?? undefined;
      const code = sp.get('code') ?? undefined;
      if (slipNo || code) {
        const pRaw = sp.get('p');
        const foreign: ForeignQrData = {
          farmerDisplay: sp.get('fn') ?? undefined,
          commodity: sp.get('c') ?? undefined,
          payablePaise: pRaw ? parseInt(pRaw, 10) : undefined,
          traderName: sp.get('t') ?? undefined,
        };
        return { slipNo, code, foreign };
      }
    }
  } catch {
    // ignore
  }
  return null;
}

export function VerifyScreen({ embedded = false }: { embedded?: boolean }) {
  const navigation = useNavigation<NativeStackNavigationProp<VerifyStackParamList>>();
  const route = useRoute<RouteProp<VerifyStackParamList, 'VerifyMain'>>();
  const { boot, showToast } = useAppState();
  const dict = getDict(boot.settings.uiLang);
  const adict = getAndroidDict(boot.settings.uiLang);

  const [slipNo, setSlipNo] = useState(route.params?.slip ?? route.params?.slipNo ?? '');
  const [code, setCode] = useState(route.params?.code ?? '');
  const [pakkiQrInput, setPakkiQrInput] = useState('');
  const [pakkiResult, setPakkiResult] = useState<PakkiParchiVerificationResult | null>(null);
  const [pakkiSig, setPakkiSig] = useState('');
  const [result, setResult] = useState<VerifySlipResult | null>(null);
  const [foreignQrData, setForeignQrData] = useState<ForeignQrData | null>(null);
  const [loading, setLoading] = useState(false);
  const [scannerOpen, setScannerOpen] = useState(false);
  const [cameraPermission, requestCameraPermission] = useCameraPermissions();

  useEffect(() => {
    if (embedded) return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (!navigation.isFocused()) return false;
      navigation.goBack();
      return true;
    });
    return () => sub.remove();
  }, [embedded, navigation]);

  useEffect(() => {
    const sn = route.params?.slip ?? route.params?.slipNo ?? '';
    const cd = route.params?.code ?? '';
    if (sn) setSlipNo(sn);
    if (cd) setCode(cd);
    if (sn && cd) {
      void runVerify(sn, cd);
    }
  }, [route.params?.slip, route.params?.slipNo, route.params?.code]);

  async function runVerify(sn: string, cd: string, foreign?: ForeignQrData) {
    setLoading(true);
    if (foreign) setForeignQrData(foreign);
    try {
      const res = await api.verifySlip(sn, cd);
      setResult(res);
    } finally {
      setLoading(false);
    }
  }

  async function runPakkiQrVerify(rawUrl: string) {
    const decoded = decodePakkiParchiQrUrl(rawUrl);
    if (!decoded) {
      setPakkiResult({ valid: false, reason: 'malformed_payload' });
      return;
    }
    setPakkiSig(decoded.signatureB64Url);
    try {
      const res = await api.verifyPakkiQr(rawUrl);
      if (!res.valid && res.reason === 'unregistered_issuer') {
        // Offline standalone check against embedded key if firm isn't on this phone
        const selfRes = verifyPakkiParchi(decoded.payload, decoded.signatureB64Url);
        setPakkiResult(selfRes);
      } else {
        setPakkiResult(res);
      }
    } catch {
      setPakkiResult(verifyPakkiParchi(decoded.payload, decoded.signatureB64Url));
    }
  }

  async function openQrScanner() {
    if (!cameraPermission?.granted) {
      const res = await requestCameraPermission();
      if (!res.granted) {
        showToast(adict.cameraPermissionNeeded);
        return;
      }
    }
    setScannerOpen(true);
  }

  const content = (
    <Panel
      titleHi={dict.verify.title}
      titleEn={dict.verify.sub}
      right={
        <Button
          title={adict.scanVerifyQr}
          variant="secondary"
          size="sm"
          icon={<QrScanIcon size={16} color={colors.ink} />}
          onPress={() => void openQrScanner()}
        />
      }
    >
      <View style={styles.form}>
        <Field
          label={dict.verify.slipNoLabel}
          value={slipNo}
          onChangeText={setSlipNo}
          placeholder="PP-261129-001"
          mono
          autoCapitalize="characters"
        />
        <Field
          label={dict.verify.codeLabel}
          value={code}
          onChangeText={setCode}
          placeholder="ABCD1234"
          mono
          autoCapitalize="characters"
        />
        <Button
          title={loading ? '…' : dict.verify.submit}
          variant="primary"
          disabled={loading || !slipNo.trim() || !code.trim()}
          onPress={() => void runVerify(slipNo.trim(), code.trim())}
        />
        <Field
          label={
            boot.settings.uiLang === 'hi'
              ? 'पक्की पर्ची QR लिंक सत्यापित करें (ऑफलाइन जांच)'
              : 'Verify Signed Pakki Parchi QR URL'
          }
          value={pakkiQrInput}
          onChangeText={setPakkiQrInput}
          placeholder="https://.../verify/?p=...&s=..."
          autoCapitalize="none"
          mono
        />
        <Button
          title={boot.settings.uiLang === 'hi' ? 'हस्ताक्षर जांचें (Verify Pakki Parchi)' : 'Verify Pakki Parchi Signature'}
          variant="secondary"
          disabled={!pakkiQrInput.trim()}
          onPress={() => void runPakkiQrVerify(pakkiQrInput)}
        />
      </View>

      {pakkiResult && (
        <Banner variant={pakkiResult.valid ? 'ok' : 'stamp'} style={styles.resultBox}>
          <View style={styles.form}>
            <Text style={pakkiResult.valid ? textStyles.okText : textStyles.stampText}>
              {pakkiResult.valid
                ? `PAKKI PARCHI VERIFIED (${pakkiResult.payload?.status.toUpperCase()})`
                : `VERIFICATION FAILED (${pakkiResult.reason ?? 'invalid_signature'})`}
            </Text>
            {pakkiResult.payload && (
              <>
                <Text style={textStyles.mono}>
                  {pakkiResult.payload.slipNo} · {pakkiResult.payload.farmerDisplay} · Payable {formatINR(pakkiResult.payload.payablePaise)}
                </Text>
                {pakkiResult.payload.issuer?.firmNameHi || pakkiResult.payload.issuer?.firmNameEn ? (
                  <Text style={textStyles.labelEn}>
                    {boot.settings.uiLang === 'hi' ? 'व्यापारी: ' : 'Trader: '}
                    {boot.settings.uiLang === 'hi'
                      ? (pakkiResult.payload.issuer.firmNameHi || pakkiResult.payload.issuer.firmNameEn)
                      : (pakkiResult.payload.issuer.firmNameEn || pakkiResult.payload.issuer.firmNameHi)}
                    {pakkiResult.payload.issuer.licenceNo ? ` (${pakkiResult.payload.issuer.licenceNo})` : ''}
                  </Text>
                ) : null}
                <Text style={textStyles.labelEn}>
                  {PAKKI_PARCHI_TRUST_BOUNDARIES.provesEn} {PAKKI_PARCHI_TRUST_BOUNDARIES.doesNotProveEn.join(' ')}
                </Text>
                {pakkiResult.valid && pakkiSig ? (
                  <Button
                    title="Simulate ₹100 Alteration (Test Tamper Fail)"
                    variant="danger"
                    size="sm"
                    onPress={() => {
                      const tampered = {
                        ...pakkiResult.payload!,
                        payablePaise: pakkiResult.payload!.payablePaise + 10_000,
                      };
                      setPakkiResult(verifyPakkiParchi(tampered, pakkiSig));
                    }}
                  />
                ) : null}
              </>
            )}
          </View>
        </Banner>
      )}

      {result && (
        <Banner variant={result.valid ? 'ok' : result.mismatch === 'slip_not_found' && foreignQrData ? 'warn' : 'stamp'} style={styles.resultBox}>
          {result.valid ? (
            <View>
              <Text style={textStyles.okText}>
                {dict.verify.validStatus} ({result.status})
              </Text>
              <Text style={[textStyles.mono, styles.mt1]}>
                Date: {result.mandiDate} · {result.commodity} ·{' '}
                {result.grams ? formatWeightEn(result.grams) : ''} · Gross{' '}
                {result.gross !== undefined ? formatINR(result.gross) : ''} · Payable{' '}
                {result.payable !== undefined ? formatINR(result.payable) : ''}
              </Text>
            </View>
          ) : result.mismatch === 'slip_not_found' && foreignQrData ? (
            <View style={styles.form}>
              <Text style={textStyles.bodyBold}>
                {boot.settings.uiLang === 'hi'
                  ? 'यह पर्ची इस खाते में नहीं है — दूसरे व्यापारी की पर्ची'
                  : 'Parchi not in this account — from another trader'}
              </Text>
              {foreignQrData.traderName ? (
                <Text style={textStyles.labelEn}>
                  {boot.settings.uiLang === 'hi' ? 'व्यापारी: ' : 'Trader: '}{foreignQrData.traderName}
                </Text>
              ) : null}
              {foreignQrData.farmerDisplay ? (
                <Text style={textStyles.mono}>
                  {boot.settings.uiLang === 'hi' ? 'किसान: ' : 'Farmer: '}{foreignQrData.farmerDisplay}
                </Text>
              ) : null}
              {(foreignQrData.commodity || foreignQrData.payablePaise !== undefined) ? (
                <Text style={textStyles.mono}>
                  {foreignQrData.commodity ? `${foreignQrData.commodity} · ` : ''}
                  {foreignQrData.payablePaise !== undefined ? `Payable ${formatINR(foreignQrData.payablePaise)}` : ''}
                </Text>
              ) : null}
              <Text style={textStyles.labelEn}>
                {boot.settings.uiLang === 'hi'
                  ? 'QR से पढ़ी गई जानकारी — मूल व्यापारी के उपकरण पर सत्यापन होगा'
                  : 'Details read from QR · Verify on the original trader\'s device for full authentication'}
              </Text>
            </View>
          ) : (
            <Text style={textStyles.stampText}>
              {dict.verify.invalidStatus} ({result.mismatch})
            </Text>
          )}
        </Banner>
      )}

      <Modal visible={scannerOpen} animationType="none" onRequestClose={() => setScannerOpen(false)}>
        <View style={styles.scannerWrap}>
          <CameraView
            style={styles.camera}
            facing="back"
            barcodeScannerSettings={{ barcodeTypes: ['qr'] }}
            onBarcodeScanned={({ data }) => {
              const decodedPakki = decodePakkiParchiQrUrl(data);
              if (decodedPakki) {
                setScannerOpen(false);
                setPakkiQrInput(data);
                void runPakkiQrVerify(data);
                return;
              }
              const parsed = parseVerifyQrPayload(data);
              if (parsed?.slipNo && parsed?.code) {
                setScannerOpen(false);
                setSlipNo(parsed.slipNo);
                setCode(parsed.code);
                void runVerify(parsed.slipNo, parsed.code, parsed.foreign);
              }
            }}
          />
          <View style={styles.scannerFooter}>
            <Text style={textStyles.bodyBold}>{adict.scanningQrHint}</Text>
            <Button
              title={dict.common.cancel}
              variant="secondary"
              onPress={() => setScannerOpen(false)}
            />
          </View>
        </View>
      </Modal>
    </Panel>
  );

  if (embedded) return content;

  return (
    <KeyboardAwareScrollView style={styles.screen} contentContainerStyle={styles.screenContent}>
      {content}
    </KeyboardAwareScrollView>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: colors.paper,
  },
  screenContent: {
    padding: gap.g3,
  },
  form: {
    gap: gap.g3,
  },
  resultBox: {
    marginTop: gap.g4,
  },
  mt1: {
    marginTop: gap.g1,
  },
  scannerWrap: {
    flex: 1,
    backgroundColor: colors.ink,
  },
  camera: {
    flex: 1,
  },
  scannerFooter: {
    backgroundColor: colors.sheet,
    padding: gap.g4,
    gap: gap.g2,
    borderTopWidth: 1,
    borderTopColor: colors.ruleStrong,
  },
});
