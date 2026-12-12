import React, { useState } from 'react';
import { Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import {
  MP_LEGAL_GUIDANCE,
  type BusinessRole,
  type ChargePolicy,
  type JurisdictionConfig,
  type Settings,
} from '@parchi/core';
import { Banner } from './Banner';
import { Button } from './Button';
import { Field } from './Field';
import { KeyboardAwareScrollView } from './KeyboardAwareScrollView';
import { Panel } from './Panel';
import { colors, gap, radius } from '../theme/tokens';
import { textStyles } from '../theme/typography';

interface OnboardingModalProps {
  visible: boolean;
  settings: Settings;
  jurisdiction: JurisdictionConfig;
  initialMode: 'demo' | 'live';
  onSave: (payload: {
    settingsPatch: Partial<Settings>;
    jurisdictionPatch: Partial<JurisdictionConfig>;
    mode: 'demo' | 'live';
  }) => Promise<void>;
  onClose: () => void;
}

const ROLES: BusinessRole[] = ['arhtiya', 'licensed_trader', 'fpo', 'processor'];

export function OnboardingModal({
  visible,
  settings,
  jurisdiction,
  initialMode,
  onSave,
  onClose,
}: OnboardingModalProps) {
  const isHi = settings.uiLang === 'hi';
  const [firmHi, setFirmHi] = useState(settings.firmNameHi);
  const [firmEn, setFirmEn] = useState(settings.firmNameEn);
  const [stateCode, setStateCode] = useState(jurisdiction.stateCode);
  const [mandiName, setMandiName] = useState(jurisdiction.mandiName);
  const [role, setRole] = useState<BusinessRole>(jurisdiction.businessRole);
  const [uiLang, setUiLang] = useState<'hi' | 'en'>(settings.uiLang);
  const [chargePolicy, setChargePolicy] = useState<ChargePolicy>(jurisdiction.chargePolicy);
  const [deadlineHours, setDeadlineHours] = useState(String(jurisdiction.paymentDeadlineHours));
  const [verifiedLegal, setVerifiedLegal] = useState(jurisdiction.legalVerifiedByOperator);
  const [mode, setMode] = useState<'demo' | 'live'>(initialMode);
  const [busy, setBusy] = useState(false);

  async function handleFinish() {
    setBusy(true);
    try {
      const profile = chargePolicy === 'buyer_commission_strict' ? 'mp' : 'demo';
      await onSave({
        settingsPatch: {
          firmNameHi: firmHi.trim() || settings.firmNameHi,
          firmNameEn: firmEn.trim() || settings.firmNameEn,
          mandiNameEn: mandiName.trim() || settings.mandiNameEn,
          uiLang,
          profile,
        },
        jurisdictionPatch: {
          stateCode: stateCode.trim().toUpperCase() || 'MP',
          mandiName: mandiName.trim() || jurisdiction.mandiName,
          businessRole: role,
          chargePolicy,
          paymentDeadlineHours: Math.max(1, Number(deadlineHours) || 24),
          legalVerifiedByOperator: verifiedLegal,
          ...(verifiedLegal ? { disclaimerAcceptedAt: new Date().toISOString() } : {}),
        },
        mode,
      });
      onClose();
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal visible={visible} animationType="none" onRequestClose={onClose}>
      <KeyboardAwareScrollView style={styles.screen} contentContainerStyle={styles.content}>
        <Panel
          titleHi={isHi ? 'व्यापारी सेटअप (Guided Onboarding)' : 'Guided Trader Setup'}
          titleEn="Firm, Mandi Jurisdiction, Charge Policy & Mode"
          right={<Button title={isHi ? 'बंद करें' : 'Close'} variant="ghost" size="sm" onPress={onClose} />}
        >
          <View style={styles.stack}>
            <Field label={isHi ? 'फर्म का नाम (हिन्दी)' : 'Firm Name (Hindi)'} value={firmHi} onChangeText={setFirmHi} />
            <Field label={isHi ? 'फर्म का नाम (अंग्रेजी)' : 'Firm Name (English)'} value={firmEn} onChangeText={setFirmEn} />
            <Field label={isHi ? 'राज्य कोड (जैसे MP, RJ, MH)' : 'State Code (e.g. MP, RJ, MH)'} value={stateCode} onChangeText={setStateCode} autoCapitalize="characters" />
            <Field label={isHi ? 'मंडी नाम' : 'Mandi Name'} value={mandiName} onChangeText={setMandiName} />
            <Field label={isHi ? 'भुगतान समय-सीमा (घंटे)' : 'Configured Payout Window (hours)'} value={deadlineHours} onChangeText={setDeadlineHours} keyboardType="number-pad" mono />

            <Text style={textStyles.labelHi}>{isHi ? 'व्यवसाय भूमिका (Role)' : 'Business Role'}</Text>
            <View style={styles.rowWrap}>
              {ROLES.map((r) => (
                <Pressable
                  key={r}
                  onPress={() => setRole(r)}
                  style={[styles.pill, role === r && styles.pillActive]}
                >
                  <Text style={role === r ? styles.pillTextActive : textStyles.mono}>{r}</Text>
                </Pressable>
              ))}
            </View>

            <Text style={textStyles.labelHi}>{isHi ? 'चार्ज / आढ़त नीति' : 'Charge Policy'}</Text>
            <View style={styles.rowWrap}>
              <Pressable
                onPress={() => setChargePolicy('buyer_commission_strict')}
                style={[styles.pill, chargePolicy === 'buyer_commission_strict' && styles.pillActive]}
              >
                <Text style={chargePolicy === 'buyer_commission_strict' ? styles.pillTextActive : textStyles.small}>
                  {isHi ? 'MP Strict (आढ़त व्यापारी पर)' : 'Strict (Buyer-borne Aadhat)'}
                </Text>
              </Pressable>
              <Pressable
                onPress={() => setChargePolicy('custom_editable')}
                style={[styles.pill, chargePolicy === 'custom_editable' && styles.pillActive]}
              >
                <Text style={chargePolicy === 'custom_editable' ? styles.pillTextActive : textStyles.small}>
                  {isHi ? 'Demo / Custom Editable' : 'Demo / Custom Editable'}
                </Text>
              </Pressable>
            </View>

            <Text style={textStyles.labelHi}>{isHi ? 'डेटा मोड (Demo vs Real Business)' : 'Workspace Mode'}</Text>
            <View style={styles.rowWrap}>
              <Pressable onPress={() => setMode('demo')} style={[styles.pill, mode === 'demo' && styles.pillActive]}>
                <Text style={mode === 'demo' ? styles.pillTextActive : textStyles.small}>DEMO DATA</Text>
              </Pressable>
              <Pressable onPress={() => setMode('live')} style={[styles.pill, mode === 'live' && styles.pillActive]}>
                <Text style={mode === 'live' ? styles.pillTextActive : textStyles.small}>LIVE BUSINESS</Text>
              </Pressable>
            </View>

            <Text style={textStyles.labelHi}>{isHi ? 'भाषा' : 'Language'}</Text>
            <View style={styles.rowWrap}>
              <Pressable onPress={() => setUiLang('hi')} style={[styles.pill, uiLang === 'hi' && styles.pillActive]}>
                <Text style={uiLang === 'hi' ? styles.pillTextActive : textStyles.small}>हिन्दी</Text>
              </Pressable>
              <Pressable onPress={() => setUiLang('en')} style={[styles.pill, uiLang === 'en' && styles.pillActive]}>
                <Text style={uiLang === 'en' ? styles.pillTextActive : textStyles.small}>English</Text>
              </Pressable>
            </View>

            <Banner variant="warn">
              <Text style={textStyles.small}>
                {isHi ? MP_LEGAL_GUIDANCE.summaryHi : MP_LEGAL_GUIDANCE.summaryEn}
              </Text>
            </Banner>

            <Pressable onPress={() => setVerifiedLegal((v) => !v)} style={styles.checkRow}>
              <Text style={textStyles.bodyBold}>
                [{verifiedLegal ? 'X' : ' '}] {isHi ? 'मंडी नियम की पुष्टि हो गई' : 'Confirmed local mandi rules'}
              </Text>
            </Pressable>

            <Button
              title={busy ? '…' : isHi ? 'सेटअप सहेजें' : 'Save Trader Setup'}
              variant="primary"
              disabled={busy}
              onPress={() => void handleFinish()}
            />
          </View>
        </Panel>
      </KeyboardAwareScrollView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: colors.paper,
  },
  content: {
    padding: gap.g3,
    paddingBottom: gap.g6,
  },
  stack: {
    gap: gap.g3,
  },
  rowWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: gap.g2,
  },
  pill: {
    borderWidth: 1,
    borderColor: colors.ruleStrong,
    backgroundColor: colors.sheet,
    borderRadius: radius.base,
    paddingHorizontal: gap.g3,
    paddingVertical: gap.g2,
    minHeight: 44,
    justifyContent: 'center',
  },
  pillActive: {
    backgroundColor: colors.ink,
    borderColor: colors.ink,
  },
  pillTextActive: {
    color: colors.sheet,
    fontWeight: '700',
    fontSize: 13,
  },
  checkRow: {
    paddingVertical: gap.g2,
  },
  mt1: {
    marginTop: gap.g1,
  },
});
