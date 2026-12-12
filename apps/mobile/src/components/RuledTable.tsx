import React from 'react';
import { StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native';
import { colors, fonts, gap } from '../theme/tokens';

interface RuledHeaderProps {
  columns: Array<{ label: string; flex?: number; align?: 'left' | 'right'; width?: number }>;
}

export function RuledHeader({ columns }: RuledHeaderProps) {
  return (
    <View style={styles.headerRow}>
      {columns.map((col, idx) => (
        <View
          key={idx}
          style={[
            col.width !== undefined ? { width: col.width } : { flex: col.flex ?? 1 },
            styles.cell,
          ]}
        >
          <Text style={[styles.headerText, col.align === 'right' && styles.alignRight]}>
            {col.label}
          </Text>
        </View>
      ))}
    </View>
  );
}

interface RuledRowProps {
  children: React.ReactNode;
  variant?: 'default' | 'subtotal' | 'total';
  missing?: boolean;
  style?: StyleProp<ViewStyle>;
}

export function RuledRow({
  children,
  variant = 'default',
  missing = false,
  style,
}: RuledRowProps) {
  return (
    <View
      style={[
        styles.row,
        variant === 'subtotal' && styles.rowSubtotal,
        variant === 'total' && styles.rowTotal,
        missing && styles.rowMissing,
        style,
      ]}
    >
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  headerRow: {
    flexDirection: 'row',
    borderBottomWidth: 1,
    borderBottomColor: colors.ruleStrong,
    paddingVertical: gap.g2,
    paddingHorizontal: 2,
    gap: gap.g2,
  },
  headerText: {
    fontFamily: fonts.sansBold,
    fontSize: 11,
    lineHeight: 18,
    color: colors.ink3,
    textTransform: 'uppercase',
    letterSpacing: 0.4,
  },
  alignRight: {
    textAlign: 'right',
  },
  cell: {
    minWidth: 0,
    justifyContent: 'center',
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.ruleStrong,
    paddingVertical: gap.g2,
    gap: gap.g2,
    minHeight: 40,
  },
  rowSubtotal: {
    borderTopWidth: 1,
    borderTopColor: colors.ruleStrong,
  },
  rowTotal: {
    borderTopWidth: 2,
    borderTopColor: colors.ruleStrong,
    borderBottomWidth: 2,
    borderBottomColor: colors.ruleStrong,
  },
  rowMissing: {
    borderLeftWidth: 3,
    borderLeftColor: colors.stamp,
    paddingLeft: gap.g2,
  },
});
