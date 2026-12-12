import React from 'react';
import {
  Pressable,
  StyleSheet,
  Text,
  View,
  type StyleProp,
  type TextStyle,
  type ViewStyle,
} from 'react-native';
import { colors, fonts, gap, radius } from '../theme/tokens';

export type ButtonVariant = 'primary' | 'secondary' | 'danger' | 'ghost' | 'confirm';

interface ButtonProps {
  title: string;
  onPress: () => void;
  variant?: ButtonVariant;
  size?: 'md' | 'sm';
  disabled?: boolean;
  icon?: React.ReactNode;
  style?: StyleProp<ViewStyle>;
  textStyle?: StyleProp<TextStyle>;
  accessibilityLabel?: string;
  accessibilityHint?: string;
  testID?: string;
}

export function Button({
  title,
  onPress,
  variant = 'secondary',
  size = 'md',
  disabled = false,
  icon,
  style,
  textStyle,
  accessibilityLabel,
  accessibilityHint,
  testID,
}: ButtonProps) {
  return (
    <Pressable
      testID={testID}
      onPress={disabled ? undefined : onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? title}
      accessibilityHint={accessibilityHint}
      accessibilityState={{ disabled }}
      style={({ pressed }) => [
        styles.base,
        size === 'sm' ? styles.sm : styles.md,
        variant === 'primary' && styles.primary,
        variant === 'secondary' && styles.secondary,
        variant === 'danger' && styles.danger,
        variant === 'ghost' && styles.ghost,
        variant === 'confirm' && styles.confirm,
        disabled && (variant === 'primary' || variant === 'confirm' ? styles.primaryDisabled : styles.disabled),
        pressed && !disabled && styles.pressed,
        style,
      ]}
    >
      <View style={styles.inner}>
        {icon}
        <Text
          style={[
            styles.textBase,
            size === 'sm' && styles.textSm,
            variant === 'primary' && styles.textPrimary,
            variant === 'secondary' && styles.textSecondary,
            variant === 'danger' && styles.textDanger,
            variant === 'ghost' && styles.textGhost,
            variant === 'confirm' && styles.textConfirm,
            disabled && (variant === 'primary' || variant === 'confirm' ? styles.textPrimaryDisabled : styles.textDisabled),
            textStyle,
          ]}
        >
          {title}
        </Text>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  base: {
    minHeight: 44,
    minWidth: 44,
    borderRadius: radius.input,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  md: {
    paddingVertical: gap.g2,
    paddingHorizontal: gap.g4,
  },
  sm: {
    minHeight: 34,
    minWidth: 0,
    paddingVertical: gap.g1 + 2,
    paddingHorizontal: gap.g3,
  },
  inner: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: gap.g2,
  },
  primary: {
    backgroundColor: colors.stamp,
    borderColor: colors.stampHover,
  },
  primaryDisabled: {
    backgroundColor: colors.rule,
    borderColor: colors.ruleStrong,
  },
  secondary: {
    backgroundColor: colors.paper,
    borderColor: colors.rule,
  },
  danger: {
    backgroundColor: colors.stampSoft,
    borderColor: colors.stampRule,
  },
  ghost: {
    backgroundColor: 'transparent',
    borderColor: 'transparent',
  },
  confirm: {
    backgroundColor: colors.okSoft,
    borderColor: colors.okRule,
  },
  disabled: {
    backgroundColor: colors.paper,
    borderColor: colors.rule,
    opacity: 0.5,
  },
  pressed: {
    opacity: 0.75,
  },
  textBase: {
    fontFamily: fonts.sansBold,
    fontSize: 15,
    lineHeight: 24,
    textAlign: 'center',
  },
  textSm: {
    fontSize: 13,
    lineHeight: 20,
  },
  textPrimary: {
    color: colors.sheet,
  },
  textPrimaryDisabled: {
    color: colors.ink3,
  },
  textSecondary: {
    color: colors.ink,
  },
  textDanger: {
    color: colors.stamp,
  },
  textGhost: {
    color: colors.ink,
  },
  textConfirm: {
    color: colors.ok,
  },
  textDisabled: {
    color: colors.ink3,
  },
});
