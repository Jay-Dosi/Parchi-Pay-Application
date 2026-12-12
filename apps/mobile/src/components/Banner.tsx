import React from 'react';
import { StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native';
import { colors, gap, radius } from '../theme/tokens';
import { textStyles } from '../theme/typography';

interface BannerProps {
  variant?: 'warn' | 'stamp' | 'ok';
  children: React.ReactNode;
  style?: StyleProp<ViewStyle>;
}

export function Banner({ variant = 'warn', children, style }: BannerProps) {
  return (
    <View
      accessibilityRole="alert"
      style={[
        styles.base,
        variant === 'warn' && styles.warn,
        variant === 'stamp' && styles.stamp,
        variant === 'ok' && styles.ok,
        style,
      ]}
    >
      {typeof children === 'string' ? (
        <Text
          style={[
            textStyles.small,
            variant === 'warn' && styles.warnText,
            variant === 'stamp' && styles.stampText,
            variant === 'ok' && styles.okText,
          ]}
        >
          {children}
        </Text>
      ) : (
        children
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  base: {
    borderWidth: 1,
    borderRadius: radius.input,
    paddingVertical: gap.g3,
    paddingHorizontal: gap.g3,
  },
  warn: {
    backgroundColor: colors.warnSoft,
    borderColor: colors.warnRule,
  },
  stamp: {
    backgroundColor: colors.stampSoft,
    borderColor: colors.stampRule,
  },
  ok: {
    backgroundColor: colors.okSoft,
    borderColor: colors.okRule,
  },
  warnText: {
    color: colors.warn,
  },
  stampText: {
    color: colors.stamp,
  },
  okText: {
    color: colors.ok,
  },
});
