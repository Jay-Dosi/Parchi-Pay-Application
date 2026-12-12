import React, { useCallback, useEffect, useState } from 'react';
import { Pressable, StyleSheet, Switch, Text, View } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import type { CompositeNavigationProp } from '@react-navigation/native';
import type { BottomTabNavigationProp } from '@react-navigation/bottom-tabs';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import * as DocumentPicker from 'expo-document-picker';
import { File } from 'expo-file-system';
import {
  defaultJurisdictionConfig,
  evaluateJurisdictionCompliance,
  formatINR,
  formatWeightEn,
  type JurisdictionConfig,
  type ProfileId,
  type RegisteredIssuerKey,
  type Settings,
  type UpiSplitStrategy,
} from '@parchi/core';
import { OnboardingModal } from '../../components/OnboardingModal';
import { Banner } from '../../components/Banner';
import { Button } from '../../components/Button';
import { Field } from '../../components/Field';
import { KeyboardAwareScrollView } from '../../components/KeyboardAwareScrollView';
import { Panel } from '../../components/Panel';
import { RuledHeader, RuledRow } from '../../components/RuledTable';
import { api, type AuditLogRow, type DayReportPayload } from '../../data/api';
import {
  DEFAULT_GEMINI_MODEL,
  getConfiguredAiBackendUrl,
  getConfiguredGeminiApiKey,
  type AndroidSettings,
} from '../../data/config';
import { getAndroidDict, getDict } from '../../i18n';
import type { HisaabStackParamList, RootTabParamList } from '../../navigation/types';
import { exportAndShareTextFile } from '../../share/exportFile';
import { useAppState } from '../../state/AppStateContext';
import { colors, gap, radius } from '../../theme/tokens';
import { textStyles } from '../../theme/typography';
import { triggerOfflineHindiDownload } from '../../voice/speech';
import {
  cancelIndicDownload,
  deleteIndicModel,
  downloadIndicModel,
  getIndicModelStatus,
  type IndicModelStatus,
} from '../../voice/indicConformerOffline';

type HisaabNav = CompositeNavigationProp<
  NativeStackNavigationProp<HisaabStackParamList, 'HisaabMain'>,
  BottomTabNavigationProp<RootTabParamList>
>;

export function HisaabScreen() {
  const navigation = useNavigation<HisaabNav>();
  const {
    boot,
    androidSettings,
    authAccount,
    signOut,
    reloadBootstrap,
    patchSettings,
    patchAndroidSettings,
    showToast,
  } = useAppState();
  const { today, settings, rateCard, demoRoutesEnabled } = boot;
  const dict = getDict(settings.uiLang);
  const adict = getAndroidDict(settings.uiLang);

  const [date, setDate] = useState(today);
  const [report, setReport] = useState<DayReportPayload | null>(null);
  const [utterances, setUtterances] = useState<Array<{ id: string; at: string; text: string }>>([]);
  const [settingsDraft, setSettingsDraft] = useState<Settings>(settings);
  const [androidDraft, setAndroidDraft] = useState<AndroidSettings>(androidSettings);
  const [busyMsg, setBusyMsg] = useState('');
  const [backupPassphrase, setBackupPassphrase] = useState('');
  const [jurisdiction, setJurisdiction] = useState<JurisdictionConfig>(() =>
    defaultJurisdictionConfig(settings.profile, settings.mandiNameEn, rateCard.id),
  );
  const [onboardingMode, setOnboardingMode] = useState<'demo' | 'live'>('demo');
  const [onboardingOpen, setOnboardingOpen] = useState(false);
  const [issuerKeys, setIssuerKeys] = useState<RegisteredIssuerKey[]>([]);
  const [auditEntries, setAuditEntries] = useState<AuditLogRow[]>([]);
  const [indicStatus, setIndicStatus] = useState<IndicModelStatus | null>(null);
  const [downloadingIndic, setDownloadingIndic] = useState(false);
  const [downloadProgressPct, setDownloadProgressPct] = useState(0);
  const [aiSectionOpen, setAiSectionOpen] = useState(false);
  const [logsSectionOpen, setLogsSectionOpen] = useState(false);

  useEffect(() => {
    setSettingsDraft(settings);
  }, [settings]);

  useEffect(() => {
    setAndroidDraft(androidSettings);
  }, [androidSettings]);

  useEffect(() => {
    void api.getJurisdictionConfig().then(setJurisdiction).catch(() => {});
    void api.getOnboardingState().then((s) => setOnboardingMode(s.mode)).catch(() => {});
    void api.getTrustedIssuerKeys().then(setIssuerKeys).catch(() => {});
    void api.getAuditLog(12).then(setAuditEntries).catch(() => {});
    void getIndicModelStatus().then(setIndicStatus).catch(() => {});
  }, []);

  const refreshIndicStatus = useCallback(async () => {
    const next = await getIndicModelStatus();
    setIndicStatus(next);
  }, []);

  async function handleDownloadIndicModel() {
    if (downloadingIndic) return;
    setDownloadingIndic(true);
    setDownloadProgressPct(0);
    try {
      await downloadIndicModel((pct) => setDownloadProgressPct(pct));
      await refreshIndicStatus();
      showToast(
        settings.uiLang === 'hi'
          ? 'AI4Bharat ऑफ़लाइन पैक तैयार है'
          : 'AI4Bharat offline pack ready',
      );
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Download failed');
    } finally {
      setDownloadingIndic(false);
      setDownloadProgressPct(0);
    }
  }

  async function handleDeleteIndicModel() {
    await deleteIndicModel();
    await refreshIndicStatus();
    showToast(settings.uiLang === 'hi' ? 'मॉडल हटाया गया' : 'Model removed');
  }

  const loadDay = useCallback(async (d: string) => {
    const [rep, utt] = await Promise.all([api.getDayReport(d), api.getUtterances(d)]);
    setReport(rep);
    setUtterances(utt.utterances);
  }, []);

  useEffect(() => {
    void loadDay(date);
  }, [date, loadDay]);

  const backupReminderNeeded = (() => {
    if (!androidSettings.lastBackupAt) return false;
    const diffMs = Date.now() - new Date(androidSettings.lastBackupAt).getTime();
    return diffMs > 7 * 86400_000;
  })();

  async function handleSaveSettings() {
    setBusyMsg(dict.hisaab.saving);
    try {
      await patchSettings(settingsDraft);
      await patchAndroidSettings(androidDraft);
      setBusyMsg(dict.hisaab.settingsSaved);
      showToast(dict.hisaab.settingsSaved);
    } finally {
      setTimeout(() => setBusyMsg(''), 2500);
    }
  }

  async function handleExportSlipsCsv() {
    const csv = await api.exportSettlementsCsv(date, date);
    await exportAndShareTextFile(`parchi-settlements-${date}.csv`, csv, 'text/csv');
  }

  async function handleExportLedgerCsv() {
    const csv = await api.exportLedgerCsv(date, date);
    await exportAndShareTextFile(`parchi-ledger-${date}.csv`, csv, 'text/csv');
  }

  async function handleDownloadBackup() {
    const data = await api.getBackup();
    const json = JSON.stringify(data, null, 2);
    await exportAndShareTextFile(`parchi-backup-${date}.json`, json, 'application/json');
    await patchAndroidSettings({ lastBackupAt: new Date().toISOString() });
  }

  async function handleDownloadEncryptedBackup() {
    if (backupPassphrase.trim().length < 6) {
      showToast(settings.uiLang === 'hi' ? 'कम से कम 6 अक्षरों का पासवर्ड डालें' : 'Enter at least 6 character passphrase');
      return;
    }
    const env = await api.exportEncryptedBackup(backupPassphrase);
    const json = JSON.stringify(env, null, 2);
    await exportAndShareTextFile(`parchi-encrypted-backup-${date}.json`, json, 'application/json');
    await patchAndroidSettings({ lastBackupAt: new Date().toISOString() });
    showToast(settings.uiLang === 'hi' ? 'एन्क्रिप्टेड बैकअप तैयार' : 'Encrypted backup exported (AES-256-GCM)');
  }

  async function handleRestoreBackup() {
    try {
      const picked = await DocumentPicker.getDocumentAsync({
        type: 'application/json',
        copyToCacheDirectory: true,
      });
      if (picked.canceled || !picked.assets[0]) return;
      const asset = picked.assets[0];
      const file = new File(asset.uri);
      const text = await file.text();
      const parsed = JSON.parse(text) as Record<string, unknown>;
      if (parsed.format === 'parchi-encrypted-backup-v1') {
        if (backupPassphrase.trim().length < 6) {
          showToast(settings.uiLang === 'hi' ? 'एन्क्रिप्टेड बैकअप खोलने के लिए पासवर्ड दर्ज करें' : 'Enter backup passphrase above to decrypt');
          return;
        }
        await api.restoreEncryptedBackup(parsed, backupPassphrase);
      } else {
        await api.restoreBackup(parsed);
      }
      await reloadBootstrap();
      await loadDay(date);
      setBusyMsg(adict.restoreSuccess);
      showToast(adict.restoreSuccess);
    } catch {
      setBusyMsg(adict.restoreFailed);
      showToast(adict.restoreFailed);
    }
  }

  async function handleSeedDemo() {
    setBusyMsg('…');
    await api.seedDemoDay();
    await reloadBootstrap();
    await loadDay(date);
    setBusyMsg(adict.demoLoaded);
    showToast(adict.demoLoaded);
  }

  async function handleResetDemo() {
    setBusyMsg('…');
    await api.resetDemo();
    await reloadBootstrap();
    await loadDay(date);
    setBusyMsg(adict.dataReset);
    showToast(adict.dataReset);
  }

  return (
    <KeyboardAwareScrollView style={styles.screen} contentContainerStyle={styles.screenContent}>
      {/* 1. Roj-naama */}
      <Panel titleHi={dict.hisaab.rojNaamaTitle} titleEn={dict.hisaab.rojNaamaSub}>
        <View style={styles.rojControls}>
          <Field
            containerStyle={styles.dateInput}
            value={date}
            onChangeText={setDate}
            placeholder="YYYY-MM-DD"
            mono
          />
          <Button title={dict.hisaab.slipsCsv} variant="secondary" size="sm" onPress={() => void handleExportSlipsCsv()} />
          <Button title={dict.hisaab.ledgerCsv} variant="secondary" size="sm" onPress={() => void handleExportLedgerCsv()} />
        </View>

        {report && (
          <>
            <RuledHeader
              columns={[
                { label: dict.hisaab.colSlipNo, flex: 1.1 },
                { label: dict.hisaab.colFarmer, flex: 1 },
                { label: dict.hisaab.colPayable, flex: 0.9, align: 'right' },
                { label: dict.hisaab.colStatus, flex: 0.6, align: 'right' },
              ]}
            />
            {report.settlements.length === 0 ? (
              <RuledRow>
                <Text style={[textStyles.small, styles.muted]}>
                  {dict.hisaab.noSlipsOnDate} ({date})
                </Text>
              </RuledRow>
            ) : (
              report.settlements.map((s) => (
                <Pressable
                  key={s.id}
                  accessibilityRole="button"
                  onPress={() =>
                    navigation.navigate('AajTab', {
                      screen: 'Slip',
                      params: { settlementId: s.id },
                    })
                  }
                >
                  <RuledRow>
                    <View style={styles.col11}>
                      <Text style={[textStyles.monoBold, styles.stampColor]}>{s.slipNo}</Text>
                      <Text style={textStyles.labelEn}>
                        {s.commodity} · {formatWeightEn(s.inputs.grams)}
                      </Text>
                    </View>
                    <View style={styles.col10}>
                      <Text style={textStyles.body} numberOfLines={1}>
                        {settings.uiLang === 'hi'
                          ? s.farmerNameHi || s.farmerNameEn
                          : s.farmerNameEn || s.farmerNameHi}
                      </Text>
                    </View>
                    <View style={styles.col09}>
                      <Text style={textStyles.num}>{formatINR(s.lines.payable)}</Text>
                    </View>
                    <View style={styles.col06}>
                      <Text style={s.status === 'void' ? textStyles.stampText : textStyles.okText}>
                        {s.status === 'void' ? dict.aaj.voidTag : 'OK'}
                      </Text>
                    </View>
                  </RuledRow>
                </Pressable>
              ))
            )}

            <RuledRow variant="total">
              <View style={styles.col11}>
                <Text style={textStyles.bodyBold}>
                  {dict.hisaab.totalWord} ({report.counts.confirmed} {dict.hisaab.validWord},{' '}
                  {report.counts.voided} {dict.hisaab.voidWord})
                </Text>
                <Text style={textStyles.mono}>{formatWeightEn(report.totals.grams)}</Text>
              </View>
              <View style={styles.col09}>
                <Text style={textStyles.numBold}>{formatINR(report.totals.payable)}</Text>
              </View>
            </RuledRow>

            {/* 2. Day-book summary & Pending UPI payouts */}
            <View style={styles.summarySection}>
              <Text style={textStyles.bodyBold}>{dict.hisaab.dayBookTitle}</Text>
              {Object.entries(report.dayBookSummary).map(([acc, v]) => (
                <RuledRow key={acc}>
                  <View style={styles.flex1}>
                    <Text style={textStyles.mono}>{acc}</Text>
                  </View>
                  <View style={styles.flex1}>
                    <Text style={textStyles.num}>
                      {formatINR(v.cr - v.dr !== 0 ? Math.abs(v.cr - v.dr) : v.dr)}
                    </Text>
                  </View>
                </RuledRow>
              ))}
            </View>

            <View style={styles.summarySection}>
              <Text style={textStyles.bodyBold}>
                {dict.hisaab.pendingPayoutsTitle} ({report.pendingChunks.length})
              </Text>
              {report.pendingChunks.length === 0 ? (
                <Text style={[textStyles.small, styles.muted]}>{dict.hisaab.nonePending}</Text>
              ) : (
                report.pendingChunks.map((c) => (
                  <Pressable
                    key={c.id}
                    accessibilityRole="button"
                    onPress={() =>
                      navigation.navigate('AajTab', {
                        screen: 'Slip',
                        params: { settlementId: c.settlementId },
                      })
                    }
                  >
                    <RuledRow>
                      <View style={styles.flex1}>
                        <Text style={[textStyles.monoBold, styles.stampColor]}>
                          {c.slipNo} #{c.seq}
                        </Text>
                      </View>
                      <View style={styles.flex1}>
                        <Text style={textStyles.body}>{c.farmerName}</Text>
                      </View>
                      <View style={styles.col09}>
                        <Text style={textStyles.num}>{formatINR(c.amountPaise)}</Text>
                      </View>
                    </RuledRow>
                  </Pressable>
                ))
              )}
            </View>
          </>
        )}
      </Panel>

      {/* 3. Settings */}
      <Panel
        titleHi={dict.hisaab.settingsTitle}
        right={
          <Button
            title={dict.hisaab.saveSettings}
            variant="primary"
            size="sm"
            onPress={() => void handleSaveSettings()}
          />
        }
      >
        <View style={styles.fieldsGrid}>
          <Field
            label={dict.hisaab.firmNameHi}
            value={settingsDraft.firmNameHi}
            onChangeText={(v) => setSettingsDraft({ ...settingsDraft, firmNameHi: v })}
          />
          <Field
            label={dict.hisaab.firmNameEn}
            value={settingsDraft.firmNameEn}
            onChangeText={(v) => setSettingsDraft({ ...settingsDraft, firmNameEn: v })}
          />
          <Field
            label={dict.hisaab.proprietor}
            value={settingsDraft.proprietor}
            onChangeText={(v) => setSettingsDraft({ ...settingsDraft, proprietor: v })}
          />
          <Field
            label={dict.hisaab.licenceNo}
            value={settingsDraft.licenceNo}
            onChangeText={(v) => setSettingsDraft({ ...settingsDraft, licenceNo: v })}
          />
          <Field
            label={dict.hisaab.mandiHi}
            value={settingsDraft.mandiNameHi}
            onChangeText={(v) => setSettingsDraft({ ...settingsDraft, mandiNameHi: v })}
          />
          <Field
            label={dict.hisaab.mandiEn}
            value={settingsDraft.mandiNameEn}
            onChangeText={(v) => setSettingsDraft({ ...settingsDraft, mandiNameEn: v })}
          />

          <View style={styles.toggleGroup}>
            <Text style={textStyles.labelEn}>{dict.hisaab.slipSize}</Text>
            <View style={styles.rowGap}>
              <Button
                title={dict.hisaab.slipA5}
                variant={settingsDraft.slipSize === 'a5' ? 'primary' : 'secondary'}
                size="sm"
                onPress={() => setSettingsDraft({ ...settingsDraft, slipSize: 'a5' })}
              />
              <Button
                title={dict.hisaab.slipThermal58}
                variant={settingsDraft.slipSize === 'thermal58' ? 'primary' : 'secondary'}
                size="sm"
                onPress={() => setSettingsDraft({ ...settingsDraft, slipSize: 'thermal58' })}
              />
            </View>
          </View>

          <Field
            label={dict.hisaab.upiCap}
            keyboardType="decimal-pad"
            mono
            value={String(settingsDraft.upiCapPaise / 100)}
            onChangeText={(v) => {
              const n = Number(v);
              if (Number.isFinite(n) && n > 0) {
                setSettingsDraft({ ...settingsDraft, upiCapPaise: Math.round(n * 100) });
              }
            }}
          />

          <Field
            label={dict.hisaab.dailyUpiCap}
            keyboardType="decimal-pad"
            mono
            value={String((settingsDraft.dailyUpiCapPaise ?? 0) / 100)}
            onChangeText={(v) => {
              const n = Number(v);
              if (Number.isFinite(n) && n >= 0) {
                setSettingsDraft({
                  ...settingsDraft,
                  dailyUpiCapPaise: n > 0 ? Math.round(n * 100) : undefined,
                });
              }
            }}
          />

          <View style={styles.toggleGroup}>
            <Text style={textStyles.labelEn}>{dict.hisaab.upiSplit}</Text>
            <View style={styles.rowGap}>
              <Button
                title={dict.hisaab.splitGreedy}
                variant={settingsDraft.upiSplit === 'greedy' ? 'primary' : 'secondary'}
                size="sm"
                onPress={() =>
                  setSettingsDraft({ ...settingsDraft, upiSplit: 'greedy' as UpiSplitStrategy })
                }
              />
              <Button
                title={dict.hisaab.splitEqual}
                variant={settingsDraft.upiSplit === 'equal' ? 'primary' : 'secondary'}
                size="sm"
                onPress={() =>
                  setSettingsDraft({ ...settingsDraft, upiSplit: 'equal' as UpiSplitStrategy })
                }
              />
            </View>
          </View>

          <View style={styles.toggleGroup}>
            <Text style={textStyles.labelEn}>{dict.hisaab.confirmStep}</Text>
            <View style={styles.rowGap}>
              {(['risky', 'always', 'off'] as const).map((mode) => (
                <Button
                  key={mode}
                  title={
                    mode === 'risky'
                      ? dict.hisaab.confirmRisky
                      : mode === 'always'
                        ? dict.hisaab.confirmAlways
                        : dict.hisaab.confirmOff
                  }
                  variant={settingsDraft.confirmStep === mode ? 'primary' : 'secondary'}
                  size="sm"
                  onPress={() => setSettingsDraft({ ...settingsDraft, confirmStep: mode })}
                />
              ))}
            </View>
          </View>

          <View style={styles.toggleGroup}>
            <Text style={textStyles.labelEn}>{dict.hisaab.profile}</Text>
            <View style={styles.rowGap}>
              <Button
                title={dict.hisaab.profileDemo}
                variant={settingsDraft.profile === 'demo' ? 'primary' : 'secondary'}
                size="sm"
                onPress={() => setSettingsDraft({ ...settingsDraft, profile: 'demo' as ProfileId })}
              />
              <Button
                title={dict.hisaab.profileMp}
                variant={settingsDraft.profile === 'mp' ? 'primary' : 'secondary'}
                size="sm"
                onPress={() => setSettingsDraft({ ...settingsDraft, profile: 'mp' as ProfileId })}
              />
            </View>
          </View>

          {/* Android-specific toggles */}
          <View style={styles.switchRow}>
            <Text style={textStyles.body}>{adict.offlineMicLabel}</Text>
            <Switch
              value={androidDraft.offlineMic}
              onValueChange={(v) => setAndroidDraft({ ...androidDraft, offlineMic: v })}
              trackColor={{ false: colors.rule, true: colors.stampRule }}
              thumbColor={androidDraft.offlineMic ? colors.stamp : colors.ink3}
            />
          </View>
          <Text style={textStyles.labelEn}>
            {settings.uiLang === 'hi'
              ? 'मुख्य: फ़ोन माइक • फ़ॉलबैक: AI4Bharat IndicConformer'
              : 'Main: Phone Mic • Fallback: AI4Bharat IndicConformer'}
          </Text>

          {indicStatus ? (
            <View style={styles.aiSection}>
              <View style={styles.switchRow}>
                <View style={styles.dateInput}>
                  <Text style={textStyles.bodyBold}>
                    {settings.uiLang === 'hi'
                      ? indicStatus.spec.labelHi
                      : indicStatus.spec.labelEn}
                  </Text>
                  <Text style={textStyles.labelEn}>
                    {indicStatus.installed
                      ? `${settings.uiLang === 'hi' ? 'इंस्टॉल है' : 'Installed'} (${Math.round(indicStatus.sizeBytes / (1024 * 1024))} MB)`
                      : downloadingIndic
                        ? `${settings.uiLang === 'hi' ? 'डाउनलोड हो रहा है' : 'Downloading'}… ${downloadProgressPct}%`
                        : `${settings.uiLang === 'hi' ? 'इंस्टॉल नहीं' : 'Not installed'} (~${indicStatus.spec.approxMb} MB)`}
                  </Text>
                </View>
                <View style={styles.rowGap}>
                  {downloadingIndic ? (
                    <Button
                      title={settings.uiLang === 'hi' ? 'रद्द करें' : 'Cancel'}
                      variant="danger"
                      size="sm"
                      onPress={cancelIndicDownload}
                    />
                  ) : indicStatus.installed ? (
                    <Button
                      title={settings.uiLang === 'hi' ? 'हटाएँ' : 'Remove'}
                      variant="secondary"
                      size="sm"
                      onPress={() => void handleDeleteIndicModel()}
                    />
                  ) : (
                    <Button
                      title={settings.uiLang === 'hi' ? 'डाउनलोड' : 'Download'}
                      variant="primary"
                      size="sm"
                      onPress={() => void handleDownloadIndicModel()}
                    />
                  )}
                </View>
              </View>
              <Button
                title={adict.downloadOfflineModel}
                variant="secondary"
                size="sm"
                onPress={() => void triggerOfflineHindiDownload(settings.speechLang)}
              />
            </View>
          ) : null}

          <View style={styles.switchRow}>
            <Text style={textStyles.body}>{adict.appLockLabel}</Text>
            <Switch
              value={androidDraft.appLock}
              onValueChange={(v) => setAndroidDraft({ ...androidDraft, appLock: v })}
              trackColor={{ false: colors.rule, true: colors.stampRule }}
              thumbColor={androidDraft.appLock ? colors.stamp : colors.ink3}
            />
          </View>

          <View style={styles.switchRow}>
            <Text style={textStyles.body}>{adict.thermalBluetoothLabel}</Text>
            <Switch
              value={androidDraft.thermalBluetooth}
              onValueChange={(v) => setAndroidDraft({ ...androidDraft, thermalBluetooth: v })}
              trackColor={{ false: colors.rule, true: colors.stampRule }}
              thumbColor={androidDraft.thermalBluetooth ? colors.stamp : colors.ink3}
            />
          </View>

          {/* Optional AI assist section (collapsible to keep Settings clean) */}
          <View style={styles.aiSection}>
            <View style={styles.switchRow}>
              <Text style={textStyles.bodyBold}>{adict.aiSettingsTitle}</Text>
              <Button
                title={
                  aiSectionOpen
                    ? settings.uiLang === 'hi'
                      ? 'छुपाएँ'
                      : 'Hide'
                    : settings.uiLang === 'hi'
                      ? 'खोलें'
                      : 'Configure'
                }
                variant="secondary"
                size="sm"
                onPress={() => setAiSectionOpen((v) => !v)}
              />
            </View>
            {aiSectionOpen ? (
              <>
                <View style={styles.switchRow}>
                  <Text style={textStyles.body}>{adict.aiToggleLabel}</Text>
                  <Switch
                    value={androidDraft.aiAssistEnabled}
                    onValueChange={(v) => setAndroidDraft({ ...androidDraft, aiAssistEnabled: v })}
                    trackColor={{ false: colors.rule, true: colors.stampRule }}
                    thumbColor={androidDraft.aiAssistEnabled ? colors.stamp : colors.ink3}
                  />
                </View>

                <View style={styles.switchRow}>
                  <Text style={[textStyles.body, styles.flex1]}>{adict.aiAutoParseLabel}</Text>
                  <Switch
                    value={androidDraft.aiAutoParseOnStt ?? true}
                    onValueChange={(v) => setAndroidDraft({ ...androidDraft, aiAutoParseOnStt: v })}
                    trackColor={{ false: colors.rule, true: colors.stampRule }}
                    thumbColor={(androidDraft.aiAutoParseOnStt ?? true) ? colors.stamp : colors.ink3}
                  />
                </View>

                <View style={styles.toggleGroup}>
                  <Text style={textStyles.labelHi}>{adict.aiBackendUrlLabel}</Text>
                  <Text style={textStyles.mono}>
                    {getConfiguredAiBackendUrl() ||
                      (getConfiguredGeminiApiKey() ? adict.aiDirectGeminiReady : adict.aiBackendNotSet)}
                  </Text>
                </View>

                <Field
                  label={adict.aiModelLabel}
                  value={androidDraft.aiModel}
                  onChangeText={(v) => setAndroidDraft({ ...androidDraft, aiModel: v })}
                  placeholder={DEFAULT_GEMINI_MODEL}
                  autoCapitalize="none"
                />
                <Text style={[textStyles.small, styles.muted]}>{adict.aiGeminiPrivacyNote}</Text>
              </>
            ) : null}
          </View>
        </View>
      </Panel>

      {/* 3b. Jurisdiction Rules & Guided Onboarding */}
      {(() => {
        const jAudit = evaluateJurisdictionCompliance(jurisdiction, rateCard, settings.profile);
        return (
          <Panel
            titleHi={settings.uiLang === 'hi' ? 'मंडी नियम और व्यापारी सेटअप' : 'Jurisdiction Rules & Setup'}
            titleEn={`${jurisdiction.stateCode} · ${jurisdiction.businessRole} · ${onboardingMode.toUpperCase()} MODE`}
            right={
              <Button
                title={settings.uiLang === 'hi' ? 'सेटअप खोलें' : 'Trader Setup'}
                variant="secondary"
                size="sm"
                onPress={() => setOnboardingOpen(true)}
              />
            }
          >
            {jAudit.notices.map((n) => (
              <Banner key={n.code} variant="warn" style={styles.mb2}>
                <Text style={textStyles.warnText}>
                  {settings.uiLang === 'hi' ? n.titleHi : n.titleEn}
                </Text>
                <Text style={textStyles.small}>
                  {settings.uiLang === 'hi' ? n.detailHi : n.detailEn}
                </Text>
              </Banner>
            ))}
            <Text style={textStyles.labelEn}>
              Seller-side: {jAudit.sellerSideHeads.map((h) => h.labelEn).join(', ') || 'None'} · Buyer-borne: {jAudit.buyerSideHeads.map((h) => h.labelEn).join(', ') || 'None'}
            </Text>
            {issuerKeys.length > 0 && (
              <Text style={[textStyles.mono, styles.mt2]}>
                Pakki Parchi Key: {issuerKeys[0]!.keyId} ({issuerKeys[0]!.status})
              </Text>
            )}
          </Panel>
        );
      })()}

      {/* 4. Backup, Demo, Verify & Self-test */}
      <Panel titleHi={dict.hisaab.backupTitle}>
        {backupReminderNeeded && (
          <Banner variant="warn" style={styles.mb2}>
            {adict.backupReminder}
          </Banner>
        )}

        <Field
          label={settings.uiLang === 'hi' ? 'बैकअप एन्क्रिप्शन पासवर्ड (AES-256-GCM)' : 'Encrypted Backup Passphrase (AES-256-GCM / PBKDF2)'}
          value={backupPassphrase}
          onChangeText={setBackupPassphrase}
          placeholder="Min 6 characters"
          secureTextEntry
          containerStyle={styles.mb2}
        />

        <View style={styles.rowGap}>
          <Button
            title={settings.uiLang === 'hi' ? 'एन्क्रिप्टेड बैकअप डाउनलोड' : 'Export Encrypted Backup'}
            variant="primary"
            size="sm"
            onPress={() => void handleDownloadEncryptedBackup()}
          />
          <Button
            title={dict.hisaab.downloadBackup}
            variant="secondary"
            size="sm"
            onPress={() => void handleDownloadBackup()}
          />
          <Button
            title={dict.hisaab.restoreBackup}
            variant="secondary"
            size="sm"
            onPress={() => void handleRestoreBackup()}
          />
          {demoRoutesEnabled && (
            <>
              <Button
                title={dict.hisaab.loadDemoDay}
                variant="primary"
                size="sm"
                onPress={() => void handleSeedDemo()}
              />
              <Button
                title={dict.hisaab.resetData}
                variant="danger"
                size="sm"
                onPress={() => void handleResetDemo()}
              />
            </>
          )}
        </View>

        {busyMsg ? <Text style={[textStyles.okText, styles.mt2]}>{busyMsg}</Text> : null}

        <View style={[styles.rowGap, styles.mt3]}>
          <Button
            title={adict.verifyLink}
            variant="secondary"
            onPress={() => navigation.navigate('Verify')}
          />
          <Button
            title={adict.selfTestTitle}
            variant="secondary"
            onPress={() => navigation.navigate('SelfTest')}
          />
        </View>
      </Panel>

      {/* 5. Account Session & Logout */}
      {authAccount ? (
        <Panel
          titleHi={settings.uiLang === 'hi' ? 'व्यापारी खाता' : 'Trader Account'}
          titleEn={`${authAccount.name} · ${authAccount.phone}`}
          right={
            <Button
              title={settings.uiLang === 'hi' ? 'लॉग आउट' : 'Log Out'}
              variant="danger"
              size="sm"
              onPress={() => void signOut()}
            />
          }
        >
          <Text style={textStyles.small}>
            {authAccount.firmNameHi} ({authAccount.mandiName})
          </Text>
        </Panel>
      ) : null}

      {/* 6. Logs & Utterances (collapsible) */}
      <Panel
        titleHi={settings.uiLang === 'hi' ? 'लॉग व पिछली बोलियाँ' : 'Audit Log & Utterances'}
        titleEn={`${auditEntries.length} audit · ${utterances.length} voice`}
        right={
          <Button
            title={
              logsSectionOpen
                ? settings.uiLang === 'hi'
                  ? 'बंद करें'
                  : 'Hide'
                : settings.uiLang === 'hi'
                  ? 'देखें'
                  : 'Show'
            }
            variant="secondary"
            size="sm"
            onPress={() => setLogsSectionOpen((v) => !v)}
          />
        }
      >
        {logsSectionOpen ? (
          <View style={styles.uttList}>
            {auditEntries.map((a) => (
              <Text key={a.id} style={textStyles.labelEn}>
                [{a.category}] {a.action} · {a.actor} · {a.at.slice(0, 19)}
              </Text>
            ))}
            {utterances.map((u) => (
              <Text key={u.id} style={textStyles.small}>
                • {u.text}
              </Text>
            ))}
            {auditEntries.length === 0 && utterances.length === 0 ? (
              <Text style={[textStyles.small, styles.muted]}>{dict.hisaab.noUtterances}</Text>
            ) : null}
          </View>
        ) : null}
      </Panel>

      <OnboardingModal
        visible={onboardingOpen}
        settings={settings}
        jurisdiction={jurisdiction}
        initialMode={onboardingMode}
        onClose={() => setOnboardingOpen(false)}
        onSave={async ({ settingsPatch, jurisdictionPatch, mode }) => {
          await patchSettings(settingsPatch);
          const nextJ = await api.saveJurisdictionConfig(jurisdictionPatch, settings.proprietor, 'Guided onboarding');
          setJurisdiction(nextJ);
          await api.saveOnboardingState({ completed: true, mode });
          setOnboardingMode(mode);
          await reloadBootstrap();
          setAuditEntries(await api.getAuditLog(12));
          showToast(settings.uiLang === 'hi' ? 'व्यापारी सेटअप सहेजा गया' : 'Trader setup saved');
        }}
      />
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
    gap: gap.g4,
    paddingBottom: gap.g6,
  },
  rojControls: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: gap.g2,
    alignItems: 'center',
    marginBottom: gap.g3,
  },
  dateInput: {
    width: 150,
  },
  col11: {
    flex: 1.1,
    minWidth: 0,
  },
  col10: {
    flex: 1,
    minWidth: 0,
  },
  col09: {
    flex: 0.9,
    minWidth: 0,
    alignItems: 'flex-end',
  },
  col06: {
    flex: 0.6,
    minWidth: 0,
    alignItems: 'flex-end',
  },
  flex1: {
    flex: 1,
    minWidth: 0,
  },
  stampColor: {
    color: colors.stamp,
    textDecorationLine: 'underline',
  },
  muted: {
    color: colors.ink3,
  },
  summarySection: {
    marginTop: gap.g4,
    gap: gap.g1,
  },
  fieldsGrid: {
    gap: gap.g3,
  },
  toggleGroup: {
    gap: gap.g1,
  },
  rowGap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: gap.g2,
  },
  switchRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    minHeight: 48,
    borderBottomWidth: 1,
    borderBottomColor: colors.rule,
    paddingVertical: gap.g1,
  },
  aiSection: {
    marginTop: gap.g2,
    padding: gap.g3,
    backgroundColor: colors.paper,
    borderWidth: 1,
    borderColor: colors.rule,
    borderRadius: radius.base,
    gap: gap.g2,
  },
  mb2: {
    marginBottom: gap.g2,
  },
  mt2: {
    marginTop: gap.g2,
  },
  mt3: {
    marginTop: gap.g3,
  },
  uttList: {
    gap: gap.g1,
  },
});
