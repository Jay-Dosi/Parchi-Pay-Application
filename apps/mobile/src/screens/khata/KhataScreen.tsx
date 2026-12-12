import React, { useEffect, useMemo, useState } from 'react';
import {
  BackHandler,
  FlatList,
  Pressable,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';
import { useNavigation, useRoute, type RouteProp } from '@react-navigation/native';
import type { BottomTabNavigationProp } from '@react-navigation/bottom-tabs';
import * as DocumentPicker from 'expo-document-picker';
import { File } from 'expo-file-system';
import * as Print from 'expo-print';
import { formatINR, type Farmer } from '@parchi/core';
import { AskKhataCard } from '../../components/AskKhataCard';
import { Banner } from '../../components/Banner';
import { Button } from '../../components/Button';
import { Field } from '../../components/Field';
import { PrintIcon } from '../../components/Icons';
import { KeyboardAwareScrollView } from '../../components/KeyboardAwareScrollView';
import { Panel } from '../../components/Panel';
import { RuledHeader, RuledRow } from '../../components/RuledTable';
import { api, type CsvImportPreview, type FarmerLedgerResponse } from '../../data/api';
import { getAndroidDict, getDict } from '../../i18n';
import type { RootTabParamList } from '../../navigation/types';
import { shareLocalFile } from '../../share/exportFile';
import { buildKhataStatementHtml } from '../../share/khataHtml';
import { useAppState } from '../../state/AppStateContext';
import { colors, gap, radius } from '../../theme/tokens';
import { textStyles } from '../../theme/typography';

export function KhataScreen() {
  const { width } = useWindowDimensions();
  const isTablet = width >= 840;
  const navigation = useNavigation<BottomTabNavigationProp<RootTabParamList, 'KhataTab'>>();
  const route = useRoute<RouteProp<RootTabParamList, 'KhataTab'>>();

  const { boot, reloadBootstrap, onFarmerCreated, onFarmerUpdated, showToast } = useAppState();
  const { farmers, settings } = boot;

  const [csvOpen, setCsvOpen] = useState(false);
  const [csvText, setCsvText] = useState('');
  const [csvFileName, setCsvFileName] = useState('');
  const [csvPreview, setCsvPreview] = useState<CsvImportPreview | null>(null);
  const dict = getDict(settings.uiLang);
  const adict = getAndroidDict(settings.uiLang);

  const [search, setSearch] = useState('');
  const [activeId, setActiveId] = useState<string>(
    route.params?.farmerId ?? (isTablet ? farmers[0]?.id ?? '' : ''),
  );
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [ledgerData, setLedgerData] = useState<FarmerLedgerResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [ledgerLoadError, setLedgerLoadError] = useState(false);

  const [editing, setEditing] = useState(false);
  const [editHi, setEditHi] = useState('');
  const [editEn, setEditEn] = useState('');
  const [editVillage, setEditVillage] = useState('');
  const [editPhone, setEditPhone] = useState('');
  const [editVpa, setEditVpa] = useState('');

  const [adding, setAdding] = useState(false);
  const [newHi, setNewHi] = useState('');
  const [newEn, setNewEn] = useState('');
  const [newVillage, setNewVillage] = useState('');
  const [newPhone, setNewPhone] = useState('');
  const [newVpa, setNewVpa] = useState('');

  useEffect(() => {
    if (route.params?.farmerId) {
      setActiveId(route.params.farmerId);
      setFromDate('');
      setToDate('');
    }
  }, [route.params?.farmerId]);

  useEffect(() => {
    if (isTablet && !activeId && farmers[0]) {
      setActiveId(farmers[0].id);
    }
  }, [isTablet, activeId, farmers]);

  // Phone back button returns from detail to farmer list
  useEffect(() => {
    if (isTablet || !activeId) return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (!navigation.isFocused()) return false;
      setActiveId('');
      setEditing(false);
      return true;
    });
    return () => sub.remove();
  }, [isTablet, activeId, navigation]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return farmers;
    return farmers.filter(
      (f) =>
        f.nameEn.toLowerCase().includes(q) ||
        f.nameHi.toLowerCase().includes(q) ||
        f.village.toLowerCase().includes(q) ||
        f.aliases.some((a) => a.toLowerCase().includes(q)),
    );
  }, [farmers, search]);

  useEffect(() => {
    if (!activeId) {
      setLedgerData(null);
      return;
    }
    let cancelled = false;
    setLoading(true);
    setLedgerLoadError(false);
    api
      .getFarmerLedger(activeId)
      .then((res) => {
        if (!cancelled) {
          setLedgerData(res);
          setEditHi(res.farmer.nameHi);
          setEditEn(res.farmer.nameEn);
          setEditVillage(res.farmer.village);
          setEditPhone(res.farmer.phone);
          setEditVpa(res.farmer.upiVpa);
        }
      })
      .catch(() => {
        if (!cancelled) setLedgerLoadError(true);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [activeId]);

  const availableDates = useMemo(
    () =>
      [...new Set(ledgerData?.entries.map((entry) => entry.mandiDate) ?? [])].sort((a, b) =>
        b.localeCompare(a),
      ),
    [ledgerData],
  );

  const visibleEntries = useMemo(() => {
    let runningBalance = 0;
    return (
      ledgerData?.entries
        .filter(
          (entry) =>
            (!fromDate || entry.mandiDate >= fromDate) &&
            (!toDate || entry.mandiDate <= toDate),
        )
        .map((entry) => {
          runningBalance += entry.cr - entry.dr;
          return { ...entry, balance: runningBalance };
        }) ?? []
    );
  }, [ledgerData, fromDate, toDate]);

  const combinedBalancePaise =
    !fromDate && !toDate
      ? ledgerData?.balancePaise ?? 0
      : visibleEntries.length > 0
        ? visibleEntries[visibleEntries.length - 1]!.balance
        : 0;

  async function handleSaveEdit() {
    if (!activeId) return;
    const updated = await api.updateFarmer(activeId, {
      nameHi: editHi.trim(),
      nameEn: editEn.trim(),
      village: editVillage.trim(),
      phone: editPhone.trim(),
      upiVpa: editVpa.trim(),
    });
    onFarmerUpdated(updated);
    setLedgerData((prev) => (prev ? { ...prev, farmer: updated } : prev));
    setEditing(false);
  }

  async function handleAddFarmer() {
    if (!newHi.trim() && !newEn.trim()) return;
    const created = await api.createFarmer({
      nameHi: newHi.trim() || newEn.trim(),
      nameEn: newEn.trim() || newHi.trim(),
      village: newVillage.trim(),
      phone: newPhone.trim(),
      upiVpa: newVpa.trim(),
      aliases: newEn.trim() ? [newEn.trim().toLowerCase().split(' ')[0]!] : [],
    });
    onFarmerCreated(created);
    setActiveId(created.id);
    setAdding(false);
    setNewHi('');
    setNewEn('');
    setNewVillage('');
    setNewPhone('');
    setNewVpa('');
  }

  async function handlePrintStatement() {
    if (!ledgerData) return;
    try {
      const html = await buildKhataStatementHtml({
        farmer: ledgerData.farmer,
        entries: visibleEntries,
        combinedBalancePaise,
        pendingPayoutPaise: ledgerData.pendingPayoutPaise,
        settings,
        fromDate,
        toDate,
      });
      const { uri } = await Print.printToFileAsync({ html, width: 595, height: 842 });
      await shareLocalFile(uri, 'application/pdf', `${ledgerData.farmer.id}-khata.pdf`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Print failed');
    }
  }

  const displayFarmer = (f: Farmer) =>
    settings.uiLang === 'hi' ? f.nameHi || f.nameEn : f.nameEn || f.nameHi;

  const listPane = (
    <Panel
      titleHi={dict.khata.title}
      titleEn={`(${farmers.length} ${dict.khata.farmersCount})`}
      right={
        <View style={styles.detailActions}>
          <Button
            title={settings.uiLang === 'hi' ? 'CSV आयात' : 'CSV Import'}
            variant="secondary"
            size="sm"
            onPress={() => setCsvOpen((v) => !v)}
          />
          <Button
            title={dict.khata.addNew}
            variant="secondary"
            size="sm"
            onPress={() => setAdding((v) => !v)}
          />
        </View>
      }
      style={isTablet ? styles.masterCol : undefined}
    >
      {csvOpen && (
        <View style={styles.inlineForm}>
          <Text style={textStyles.labelEn}>
            {settings.uiLang === 'hi'
              ? 'फ़ॉर्मेट: name_en, name_hi, village, phone, upi_vpa, opening_balance, existing_advance'
              : 'Format: name_en, name_hi, village, phone, upi_vpa, opening_balance, existing_advance'}
          </Text>
          <Button
            title={settings.uiLang === 'hi' ? 'CSV फ़ाइल चुनें' : 'Pick CSV File'}
            variant="secondary"
            size="sm"
            onPress={async () => {
              const picked = await DocumentPicker.getDocumentAsync({
                type: ['text/csv', 'text/comma-separated-values', 'text/plain'],
                copyToCacheDirectory: true,
              });
              if (picked.canceled || !picked.assets[0]) return;
              const asset = picked.assets[0];
              const file = new File(asset.uri);
              const text = await file.text();
              setCsvText(text);
              setCsvFileName(asset.name ?? 'file.csv');
              setCsvPreview(null);
            }}
          />
          {csvFileName ? (
            <Text style={textStyles.labelEn}>
              {csvFileName} · {csvText.split('\n').filter(Boolean).length - 1}{' '}
              {settings.uiLang === 'hi' ? 'पंक्तियाँ' : 'rows'}
            </Text>
          ) : null}
          <View style={styles.detailActions}>
            {csvText ? (
              <Button
                title={settings.uiLang === 'hi' ? 'जाँचें (Preview)' : 'Validate CSV'}
                variant="secondary"
                size="sm"
                onPress={async () => {
                  const res = await api.previewFarmerCsv(csvText);
                  setCsvPreview(res);
                }}
              />
            ) : null}
            {csvPreview && csvPreview.validRows.length > 0 && (
              <Button
                title={`Import ${csvPreview.validRows.length} farmers`}
                variant="primary"
                size="sm"
                onPress={async () => {
                  const res = await api.commitFarmerCsv(csvPreview.validRows, settings.proprietor);
                  await reloadBootstrap();
                  setCsvPreview(null);
                  setCsvOpen(false);
                  setCsvText('');
                  setCsvFileName('');
                  showToast(`Imported ${res.importedCount} farmers`);
                }}
              />
            )}
          </View>
          {csvPreview && (
            <Text style={textStyles.labelEn}>
              Valid: {csvPreview.validRows.length} · Duplicates skipped: {csvPreview.duplicateRows.length} · Errors: {csvPreview.invalidRows.length}
              {csvPreview.invalidRows.map((r) => ` [Row ${r.rowNumber}: ${r.error}]`).join('')}
            </Text>
          )}
        </View>
      )}
      {adding && (
        <View style={styles.inlineForm}>
          <Field placeholder={dict.aaj.nameHiPh} value={newHi} onChangeText={setNewHi} />
          <Field placeholder={dict.aaj.nameEnPh} value={newEn} onChangeText={setNewEn} />
          <Field placeholder={dict.aaj.villagePh} value={newVillage} onChangeText={setNewVillage} />
          <Field placeholder={dict.aaj.phonePh} value={newPhone} onChangeText={setNewPhone} keyboardType="phone-pad" />
          <Field placeholder={dict.aaj.vpaPh} value={newVpa} onChangeText={setNewVpa} autoCapitalize="none" />
          <Button title={dict.common.save} variant="primary" size="sm" onPress={() => void handleAddFarmer()} />
        </View>
      )}

      <Field
        placeholder={dict.khata.searchPlaceholder}
        value={search}
        onChangeText={setSearch}
        containerStyle={styles.searchField}
      />

      <FlatList
        data={filtered}
        keyExtractor={(f) => f.id}
        scrollEnabled={isTablet}
        keyboardShouldPersistTaps="handled"
        style={isTablet ? styles.tabletList : undefined}
        renderItem={({ item: f }) => {
          const active = activeId === f.id;
          return (
            <Pressable
              accessibilityRole="button"
              onPress={() => {
                setActiveId(f.id);
                setFromDate('');
                setToDate('');
                setEditing(false);
              }}
              style={[styles.farmerItem, active && styles.farmerItemActive]}
            >
              <Text style={[textStyles.bodyBold, active && styles.activeText]}>
                {displayFarmer(f)}
              </Text>
              <Text style={textStyles.labelEn}>
                {settings.uiLang === 'hi' ? f.nameEn : f.nameHi} · {f.village || '—'}
              </Text>
            </Pressable>
          );
        }}
      />
    </Panel>
  );

  const detailPane = (
    <Panel style={isTablet ? styles.detailCol : undefined}>
      {!isTablet && (
        <View style={styles.backRow}>
          <Button
            title={`← ${dict.khata.title}`}
            variant="ghost"
            size="sm"
            onPress={() => {
              setActiveId('');
              setEditing(false);
            }}
          />
        </View>
      )}

      {!ledgerData ? (
        <Text style={[textStyles.small, styles.muted]}>
          {loading
            ? '…'
            : ledgerLoadError
              ? dict.khata.ledgerLoadError
              : dict.khata.selectFarmerPrompt}
        </Text>
      ) : (
        <View style={styles.detailStack}>
          <View style={styles.detailHeader}>
            <View style={styles.detailTitleWrap}>
              <Text style={textStyles.labelHi}>
                {displayFarmer(ledgerData.farmer)}{' '}
                <Text style={textStyles.labelEn}>
                  {settings.uiLang === 'hi' ? ledgerData.farmer.nameEn : ledgerData.farmer.nameHi}
                </Text>
              </Text>
              <Text style={textStyles.labelEn}>
                {ledgerData.farmer.village || '—'} ·{' '}
                {ledgerData.farmer.phone || dict.khata.noPhone} ·{' '}
                {ledgerData.farmer.upiVpa || dict.khata.noVpa}
              </Text>
            </View>
            <View style={styles.detailActions}>
              <Button
                title={dict.common.edit}
                variant="secondary"
                size="sm"
                onPress={() => setEditing((v) => !v)}
              />
              <Button
                title={adict.printStatement}
                variant="primary"
                size="sm"
                icon={<PrintIcon size={16} color={colors.sheet} />}
                onPress={() => void handlePrintStatement()}
              />
            </View>
          </View>

          {editing && (
            <View style={styles.inlineForm}>
              <Field label={dict.aaj.nameHiPh} value={editHi} onChangeText={setEditHi} />
              <Field label={dict.aaj.nameEnPh} value={editEn} onChangeText={setEditEn} />
              <Field label={dict.aaj.villagePh} value={editVillage} onChangeText={setEditVillage} />
              <Field label={dict.aaj.phonePh} value={editPhone} onChangeText={setEditPhone} keyboardType="phone-pad" />
              <Field label={dict.aaj.vpaPh} value={editVpa} onChangeText={setEditVpa} autoCapitalize="none" />
              <Button title={dict.common.update} variant="primary" size="sm" onPress={() => void handleSaveEdit()} />
            </View>
          )}

          {/* Date controls & summary */}
          <View style={styles.dateBox}>
            {availableDates.length > 0 && (
              <View style={styles.dateChips}>
                <Button
                  title={dict.khata.allDates}
                  variant={!fromDate && !toDate ? 'primary' : 'ghost'}
                  size="sm"
                  onPress={() => {
                    setFromDate('');
                    setToDate('');
                  }}
                />
                {availableDates.map((d) => (
                  <Button
                    key={d}
                    title={d}
                    variant={fromDate === d && toDate === d ? 'primary' : 'ghost'}
                    size="sm"
                    onPress={() => {
                      setFromDate(d);
                      setToDate(d);
                    }}
                  />
                ))}
              </View>
            )}
            <View style={styles.rangeRow}>
              <Field
                containerStyle={styles.rangeField}
                label={`${dict.khata.from} (YYYY-MM-DD)`}
                value={fromDate}
                onChangeText={setFromDate}
                placeholder="2026-01-01"
                mono
              />
              <Field
                containerStyle={styles.rangeField}
                label={`${dict.khata.to} (YYYY-MM-DD)`}
                value={toDate}
                onChangeText={setToDate}
                placeholder="2026-12-31"
                mono
              />
            </View>
            <View style={styles.balanceSummary}>
              <Text style={textStyles.labelEn}>{dict.khata.combinedValue}</Text>
              <Text style={textStyles.monoBold}>{formatINR(combinedBalancePaise)}</Text>
              {ledgerData.pendingPayoutPaise > 0 && (
                <Text style={textStyles.warnText}>
                  {dict.khata.pendingPayout}: {formatINR(ledgerData.pendingPayoutPaise)}
                </Text>
              )}
            </View>
          </View>

          {visibleEntries.length === 0 ? (
            <Banner variant="warn">{dict.khata.noEntries}</Banner>
          ) : (
            <View>
              <RuledHeader
                columns={[
                  { label: dict.khata.colDate, flex: 1 },
                  { label: dict.khata.colMemo, flex: 1.4 },
                  { label: dict.khata.colDr, flex: 0.8, align: 'right' },
                  { label: dict.khata.colCr, flex: 0.8, align: 'right' },
                  { label: dict.khata.colBalance, flex: 0.9, align: 'right' },
                ]}
              />
              {visibleEntries.map((e) => (
                <RuledRow key={e.id}>
                  <View style={styles.colDate}>
                    <Text style={textStyles.mono}>{e.mandiDate}</Text>
                    {e.settlementId && e.slipNo ? (
                      <Pressable
                        accessibilityRole="button"
                        onPress={() =>
                          navigation.navigate('AajTab', {
                            screen: 'Slip',
                            params: { settlementId: e.settlementId! },
                          })
                        }
                      >
                        <Text style={[textStyles.monoBold, styles.slipLink]}>{e.slipNo}</Text>
                      </Pressable>
                    ) : null}
                  </View>
                  <View style={styles.colMemo}>
                    <Text style={textStyles.small}>{e.memo}</Text>
                  </View>
                  <View style={styles.colNum}>
                    <Text style={textStyles.num}>
                      {e.dr > 0 ? formatINR(e.dr, { showSymbol: false }) : '—'}
                    </Text>
                  </View>
                  <View style={styles.colNum}>
                    <Text style={textStyles.num}>
                      {e.cr > 0 ? formatINR(e.cr, { showSymbol: false }) : '—'}
                    </Text>
                  </View>
                  <View style={styles.colBal}>
                    <Text style={textStyles.numBold}>{formatINR(e.balance)}</Text>
                  </View>
                </RuledRow>
              ))}
            </View>
          )}
        </View>
      )}
    </Panel>
  );

  return (
    <KeyboardAwareScrollView style={styles.screen} contentContainerStyle={styles.screenContent}>
      <View style={styles.searchField}>
        <AskKhataCard uiLang={settings.uiLang} speechLang={settings.speechLang} />
      </View>
      {isTablet ? (
        <View style={styles.tabletRow}>
          {listPane}
          {detailPane}
        </View>
      ) : activeId ? (
        detailPane
      ) : (
        listPane
      )}
    </KeyboardAwareScrollView>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: colors.paper,
  },
  screenContent: {
    padding: gap.g3,
    paddingBottom: gap.g6,
  },
  tabletRow: {
    flexDirection: 'row',
    gap: gap.g5,
    alignItems: 'flex-start',
  },
  masterCol: {
    width: 300,
  },
  detailCol: {
    flex: 1,
  },
  tabletList: {
    maxHeight: 560,
  },
  searchField: {
    marginBottom: gap.g2,
  },
  farmerItem: {
    minHeight: 54,
    paddingVertical: gap.g2,
    paddingHorizontal: gap.g3,
    borderBottomWidth: 1,
    borderBottomColor: colors.rule,
    borderRadius: radius.base,
  },
  farmerItemActive: {
    backgroundColor: colors.stampSoft,
    borderColor: colors.stampRule,
    borderLeftWidth: 3,
    borderLeftColor: colors.stamp,
  },
  activeText: {
    color: colors.stamp,
  },
  backRow: {
    alignItems: 'flex-start',
    marginBottom: gap.g2,
  },
  detailStack: {
    gap: gap.g3,
  },
  detailHeader: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    gap: gap.g2,
    borderBottomWidth: 1,
    borderBottomColor: colors.rule,
    paddingBottom: gap.g3,
  },
  detailTitleWrap: {
    flex: 1,
    minWidth: 180,
  },
  detailActions: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: gap.g2,
  },
  inlineForm: {
    padding: gap.g3,
    backgroundColor: colors.paper,
    borderWidth: 1,
    borderColor: colors.rule,
    borderRadius: radius.base,
    gap: gap.g2,
    marginBottom: gap.g3,
  },
  dateBox: {
    gap: gap.g2,
    padding: gap.g2,
    backgroundColor: colors.paper,
    borderRadius: radius.base,
    borderWidth: 1,
    borderColor: colors.rule,
  },
  dateChips: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: gap.g1,
  },
  rangeRow: {
    flexDirection: 'row',
    gap: gap.g2,
  },
  rangeField: {
    flex: 1,
  },
  balanceSummary: {
    alignItems: 'flex-end',
  },
  colDate: {
    flex: 1,
    minWidth: 0,
  },
  colMemo: {
    flex: 1.4,
    minWidth: 0,
  },
  colNum: {
    flex: 0.8,
    minWidth: 0,
  },
  colBal: {
    flex: 0.9,
    minWidth: 0,
  },
  slipLink: {
    color: colors.stamp,
    textDecorationLine: 'underline',
  },
  muted: {
    color: colors.ink3,
  },
});
