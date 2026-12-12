import React, { useEffect, useRef, useState } from 'react';
import { BackHandler, StyleSheet, Text, View } from 'react-native';
import { useNavigation, useRoute, type RouteProp } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import * as Print from 'expo-print';
import { captureRef } from 'react-native-view-shot';
import {
  PAKKI_PARCHI_TRUST_BOUNDARIES,
  type ChunkExtendedMeta,
  type Settlement,
} from '@parchi/core';
import { Banner } from '../../components/Banner';
import { Button } from '../../components/Button';
import { Field } from '../../components/Field';
import { PrintIcon, ShareIcon } from '../../components/Icons';
import { KeyboardAwareScrollView } from '../../components/KeyboardAwareScrollView';
import { Panel } from '../../components/Panel';
import { api, type PakkiRecordRow } from '../../data/api';
import { getAndroidDict, getDict } from '../../i18n';
import type { AajStackParamList } from '../../navigation/types';
import { shareLocalFile, shareTextAnywhere } from '../../share/exportFile';
import { buildSlipHtml } from '../../share/slipHtml';
import { buildSlipWhatsAppText, openWhatsAppForSlip } from '../../share/whatsapp';
import { useAppState } from '../../state/AppStateContext';
import { colors, gap, radius } from '../../theme/tokens';
import { textStyles } from '../../theme/typography';
import { PayoutPanel } from './PayoutPanel';
import { SlipSheet } from './SlipSheet';

export function SlipScreen() {
  const route = useRoute<RouteProp<AajStackParamList, 'Slip'>>();
  const navigation = useNavigation<NativeStackNavigationProp<AajStackParamList, 'Slip'>>();
  const { settlementId } = route.params;

  const {
    boot,
    onSettlementUpdated,
    onFarmerUpdated,
    setSupersedesTarget,
    showToast,
  } = useAppState();
  const { settings, farmers, commodities, todaySettlements } = boot;
  const dict = getDict(settings.uiLang);
  const adict = getAndroidDict(settings.uiLang);

  const slipRef = useRef<React.ComponentRef<typeof View>>(null);
  const [settlement, setSettlement] = useState<Settlement | null>(null);
  const [pakkiRecord, setPakkiRecord] = useState<PakkiRecordRow | null>(null);
  const [chunkMeta, setChunkMeta] = useState<Record<string, ChunkExtendedMeta>>({});
  const [discrepancyOpen, setDiscrepancyOpen] = useState(false);
  const [discrepancyNote, setDiscrepancyNote] = useState('');
  const [prevCarryForward, setPrevCarryForward] = useState(0);
  const [error, setError] = useState('');
  const [voidingOpen, setVoidingOpen] = useState(false);
  const [voidReason, setVoidReason] = useState('');
  const [busyVoid, setBusyVoid] = useState(false);
  const [shareBusy, setShareBusy] = useState(false);

  // Back button from Slip returns to Aaj (PRD 6.10)
  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (!navigation.isFocused()) return false;
      navigation.navigate('AajMain');
      return true;
    });
    return () => sub.remove();
  }, [navigation]);

  useEffect(() => {
    let cancelled = false;
    Promise.all([
      api.getSettlement(settlementId),
      api.getPakkiRecord(settlementId).catch(() => null),
      api.getChunkMeta(settlementId).catch(() => ({})),
    ])
      .then(async ([s, pk, cm]) => {
        if (cancelled) return;
        setSettlement(s);
        setPakkiRecord(pk);
        setChunkMeta(cm);
        try {
          const ledger = await api.getFarmerLedger(s.farmerId);
          if (!cancelled && ledger.balancePaise < 0) {
            setPrevCarryForward(-ledger.balancePaise);
          }
        } catch {
          // ignore
        }
      })
      .catch((err) => {
        if (!cancelled) setError(err instanceof Error ? err.message : 'Not found');
      });
    return () => {
      cancelled = true;
    };
  }, [settlementId]);

  if (error) {
    return (
      <View style={styles.centerBox}>
        <Banner variant="stamp">{error}</Banner>
        <Button
          title={settings.uiLang === 'hi' ? 'आज पर वापस जाएँ' : 'Back to Today'}
          variant="secondary"
          onPress={() => navigation.navigate('AajMain')}
        />
      </View>
    );
  }

  if (!settlement) {
    return (
      <View style={styles.centerBox}>
        <Text style={textStyles.body}>…</Text>
      </View>
    );
  }

  const farmer = farmers.find((f) => f.id === settlement.farmerId);
  const todayUpiTotal = todaySettlements.reduce(
    (acc, s) => acc + s.pendingUpiPaise + s.paidUpiPaise,
    0,
  );
  const isReprint = todaySettlements.some((s) => s.id === settlement.id);

  async function handleSharePdf(size: 'a5' | 'thermal58') {
    if (!settlement) return;
    setShareBusy(true);
    try {
      const { html, width, height } = await buildSlipHtml({
        settlement,
        farmer,
        commodities,
        settings,
        size,
        isReprint,
        previousCarryForwardPaise: prevCarryForward,
      });
      const { uri } = await Print.printToFileAsync({ html, width, height });
      await shareLocalFile(uri, 'application/pdf', `${settlement.slipNo}-${size}.pdf`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'PDF error');
    } finally {
      setShareBusy(false);
    }
  }

  async function handleSystemPrint() {
    if (!settlement) return;
    setShareBusy(true);
    try {
      const { html } = await buildSlipHtml({
        settlement,
        farmer,
        commodities,
        settings,
        size: settings.slipSize,
        isReprint,
        previousCarryForwardPaise: prevCarryForward,
      });
      await Print.printAsync({ html });
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Print error');
    } finally {
      setShareBusy(false);
    }
  }

  async function handleSharePng() {
    if (!slipRef.current || !settlement) return;
    setShareBusy(true);
    try {
      const uri = await captureRef(slipRef.current, {
        format: 'png',
        quality: 1,
        result: 'tmpfile',
      });
      const shared = await shareLocalFile(
        uri,
        'image/png',
        `${settings.uiLang === 'hi' ? 'पर्ची भेजें' : 'Share Parchi'} · ${settlement.slipNo}`,
      );
      if (!shared) {
        const text = buildSlipWhatsAppText(settlement, farmer, commodities, settings);
        await shareTextAnywhere(settlement.slipNo, text);
      }
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'PNG share failed');
    } finally {
      setShareBusy(false);
    }
  }

  async function handleShareTextAnywhere() {
    if (!settlement) return;
    const text = buildSlipWhatsAppText(settlement, farmer, commodities, settings);
    const ok = await shareTextAnywhere(settlement.slipNo, text);
    if (!ok) {
      showToast(settings.uiLang === 'hi' ? 'शेयर करने में समस्या आई' : 'Could not open share dialog');
    }
  }

  async function handleWhatsApp() {
    if (!settlement) return;
    const ok = await openWhatsAppForSlip(settlement, farmer, commodities, settings);
    if (!ok) {
      // Automatically fall back to Android system share sheet if WhatsApp URL scheme is unavailable
      const text = buildSlipWhatsAppText(settlement, farmer, commodities, settings);
      const shared = await shareTextAnywhere(settlement.slipNo, text);
      if (!shared) {
        showToast(adict.whatsappAppNotFound);
      }
    }
  }

  async function handleVoidSubmit() {
    if (!settlement || !voidReason.trim()) return;
    setBusyVoid(true);
    try {
      const updated = await api.voidSettlement(settlement.id, voidReason.trim());
      setSettlement(updated);
      const pk = await api.getPakkiRecord(settlement.id).catch(() => null);
      setPakkiRecord(pk);
      onSettlementUpdated(updated);
      setVoidingOpen(false);
      setVoidReason('');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Void failed');
    } finally {
      setBusyVoid(false);
    }
  }

  return (
    <View style={styles.root}>
      <KeyboardAwareScrollView style={styles.scroll} contentContainerStyle={styles.scrollContent}>
        <SlipSheet
          ref={slipRef}
          settlement={settlement}
          farmer={farmer}
          commodities={commodities}
          settings={settings}
          pakkiRecord={pakkiRecord}
          isReprint={isReprint}
          previousCarryForwardPaise={prevCarryForward}
        />

        {/* Send Final Parchi Anywhere + Print / Void / Reissue */}
        <Panel
          titleHi={settings.uiLang === 'hi' ? 'अंतिम पर्ची भेजें (WhatsApp या कहीं भी)' : 'Send Final Parchi Anywhere'}
          titleEn={
            settings.uiLang === 'hi'
              ? 'WhatsApp, Telegram, Gmail, SMS या प्रिंटर पर तुरंत भेजें'
              : 'Share as Image, Direct WhatsApp, PDF, Text or Print'
          }
        >
          <View style={styles.actionRow}>
            <Button
              title={
                settings.uiLang === 'hi'
                  ? 'पर्ची फोटो भेजें (WhatsApp / कहीं भी)'
                  : 'Share Parchi Image (Anywhere)'
              }
              variant="primary"
              size="sm"
              disabled={shareBusy}
              icon={<ShareIcon size={16} color={colors.sheet} />}
              onPress={() => void handleSharePng()}
            />
            <Button
              title={
                settings.uiLang === 'hi'
                  ? 'WhatsApp (सीधे किसान को)'
                  : 'WhatsApp Farmer Direct'
              }
              variant="secondary"
              size="sm"
              disabled={shareBusy}
              onPress={() => void handleWhatsApp()}
            />
            <Button
              title={settings.uiLang === 'hi' ? 'टेक्स्ट भेजें (SMS / ऐप)' : 'Share Text'}
              variant="secondary"
              size="sm"
              disabled={shareBusy}
              onPress={() => void handleShareTextAnywhere()}
            />
          </View>
          <View style={[styles.actionRow, styles.mt2]}>
            <Button
              title={adict.sharePdfA5}
              variant="secondary"
              size="sm"
              disabled={shareBusy}
              icon={<PrintIcon size={16} color={colors.ink} />}
              onPress={() => void handleSharePdf('a5')}
            />
            <Button
              title={adict.sharePdf58}
              variant="secondary"
              size="sm"
              disabled={shareBusy}
              onPress={() => void handleSharePdf('thermal58')}
            />
            <Button
              title={adict.systemPrint}
              variant="secondary"
              size="sm"
              disabled={shareBusy}
              onPress={() => void handleSystemPrint()}
            />
            {settlement.status === 'confirmed' && (
              <Button
                title={dict.slip.voidAction}
                variant="danger"
                size="sm"
                onPress={() => setVoidingOpen((v) => !v)}
              />
            )}
            {settlement.status === 'void' && !settlement.supersededBy && (
              <Button
                title={dict.slip.reissue}
                variant="secondary"
                size="sm"
                onPress={() => {
                  setSupersedesTarget(settlement);
                  navigation.navigate('AajMain');
                }}
              />
            )}
          </View>
        </Panel>

        {voidingOpen && (
          <View style={styles.voidForm}>
            <Field
              label={dict.slip.voidReasonPrompt}
              value={voidReason}
              onChangeText={setVoidReason}
              placeholder={dict.slip.voidReasonPh}
            />
            <Button
              title={busyVoid ? '…' : dict.slip.voidAction}
              variant="danger"
              disabled={busyVoid || !voidReason.trim()}
              onPress={() => void handleVoidSubmit()}
            />
          </View>
        )}

        <PayoutPanel
          settlement={settlement}
          farmer={farmer}
          settings={settings}
          chunkMeta={chunkMeta}
          todayUpiTotalPaise={todayUpiTotal}
          onSettlementUpdated={(u) => {
            setSettlement(u);
            onSettlementUpdated(u);
            void api.getChunkMeta(u.id).then(setChunkMeta).catch(() => {});
          }}
          onFarmerUpdated={onFarmerUpdated}
          onToast={showToast}
        />

        {pakkiRecord && (
          <Panel
            titleHi={settings.uiLang === 'hi' ? 'पक्की पर्ची (डिजिटल हस्ताक्षर)' : 'Pakki Parchi Trust Pass'}
            titleEn={`Key ${pakkiRecord.keyId} · Status: ${pakkiRecord.farmerAckStatus}`}
          >
            <Text style={textStyles.small}>
              {settings.uiLang === 'hi'
                ? PAKKI_PARCHI_TRUST_BOUNDARIES.provesHi
                : PAKKI_PARCHI_TRUST_BOUNDARIES.provesEn}
            </Text>
            <Text style={textStyles.labelEn}>
              {(settings.uiLang === 'hi'
                ? PAKKI_PARCHI_TRUST_BOUNDARIES.doesNotProveHi
                : PAKKI_PARCHI_TRUST_BOUNDARIES.doesNotProveEn
              ).join(' · ')}
            </Text>
            <View style={styles.actionRow}>
              <Button
                title={
                  settings.uiLang === 'hi'
                    ? 'किसान ने विवरण देखा (भुगतान पुष्टि नहीं)'
                    : 'Farmer Acknowledge Details'
                }
                variant="secondary"
                size="sm"
                onPress={async () => {
                  await api.acknowledgePakki(settlement.id, 'Details inspected by farmer');
                  const pk = await api.getPakkiRecord(settlement.id);
                  setPakkiRecord(pk);
                  showToast(
                    settings.uiLang === 'hi'
                      ? 'विवरण समीक्षा दर्ज (यह भुगतान प्रमाण नहीं है)'
                      : 'Acknowledgement logged (not payment proof)',
                  );
                }}
              />
              <Button
                title={settings.uiLang === 'hi' ? 'त्रुटि दर्ज करें' : 'Report Discrepancy'}
                variant="danger"
                size="sm"
                onPress={() => setDiscrepancyOpen((v) => !v)}
              />
            </View>
            {discrepancyOpen && (
              <View style={styles.voidForm}>
                <Field
                  value={discrepancyNote}
                  onChangeText={setDiscrepancyNote}
                  placeholder={settings.uiLang === 'hi' ? 'किसान की आपत्ति लिखें' : 'Describe discrepancy'}
                />
                <Button
                  title={settings.uiLang === 'hi' ? 'दर्ज करें' : 'Submit'}
                  variant="primary"
                  size="sm"
                  disabled={!discrepancyNote.trim()}
                  onPress={async () => {
                    await api.reportPakkiDiscrepancy(settlement.id, discrepancyNote.trim());
                    const pk = await api.getPakkiRecord(settlement.id);
                    setPakkiRecord(pk);
                    setDiscrepancyOpen(false);
                    setDiscrepancyNote('');
                    showToast(settings.uiLang === 'hi' ? 'त्रुटि दर्ज की गई' : 'Discrepancy logged');
                  }}
                />
              </View>
            )}
          </Panel>
        )}
      </KeyboardAwareScrollView>

      {/* Sticky bar */}
      <View style={styles.stickyBar}>
        <Button
          title={dict.slip.print}
          variant="secondary"
          disabled={shareBusy}
          onPress={() => void handleSharePdf(settings.slipSize)}
          style={styles.stickyBtn}
        />
        <Button
          title={dict.aaj.nextSlip}
          variant="primary"
          onPress={() => navigation.navigate('AajMain')}
          style={styles.stickyBtn}
        />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: colors.paper,
  },
  scroll: {
    flex: 1,
  },
  scrollContent: {
    padding: gap.g3,
    gap: gap.g4,
    paddingBottom: gap.g6,
  },
  centerBox: {
    flex: 1,
    padding: gap.g4,
    gap: gap.g3,
    backgroundColor: colors.paper,
  },
  actionRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: gap.g2,
  },
  mt2: {
    marginTop: gap.g2,
  },
  voidForm: {
    padding: gap.g3,
    backgroundColor: colors.sheet,
    borderWidth: 1,
    borderColor: colors.stampRule,
    borderRadius: radius.base,
    gap: gap.g2,
  },
  stickyBar: {
    flexDirection: 'row',
    gap: gap.g2,
    backgroundColor: colors.sheet,
    borderTopWidth: 1,
    borderTopColor: colors.ruleStrong,
    paddingHorizontal: gap.g3,
    paddingVertical: gap.g2,
  },
  stickyBtn: {
    flex: 1,
  },
});
