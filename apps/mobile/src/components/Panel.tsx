import React from 'react';
import { StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native';
import { colors, gap, radius } from '../theme/tokens';
import { textStyles } from '../theme/typography';

interface PanelProps {
  titleHi?: string;
  titleEn?: string;
  right?: React.ReactNode;
  children: React.ReactNode;
  style?: StyleProp<ViewStyle>;
  accessibilityLabel?: string;
}

export function Panel({
  titleHi,
  titleEn,
  right,
  children,
  style,
  accessibilityLabel,
}: PanelProps) {
  return (
    <View style={[styles.panel, style]} accessibilityLabel={accessibilityLabel}>
      {(titleHi || titleEn || right) && (
        <View style={styles.header}>
          <View style={styles.titleRow}>
            {titleHi ? <Text style={textStyles.labelHi}>{titleHi}</Text> : null}
            {titleEn ? <Text style={[textStyles.labelEn, styles.subLabel]}>{titleEn}</Text> : null}
          </View>
          {right ? <View style={styles.right}>{right}</View> : null}
        </View>
      )}
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  panel: {
    backgroundColor: colors.sheet,
    borderWidth: 1,
    borderColor: colors.rule,
    borderRadius: radius.panel,
    padding: gap.g4,
  },
  header: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: gap.g2,
    borderBottomWidth: 1,
    borderBottomColor: colors.rule,
    paddingBottom: gap.g2,
    marginBottom: gap.g3,
  },
  titleRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'baseline',
    gap: gap.g2,
    flexShrink: 1,
  },
  subLabel: {
    textTransform: 'uppercase',
    letterSpacing: 0.5,
  },
  right: {
    flexShrink: 0,
  },
});
