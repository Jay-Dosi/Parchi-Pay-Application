import React, { useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import {
  formatINR,
  formatWeightQuintals,
  gramsToQuintalKilo,
  type CommodityDef,
  type DeductionBasis,
  type Farmer,
  type ParsedDeal,
  type ProfileId,
  type Settlement,
  type ValueSource,
} from '@parchi/core';
import { PickerModal } from '../../components/PickerModal';
import { RuledHeader, RuledRow } from '../../components/RuledTable';
import { SourceTag } from '../../components/SourceTag';
import type { Dict } from '../../i18n';
import { colors, fonts, gap, radius } from '../../theme/tokens';
import { textStyles } from '../../theme/typography';

interface ReviewTableProps {
  dict: Dict;
  uiLang: 'hi' | 'en';
  profile: ProfileId;
  parsed: ParsedDeal | null;
  settlement: Settlement | null;
  farmers: Farmer[];
  commodities: CommodityDef[];
  selectedFarmer?: Farmer;
  commodityKey?: string;
  grams?: number;
  bhavPaise?: number;
  bags?: number;
  cashPaise: number;
  sources: {
    farmer?: ValueSource;
    commodity?: ValueSource;
    weight?: ValueSource;
    bhav?: ValueSource;
    cash?: ValueSource;
  };
  onEditFarmer: (farmerId: string) => void;
  onEditCommodity: (commodity: string) => void;
  onEditWeight: (grams: number) => void;
  onEditBhav: (bhavPaise: number) => void;
  onEditBags: (bags: number) => void;
  onEditCash: (cashPaise: number) => void;
  onEditDeductionRate: (key: string, rate: number) => void;
  onToggleDeductionRemoved: (key: string, removed: boolean) => void;
}

export const ReviewTable = React.memo(function ReviewTable({
  dict,
  uiLang,
  profile,
  parsed,
  settlement,
  farmers,
  commodities,
  selectedFarmer,
  commodityKey,
  grams,
  bhavPaise,
  bags,
  cashPaise,
  sources,
  onEditFarmer,
  onEditCommodity,
  onEditWeight,
  onEditBhav,
  onEditBags,
  onEditCash,
  onEditDeductionRate,
  onToggleDeductionRemoved,
}: ReviewTableProps) {
  const [editingField, setEditingField] = useState<string | null>(null);
  const [editVal, setEditVal] = useState('');
  const [farmerPickerOpen, setFarmerPickerOpen] = useState(false);
  const [commodityPickerOpen, setCommodityPickerOpen] = useState(false);

  const missingFarmer = !selectedFarmer;
  const missingComm = !commodityKey;
  const missingWeight = !grams || grams <= 0;
  const missingBhav = !bhavPaise || bhavPaise <= 0;

  const bagFlag = Boolean(settlement?.flags?.some((f) => f.startsWith('bag_count_needed:')));
  const weightAmbiguity = parsed?.ambiguities.find((a) => a.field === 'weight');

  const startEdit = (field: string, initial: string) => {
    setEditingField(field);
    setEditVal(initial);
  };

  const commitWeight = () => {
    const num = Number(editVal.replace(/,/g, ''));
    if (Number.isFinite(num) && num > 0) {
      onEditWeight(Math.round(num * 100_000));
    }
    setEditingField(null);
  };

  const commitBhav = () => {
    const num = Number(editVal.replace(/,/g, ''));
    if (Number.isFinite(num) && num > 0) {
      onEditBhav(Math.round(num * 100));
    }
    setEditingField(null);
  };

  const commitCash = () => {
    const num = Number(editVal.replace(/,/g, ''));
    if (Number.isFinite(num) && num >= 0) {
      onEditCash(Math.round(num * 100));
    }
    setEditingField(null);
  };

  const commitBags = () => {
    const num = Math.round(Number(editVal.replace(/,/g, '')));
    if (Number.isFinite(num) && num >= 0) {
      onEditBags(num);
    }
    setEditingField(null);
  };

  const isWeightGramBasis = (basis: DeductionBasis) =>
    basis === 'per_bag_weight' || basis === 'flat_weight';

  const commitDeduction = (key: string, basis: DeductionBasis) => {
    const num = Number(editVal.replace(/,/g, ''));
    if (Number.isFinite(num) && num >= 0) {
      onEditDeductionRate(key, Math.round(isWeightGramBasis(basis) ? num : num * 100));
    }
    setEditingField(null);
  };

  const qk = grams ? gramsToQuintalKilo(grams) : null;
  const commObj = commodities.find((c) => c.key === commodityKey);

  const farmerOptions = useMemo(
    () =>
      farmers.map((f) => ({
        value: f.id,
        label: uiLang === 'hi' ? f.nameHi || f.nameEn : f.nameEn || f.nameHi,
        sublabel: `${f.village || '—'}${f.upiVpa ? ` · ${f.upiVpa}` : ''}`,
      })),
    [farmers, uiLang],
  );

  const commodityOptions = useMemo(
    () =>
      commodities.map((c) => ({
        value: c.key,
        label: uiLang === 'hi' ? `${c.labelHi} / ${c.labelEn}` : c.labelEn,
        sublabel: c.sampleBhavPaise ? `~${formatINR(c.sampleBhavPaise, { showDecimals: false })}/q` : undefined,
      })),
    [commodities, uiLang],
  );

  return (
    <View accessibilityLiveRegion="polite">
      <RuledHeader
        columns={[
          { label: dict.aaj.colItem, flex: 1.1 },
          { label: dict.aaj.colDetails, flex: 1.2 },
          { label: dict.aaj.colAmount, flex: 1, align: 'right' },
        ]}
      />

      {/* Farmer */}
      <RuledRow missing={missingFarmer}>
        <View style={styles.colItem}>
          <Text style={textStyles.body}>{dict.aaj.farmer}</Text>
        </View>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={dict.aaj.farmer}
          onPress={() => setFarmerPickerOpen(true)}
          style={styles.colSpan2Right}
        >
          {selectedFarmer ? (
            <Text style={[textStyles.body, styles.rightText]}>
              {uiLang === 'hi'
                ? selectedFarmer.nameHi || selectedFarmer.nameEn
                : selectedFarmer.nameEn || selectedFarmer.nameHi}
              {selectedFarmer.village ? `, ${selectedFarmer.village}` : ''}{' '}
              <SourceTag source={sources.farmer} dict={dict} />
            </Text>
          ) : (
            <Text style={[textStyles.stampText, styles.rightText]}>
              {dict.aaj.missingFarmer}
            </Text>
          )}
        </Pressable>
      </RuledRow>

      {/* Produce + Weight */}
      <RuledRow missing={missingComm || missingWeight}>
        <View style={styles.colItem}>
          <Text style={textStyles.body}>{dict.aaj.produce}</Text>
        </View>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={dict.aaj.produce}
          onPress={() => setCommodityPickerOpen(true)}
          style={styles.colDetails}
        >
          {commObj ? (
            <Text style={textStyles.body}>
              {uiLang === 'hi' ? `${commObj.labelHi} (${commObj.labelEn})` : commObj.labelEn}{' '}
              <SourceTag source={sources.commodity} dict={dict} />
            </Text>
          ) : (
            <Text style={textStyles.stampText}>{dict.aaj.missingCommodity}</Text>
          )}
        </Pressable>
        <View style={styles.colAmount}>
          {editingField === 'weight' ? (
            <TextInput
              style={styles.inlineInput}
              keyboardType="decimal-pad"
              accessibilityLabel="Weight in quintals"
              value={editVal}
              onChangeText={setEditVal}
              onBlur={commitWeight}
              onSubmitEditing={commitWeight}
              autoFocus
              selectionColor={colors.stamp}
            />
          ) : (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Edit weight"
              onPress={() => startEdit('weight', grams ? String(grams / 100_000) : '')}
              style={styles.editTap}
            >
              {grams && qk ? (
                <Text style={textStyles.num}>
                  {formatWeightQuintals(grams)}{' '}
                  <SourceTag source={sources.weight} dict={dict} />
                </Text>
              ) : (
                <Text style={[textStyles.stampText, styles.rightText]}>
                  {weightAmbiguity
                    ? uiLang === 'hi'
                      ? weightAmbiguity.messageHi
                      : weightAmbiguity.messageEn
                    : dict.aaj.missingWeight}
                </Text>
              )}
            </Pressable>
          )}
        </View>
      </RuledRow>

      {/* Bhav */}
      <RuledRow missing={missingBhav}>
        <View style={styles.colItem}>
          <Text style={textStyles.body}>{dict.aaj.rate}</Text>
        </View>
        <View style={styles.colDetails}>
          <SourceTag source={sources.bhav} dict={dict} />
        </View>
        <View style={styles.colAmount}>
          {editingField === 'bhav' ? (
            <TextInput
              style={styles.inlineInput}
              keyboardType="decimal-pad"
              accessibilityLabel={dict.aaj.rate}
              value={editVal}
              onChangeText={setEditVal}
              onBlur={commitBhav}
              onSubmitEditing={commitBhav}
              autoFocus
              selectionColor={colors.stamp}
            />
          ) : (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={dict.aaj.rate}
              onPress={() => startEdit('bhav', bhavPaise ? String(bhavPaise / 100) : '')}
              style={styles.editTap}
            >
              {bhavPaise ? (
                <Text style={textStyles.num}>{formatINR(bhavPaise)} /q</Text>
              ) : (
                <Text style={[textStyles.stampText, styles.rightText]}>
                  {dict.aaj.missingBhav}
                </Text>
              )}
            </Pressable>
          )}
        </View>
      </RuledRow>

      {/* Gross */}
      <RuledRow variant="subtotal" style={styles.highlightRow}>
        <View style={styles.colSpan2}>
          <Text style={textStyles.bodyBold}>{dict.aaj.gross}</Text>
        </View>
        <View style={styles.colAmount}>
          <Text style={textStyles.numBold}>
            {settlement ? formatINR(settlement.lines.gross, { showSymbol: false }) : '—'}
          </Text>
        </View>
      </RuledRow>

      {/* Deductions */}
      {settlement?.lines.deductions.map((d) => (
        <RuledRow key={d.key} missing={d.key === 'bardana' && bagFlag}>
          <View style={styles.colItem}>
            <Text style={textStyles.body}>
              {uiLang === 'hi' ? d.labelHi : d.labelEn}
            </Text>
            {uiLang === 'hi' && <Text style={textStyles.labelEn}>{d.labelEn}</Text>}
            {d.key === 'bardana' && (
              <View style={styles.bagsWrap}>
                {editingField === 'bags' ? (
                  <TextInput
                    style={[styles.inlineInput, styles.bagsInput]}
                    keyboardType="number-pad"
                    value={editVal}
                    onChangeText={setEditVal}
                    onBlur={commitBags}
                    onSubmitEditing={commitBags}
                    autoFocus
                    selectionColor={colors.stamp}
                  />
                ) : (
                  <Pressable
                    accessibilityRole="button"
                    onPress={() => startEdit('bags', bags !== undefined ? String(bags) : '')}
                    style={styles.miniBtn}
                  >
                    <Text style={[textStyles.labelEn, bagFlag && textStyles.stampText]}>
                      {bags !== undefined ? `${bags} ${dict.aaj.bagsUnit}` : dict.aaj.bagCountNeeded}
                    </Text>
                  </Pressable>
                )}
              </View>
            )}
          </View>
          <View style={styles.colDetails}>
            {editingField === `ded_${d.key}` ? (
              <TextInput
                style={styles.inlineInput}
                keyboardType="decimal-pad"
                value={editVal}
                onChangeText={setEditVal}
                onBlur={() => commitDeduction(d.key, d.basis)}
                onSubmitEditing={() => commitDeduction(d.key, d.basis)}
                autoFocus
                selectionColor={colors.stamp}
              />
            ) : (
              <View style={styles.dedDetailRow}>
                <Pressable
                  accessibilityRole="button"
                  onPress={() =>
                    startEdit(
                      `ded_${d.key}`,
                      String(isWeightGramBasis(d.basis) ? d.rate : d.rate / 100),
                    )
                  }
                  style={styles.dedBasisTap}
                >
                  <Text style={textStyles.mono}>{d.basisText}</Text>
                  <SourceTag source={d.source} dict={dict} />
                </Pressable>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={`Remove ${d.labelEn}`}
                  onPress={() => onToggleDeductionRemoved(d.key, true)}
                  style={styles.removeBtn}
                >
                  <Text style={textStyles.body}>×</Text>
                </Pressable>
              </View>
            )}
          </View>
          <View style={styles.colAmount}>
            <Text style={textStyles.num}>-{formatINR(d.amount, { showSymbol: false })}</Text>
          </View>
        </RuledRow>
      ))}

      {/* Buyer-borne charges (MP aadhat) */}
      {settlement?.lines.buyerCharges.map((bc) => (
        <RuledRow key={`buyer_${bc.key}`}>
          <View style={styles.colItem}>
            <Text style={textStyles.body}>{uiLang === 'hi' ? bc.labelHi : bc.labelEn}</Text>
            <Text style={textStyles.labelEn}>({dict.slip.mpBuyerInfo})</Text>
          </View>
          <View style={styles.colDetails}>
            <Text style={textStyles.mono}>{bc.basisText}</Text>
          </View>
          <View style={styles.colAmount}>
            <Text style={[textStyles.num, styles.muted]}>
              {formatINR(bc.amount, { showSymbol: false })}
            </Text>
          </View>
        </RuledRow>
      ))}

      {profile === 'mp' && parsed?.deductions.aadhat && (
        <RuledRow>
          <Text style={[textStyles.stampText, styles.mpNote]}>{dict.slip.mpAadhatNote}</Text>
        </RuledRow>
      )}

      {/* Total Deductions */}
      <RuledRow variant="subtotal">
        <View style={styles.colSpan2}>
          <Text style={textStyles.bodyBold}>{dict.aaj.totalDeductions}</Text>
        </View>
        <View style={styles.colAmount}>
          <Text style={textStyles.numBold}>
            {settlement ? `-${formatINR(settlement.lines.totalDeductions, { showSymbol: false })}` : '—'}
          </Text>
        </View>
      </RuledRow>

      {/* Net */}
      <RuledRow>
        <View style={styles.colSpan2}>
          <Text style={textStyles.body}>{dict.aaj.net}</Text>
        </View>
        <View style={styles.colAmount}>
          <Text style={textStyles.num}>
            {settlement ? formatINR(settlement.lines.net, { showSymbol: false }) : '—'}
          </Text>
        </View>
      </RuledRow>

      {/* Cash paid */}
      <RuledRow>
        <View style={styles.colItem}>
          <Text style={textStyles.body}>{dict.aaj.cashPaid}</Text>
        </View>
        <View style={styles.colDetails}>
          {cashPaise > 0 ? <SourceTag source={sources.cash} dict={dict} /> : null}
        </View>
        <View style={styles.colAmount}>
          {editingField === 'cash' ? (
            <TextInput
              style={styles.inlineInput}
              keyboardType="decimal-pad"
              accessibilityLabel={dict.aaj.cashPaid}
              value={editVal}
              onChangeText={setEditVal}
              onBlur={commitCash}
              onSubmitEditing={commitCash}
              autoFocus
              selectionColor={colors.stamp}
            />
          ) : (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={dict.aaj.cashPaid}
              onPress={() => startEdit('cash', String(cashPaise / 100))}
              style={styles.editTap}
            >
              <Text style={textStyles.num}>
                -{formatINR(cashPaise, { showSymbol: false })}
              </Text>
            </Pressable>
          )}
        </View>
      </RuledRow>

      {/* Balance */}
      <RuledRow>
        <View style={styles.colSpan2}>
          <Text style={textStyles.body}>{dict.aaj.balance}</Text>
        </View>
        <View style={styles.colAmount}>
          <Text style={textStyles.num}>
            {settlement ? formatINR(settlement.lines.balance, { showSymbol: false }) : '—'}
          </Text>
        </View>
      </RuledRow>

      {/* Round off */}
      <RuledRow>
        <View style={styles.colSpan2}>
          <Text style={textStyles.body}>{dict.aaj.roundOff}</Text>
        </View>
        <View style={styles.colAmount}>
          <Text style={textStyles.num}>
            {settlement
              ? `${settlement.lines.roundOff > 0 ? '+' : ''}${formatINR(settlement.lines.roundOff, { showSymbol: false })}`
              : '—'}
          </Text>
        </View>
      </RuledRow>

      {/* Payable */}
      <RuledRow variant="total" style={styles.highlightRow}>
        <View style={styles.colSpan2}>
          <Text style={textStyles.bodyBold}>{dict.aaj.upiPayable}</Text>
        </View>
        <View style={styles.colAmount}>
          <Text style={[textStyles.numBold, styles.payableAmount]}>
            {settlement ? formatINR(settlement.lines.payable) : '—'}
          </Text>
        </View>
      </RuledRow>

      <PickerModal
        visible={farmerPickerOpen}
        title={dict.aaj.selectFarmer}
        options={farmerOptions}
        selectedValue={selectedFarmer?.id}
        searchable
        searchPlaceholder={dict.khata.searchPlaceholder}
        cancelLabel={dict.common.cancel}
        onSelect={(fid) => {
          onEditFarmer(fid);
          setFarmerPickerOpen(false);
        }}
        onClose={() => setFarmerPickerOpen(false)}
      />

      <PickerModal
        visible={commodityPickerOpen}
        title={dict.aaj.selectCommodity}
        options={commodityOptions}
        selectedValue={commodityKey}
        cancelLabel={dict.common.cancel}
        onSelect={(c) => {
          onEditCommodity(c);
          setCommodityPickerOpen(false);
        }}
        onClose={() => setCommodityPickerOpen(false)}
      />
    </View>
  );
});

const styles = StyleSheet.create({
  colItem: {
    flex: 1.1,
    minWidth: 0,
  },
  colDetails: {
    flex: 1.2,
    minWidth: 0,
  },
  colAmount: {
    flex: 1,
    minWidth: 0,
    alignItems: 'flex-end',
  },
  colSpan2: {
    flex: 2.3,
    minWidth: 0,
  },
  colSpan2Right: {
    flex: 2.2,
    minWidth: 48,
    minHeight: 48,
    justifyContent: 'center',
    alignItems: 'flex-end',
  },
  rightText: {
    textAlign: 'right',
  },
  editTap: {
    minHeight: 48,
    minWidth: 48,
    justifyContent: 'center',
    alignItems: 'flex-end',
    paddingVertical: 4,
    paddingHorizontal: 4,
  },
  inlineInput: {
    width: '100%',
    minHeight: 48,
    backgroundColor: colors.printBg,
    borderWidth: 1.5,
    borderColor: colors.ink,
    borderRadius: radius.input,
    paddingHorizontal: gap.g2,
    fontFamily: fonts.mono,
    fontSize: 15,
    color: colors.ink,
    textAlign: 'right',
    fontVariant: ['tabular-nums'],
  },
  bagsWrap: {
    marginTop: 4,
  },
  bagsInput: {
    width: 80,
  },
  miniBtn: {
    minHeight: 34,
    paddingHorizontal: gap.g2,
    paddingVertical: 2,
    backgroundColor: colors.paper,
    borderWidth: 1,
    borderColor: colors.rule,
    borderRadius: radius.base,
    alignSelf: 'flex-start',
    justifyContent: 'center',
  },
  highlightRow: {
    backgroundColor: colors.paper,
    paddingHorizontal: gap.g1,
  },
  payableAmount: {
    color: colors.stamp,
    fontSize: 16,
  },
  dedDetailRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: gap.g1,
  },
  dedBasisTap: {
    flex: 1,
    minHeight: 44,
    justifyContent: 'center',
  },
  removeBtn: {
    minWidth: 36,
    minHeight: 44,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: colors.rule,
    borderRadius: radius.base,
  },
  muted: {
    color: colors.ink3,
  },
  mpNote: {
    fontSize: 13,
    lineHeight: 20,
  },
});
