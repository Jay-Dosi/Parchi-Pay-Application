import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import type { ParsedDeal } from '@parchi/core';
import type { Dict } from '../../i18n';
import { colors, fonts, gap, radius } from '../../theme/tokens';
import { textStyles } from '../../theme/typography';

interface TranscriptMirrorProps {
  rawText: string;
  parsed: ParsedDeal | null;
  dict: Dict;
}

export const TranscriptMirror = React.memo(function TranscriptMirror({
  rawText,
  parsed,
  dict,
}: TranscriptMirrorProps) {
  if (!rawText.trim()) {
    return null;
  }

  const spans = parsed?.spans ?? [];
  const fragments: React.ReactNode[] = [];
  let cursor = 0;

  spans.forEach((sp, idx) => {
    if (sp.start < cursor) return;
    if (sp.start > cursor) {
      fragments.push(<Text key={`gap_${idx}`}>{rawText.slice(cursor, sp.start)}</Text>);
    }
    const spanStyle =
      sp.kind === 'matched'
        ? styles.spanMatched
        : sp.kind === 'fuzzy'
          ? styles.spanFuzzy
          : styles.spanUnparsed;

    fragments.push(
      <Text key={`sp_${idx}`} style={spanStyle}>
        {rawText.slice(sp.start, sp.end)}
      </Text>,
    );
    cursor = sp.end;
  });

  if (cursor < rawText.length) {
    fragments.push(<Text key="tail">{rawText.slice(cursor)}</Text>);
  }

  return (
    <View style={styles.wrap}>
      <View style={styles.mirrorBox} accessibilityLabel="Parsed transcript">
        <Text style={styles.mirrorText}>{fragments}</Text>
      </View>

      {parsed && (
        <View style={styles.summary}>
          <Text style={styles.summaryLine}>
            <Text style={textStyles.bodyBold}>{dict.aaj.understood}: </Text>
            <Text style={textStyles.small}>
              {parsed.matchedCategories.length > 0 ? parsed.matchedCategories.join(', ') : '—'}
            </Text>
          </Text>

        </View>
      )}
    </View>
  );
});

const styles = StyleSheet.create({
  wrap: {
    gap: gap.g2,
  },
  mirrorBox: {
    padding: gap.g3,
    backgroundColor: colors.paper,
    borderWidth: 1,
    borderColor: colors.rule,
    borderRadius: radius.input,
    minHeight: 44,
  },
  mirrorText: {
    fontFamily: fonts.sans,
    fontSize: 15,
    lineHeight: 25,
    color: colors.ink,
  },
  spanMatched: {
    backgroundColor: colors.mark,
    textDecorationLine: 'underline',
    textDecorationColor: colors.ink2,
  },
  spanFuzzy: {
    backgroundColor: colors.mark,
    textDecorationLine: 'underline',
    textDecorationColor: colors.warn,
  },
  spanUnparsed: {
    textDecorationLine: 'underline',
    textDecorationColor: colors.stamp,
    color: colors.stamp,
  },
  summary: {
    paddingTop: gap.g1,
    gap: gap.g1,
  },
  summaryLine: {
    fontFamily: fonts.sans,
    fontSize: 13,
    lineHeight: 21,
    color: colors.ink2,
  },
});
