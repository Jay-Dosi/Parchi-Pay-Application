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
  isDemo?: boolean;
  onToggleLang: (lang: 'hi' | 'en') => void;
}

export function TopBar({ settings, todayDate, todayCount, isDemo = false, onToggleLang }: TopBarProps) {
  const insets = useSafeAreaInsets();
  const isHi = settings.uiLang === 'hi';
  const isStrictMp = settings.profile === 'mp';

  const firmName =
    (isHi ? settings.firmNameHi : settings.firmNameEn).trim() ||
    (isHi ? settings.firmNameEn : settings.firmNameHi).trim();
  const mandiName =
    (isHi ? settings.mandiNameHi : settings.mandiNameEn).trim() ||
    (isHi ? settings.mandiNameEn : settings.mandiNameHi).trim();

  const profileBadge = isDemo
    ? 'Demo'
    : isStrictMp
      ? isHi ? 'MP सख्त नियम' : 'MP Strict'
      : null;

  return (
    <View style={[styles.bar, { paddingTop: Math.max(insets.top, gap.g2) }]}>
      <View style={styles.topRow}>
        <View style={styles.brandBlock}>
          <Text style={styles.firmName} numberOfLines={2} ellipsizeMode="tail">
            {firmName}
          </Text>
          {mandiName ? (
            <Text style={styles.mandiName} numberOfLines={2} ellipsizeMode="tail">
              {mandiName}
            </Text>
          ) : null}
        </View>

        <View
          style={styles.langToggle}
          accessibilityRole="radiogroup"
          accessibilityLabel={isHi ? 'भाषा' : 'Language'}
        >
          <Pressable
            onPress={() => onToggleLang('hi')}
            accessibilityRole="radio"
            accessibilityState={{ selected: isHi }}
            accessibilityLabel="Hindi"
            hitSlop={{ top: 5, bottom: 5, left: 4, right: 2 }}
            style={({ pressed }) => [
              styles.langBtn,
              isHi && styles.langBtnActive,
              pressed && !isHi && styles.langBtnPressed,
            ]}
          >
            <Text style={[styles.langText, isHi && styles.langTextActive]}>हिं</Text>
          </Pressable>
          <Pressable
            onPress={() => onToggleLang('en')}
            accessibilityRole="radio"
            accessibilityState={{ selected: !isHi }}
            accessibilityLabel="English"
            hitSlop={{ top: 5, bottom: 5, left: 2, right: 4 }}
            style={({ pressed }) => [
              styles.langBtn,
              styles.langBtnDivider,
              !isHi && styles.langBtnActive,
              pressed && isHi && styles.langBtnPressed,
            ]}
          >
            <Text style={[styles.langText, !isHi && styles.langTextActive]}>EN</Text>
          </Pressable>
        </View>
      </View>

      <View style={styles.metaRow}>
        <Text style={[textStyles.mono, styles.metaDate]}>{todayDate}</Text>
        <View style={styles.metaRight}>
          <Text style={styles.metaText}>
            {isHi ? 'आज:' : 'Today:'}{' '}
            <Text style={[textStyles.monoBold, styles.metaCount]}>{todayCount}</Text>{' '}
            {isHi ? 'पर्ची' : todayCount === 1 ? 'slip' : 'slips'}
          </Text>
          {profileBadge ? (
            <View style={[styles.profileChip, isStrictMp && !isDemo ? styles.profileChipStrict : styles.profileChipDemo]}>
              <Text
                style={[
                  styles.profileChipText,
                  isStrictMp && !isDemo ? styles.profileChipTextStrict : styles.profileChipTextDemo,
                ]}
              >
                {profileBadge}
              </Text>
            </View>
          ) : null}
        </View>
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
    paddingBottom: gap.g3,
    gap: gap.g2,
    shadowColor: colors.ink,
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.06,
    shadowRadius: 4,
    elevation: 3,
  },
  topRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: gap.g3,
  },
  brandBlock: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  firmName: {
    fontFamily: fonts.sansBold,
    fontSize: 18,
    lineHeight: 27,
    color: colors.ink,
  },
  mandiName: {
    fontFamily: fonts.sans,
    fontSize: 13,
    lineHeight: 20,
    color: colors.ink2,
  },
  metaRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: gap.g2,
  },
  metaDate: {
    fontSize: 12,
    lineHeight: 17,
    color: colors.ink2,
  },
  metaRight: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: gap.g2,
    flexShrink: 1,
  },
  metaText: {
    fontFamily: fonts.sans,
    fontSize: 12,
    lineHeight: 18,
    color: colors.ink2,
  },
  metaCount: {
    fontSize: 12,
    lineHeight: 18,
    color: colors.ink,
  },
  profileChip: {
    paddingHorizontal: gap.g2,
    paddingVertical: 1,
    borderRadius: radius.base,
    borderWidth: 1,
  },
  profileChipDemo: {
    backgroundColor: colors.warnSoft,
    borderColor: colors.warnRule,
  },
  profileChipStrict: {
    backgroundColor: colors.stampSoft,
    borderColor: colors.stampRule,
  },
  profileChipText: {
    fontFamily: fonts.sansBold,
    fontSize: 11,
    lineHeight: 16,
  },
  profileChipTextDemo: {
    color: colors.warn,
  },
  profileChipTextStrict: {
    color: colors.stamp,
  },
  langToggle: {
    flexDirection: 'row',
    borderWidth: 1,
    borderColor: colors.ruleStrong,
    borderRadius: radius.input,
    overflow: 'hidden',
    backgroundColor: colors.sheet,
    flexShrink: 0,
  },
  langBtn: {
    minHeight: 38,
    minWidth: 42,
    paddingHorizontal: gap.g2 + 2,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.sheet,
  },
  langBtnPressed: {
    backgroundColor: colors.paper,
  },
  langBtnDivider: {
    borderLeftWidth: 1,
    borderLeftColor: colors.ruleStrong,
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
