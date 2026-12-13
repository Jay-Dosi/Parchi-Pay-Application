import React, { useEffect, useState } from 'react';
import { Linking, Pressable, StyleSheet, Text, View } from 'react-native';
import * as Clipboard from 'expo-clipboard';
import QRCode from 'react-native-qrcode-svg';
import {
  buildUpiLink,
  deriveSettlementPaymentState,
  formatINR,
  PAYMENT_SAFETY_DISCLOSURES,
  validateBankBeneficiary,
  type BankBeneficiaryDetails,
  type ChunkExtendedMeta,
  type DetailedPaymentStatus,
  type ExtendedPayoutChannel,
  type Farmer,
  type PayoutChannel,
  type PayoutChunk,
  type Settlement,
  type Settings,
} from '@parchi/core';
import { Banner } from '../../components/Banner';
import { Button } from '../../components/Button';
import { Field } from '../../components/Field';
import { CopyIcon } from '../../components/Icons';
import { Panel } from '../../components/Panel';
import { api } from '../../data/api';
import { getAndroidDict, getDict } from '../../i18n';
import { colors, gap, radius } from '../../theme/tokens';
import { textStyles } from '../../theme/typography';

interface PayoutPanelProps {
  settlement: Settlement;
  farmer?: Farmer;
  settings: Settings;
  chunkMeta?: Record<string, ChunkExtendedMeta>;
  todayUpiTotalPaise: number;
  onSettlementUpdated: (s: Settlement) => void;
  onFarmerUpdated: (f: Farmer) => void;
  onToast: (msg: string) => void;
}

export function PayoutPanel({
  settlement,
  farmer,
  settings,
  chunkMeta = {},
  todayUpiTotalPaise,
  onSettlementUpdated,
  onFarmerUpdated,
  onToast,
}: PayoutPanelProps) {
  const dict = getDict(settings.uiLang);
  const adict = getAndroidDict(settings.uiLang);
  const isHi = settings.uiLang === 'hi';

  const [utrInputs, setUtrInputs] = useState<Record<string, string>>({});
  const [bankNames, setBankNames] = useState<Record<string, string>>({});
  const [bankAccts, setBankAccts] = useState<Record<string, string>>({});
  const [bankIfscs, setBankIfscs] = useState<Record<string, string>>({});
  const [cashNotes, setCashNotes] = useState<Record<string, string>>({});
  const [vpaInput, setVpaInput] = useState(farmer?.upiVpa ?? '');
  const [savingVpa, setSavingVpa] = useState(false);
  const [busyChunkId, setBusyChunkId] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState('');
  const [upiMissingChunkId, setUpiMissingChunkId] = useState<string | null>(null);
  const [upiOpenedChunkId, setUpiOpenedChunkId] = useState<string | null>(null);

  useEffect(() => {
    setVpaInput(farmer?.upiVpa ?? '');
  }, [farmer?.id, farmer?.upiVpa]);

  if (settlement.status === 'void') {
    return null;
  }

  const chunks = settlement.payout.chunks;
  const enrichedChunks = chunks.map((c) => ({
    ...c,
    ...(chunkMeta[c.id]?.detailedStatus ? { detailedStatus: chunkMeta[c.id]!.detailedStatus } : {}),
  }));
  const aggregateState = deriveSettlementPaymentState(
    enrichedChunks,
    settlement.inputs.cashAtSettlementPaise,
    settlement.lines.payable,
  );
  const totalPayable = settlement.lines.payable;
  const paidSum = chunks.filter((c) => c.status === 'paid').reduce((a, c) => a + c.amountPaise, 0);
  const remaining = Math.max(
    0,
    totalPayable - settlement.inputs.cashAtSettlementPaise - paidSum,
  );
  const needsFarmerVpa = chunks.some((chunk) => {
    if (chunk.channel !== 'upi') return false;
    const recipient = settlement.payout.recipients?.find((r) => r.id === chunk.recipientId);
    return !(recipient?.channel === 'upi' && recipient.destination) && !farmer?.upiVpa;
  });

  const dailyExceeded =
    settings.dailyUpiCapPaise !== undefined && todayUpiTotalPaise > settings.dailyUpiCapPaise;

  async function handleSaveVpa() {
    if (!farmer || !vpaInput.trim()) return;
    setSavingVpa(true);
    setErrorMsg('');
    try {
      const updated = await api.updateFarmer(farmer.id, { upiVpa: vpaInput.trim() });
      onFarmerUpdated(updated);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Error saving VPA');
    } finally {
      setSavingVpa(false);
    }
  }

  async function handleChunkPatch(
    chunk: PayoutChunk,
    patch: {
      status?: 'pending' | 'paid';
      detailedStatus?: DetailedPaymentStatus;
      utr?: string;
      channel?: PayoutChannel;
      extendedChannel?: ExtendedPayoutChannel;
      operator?: string;
      failedReason?: string;
      bankBeneficiary?: BankBeneficiaryDetails;
      cashReceipt?: { amountPaise: number; paidAt: string; operator: string; acknowledgementNote: string };
    },
  ) {
    setBusyChunkId(chunk.id);
    setErrorMsg('');
    try {
      const updated = await api.updateChunk(settlement.id, chunk.id, {
        ...patch,
        operator: patch.operator ?? settings.proprietor,
      });
      onSettlementUpdated(updated);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Update failed');
    } finally {
      setBusyChunkId(null);
    }
  }

  async function handleOpenUpi(chunk: PayoutChunk, upiLink: string) {
    setUpiMissingChunkId(null);
    try {
      await Linking.openURL(upiLink);
      setUpiOpenedChunkId(chunk.id);
      await handleChunkPatch(chunk, { detailedStatus: 'INITIATED' });
    } catch {
      setUpiMissingChunkId(chunk.id);
    }
  }

  async function handleCopyVpa(vpa: string) {
    await Clipboard.setStringAsync(vpa);
    onToast(`${adict.vpaCopied}: ${vpa}`);
  }

  const channels: ExtendedPayoutChannel[] = ['upi', 'neft', 'rtgs', 'bank', 'cash', 'other'];

  return (
    <Panel
      titleHi={`${dict.slip.payoutTitle} · ${aggregateState}`}
      titleEn={`${settings.upiSplit === 'equal' ? dict.slip.equalSplit : dict.slip.greedySplit} · ${dict.slip.capLabel} ${formatINR(settings.upiCapPaise, { showDecimals: false })}`}
      right={
        <View style={styles.remainingBox}>
          <Text style={textStyles.labelEn}>{dict.slip.remainingPayable}</Text>
          <Text style={[textStyles.monoBold, styles.remainingAmount]}>{formatINR(remaining)}</Text>
        </View>
      }
      style={styles.panel}
    >
      {settlement.lines.carryForward > 0 && (
        <Banner variant="stamp" style={styles.mb2}>
          {`${dict.slip.carryForwardMsg} ${formatINR(settlement.lines.carryForward)}`}
        </Banner>
      )}

      {dailyExceeded && (
        <Banner variant="warn" style={styles.mb2}>
          {`${dict.slip.dailyCapWarning} (${formatINR(todayUpiTotalPaise, { showDecimals: false })} / ${formatINR(settings.dailyUpiCapPaise!, { showDecimals: false })})`}
        </Banner>
      )}

      {farmer && needsFarmerVpa && (
        <View style={styles.vpaForm}>
          <Field
            label={dict.slip.missingVpaNote}
            value={vpaInput}
            onChangeText={setVpaInput}
            placeholder="name@upi"
            autoCapitalize="none"
          />
          <Button
            title={savingVpa ? '…' : dict.slip.saveVpa}
            variant="secondary"
            disabled={savingVpa || !vpaInput.trim()}
            onPress={() => void handleSaveVpa()}
          />
        </View>
      )}

      {chunks.length === 0 && settlement.lines.carryForward === 0 && (
        <Text style={[textStyles.small, styles.muted]}>₹0.00 payable.</Text>
      )}

      {chunks.map((chunk) => {
        const meta = chunkMeta[chunk.id];
        const detailedStatus =
          meta?.detailedStatus ??
          (chunk.status === 'paid' ? (chunk.utr ? 'UTR_RECORDED' : 'MANUALLY_MARKED_PAID') : 'PENDING');
        const extChannel = meta?.extendedChannel ?? chunk.channel;
        const recipient = settlement.payout.recipients?.find((r) => r.id === chunk.recipientId);
        const destination =
          recipient?.channel === 'upi' ? recipient.destination || farmer?.upiVpa : farmer?.upiVpa;
        const recipientName = recipient?.name || farmer?.nameEn || farmer?.nameHi || 'Farmer';
        const upiLink =
          extChannel === 'upi' && destination
            ? buildUpiLink(destination, recipientName, chunk.amountPaise, settlement.slipNo)
            : chunk.upiLink;

        return (
          <View key={chunk.id} style={styles.chunkRow}>
            <View style={styles.chunkHeader}>
              <View style={styles.chunkLeft}>
                <Text style={textStyles.monoBold}>
                  #{chunk.seq} {formatINR(chunk.amountPaise)}
                </Text>
                <Text style={textStyles.labelEn}>
                  Channel: {extChannel.toUpperCase()}
                </Text>
                {recipient && (
                  <Text style={textStyles.labelEn}>
                    {recipient.name}
                    {recipient.destination ? ` · ${recipient.destination}` : ''}
                  </Text>
                )}
                {meta?.bankBeneficiary && (
                  <Text style={textStyles.labelEn}>
                    {meta.bankBeneficiary.accountName} · XXXX{meta.bankBeneficiary.accountLast4} ({meta.bankBeneficiary.ifsc})
                  </Text>
                )}
              </View>
              <View>
                <Text
                  style={
                    detailedStatus === 'RECONCILED' || detailedStatus === 'UTR_RECORDED' || detailedStatus === 'MANUALLY_MARKED_PAID'
                      ? textStyles.okText
                      : detailedStatus === 'FAILED'
                        ? textStyles.stampText
                        : textStyles.warnText
                  }
                >
                  {detailedStatus}
                  {chunk.utr ? ` · UTR ${chunk.utr}` : ''}
                </Text>
              </View>
            </View>

            {chunk.status === 'pending' && (
              <View style={styles.chunkBody}>
                {/* Extended channel switcher */}
                <View style={styles.channelRow}>
                  {channels.map((ch) => (
                    <Pressable
                      key={ch}
                      accessibilityRole="button"
                      disabled={busyChunkId === chunk.id}
                      onPress={() =>
                        void handleChunkPatch(chunk, {
                          extendedChannel: ch,
                          channel: ch === 'upi' ? 'upi' : ch === 'cash' ? 'cash' : 'bank',
                        })
                      }
                      style={[
                        styles.channelPill,
                        extChannel === ch && styles.channelPillActive,
                      ]}
                    >
                      <Text
                        style={[
                          textStyles.monoBold,
                          extChannel === ch && styles.channelTextActive,
                        ]}
                      >
                        {ch.toUpperCase()}
                      </Text>
                    </Pressable>
                  ))}
                </View>

                {(extChannel === 'bank' || extChannel === 'neft' || extChannel === 'rtgs') && (
                  <View style={styles.vpaForm}>
                    <Field
                      label={isHi ? 'लाभार्थी नाम' : 'Account Holder Name'}
                      value={bankNames[chunk.id] ?? farmer?.nameEn ?? ''}
                      onChangeText={(v) => setBankNames((p) => ({ ...p, [chunk.id]: v }))}
                    />
                    <Field
                      label={isHi ? 'खाता संख्या (केवल अंतिम 4 अंक दिखेंगे)' : 'Bank Account Number (masked on save)'}
                      keyboardType="number-pad"
                      value={bankAccts[chunk.id] ?? ''}
                      onChangeText={(v) => setBankAccts((p) => ({ ...p, [chunk.id]: v }))}
                    />
                    <Field
                      label="IFSC"
                      autoCapitalize="characters"
                      value={bankIfscs[chunk.id] ?? ''}
                      onChangeText={(v) => setBankIfscs((p) => ({ ...p, [chunk.id]: v }))}
                      placeholder="SBIN0001234"
                    />
                  </View>
                )}

                {extChannel === 'cash' && (
                  <Field
                    label={isHi ? 'नकद पावती नोट' : 'Cash Receipt Acknowledgement Note'}
                    value={cashNotes[chunk.id] ?? ''}
                    onChangeText={(v) => setCashNotes((p) => ({ ...p, [chunk.id]: v }))}
                    placeholder={isHi ? 'किसान के सामने काउंटर पर दिया' : 'Handed over at mandi counter'}
                  />
                )}

                <View style={styles.utrRow}>
                  <Field
                    containerStyle={styles.utrField}
                    placeholder={dict.slip.utrPlaceholder}
                    value={utrInputs[chunk.id] ?? chunk.utr ?? ''}
                    onChangeText={(val) =>
                      setUtrInputs((prev) => ({ ...prev, [chunk.id]: val }))
                    }
                  />
                  <Button
                    title={busyChunkId === chunk.id ? '…' : dict.slip.markPaid}
                    variant="primary"
                    size="sm"
                    disabled={busyChunkId === chunk.id}
                    onPress={() => {
                      let bankDetails: BankBeneficiaryDetails | undefined;
                      if (
                        (extChannel === 'bank' || extChannel === 'neft' || extChannel === 'rtgs') &&
                        (bankAccts[chunk.id] || bankIfscs[chunk.id])
                      ) {
                        const res = validateBankBeneficiary({
                          accountName: bankNames[chunk.id] ?? farmer?.nameEn ?? 'Farmer',
                          accountNumber: bankAccts[chunk.id] ?? '',
                          ifsc: bankIfscs[chunk.id] ?? '',
                        });
                        if (!res.ok) {
                          setErrorMsg('error' in res ? (res.error as string) : 'Validation error');
                          return;
                        }
                        bankDetails = res.details;
                      }
                      const rawUtr = (utrInputs[chunk.id] ?? chunk.utr ?? '').trim();
                      void handleChunkPatch(chunk, {
                        status: 'paid',
                        detailedStatus: rawUtr ? 'UTR_RECORDED' : 'MANUALLY_MARKED_PAID',
                        utr: rawUtr || undefined,
                        ...(bankDetails ? { bankBeneficiary: bankDetails } : {}),
                        ...(extChannel === 'cash'
                          ? {
                              cashReceipt: {
                                amountPaise: chunk.amountPaise,
                                paidAt: new Date().toISOString(),
                                operator: settings.proprietor,
                                acknowledgementNote: cashNotes[chunk.id] ?? 'Counter cash handover',
                              },
                            }
                          : {}),
                      });
                    }}
                  />
                  <Button
                    title={isHi ? 'विफल' : 'Failed'}
                    variant="ghost"
                    size="sm"
                    disabled={busyChunkId === chunk.id}
                    onPress={() =>
                      void handleChunkPatch(chunk, {
                        detailedStatus: 'FAILED',
                        failedReason: 'Marked failed by operator',
                      })
                    }
                  />
                </View>

                {extChannel === 'upi' && (destination || upiLink) && (
                  <View style={styles.upiActionsRow}>
                    <View style={styles.upiButtons}>
                      {upiLink && (
                        <Button
                          title={dict.slip.openUpi}
                          variant="secondary"
                          size="sm"
                          onPress={() => void handleOpenUpi(chunk, upiLink)}
                        />
                      )}
                      {destination && (
                        <Button
                          title={adict.copyVpa}
                          variant="ghost"
                          size="sm"
                          icon={<CopyIcon size={14} color={colors.ink2} />}
                          onPress={() => void handleCopyVpa(destination)}
                        />
                      )}
                    </View>
                    {upiLink && (
                      <View style={styles.qrBox}>
                        <QRCode
                          value={upiLink}
                          size={100}
                          color={colors.ink}
                          backgroundColor={colors.sheet}
                        />
                      </View>
                    )}
                  </View>
                )}

                {upiOpenedChunkId === chunk.id && (
                  <Banner variant="warn" style={styles.mt2}>
                    {isHi ? PAYMENT_SAFETY_DISCLOSURES.upiOpenNotPaidHi : PAYMENT_SAFETY_DISCLOSURES.upiOpenNotPaidEn}
                  </Banner>
                )}

                {upiMissingChunkId === chunk.id && (
                  <Banner variant="stamp" style={styles.mt2}>
                    {adict.upiAppNotFound}
                  </Banner>
                )}
              </View>
            )}

            {chunk.status === 'paid' && detailedStatus !== 'RECONCILED' && (
              <View style={styles.mt2}>
                <Button
                  title={isHi ? 'बैंक से मिलान पूरा (Reconcile)' : 'Mark Bank Reconciled'}
                  variant="secondary"
                  size="sm"
                  disabled={busyChunkId === chunk.id}
                  onPress={() => void handleChunkPatch(chunk, { detailedStatus: 'RECONCILED' })}
                />
              </View>
            )}
          </View>
        );
      })}

      {errorMsg ? <Text style={[textStyles.stampText, styles.mt2]}>{errorMsg}</Text> : null}

      <Text style={[textStyles.labelEn, styles.mt3]}>
        {isHi ? PAYMENT_SAFETY_DISCLOSURES.manualUtrNotProofHi : PAYMENT_SAFETY_DISCLOSURES.manualUtrNotProofEn}{' '}
        {isHi ? PAYMENT_SAFETY_DISCLOSURES.noSplitBypassHi : PAYMENT_SAFETY_DISCLOSURES.noSplitBypassEn}
      </Text>
    </Panel>
  );
}

const styles = StyleSheet.create({
  panel: {
    borderColor: colors.ruleStrong,
  },
  remainingBox: {
    alignItems: 'flex-end',
  },
  remainingAmount: {
    color: colors.stamp,
  },
  mb2: {
    marginBottom: gap.g2,
  },
  mt2: {
    marginTop: gap.g2,
  },
  mt3: {
    marginTop: gap.g3,
  },
  muted: {
    color: colors.ink3,
  },
  vpaForm: {
    padding: gap.g3,
    backgroundColor: colors.paper,
    borderWidth: 1,
    borderColor: colors.rule,
    borderRadius: radius.base,
    gap: gap.g2,
    marginBottom: gap.g3,
  },
  chunkRow: {
    borderBottomWidth: 1,
    borderBottomColor: colors.rule,
    paddingVertical: gap.g3,
    gap: gap.g2,
  },
  chunkHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: gap.g2,
  },
  chunkLeft: {
    flexShrink: 1,
  },
  chunkBody: {
    gap: gap.g2,
  },
  channelRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: gap.g2,
  },
  channelPill: {
    minHeight: 44,
    paddingHorizontal: gap.g3,
    borderWidth: 1,
    borderColor: colors.ruleStrong,
    borderRadius: radius.input,
    backgroundColor: colors.sheet,
    alignItems: 'center',
    justifyContent: 'center',
  },
  channelPillActive: {
    backgroundColor: colors.stamp,
    borderColor: colors.stamp,
  },
  channelTextActive: {
    color: colors.sheet,
  },
  utrRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: gap.g2,
  },
  utrField: {
    flex: 1,
  },
  upiActionsRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: gap.g3,
    marginTop: gap.g1,
  },
  upiButtons: {
    flex: 1,
    gap: gap.g2,
    alignItems: 'flex-start',
  },
  qrBox: {
    borderWidth: 1,
    borderColor: colors.ruleStrong,
    padding: gap.g1,
    backgroundColor: colors.sheet,
  },
});
