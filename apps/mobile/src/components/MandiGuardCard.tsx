import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import type { MandiGuardReport } from '@parchi/core';
import { Banner } from './Banner';
import { Panel } from './Panel';
import { colors, gap, radius } from '../theme/tokens';
import { textStyles } from '../theme/typography';

interface MandiGuardCardProps {
  report: MandiGuardReport;
  uiLang: 'hi' | 'en';
  acknowledgedIds: Set<string>;
  onToggleAcknowledge: (warningId: string) => void;
}

export function MandiGuardCard({
  report,
  uiLang,
  acknowledgedIds,
  onToggleAcknowledge,
}: MandiGuardCardProps) {
  const isHi = uiLang === 'hi';
  const badgeText = !report.canProceed
    ? isHi
      ? 'ब्लॉक (सुधार आवश्यक)'
      : 'BLOCKED'
    : report.requiresOverride
      ? isHi
        ? 'चेतावनी (पुष्टि करें)'
        : 'REVIEW WARNINGS'
      : isHi
        ? 'सुरक्षित'
        : 'ALL CLEAR';

  return (
    <Panel
      titleHi={isHi ? 'मंडी गार्ड जांच' : 'Mandi Guard'}
      titleEn={isHi ? 'Mandi Guard · 3-Layer Safety Check' : '3-Layer Transaction Safety'}
      right={
        <Text
          style={[
            textStyles.monoBold,
            !report.canProceed
              ? styles.stampText
              : report.requiresOverride
                ? styles.warnText
                : styles.okText,
          ]}
        >
          {badgeText}
        </Text>
      }
    >
      <View style={styles.layerRow}>
        <Text style={styles.layerPill}>
          {isHi ? '1. आवाज: ' : '1. Speech: '}
          {report.speechCheck.fromMic ? (isHi ? 'माइक (जांचें)' : 'Mic (Verify)') : isHi ? 'पाठ' : 'Text'}
        </Text>
        <Text style={styles.layerPill}>
          {isHi ? '2. पार्स: ' : '2. Parse: '}
          {report.parseCheck.status.toUpperCase()}
        </Text>
        <Text style={styles.layerPill}>
          {isHi ? '3. नियम: ' : '3. Rules: '}
          {report.businessCheck.status.toUpperCase()}
        </Text>
      </View>

      <Text style={[textStyles.labelEn, styles.speechNote]}>
        {isHi ? report.speechCheck.noteHi : report.speechCheck.noteEn}
      </Text>

      {report.alerts.map((alert) => {
        const isAck = acknowledgedIds.has(alert.id);
        return (
          <Banner
            key={alert.id}
            variant={alert.severity === 'block' ? 'stamp' : 'warn'}
            style={styles.alertBox}
          >
            <View style={styles.alertInner}>
              <Text style={alert.severity === 'block' ? textStyles.stampText : textStyles.warnText}>
                [{alert.checkLayer.toUpperCase()} · {alert.field}] {isHi ? alert.whatHi : alert.whatEn}
              </Text>
              <Text style={textStyles.small}>
                {isHi ? `क्यों: ${alert.whyHi}` : `Why: ${alert.whyEn}`}
              </Text>
              <Text style={textStyles.labelEn}>
                {isHi ? `क्या करें: ${alert.actionHi}` : `Action: ${alert.actionEn}`}
              </Text>

              {alert.overridable && (
                <Pressable
                  accessibilityRole="button"
                  onPress={() => onToggleAcknowledge(alert.id)}
                  style={[styles.ackBtn, isAck && styles.ackBtnActive]}
                >
                  <Text style={isAck ? styles.ackTextActive : textStyles.monoBold}>
                    {isAck
                      ? isHi
                        ? 'स्वीकृत (ऑडिट लॉग में दर्ज)'
                        : 'ACKNOWLEDGED (LOGGED)'
                      : isHi
                        ? 'जांच ली — आगे बढ़ें (लॉग करें)'
                        : 'Acknowledge & Log Override'}
                  </Text>
                </Pressable>
              )}
            </View>
          </Banner>
        );
      })}
    </Panel>
  );
}

const styles = StyleSheet.create({
  layerRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: gap.g2,
    marginBottom: gap.g2,
  },
  layerPill: {
    borderWidth: 1,
    borderColor: colors.ruleStrong,
    backgroundColor: colors.paper,
    borderRadius: radius.base,
    paddingHorizontal: gap.g2,
    paddingVertical: gap.g1,
    color: colors.ink,
    fontSize: 12,
  },
  speechNote: {
    marginBottom: gap.g2,
  },
  alertBox: {
    marginTop: gap.g2,
  },
  alertInner: {
    gap: gap.g1,
  },
  ackBtn: {
    marginTop: gap.g1,
    minHeight: 40,
    borderWidth: 1,
    borderColor: colors.ink,
    borderRadius: radius.base,
    backgroundColor: colors.sheet,
    paddingHorizontal: gap.g2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  ackBtnActive: {
    backgroundColor: colors.paper,
    borderColor: colors.ok,
  },
  ackTextActive: {
    color: colors.ok,
    fontWeight: '700',
    fontSize: 12,
  },
  stampText: {
    color: colors.stamp,
  },
  warnText: {
    color: colors.warn,
  },
  okText: {
    color: colors.ok,
  },
});
