import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { Settings } from '@parchi/core';
import { colors, fonts, gap, radius } from '../theme/tokens';
import { textStyles } from '../theme/typography';

interface TopBarProps {
  settings: Settings;
  todayDate: string;
  todayCount: number;
  onToggleLang: (lang: 'hi' | 'en') => void;
}

export function TopBar({ settings, todayDate, todayCount, onToggleLang }: TopBarProps) {
  const insets = useSafeAreaInsets();
  const isHi = settings.uiLang === 'hi';
  const firmDisplay = isHi
    ? `${settings.mandiNameHi} · ${settings.firmNameHi}`
    : `${settings.mandiNameEn} · ${settings.firmNameEn}`;
  const profileBadge =
    settings.profile === 'mp'
      ? isHi
        ? 'MP सख्त नियम'
        : 'MP Strict'
      : 'Demo';

  return (
    <View style={[styles.bar, { paddingTop: Math.max(insets.top, gap.g2) }]}>
      <View style={styles.topRow}>
        <Text style={styles.firmName} numberOfLines={1}>
          {firmDisplay}
        </Text>
        <View style={styles.langToggle} accessibilityRole="radiogroup" accessibilityLabel="Language">
          <Pressable
            onPress={() => onToggleLang('hi')}
            accessibilityRole="radio"
            accessibilityState={{ selected: isHi }}
            accessibilityLabel="Hindi"
            style={[styles.langBtn, isHi && styles.langBtnActive]}
          >
            <Text style={[styles.langText, isHi && styles.langTextActive]}>हिं</Text>
          </Pressable>
          <Pressable
            onPress={() => onToggleLang('en')}
            accessibilityRole="radio"
            accessibilityState={{ selected: !isHi }}
            accessibilityLabel="English"
            style={[styles.langBtn, styles.langBtnDivider, !isHi && styles.langBtnActive]}
          >
            <Text style={[styles.langText, !isHi && styles.langTextActive]}>EN</Text>
          </Pressable>
        </View>
      </View>

      <View style={styles.metaRow}>
        <Text style={[textStyles.mono, styles.metaDate]}>{todayDate}</Text>
        <Text style={styles.metaText}>
          {isHi ? 'आज:' : 'Today:'}{' '}
          <Text style={textStyles.monoBold}>{todayCount}</Text>{' '}
          {isHi ? 'पर्ची' : 'slips'} · {profileBadge}
        </Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  bar: {
    backgroundColor: colors.sheet,
    borderBottomWidth: 1,
    borderBottomColor: colors.rule,
    paddingHorizontal: gap.g4,
    paddingBottom: gap.g2,
    gap: gap.g1,
  },
  topRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: gap.g2,
  },
  firmName: {
    flex: 1,
    minWidth: 0,
    fontFamily: fonts.sansBold,
    fontSize: 17,
    lineHeight: 24,
    color: colors.ink,
  },
  metaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: gap.g2,
  },
  metaDate: {
    fontSize: 12,
    lineHeight: 17,
    color: colors.ink2,
  },
  metaText: {
    fontFamily: fonts.sans,
    fontSize: 12,
    lineHeight: 17,
    color: colors.ink2,
  },
  langToggle: {
    flexDirection: 'row',
    borderWidth: 1,
    borderColor: colors.rule,
    borderRadius: radius.base,
    overflow: 'hidden',
    backgroundColor: colors.sheet,
    flexShrink: 0,
  },
  langBtn: {
    minHeight: 40,
    minWidth: 42,
    paddingHorizontal: gap.g3,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.sheet,
  },
  langBtnDivider: {
    borderLeftWidth: 1,
    borderLeftColor: colors.rule,
  },
  langBtnActive: {
    backgroundColor: colors.ink,
  },
  langText: {
    fontFamily: fonts.sansBold,
    fontSize: 13,
    lineHeight: 18,
    color: colors.ink,
  },
  langTextActive: {
    color: colors.sheet,
  },
});
