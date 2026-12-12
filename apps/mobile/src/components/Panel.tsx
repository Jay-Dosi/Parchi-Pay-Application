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
    borderRadius: radius.panel,
    padding: gap.g4,
    overflow: 'hidden',
    shadowColor: colors.ink,
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.07,
    shadowRadius: 6,
    elevation: 2,
  },
  header: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: gap.g2,
    paddingBottom: gap.g3,
    marginBottom: gap.g2,
  },
  titleRow: {
    flexDirection: 'column',
    flexShrink: 1,
    gap: 2,
  },
  subLabel: {
    letterSpacing: 0.3,
  },
  right: {
    flexShrink: 0,
  },
});
