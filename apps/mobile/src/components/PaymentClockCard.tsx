import React from 'react';
import { Pressable, Share, StyleSheet, Text, View } from 'react-native';
import { formatINR } from '@parchi/core';
import type { PaymentClockSnapshot } from '../data/api';
import { Button } from './Button';
import { Panel } from './Panel';
import { RuledRow } from './RuledTable';
import { colors, gap, radius } from '../theme/tokens';
import { textStyles } from '../theme/typography';

interface PaymentClockCardProps {
  snapshot: PaymentClockSnapshot;
  uiLang: 'hi' | 'en';
  onOpenSettlement: (settlementId: string) => void;
  onRemindFarmer?: (slipNo: string, farmerName: string, amountPaise: number) => void;
}

export function PaymentClockCard({
  snapshot,
  uiLang,
  onOpenSettlement,
  onRemindFarmer,
}: PaymentClockCardProps) {
  const isHi = uiLang === 'hi';

  async function handleShareEod() {
    const message = isHi ? snapshot.eodUnpaidReportTextHi : snapshot.eodUnpaidReportTextEn;
    await Share.share({ message }).catch(() => {});
  }

  return (
    <Panel
      titleHi={isHi ? 'भुगतान घड़ी (Payment Clock)' : 'Payment Clock'}
      titleEn={
        isHi
          ? `नियमित समय-सीमा: ${snapshot.deadlineHours} घंटे (फ़र्म सेटिंग)`
          : `Configured payout window: ${snapshot.deadlineHours}h`
      }
      right={
        <Button
          title={isHi ? 'बकाया रिपोर्ट' : 'EOD Unpaid'}
          variant="secondary"
          size="sm"
          onPress={() => void handleShareEod()}
        />
      }
    >
      <View style={styles.kpiGrid}>
        <View style={styles.kpiBox}>
          <Text style={textStyles.labelEn}>{isHi ? 'लंबित पर्ची' : 'Pending Slips'}</Text>
          <Text style={textStyles.numBold}>{snapshot.totalPendingSettlements}</Text>
        </View>
        <View style={styles.kpiBox}>
          <Text style={textStyles.labelEn}>{isHi ? 'कुल बाकी' : 'Outstanding'}</Text>
          <Text style={[textStyles.numBold, styles.stampColor]}>
            {formatINR(snapshot.totalOutstandingPaise, { showDecimals: false })}
          </Text>
        </View>
        <View style={styles.kpiBox}>
          <Text style={textStyles.labelEn}>{isHi ? 'आज भुगतान' : 'Paid Today'}</Text>
          <Text style={[textStyles.numBold, styles.okColor]}>
            {formatINR(snapshot.amountPaidTodayPaise, { showDecimals: false })}
          </Text>
        </View>
        <View style={styles.kpiBox}>
          <Text style={textStyles.labelEn}>{isHi ? 'आंशिक / देय / देर' : 'Part / Due / Over'}</Text>
          <Text style={textStyles.monoBold}>
            {snapshot.partiallyPaidCount} / {snapshot.dueTodayCount} / {snapshot.overdueCount}
          </Text>
        </View>
      </View>

      {snapshot.items.length === 0 ? (
        <Text style={[textStyles.small, styles.muted]}>
          {isHi ? 'कोई बकाया भुगतान लंबित नहीं है।' : 'No pending farmer settlements.'}
        </Text>
      ) : (
        snapshot.items.slice(0, 6).map((item) => (
          <Pressable
            key={item.settlementId}
            accessibilityRole="button"
            onPress={() => onOpenSettlement(item.settlementId)}
          >
            <RuledRow>
              <View style={styles.colLeft}>
                <Text style={textStyles.monoBold}>{item.slipNo}</Text>
                <Text style={textStyles.small} numberOfLines={1}>
                  {isHi ? item.farmerNameHi : item.farmerNameEn}
                  {item.farmerVillage ? `, ${item.farmerVillage}` : ''}
                </Text>
                <Text style={textStyles.labelEn}>
                  {item.channels.join('/').toUpperCase()} · {item.operators[0] ?? 'Operator'} ·{' '}
                  {item.farmerAckStatus}
                </Text>
              </View>
              <View style={styles.colRight}>
                <Text style={textStyles.numBold}>
                  {formatINR(item.remainingPaise, { showDecimals: false })}
                </Text>
                <Text style={item.isOverdue ? textStyles.stampText : textStyles.warnText}>
                  {item.paymentState}
                  {item.isOverdue ? ` (${item.hoursElapsed}h)` : ''}
                </Text>
                {item.utrs.length > 0 && (
                  <Text style={textStyles.labelEn}>UTR {item.utrs[0]}</Text>
                )}
                {onRemindFarmer && (
                  <Button
                    title={isHi ? 'याद दिलाएं' : 'Remind'}
                    variant="ghost"
                    size="sm"
                    onPress={() =>
                      onRemindFarmer(
                        item.slipNo,
                        isHi ? item.farmerNameHi : item.farmerNameEn,
                        item.remainingPaise,
                      )
                    }
                  />
                )}
              </View>
            </RuledRow>
          </Pressable>
        ))
      )}
    </Panel>
  );
}

const styles = StyleSheet.create({
  kpiGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: gap.g2,
    marginBottom: gap.g2,
  },
  kpiBox: {
    flexGrow: 1,
    minWidth: 130,
    backgroundColor: colors.paper,
    borderWidth: 1,
    borderColor: colors.rule,
    borderRadius: radius.base,
    padding: gap.g2,
  },
  colLeft: {
    flex: 1.4,
    gap: 2,
  },
  colRight: {
    flex: 1,
    alignItems: 'flex-end',
    gap: 2,
  },
  stampColor: {
    color: colors.stamp,
  },
  okColor: {
    color: colors.ok,
  },
  muted: {
    color: colors.ink3,
  },
});
