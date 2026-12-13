import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { colors, fonts, gap, radius } from '../theme/tokens';

interface TabBarItemProps {
  hi: string;
  en: string;
  uiLang?: 'hi' | 'en';
  active: boolean;
  rail?: boolean;
  icon?: React.ReactNode;
  hideLabel?: boolean;
  onPress: () => void;
}

export function TabBarItem({
  hi,
  en,
  uiLang = 'hi',
  active,
  rail = false,
  icon,
  hideLabel = false,
  onPress,
}: TabBarItemProps) {
  const primaryLabel = uiLang === 'hi' ? hi : en;

  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="tab"
      accessibilityState={{ selected: active }}
      accessibilityLabel={`${hi} (${en})`}
      style={({ pressed }) => [
        styles.base,
        rail ? styles.railItem : styles.bottomItem,
        !rail && active && styles.bottomActive,
        rail && active && styles.railActive,
        pressed && !active && styles.pressed,
      ]}
    >
      {icon ? (
        <View style={[styles.iconWrap, !rail && active && styles.iconBadgeActive]}>
          {icon}
        </View>
      ) : null}
      {!hideLabel && (rail ? (
        <View style={styles.railLabels}>
          <Text style={[styles.railHi, active && styles.activeText]} numberOfLines={1}>
            {hi}
          </Text>
          <Text style={[styles.railEn, active && styles.activeText]} numberOfLines={1}>
            {en}
          </Text>
        </View>
      ) : (
        <Text style={[styles.label, active && styles.activeText]} numberOfLines={1}>
          {primaryLabel}
        </Text>
      ))}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  base: {
    minHeight: 56,
    minWidth: 48,
    justifyContent: 'center',
  },
  bottomItem: {
    flex: 1,
    alignItems: 'center',
    borderTopWidth: 3,
    borderTopColor: 'transparent',
    paddingTop: gap.g1,
    paddingBottom: gap.g1,
    paddingHorizontal: gap.g1,
    gap: 2,
  },
  bottomActive: {
    borderTopColor: colors.stamp,
    backgroundColor: colors.stampSoft,
  },
  railItem: {
    width: '100%',
    flexDirection: 'row',
    alignItems: 'center',
    gap: gap.g3,
    borderRadius: radius.input,
    borderWidth: 1,
    borderColor: 'transparent',
    paddingHorizontal: gap.g3,
    paddingVertical: gap.g2,
  },
  railActive: {
    backgroundColor: colors.stampSoft,
    borderColor: colors.stampRule,
  },
  pressed: {
    opacity: 0.78,
  },
  iconWrap: {
    paddingHorizontal: gap.g2,
    paddingVertical: 2,
    borderRadius: radius.base,
    alignItems: 'center',
    justifyContent: 'center',
  },
  iconBadgeActive: {
    backgroundColor: colors.stampSoft,
  },
  label: {
    fontFamily: fonts.sansBold,
    fontSize: 12,
    lineHeight: 16,
    color: colors.ink3,
  },
  railLabels: {
    flex: 1,
    minWidth: 0,
  },
  railHi: {
    fontFamily: fonts.sansBold,
    fontSize: 14,
    lineHeight: 20,
    color: colors.ink2,
  },
  railEn: {
    fontFamily: fonts.sans,
    fontSize: 11,
    lineHeight: 15,
    color: colors.ink3,
  },
  activeText: {
    color: colors.stamp,
  },
});
