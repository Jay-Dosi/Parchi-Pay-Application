import React from 'react';
import { StyleSheet, Text } from 'react-native';
import type { ValueSource } from '@parchi/core';
import type { Dict } from '../i18n';
import { colors, fonts } from '../theme/tokens';

export function SourceTag({ source, dict }: { source?: ValueSource; dict: Dict }) {
  if (!source) return null;
  let label = '';
  switch (source) {
    case 'voice':
      label = dict.aaj.srcVoice;
      break;
    case 'rate_card':
      label = dict.aaj.srcRateCard;
      break;
    case 'manual':
      label = dict.aaj.srcManual;
      break;
    case 'ai':
      label = dict.aaj.srcAi;
      break;
  }
  return <Text style={styles.tag}>[{label}]</Text>;
}

const styles = StyleSheet.create({
  tag: {
    fontFamily: fonts.sans,
    fontSize: 12,
    lineHeight: 19,
    color: colors.ink3,
  },
});
