import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { formatINR, formatWeightQuintals } from '@parchi/core';
import type { Dict } from '../i18n';
import { colors, fonts, gap, radius } from '../theme/tokens';
import { Button } from './Button';
import { SpeakerIcon } from './Icons';

interface CheckStripProps {
  dict: Dict;
  grams?: number;
  bhavPaise?: number;
  payablePaise?: number;
  isTablet?: boolean;
  ttsSupported: boolean;
  onSunao: () => void;
}

export function CheckStrip({
  dict,
  grams,
  bhavPaise,
  payablePaise,
  isTablet = false,
  ttsSupported,
  onSunao,
}: CheckStripProps) {
  const valStyle = isTablet ? styles.valTablet : styles.valPhone;
  const ready = Boolean(grams && grams > 0 && bhavPaise && bhavPaise > 0 && payablePaise !== undefined);

  return (
    <View style={styles.strip} accessibilityLiveRegion="polite">
      <View style={styles.metricsRow}>
        <View style={styles.metric}>
          <Text style={styles.label}>{dict.aaj.tol}</Text>
          <Text style={valStyle} numberOfLines={1} adjustsFontSizeToFit>
            {grams ? formatWeightQuintals(grams) : '—'}
          </Text>
        </View>
        <View style={styles.metric}>
          <Text style={styles.label}>{dict.aaj.bhav}</Text>
          <Text style={valStyle} numberOfLines={1} adjustsFontSizeToFit>
            {bhavPaise
              ? formatINR(bhavPaise, { showSymbol: false, showDecimals: false })
              : '—'}
          </Text>
        </View>
        <View style={[styles.metric, styles.metricRight]}>
          <Text style={[styles.label, styles.labelRight]}>{dict.aaj.payable}</Text>
          <Text
            style={[valStyle, styles.payableVal]}
            numberOfLines={1}
            adjustsFontSizeToFit
          >
            {payablePaise !== undefined
              ? formatINR(payablePaise, { showDecimals: false })
              : '—'}
          </Text>
        </View>
      </View>

      {ttsSupported && (
        <Button
          title={dict.aaj.sunao}
          variant="secondary"
          size="sm"
          disabled={!ready}
          onPress={onSunao}
          style={styles.sunaoBtn}
          icon={<SpeakerIcon size={16} color={ready ? colors.ink : colors.ink3} />}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  strip: {
    padding: gap.g3,
    backgroundColor: colors.paper,
    borderWidth: 1,
    borderColor: colors.rule,
    borderRadius: radius.base,
    marginBottom: gap.g3,
    gap: gap.g3,
  },
  metricsRow: {
    flexDirection: 'row',
    gap: gap.g2,
  },
  metric: {
    flex: 1,
    minWidth: 0,
  },
  metricRight: {
    alignItems: 'flex-end',
  },
  label: {
    fontFamily: fonts.sansBold,
    fontSize: 11,
    lineHeight: 16,
    color: colors.ink3,
    textTransform: 'uppercase',
    letterSpacing: 0.5,
  },
  labelRight: {
    textAlign: 'right',
  },
  valPhone: {
    fontFamily: fonts.monoBold,
    fontSize: 21,
    lineHeight: 27,
    color: colors.ink,
    fontVariant: ['tabular-nums'],
  },
  valTablet: {
    fontFamily: fonts.monoBold,
    fontSize: 25,
    lineHeight: 32,
    color: colors.ink,
    fontVariant: ['tabular-nums'],
  },
  payableVal: {
    color: colors.stamp,
    textAlign: 'right',
  },
  sunaoBtn: {
    width: '100%',
  },
});
