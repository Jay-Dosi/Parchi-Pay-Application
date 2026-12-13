import React, { useCallback, useEffect, useState } from 'react';
import { StyleSheet, Switch, Text, View } from 'react-native';
import {
  defaultJurisdictionConfig,
  evaluateJurisdictionCompliance,
  type JurisdictionConfig,
  type RegisteredIssuerKey,
  type Settings,
} from '@parchi/core';
import { OnboardingModal } from '../../components/OnboardingModal';
import { Banner } from '../../components/Banner';
import { Button } from '../../components/Button';
import { LogOutIcon } from '../../components/Icons';
import { Field } from '../../components/Field';
import { KeyboardAwareScrollView } from '../../components/KeyboardAwareScrollView';
import { Panel } from '../../components/Panel';
import { api } from '../../data/api';
import {
  resolveGeminiModel,
  type AndroidSettings,
} from '../../data/config';
import { getAndroidDict, getDict } from '../../i18n';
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


export function HisaabScreen() {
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
  const { settings, rateCard } = boot;
  const dict = getDict(settings.uiLang);
  const adict = getAndroidDict(settings.uiLang);

  const [settingsDraft, setSettingsDraft] = useState<Settings>(settings);
  const [androidDraft, setAndroidDraft] = useState<AndroidSettings>(() => ({
    ...androidSettings,
    aiModel: resolveGeminiModel(androidSettings.aiModel),
  }));
  const [jurisdiction, setJurisdiction] = useState<JurisdictionConfig>(() =>
    defaultJurisdictionConfig(settings.profile, settings.mandiNameEn, rateCard.id),
  );
  const [onboardingMode, setOnboardingMode] = useState<'demo' | 'live'>('demo');
  const [onboardingOpen, setOnboardingOpen] = useState(false);
  const [issuerKeys, setIssuerKeys] = useState<RegisteredIssuerKey[]>([]);
  const [indicStatus, setIndicStatus] = useState<IndicModelStatus | null>(null);
  const [downloadingIndic, setDownloadingIndic] = useState(false);
  const [downloadProgressPct, setDownloadProgressPct] = useState(0);
  useEffect(() => {
    setSettingsDraft(settings);
  }, [settings]);

  useEffect(() => {
    setAndroidDraft({
      ...androidSettings,
      aiModel: resolveGeminiModel(androidSettings.aiModel),
    });
  }, [androidSettings]);

  useEffect(() => {
    void api.getJurisdictionConfig().then(setJurisdiction).catch(() => {});
    void api.getOnboardingState().then((s) => setOnboardingMode(s.mode)).catch(() => {});
    void api.getTrustedIssuerKeys().then(setIssuerKeys).catch(() => {});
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

  async function handleSaveSettings() {
    try {
      const savedAndroidDraft = {
        ...androidDraft,
        aiModel: resolveGeminiModel(androidDraft.aiModel),
      };
      await patchSettings(settingsDraft);
      await patchAndroidSettings(savedAndroidDraft);
      setAndroidDraft(savedAndroidDraft);
      showToast(dict.hisaab.settingsSaved);
    } catch {
      showToast(settings.uiLang === 'hi' ? 'सहेज नहीं हुआ' : 'Save failed');
    }
  }

  return (
    <KeyboardAwareScrollView style={styles.screen} contentContainerStyle={styles.screenContent}>
      {/* Settings */}
      <Panel
        titleHi={dict.hisaab.settingsTitle}
        right={
          <View style={styles.headerActions}>
            <Button
              title={dict.hisaab.saveSettings}
              variant="primary"
              size="sm"
              onPress={() => void handleSaveSettings()}
            />
            {authAccount ? (
              <Button
                title=""
                variant="danger"
                size="sm"
                icon={<LogOutIcon size={16} color={colors.stamp} />}
                accessibilityLabel={settings.uiLang === 'hi' ? 'लॉग आउट' : 'Log Out'}
                onPress={() => void signOut()}
                style={styles.iconOnlyBtn}
              />
            ) : null}
          </View>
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
  dateInput: {
    width: 150,
  },
  muted: {
    color: colors.ink3,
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
  aiStatusBox: {
    gap: gap.g1,
    padding: gap.g3,
    backgroundColor: colors.sheet,
    borderWidth: 1,
    borderColor: colors.rule,
    borderRadius: radius.base,
  },
  aiReadyText: {
    color: colors.ok,
  },
  aiNeedsSetupText: {
    color: colors.warn,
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
  headerActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: gap.g2,
  },
  iconOnlyBtn: {
    minWidth: 36,
    paddingHorizontal: gap.g2,
  },
});
