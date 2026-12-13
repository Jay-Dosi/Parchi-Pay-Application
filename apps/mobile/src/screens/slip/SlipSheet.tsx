import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import QRCode from 'react-native-qrcode-svg';
import {
  formatINR,
  formatWeightHi,
  formatWeightQuintals,
  PAKKI_PARCHI_TRUST_BOUNDARIES,
  type CommodityDef,
  type Farmer,
  type Settlement,
  type Settings,
} from '@parchi/core';
import type { PakkiRecordRow } from '../../data/api';
import { DashedRule } from '../../components/Icons';
import { RuledHeader, RuledRow } from '../../components/RuledTable';
import { getDict } from '../../i18n';
import { colors, fonts, gap } from '../../theme/tokens';
import { textStyles } from '../../theme/typography';

interface SlipSheetProps {
  settlement: Settlement;
  farmer?: Farmer;
  commodities: CommodityDef[];
  settings: Settings;
  pakkiRecord?: PakkiRecordRow | null;
  isReprint?: boolean;
  previousCarryForwardPaise?: number;
}

export const SlipSheet = React.forwardRef<React.ComponentRef<typeof View>, SlipSheetProps>(function SlipSheet(
  {
    settlement,
    farmer,
    commodities,
    settings,
    pakkiRecord = null,
    isReprint = false,
    previousCarryForwardPaise = 0,
  },
  ref,
) {
  const dict = getDict(settings.uiLang);
  const comm = commodities.find((c) => c.key === settlement.commodity);
  const commodityLabel = comm ? `${comm.labelHi} / ${comm.labelEn}` : settlement.commodity;
  const farmerLabel = farmer
    ? `${farmer.nameHi || farmer.nameEn}${farmer.village ? `, ${farmer.village}` : ''}`
    : settlement.farmerId;

  const [y, m, d] = settlement.mandiDate.split('-');
  const displayDate = y && m && d ? `${d}-${m}-${y}` : settlement.mandiDate;

  const farmerShort = farmer ? (farmer.nameHi || farmer.nameEn).slice(0, 30) : '';
  const traderShort = (settings.firmNameHi || settings.firmNameEn).slice(0, 30);
  const basicQrParams = new URLSearchParams({ slip: settlement.slipNo, code: settlement.verifyCode });
  if (farmerShort) basicQrParams.set('fn', farmerShort);
  basicQrParams.set('c', settlement.commodity);
  basicQrParams.set('p', String(settlement.lines.payable));
  if (traderShort) basicQrParams.set('t', traderShort);
  const verifyUri = pakkiRecord?.qrUrl ?? `parchipay://verify?${basicQrParams.toString()}`;

  return (
    <View ref={ref} collapsable={false} style={styles.container}>
      <DashedRule width="100%" color={colors.ink} />
      <View style={styles.sheet}>
        {settlement.status === 'void' && (
          <View style={styles.voidOverlay} pointerEvents="none">
            <View style={styles.voidBox}>
              <Text style={styles.voidText}>{dict.slip.voidStamp}</Text>
            </View>
          </View>
        )}

        {isReprint && (
          <View style={styles.duplicateBanner}>
            <Text style={styles.duplicateText}>{dict.slip.duplicate}</Text>
          </View>
        )}

        {settlement.supersedes && (
          <Text style={[textStyles.labelEn, styles.mb1]}>
            Supersedes: {settlement.supersedes}
          </Text>
        )}

        {/* Firm header */}
        <View style={styles.headerGrid}>
          <View style={styles.headerLeft}>
            <Text style={textStyles.serifHeading}>{settings.firmNameHi}</Text>
            <Text style={textStyles.labelEn}>{settings.firmNameEn}</Text>
          </View>
          <View style={styles.headerRight}>
            <Text style={[textStyles.body, styles.rightText]}>प्रो. {settings.proprietor}</Text>
            <Text style={[textStyles.labelEn, styles.rightText]}>
              लाइसेंस नं. {settings.licenceNo}
            </Text>
          </View>
        </View>

        <Text style={[textStyles.labelEn, styles.mb2]}>
          {settings.mandiNameHi} / {settings.mandiNameEn}
        </Text>

        {/* Slip number + Date */}
        <View style={styles.headerGrid}>
          <Text style={textStyles.body}>
            <Text style={textStyles.labelEn}>पर्ची नं. / Slip No. </Text>
            <Text style={textStyles.monoBold}>{settlement.slipNo}</Text>
          </Text>
          <Text style={textStyles.body}>
            <Text style={textStyles.labelEn}>दिनांक / Date </Text>
            <Text style={textStyles.monoBold}>{displayDate}</Text>
          </Text>
        </View>

        {/* Farmer + Produce */}
        <View style={styles.mb2}>
          <Text style={textStyles.body}>
            <Text style={textStyles.labelEn}>किसान / Farmer: </Text>
            <Text style={textStyles.bodyBold}>{farmerLabel}</Text>
          </Text>
          <Text style={textStyles.body}>
            <Text style={textStyles.labelEn}>माल / Produce: </Text>
            <Text style={textStyles.bodyBold}>{commodityLabel}</Text>
            {' · '}
            <Text style={textStyles.labelEn}>तौल / Weight: </Text>
            <Text style={textStyles.monoBold}>{formatWeightHi(settlement.inputs.grams)}</Text>
          </Text>
        </View>

        {/* Particulars table */}
        <RuledHeader
          columns={[
            { label: 'विवरण / Particulars', flex: 1.3 },
            { label: 'दर / Rate', flex: 1 },
            { label: 'राशि / Amount (₹)', flex: 0.9, align: 'right' },
          ]}
        />

        <RuledRow>
          <View style={styles.col1}>
            <Text style={textStyles.body}>भाव / Gross</Text>
          </View>
          <View style={styles.col2}>
            <Text style={textStyles.mono}>
              {formatINR(settlement.inputs.bhavPaisePerQuintal, { showSymbol: false })} ×{' '}
              {formatWeightQuintals(settlement.inputs.grams)}
            </Text>
          </View>
          <View style={styles.col3}>
            <Text style={textStyles.num}>
              {formatINR(settlement.lines.gross, { showSymbol: false })}
            </Text>
          </View>
        </RuledRow>

        {settlement.lines.deductions.map((d) => (
          <RuledRow key={d.key}>
            <View style={styles.col1}>
              <Text style={textStyles.body}>
                {d.labelHi} / {d.labelEn}
              </Text>
            </View>
            <View style={styles.col2}>
              <Text style={textStyles.mono}>{d.basisText}</Text>
            </View>
            <View style={styles.col3}>
              <Text style={textStyles.num}>
                -{formatINR(d.amount, { showSymbol: false })}
              </Text>
            </View>
          </RuledRow>
        ))}

        <RuledRow variant="subtotal">
          <View style={styles.colSpan2}>
            <Text style={textStyles.bodyBold}>कुल कटौती / Total deductions</Text>
          </View>
          <View style={styles.col3}>
            <Text style={textStyles.numBold}>
              -{formatINR(settlement.lines.totalDeductions, { showSymbol: false })}
            </Text>
          </View>
        </RuledRow>

        <RuledRow>
          <View style={styles.colSpan2}>
            <Text style={textStyles.body}>शुद्ध देय / Net</Text>
          </View>
          <View style={styles.col3}>
            <Text style={textStyles.num}>
              {formatINR(settlement.lines.net, { showSymbol: false })}
            </Text>
          </View>
        </RuledRow>

        <RuledRow>
          <View style={styles.colSpan2}>
            <Text style={textStyles.body}>नकद दिया / Cash paid</Text>
          </View>
          <View style={styles.col3}>
            <Text style={textStyles.num}>
              -{formatINR(settlement.lines.cashPaid, { showSymbol: false })}
            </Text>
          </View>
        </RuledRow>

        <RuledRow>
          <View style={styles.colSpan2}>
            <Text style={textStyles.body}>बाकी / Balance</Text>
          </View>
          <View style={styles.col3}>
            <Text style={textStyles.num}>
              {formatINR(settlement.lines.balance, { showSymbol: false })}
            </Text>
          </View>
        </RuledRow>

        {settlement.lines.roundOff !== 0 && (
          <RuledRow>
            <View style={styles.colSpan2}>
              <Text style={textStyles.body}>राउंड ऑफ़ / Round-off</Text>
            </View>
            <View style={styles.col3}>
              <Text style={textStyles.num}>
                {settlement.lines.roundOff > 0 ? '+' : ''}
                {formatINR(settlement.lines.roundOff, { showSymbol: false })}
              </Text>
            </View>
          </RuledRow>
        )}

        <RuledRow variant="total">
          <View style={styles.colSpan2}>
            <Text style={textStyles.bodyBold}>देय / Payable</Text>
          </View>
          <View style={styles.col3}>
            <Text style={textStyles.numBold}>{formatINR(settlement.lines.payable)}</Text>
          </View>
        </RuledRow>

        {previousCarryForwardPaise > 0 && (
          <RuledRow>
            <View style={styles.colSpan2}>
              <Text style={textStyles.body}>{dict.slip.prevBalance}</Text>
            </View>
            <View style={styles.col3}>
              <Text style={textStyles.num}>{formatINR(previousCarryForwardPaise)}</Text>
            </View>
          </RuledRow>
        )}

        {settlement.lines.buyerCharges.length > 0 && (
          <Text style={[textStyles.labelEn, styles.mt2]}>
            {dict.slip.mpBuyerInfo}:{' '}
            {settlement.lines.buyerCharges
              .map((b) => `${b.labelHi} ${formatINR(b.amount)}`)
              .join(', ')}
          </Text>
        )}

        {settlement.payout.recipients && settlement.payout.recipients.length > 0 && (
          <View style={styles.mt2}>
            <Text style={textStyles.labelEn}>{dict.aaj.recipientTitle}</Text>
            <RuledHeader
              columns={[
                { label: dict.aaj.recipientName, flex: 1 },
                { label: dict.aaj.recipientDestination, flex: 1.2 },
                { label: dict.aaj.recipientAmount, flex: 0.9, align: 'right' },
              ]}
            />
            {settlement.payout.recipients.map((r) => (
              <RuledRow key={r.id}>
                <View style={styles.col2}>
                  <Text style={textStyles.body}>{r.name}</Text>
                </View>
                <View style={styles.col1}>
                  <Text style={textStyles.labelEn}>
                    {r.channel.toUpperCase()}
                    {r.destination ? ` · ${r.destination}` : ''}
                  </Text>
                </View>
                <View style={styles.col3}>
                  <Text style={textStyles.num}>{formatINR(r.amountPaise)}</Text>
                </View>
              </RuledRow>
            ))}
          </View>
        )}

        {settlement.payout.chunks.length > 0 && (
          <Text style={[textStyles.mono, styles.chunksLine]}>
            {settlement.payout.chunks
              .map(
                (c) =>
                  `${c.channel.toUpperCase()} (${c.seq}) ${formatINR(c.amountPaise, { showDecimals: false })} [${c.status}${c.utr ? ` UTR:${c.utr}` : ''}]`,
              )
              .join('  ·  ')}
          </Text>
        )}

        {/* Signatures + Verify QR */}
        <View style={styles.sigRow}>
          <Text style={textStyles.labelEn}>किसान के हस्ताक्षर</Text>
          <Text style={textStyles.labelEn}>आढ़तिया के हस्ताक्षर</Text>
          <View style={styles.qrWrap}>
            <QRCode
              value={verifyUri}
              size={64}
              color={colors.ink}
              backgroundColor={colors.sheet}
            />
            <Text style={[textStyles.mono, styles.codeText]}>{settlement.verifyCode}</Text>
          </View>
        </View>

        <Text style={[textStyles.labelEn, styles.mt2]}>
          {pakkiRecord
            ? `Pakki Parchi Signed · Verify ${settlement.verifyCode}. `
            : `Computer generated. Verify code ${settlement.verifyCode} in Parchi-Pay. `}
          {settings.uiLang === 'hi'
            ? PAKKI_PARCHI_TRUST_BOUNDARIES.provesHi
            : PAKKI_PARCHI_TRUST_BOUNDARIES.provesEn}
          {settlement.profile === 'demo' ? ` · ${dict.slip.illustrativeNote}` : ''}
        </Text>
      </View>
    </View>
  );
});

const styles = StyleSheet.create({
  container: {
    backgroundColor: colors.sheet,
  },
  sheet: {
    backgroundColor: colors.sheet,
    borderLeftWidth: 1,
    borderRightWidth: 1,
    borderBottomWidth: 1,
    borderColor: colors.ink,
    padding: gap.g4,
    position: 'relative',
  },
  voidOverlay: {
    position: 'absolute',
    top: '42%',
    left: 0,
    right: 0,
    alignItems: 'center',
    zIndex: 10,
  },
  voidBox: {
    borderWidth: 3,
    borderColor: colors.stamp,
    backgroundColor: colors.sheet,
    paddingVertical: gap.g2,
    paddingHorizontal: gap.g6,
    transform: [{ rotate: '-18deg' }],
  },
  voidText: {
    fontFamily: fonts.sansBold,
    fontSize: 24,
    lineHeight: 32,
    letterSpacing: 2,
    color: colors.stamp,
  },
  duplicateBanner: {
    borderWidth: 1,
    borderColor: colors.ink,
    paddingHorizontal: gap.g2,
    paddingVertical: 2,
    alignSelf: 'flex-start',
    marginBottom: gap.g2,
  },
  duplicateText: {
    fontFamily: fonts.sansBold,
    fontSize: 13,
    lineHeight: 20,
    color: colors.ink,
  },
  headerGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    alignItems: 'flex-end',
    gap: gap.g2,
    borderBottomWidth: 1,
    borderBottomColor: colors.ink,
    paddingBottom: gap.g2,
    marginBottom: gap.g2,
  },
  headerLeft: {
    flexShrink: 1,
  },
  headerRight: {
    alignItems: 'flex-end',
  },
  rightText: {
    textAlign: 'right',
  },
  mb1: {
    marginBottom: gap.g1,
  },
  mb2: {
    marginBottom: gap.g2,
  },
  mt2: {
    marginTop: gap.g2,
  },
  col1: {
    flex: 1.3,
    minWidth: 0,
  },
  col2: {
    flex: 1,
    minWidth: 0,
  },
  col3: {
    flex: 0.9,
    minWidth: 0,
    alignItems: 'flex-end',
  },
  colSpan2: {
    flex: 2.3,
    minWidth: 0,
  },
  chunksLine: {
    marginTop: gap.g2,
    fontSize: 12,
    lineHeight: 19,
  },
  sigRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-end',
    marginTop: gap.g6,
    paddingTop: gap.g3,
    borderTopWidth: 1,
    borderTopColor: colors.ruleStrong,
    gap: gap.g2,
  },
  qrWrap: {
    alignItems: 'flex-end',
    gap: 2,
  },
  codeText: {
    fontSize: 12,
  },
});
