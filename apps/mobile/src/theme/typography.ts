import { StyleSheet } from 'react-native';
import { colors, fonts } from './tokens';

export const textStyles = StyleSheet.create({
  body: {
    fontFamily: fonts.sans,
    fontSize: 16,
    lineHeight: 26, // 1.625x for Devanagari matra clearance
    color: colors.ink,
  },
  bodyBold: {
    fontFamily: fonts.sansBold,
    fontSize: 16,
    lineHeight: 26,
    color: colors.ink,
  },
  labelHi: {
    fontFamily: fonts.sansBold,
    fontSize: 16,
    lineHeight: 26,
    color: colors.ink,
  },
  labelEn: {
    fontFamily: fonts.sans,
    fontSize: 12,
    lineHeight: 19,
    color: colors.ink3,
  },
  small: {
    fontFamily: fonts.sans,
    fontSize: 13,
    lineHeight: 21,
    color: colors.ink2,
  },
  mono: {
    fontFamily: fonts.mono,
    fontSize: 14,
    lineHeight: 21,
    color: colors.ink,
    fontVariant: ['tabular-nums'],
  },
  monoBold: {
    fontFamily: fonts.monoBold,
    fontSize: 14,
    lineHeight: 21,
    color: colors.ink,
    fontVariant: ['tabular-nums'],
  },
  num: {
    fontFamily: fonts.mono,
    fontSize: 14,
    lineHeight: 21,
    color: colors.ink,
    fontVariant: ['tabular-nums'],
    textAlign: 'right',
  },
  numBold: {
    fontFamily: fonts.monoBold,
    fontSize: 14,
    lineHeight: 21,
    color: colors.ink,
    fontVariant: ['tabular-nums'],
    textAlign: 'right',
  },
  serifHeading: {
    fontFamily: fonts.serifBold,
    fontSize: 22,
    lineHeight: 34,
    color: colors.ink,
  },
  stampText: {
    fontFamily: fonts.sansBold,
    color: colors.stamp,
  },
  okText: {
    fontFamily: fonts.sansBold,
    color: colors.ok,
  },
  warnText: {
    fontFamily: fonts.sansBold,
    color: colors.warn,
  },
});
