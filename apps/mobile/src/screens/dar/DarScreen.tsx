import React, { useEffect, useState } from 'react';
import { Pressable, StyleSheet, Switch, Text, View } from 'react-native';
import {
  getLockedBearer,
  mapDevanagariDigits,
  normaliseText,
  parseNumberPhraseAt,
  tokeniseWithSpans,
  type DeductionBasis,
  type DeductionHead,
  type RateCard,
  type RoundingMode,
} from '@parchi/core';
import { Banner } from '../../components/Banner';
import { Button } from '../../components/Button';
import { Field } from '../../components/Field';
import { MicIcon } from '../../components/Icons';
import { KeyboardAwareScrollView } from '../../components/KeyboardAwareScrollView';
import { Panel } from '../../components/Panel';
import { PickerModal } from '../../components/PickerModal';
import { RuledHeader, RuledRow } from '../../components/RuledTable';
import { api } from '../../data/api';
import { getDict } from '../../i18n';
import { useAppState } from '../../state/AppStateContext';
import { colors, gap, radius } from '../../theme/tokens';
import { textStyles } from '../../theme/typography';
import {
  checkSpeechCapability,
  ensureMicPermission,
  startNativeRecognition,
  stopNativeRecognition,
  useNativeSpeechEvents,
  type SpeechCapability,
} from '../../voice/speech';

export function DarScreen() {
  const { boot, androidSettings, setRateCard, showToast } = useAppState();
  const { rateCard, commodities, settings } = boot;
  const dict = getDict(settings.uiLang);

  const [draft, setDraft] = useState<RateCard>(rateCard);
  const [versions, setVersions] = useState<
    Array<{ id: string; effectiveFrom: string; createdAt: string; rateCard: RateCard }>
  >([]);
  const [expandedVersionId, setExpandedVersionId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [savedMsg, setSavedMsg] = useState('');

  // Basis picker modal state
  const [basisPickerHeadIdx, setBasisPickerHeadIdx] = useState<number | null>(null);
  const [ovCommodityPickerOpen, setOvCommodityPickerOpen] = useState(false);
  const [ovHeadPickerOpen, setOvHeadPickerOpen] = useState(false);
  const [customBasisPickerOpen, setCustomBasisPickerOpen] = useState(false);

  const [ovCommodity, setOvCommodity] = useState(commodities[0]?.key ?? 'soyabean');
  const [ovHead, setOvHead] = useState(rateCard.heads[0]?.key ?? 'hamali');
  const [ovRateInput, setOvRateInput] = useState('');

  const [customName, setCustomName] = useState('');
  const [customBasis, setCustomBasis] = useState<DeductionBasis>('per_quintal');
  const [customRate, setCustomRate] = useState('');
  const [customBearer, setCustomBearer] = useState<'farmer' | 'buyer'>('farmer');
  const [customListening, setCustomListening] = useState(false);
  const [micOwner, setMicOwner] = useState<string | null>(null);
  const [speechCap, setSpeechCap] = useState<SpeechCapability>({
    available: true,
    onDeviceSupported: false,
    localeInstalledOffline: false,
  });
  const [customVoiceError, setCustomVoiceError] = useState('');

  useEffect(() => {
    setDraft(rateCard);
  }, [rateCard]);

  useEffect(() => {
    api.getRateCardVersions().then((r) => setVersions(r.versions)).catch(() => {});
  }, [rateCard.id]);

  useEffect(() => {
    void checkSpeechCapability(settings.speechLang).then(setSpeechCap);
  }, [settings.speechLang]);

  useNativeSpeechEvents({
    activeOwnerId: 'dar',
    currentOwnerId: micOwner,
    onTranscript: (transcript, isFinal) => {
      if (!isFinal) return;
      const normalised = normaliseText(mapDevanagariDigits(transcript));
      setCustomName((prev) => {
        const stripped = normalised
          .replace(/[\d.]+/g, ' ')
          .replace(
            /(?:rupee|rupees|₹|rupaye|rupya|rupiya|percent|percentage|pratishat|प्रतिशत|quintal|quintals|q|क्विंटल|bag|bags|बोरी|kilo|kg|किलो|gram|grams|ग्राम|farmer|buyer|किसान|व्यापारी)/g,
            ' ',
          )
          .replace(/\s+/g, ' ')
          .trim();
        return stripped || prev;
      });

      if (/percent|percentage|प्रतिशत|pratishat|%/.test(normalised)) {
        setCustomBasis('percent_of_gross');
      } else if (/weight|वजन|wajan|nami|नमी|karda|करदा/.test(normalised)) {
        setCustomBasis(/bag|बोरी/.test(normalised) ? 'per_bag_weight' : 'percent_of_weight');
      } else if (/bag|bags|बोरी/.test(normalised)) {
        setCustomBasis(/gram|ग्राम|weight|वजन/.test(normalised) ? 'per_bag_weight' : 'per_bag');
      } else if (/quintal|क्विंटल|\bq\b/.test(normalised)) {
        setCustomBasis('per_quintal');
      } else {
        setCustomBasis('flat');
      }

      if (/buyer|व्यापारी|विक्रेता/.test(normalised)) setCustomBearer('buyer');
      if (/farmer|किसान/.test(normalised)) setCustomBearer('farmer');

      const tokens = tokeniseWithSpans(normalised);
      for (let i = 0; i < tokens.length; i++) {
        const parsed = parseNumberPhraseAt(tokens, i, true);
        if (!parsed) continue;
        const val = parsed.value;
        if (/weight|वजन|gram|grams|ग्राम/.test(normalised) && /kilo|kg|किलो/.test(normalised)) {
          setCustomRate(String(val * 1000));
        } else {
          setCustomRate(String(val));
        }
        break;
      }
      setCustomVoiceError('');
    },
    onEnd: () => {
      setCustomListening(false);
      setMicOwner(null);
    },
    onError: (code, msg) => {
      setCustomListening(false);
      setMicOwner(null);
      setCustomVoiceError(msg || code);
    },
  });

  const basisOptions: Array<{ value: DeductionBasis; label: string }> = [
    { value: 'per_quintal', label: dict.dar.basisQuintal },
    { value: 'percent_of_gross', label: dict.dar.basisPercent },
    { value: 'per_bag', label: dict.dar.basisBag },
    { value: 'flat', label: dict.dar.basisFlat },
    { value: 'per_bag_weight', label: dict.dar.basisBagWeight },
    { value: 'percent_of_weight', label: dict.dar.basisWeightPercent },
    { value: 'flat_weight', label: dict.dar.basisFlatWeight },
  ];

  const basisLabel = (b: DeductionBasis) =>
    basisOptions.find((o) => o.value === b)?.label ?? b;

  function updateHead(index: number, patch: Partial<DeductionHead>) {
    setDraft((prev) => ({
      ...prev,
      heads: prev.heads.map((h, i) => (i === index ? { ...h, ...patch } : h)),
    }));
  }

  async function handleSave() {
    setSaving(true);
    setSavedMsg('');
    try {
      const saved = await api.saveRateCard({
        mandiName: draft.mandiName,
        effectiveFrom: draft.effectiveFrom,
        rounding: draft.rounding,
        heads: draft.heads,
        commodityOverrides: draft.commodityOverrides,
      });
      setRateCard(saved);
      setSavedMsg(dict.dar.savedMsg);
      showToast(dict.dar.savedMsg);
    } finally {
      setSaving(false);
    }
  }

  function handleAddOverride() {
    const val = Number(ovRateInput);
    if (!Number.isFinite(val) || val < 0) return;
    const rateInt = Math.round(val * 100);
    setDraft((prev) => ({
      ...prev,
      commodityOverrides: {
        ...(prev.commodityOverrides ?? {}),
        [ovCommodity]: {
          ...(prev.commodityOverrides?.[ovCommodity] ?? {}),
          [ovHead]: { rate: rateInt, enabled: true },
        },
      },
    }));
    setOvRateInput('');
  }

  function removeOverride(comm: string, headKey: string) {
    setDraft((prev) => {
      const copy = { ...(prev.commodityOverrides ?? {}) };
      const byComm = { ...(copy[comm] ?? {}) };
      delete byComm[headKey];
      if (Object.keys(byComm).length === 0) delete copy[comm];
      else copy[comm] = byComm;
      return { ...prev, commodityOverrides: copy };
    });
  }

  function handleAddCustomHead() {
    const name = customName.trim();
    const val = Number(customRate);
    if (!name || !Number.isFinite(val) || val < 0) return;

    const key =
      name
        .normalize('NFKD')
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '_')
        .replace(/^_|_$/g, '')
        .slice(0, 32) || `custom_${Date.now()}`;

    const rate =
      customBasis === 'flat_weight' || customBasis === 'per_bag_weight'
        ? Math.round(val)
        : Math.round(val * 100);

    setDraft((prev) => ({
      ...prev,
      heads: [
        ...prev.heads,
        {
          key,
          labelHi: name,
          labelEn: name,
          enabled: true,
          basis: customBasis,
          rate,
          bearer: customBearer,
          order: (prev.heads[prev.heads.length - 1]?.order ?? 0) + 1,
        },
      ],
    }));
    setCustomName('');
    setCustomRate('');
  }

  async function toggleCustomSpeech() {
    setCustomVoiceError('');
    if (customListening) {
      stopNativeRecognition();
      setCustomListening(false);
      setMicOwner(null);
      return;
    }
    const perm = await ensureMicPermission();
    if (!perm.granted) {
      setCustomVoiceError('Microphone permission denied');
      return;
    }
    setMicOwner('dar');
    setCustomListening(true);
    try {
      startNativeRecognition({
        lang: settings.speechLang,
        requiresOnDevice:
          androidSettings.offlineMic &&
          speechCap.onDeviceSupported &&
          speechCap.localeInstalledOffline,
      });
    } catch (err) {
      setCustomListening(false);
      setMicOwner(null);
      setCustomVoiceError(err instanceof Error ? err.message : 'Mic failed');
    }
  }

  return (
    <KeyboardAwareScrollView style={styles.screen} contentContainerStyle={styles.screenContent}>
      <Banner variant="stamp">
        <Text style={textStyles.stampText}>
          {settings.profile === 'demo' ? dict.dar.demoBanner : dict.dar.mpBanner} · {dict.dar.legalNote}
        </Text>
      </Banner>

      <Panel
        titleHi={dict.dar.title}
        titleEn={dict.dar.immutableNote}
        right={
          <Button
            title={saving ? '…' : dict.dar.saveNewVersion}
            variant="primary"
            size="sm"
            disabled={saving}
            onPress={() => void handleSave()}
          />
        }
      >
        <View style={styles.fieldsGrid}>
          <Field
            label={dict.dar.mandiName}
            value={draft.mandiName}
            onChangeText={(val) => setDraft({ ...draft, mandiName: val })}
          />
          <Field
            label={dict.dar.effectiveFrom}
            value={draft.effectiveFrom}
            onChangeText={(val) => setDraft({ ...draft, effectiveFrom: val })}
            mono
          />
          <View style={styles.roundingRow}>
            <Text style={textStyles.labelEn}>{dict.dar.rounding}</Text>
            <View style={styles.rowGap}>
              <Button
                title={dict.dar.roundingNearest}
                variant={draft.rounding === 'nearest_rupee' ? 'primary' : 'secondary'}
                size="sm"
                onPress={() => setDraft({ ...draft, rounding: 'nearest_rupee' as RoundingMode })}
              />
              <Button
                title={dict.dar.roundingNone}
                variant={draft.rounding === 'none' ? 'primary' : 'secondary'}
                size="sm"
                onPress={() => setDraft({ ...draft, rounding: 'none' as RoundingMode })}
              />
            </View>
          </View>
        </View>

        {savedMsg ? <Text style={[textStyles.okText, styles.mb2]}>{savedMsg}</Text> : null}

        {draft.heads.map((h, idx) => {
          const lock = getLockedBearer(settings.profile, h.key);
          const displayRate =
            h.basis === 'per_bag_weight' || h.basis === 'flat_weight'
              ? String(h.rate)
              : String(h.rate / 100);
          return (
            <View key={h.key} style={styles.headCard}>
              <View style={styles.headTop}>
                <View style={styles.headTitle}>
                  <Text style={[textStyles.bodyBold, !h.enabled && styles.muted]}>
                    {settings.uiLang === 'hi' ? h.labelHi : h.labelEn}
                  </Text>
                  <Text style={textStyles.labelEn}>
                    {settings.uiLang === 'hi' ? h.labelEn : h.labelHi}
                  </Text>
                </View>
                <Switch
                  value={h.enabled}
                  onValueChange={(v) => updateHead(idx, { enabled: v })}
                  accessibilityLabel={`Enable ${h.key}`}
                  trackColor={{ false: colors.rule, true: colors.stampRule }}
                  thumbColor={h.enabled ? colors.stamp : colors.ink3}
                />
              </View>

              <View style={styles.headControls}>
                <Pressable
                  accessibilityRole="button"
                  onPress={() => setBasisPickerHeadIdx(idx)}
                  style={({ pressed }) => [styles.basisBtn, pressed && styles.keycapPressed]}
                >
                  <Text style={[textStyles.small, styles.basisText]} numberOfLines={1}>
                    {basisLabel(h.basis)}
                  </Text>
                  <Text style={styles.caret}>▾</Text>
                </Pressable>

                <Field
                  containerStyle={styles.rateField}
                  style={styles.rateInput}
                  keyboardType="decimal-pad"
                  mono
                  defaultValue={displayRate}
                  onChangeText={(txt) => {
                    const n = Number(txt);
                    if (Number.isFinite(n) && n >= 0) {
                      const nextRate =
                        h.basis === 'per_bag_weight' || h.basis === 'flat_weight'
                          ? Math.round(n)
                          : Math.round(n * 100);
                      updateHead(idx, { rate: nextRate });
                    }
                  }}
                  accessibilityLabel={`Rate for ${h.key}`}
                />

                {lock ? (
                  <View style={styles.lockedPill}>
                    <Text style={[textStyles.labelEn, styles.lockedPillText]} numberOfLines={1}>
                      {lock.bearer === 'buyer' ? dict.dar.bearerBuyer : dict.dar.bearerFarmer}
                    </Text>
                  </View>
                ) : (
                  <Pressable
                    accessibilityRole="button"
                    onPress={() =>
                      updateHead(idx, { bearer: h.bearer === 'farmer' ? 'buyer' : 'farmer' })
                    }
                    style={({ pressed }) => [
                      styles.bearerBtn,
                      h.bearer === 'buyer' && styles.bearerBtnBuyer,
                      pressed && styles.keycapPressed,
                    ]}
                  >
                    <Text
                      style={[
                        textStyles.labelEn,
                        styles.bearerText,
                        h.bearer === 'buyer' && styles.bearerTextBuyer,
                      ]}
                      numberOfLines={1}
                    >
                      {h.bearer === 'buyer' ? dict.dar.bearerBuyer : dict.dar.bearerFarmer}
                    </Text>
                  </Pressable>
                )}
              </View>

              {lock ? (
                <Text style={[textStyles.stampText, styles.lockReasonText]}>
                  {dict.dar.lockedPrefix}{' '}
                  {settings.uiLang === 'hi' ? lock.reasonHi : lock.reasonEn}
                </Text>
              ) : null}
            </View>
          );
        })}
      </Panel>

      {/* Custom head (including voice) */}
      <Panel titleHi={dict.dar.customTitle} titleEn={dict.dar.customVoiceHint}>
        <View style={styles.fieldsGrid}>
          <Field
            label={dict.dar.customName}
            value={customName}
            onChangeText={setCustomName}
            placeholder={dict.dar.customName}
          />
          <Pressable
            accessibilityRole="button"
            onPress={() => setCustomBasisPickerOpen(true)}
            style={({ pressed }) => [styles.selectBox, pressed && styles.keycapPressed]}
          >
            <View style={styles.flex1}>
              <Text style={textStyles.labelEn}>{dict.dar.customBasis}</Text>
              <Text style={textStyles.body}>{basisLabel(customBasis)}</Text>
            </View>
            <Text style={styles.caret}>▾</Text>
          </Pressable>
          <View style={styles.rowGap}>
            <Field
              containerStyle={styles.flex1}
              label={dict.dar.customRate}
              value={customRate}
              onChangeText={setCustomRate}
              keyboardType="decimal-pad"
              placeholder="10"
              mono
            />
            <View style={styles.flex1}>
              <Text style={[textStyles.labelEn, styles.fieldLabelGap]}>{dict.dar.customBearer}</Text>
              <Pressable
                accessibilityRole="button"
                onPress={() => setCustomBearer((b) => (b === 'farmer' ? 'buyer' : 'farmer'))}
                style={({ pressed }) => [
                  styles.selectFieldBox,
                  customBearer === 'buyer' && styles.bearerBtnBuyer,
                  pressed && styles.keycapPressed,
                ]}
              >
                <Text
                  style={[
                    textStyles.bodyBold,
                    customBearer === 'buyer' && styles.bearerTextBuyer,
                  ]}
                >
                  {customBearer === 'buyer' ? dict.dar.bearerBuyer : dict.dar.bearerFarmer}
                </Text>
              </Pressable>
            </View>
          </View>
          <View style={styles.rowGap}>
            {speechCap.available && (
              <Button
                title={customListening ? dict.dar.customListening : dict.dar.customMic}
                variant={customListening ? 'danger' : 'secondary'}
                style={styles.flex1}
                icon={<MicIcon size={16} color={customListening ? colors.stamp : colors.ink} />}
                onPress={() => void toggleCustomSpeech()}
              />
            )}
            <Button
              title={dict.dar.customAdd}
              variant="secondary"
              style={styles.flex1}
              onPress={handleAddCustomHead}
            />
          </View>
          {customVoiceError ? <Text style={textStyles.stampText}>{customVoiceError}</Text> : null}
        </View>
      </Panel>

      {/* Commodity overrides */}
      <Panel titleHi={dict.dar.overridesTitle}>
        <View style={styles.fieldsGrid}>
          <Pressable
            accessibilityRole="button"
            onPress={() => setOvCommodityPickerOpen(true)}
            style={({ pressed }) => [styles.selectBox, pressed && styles.keycapPressed]}
          >
            <View style={styles.flex1}>
              <Text style={textStyles.labelEn}>{dict.dar.commodity}</Text>
              <Text style={textStyles.body}>{ovCommodity}</Text>
            </View>
            <Text style={styles.caret}>▾</Text>
          </Pressable>
          <Pressable
            accessibilityRole="button"
            onPress={() => setOvHeadPickerOpen(true)}
            style={({ pressed }) => [styles.selectBox, pressed && styles.keycapPressed]}
          >
            <View style={styles.flex1}>
              <Text style={textStyles.labelEn}>{dict.dar.head}</Text>
              <Text style={textStyles.body}>{ovHead}</Text>
            </View>
            <Text style={styles.caret}>▾</Text>
          </Pressable>
          <View style={styles.rowGap}>
            <Field
              containerStyle={styles.flex1}
              label={dict.dar.rateLabel}
              value={ovRateInput}
              onChangeText={setOvRateInput}
              keyboardType="decimal-pad"
              placeholder="10"
              mono
            />
            <Button title={dict.dar.addOverride} variant="secondary" onPress={handleAddOverride} />
          </View>
        </View>

        <RuledHeader
          columns={[
            { label: dict.dar.commodity, flex: 1 },
            { label: dict.dar.head, flex: 1 },
            { label: dict.dar.rateLabel, flex: 0.8, align: 'right' },
            { label: '', flex: 0.7, align: 'right' },
          ]}
        />
        {Object.entries(draft.commodityOverrides ?? {}).flatMap(([comm, headsMap]) =>
          Object.entries(headsMap ?? {}).map(([hk, ov]) => (
            <RuledRow key={`${comm}_${hk}`}>
              <View style={styles.flex1}>
                <Text style={textStyles.body}>{comm}</Text>
              </View>
              <View style={styles.flex1}>
                <Text style={textStyles.body}>{hk}</Text>
              </View>
              <View style={styles.ovRateCol}>
                <Text style={textStyles.num}>
                  {ov?.rate !== undefined ? (ov.rate / 100).toFixed(2) : '—'}
                </Text>
              </View>
              <View style={styles.ovBtnCol}>
                <Button
                  title={dict.common.remove}
                  variant="ghost"
                  size="sm"
                  onPress={() => removeOverride(comm, hk)}
                />
              </View>
            </RuledRow>
          )),
        )}
      </Panel>

      {/* Version history */}
      <Panel titleHi={dict.dar.historyTitle} titleEn={`${versions.length} versions`}>
        {versions.map((v) => {
          const isExpanded = expandedVersionId === v.id;
          const isActive = v.id === rateCard.id;
          return (
            <View key={v.id}>
              <Pressable
                accessibilityRole="button"
                onPress={() => setExpandedVersionId(isExpanded ? null : v.id)}
                style={styles.versionRow}
              >
                <View style={styles.flex1}>
                  <Text style={[textStyles.monoBold, isActive && styles.activeVersion]}>
                    {v.effectiveFrom}
                    {isActive ? (settings.uiLang === 'hi' ? ' · चालू' : ' · Active') : ''}
                  </Text>
                  <Text style={textStyles.labelEn}>{v.rateCard.mandiName}</Text>
                </View>
                <Text style={textStyles.monoBold}>{isExpanded ? '▾' : '▸'}</Text>
              </Pressable>
              {isExpanded && (
                <View style={styles.versionDetail}>
                  <Text style={textStyles.labelEn}>
                    {dict.dar.rounding}: {v.rateCard.rounding}
                  </Text>
                  <RuledHeader
                    columns={[
                      { label: settings.uiLang === 'hi' ? 'कटौती' : 'Head', flex: 1.4 },
                      { label: dict.dar.colBasis, flex: 1 },
                      { label: dict.dar.rateLabel, flex: 0.8, align: 'right' },
                      { label: settings.uiLang === 'hi' ? 'वहन' : 'Bearer', flex: 0.7, align: 'right' },
                    ]}
                  />
                  {v.rateCard.heads.map((h) => {
                    const displayRate =
                      h.basis === 'per_bag_weight' || h.basis === 'flat_weight'
                        ? String(h.rate)
                        : String(h.rate / 100);
                    return (
                      <RuledRow key={h.key}>
                        <View style={styles.flex14}>
                          <Text style={[textStyles.body, !h.enabled && styles.muted]}>
                            {settings.uiLang === 'hi' ? h.labelHi : h.labelEn}
                          </Text>
                        </View>
                        <View style={styles.flex1}>
                          <Text style={textStyles.labelEn}>{h.basis}</Text>
                        </View>
                        <View style={styles.ovRateCol}>
                          <Text style={[textStyles.num, !h.enabled && styles.muted]}>
                            {h.enabled ? displayRate : '—'}
                          </Text>
                        </View>
                        <View style={styles.ovBtnCol}>
                          <Text style={[textStyles.labelEn, h.bearer === 'buyer' && styles.bearerTextBuyer]}>
                            {h.bearer === 'buyer' ? dict.dar.bearerBuyer : dict.dar.bearerFarmer}
                          </Text>
                        </View>
                      </RuledRow>
                    );
                  })}
                </View>
              )}
            </View>
          );
        })}
      </Panel>

      <PickerModal
        visible={basisPickerHeadIdx !== null}
        title={dict.dar.colBasis}
        options={basisOptions}
        selectedValue={basisPickerHeadIdx !== null ? draft.heads[basisPickerHeadIdx]?.basis : undefined}
        cancelLabel={dict.common.cancel}
        onSelect={(b) => {
          if (basisPickerHeadIdx !== null) updateHead(basisPickerHeadIdx, { basis: b });
          setBasisPickerHeadIdx(null);
        }}
        onClose={() => setBasisPickerHeadIdx(null)}
      />

      <PickerModal
        visible={customBasisPickerOpen}
        title={dict.dar.customBasis}
        options={basisOptions}
        selectedValue={customBasis}
        cancelLabel={dict.common.cancel}
        onSelect={(b) => {
          setCustomBasis(b);
          setCustomBasisPickerOpen(false);
        }}
        onClose={() => setCustomBasisPickerOpen(false)}
      />

      <PickerModal
        visible={ovCommodityPickerOpen}
        title={dict.dar.commodity}
        options={commodities.map((c) => ({
          value: c.key,
          label: settings.uiLang === 'hi' ? `${c.labelHi} (${c.labelEn})` : c.labelEn,
        }))}
        selectedValue={ovCommodity}
        cancelLabel={dict.common.cancel}
        onSelect={(c) => {
          setOvCommodity(c);
          setOvCommodityPickerOpen(false);
        }}
        onClose={() => setOvCommodityPickerOpen(false)}
      />

      <PickerModal
        visible={ovHeadPickerOpen}
        title={dict.dar.head}
        options={draft.heads.map((h) => ({
          value: h.key,
          label: settings.uiLang === 'hi' ? `${h.labelHi} (${h.labelEn})` : h.labelEn,
        }))}
        selectedValue={ovHead}
        searchable
        cancelLabel={dict.common.cancel}
        onSelect={(hk) => {
          setOvHead(hk);
          setOvHeadPickerOpen(false);
        }}
        onClose={() => setOvHeadPickerOpen(false)}
      />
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
    gap: gap.g4,
    paddingBottom: gap.g6,
  },
  gap1: {
    gap: gap.g1,
  },
  mb2: {
    marginBottom: gap.g2,
  },
  fieldsGrid: {
    gap: gap.g3,
    marginBottom: gap.g3,
  },
  roundingRow: {
    gap: gap.g1,
  },
  rowGap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: gap.g2,
    alignItems: 'flex-end',
  },
  flex1: {
    flex: 1,
    minWidth: 0,
  },
  flex12: {
    flex: 1.2,
    minWidth: 0,
  },
  muted: {
    color: colors.ink3,
  },
  fieldLabelGap: {
    marginBottom: gap.g1,
  },
  caret: {
    fontSize: 12,
    color: colors.ink2,
    marginLeft: gap.g1,
  },
  keycapPressed: {
    borderBottomWidth: 1,
    backgroundColor: colors.sheet,
  },
  headCard: {
    borderBottomWidth: 1,
    borderBottomColor: colors.rule,
    paddingVertical: gap.g3,
    gap: gap.g2,
  },
  headTop: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  headTitle: {
    flex: 1,
    minWidth: 0,
    paddingRight: gap.g2,
  },
  headControls: {
    flexDirection: 'row',
    gap: gap.g2,
    alignItems: 'center',
  },
  basisBtn: {
    flex: 1,
    minWidth: 0,
    minHeight: 48,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderWidth: 1,
    borderBottomWidth: 2,
    borderColor: colors.ruleStrong,
    borderRadius: radius.input,
    backgroundColor: colors.paper,
    paddingHorizontal: gap.g3,
  },
  basisText: {
    flex: 1,
    color: colors.ink,
  },
  rateField: {
    width: 82,
  },
  rateInput: {
    textAlign: 'right',
    paddingHorizontal: gap.g2,
  },
  bearerBtn: {
    width: 86,
    minHeight: 48,
    borderWidth: 1,
    borderBottomWidth: 2,
    borderColor: colors.ruleStrong,
    borderRadius: radius.input,
    backgroundColor: colors.paper,
    paddingHorizontal: gap.g2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  bearerBtnBuyer: {
    backgroundColor: colors.stampSoft,
    borderColor: colors.stampRule,
  },
  bearerText: {
    color: colors.ink,
    fontWeight: '600',
  },
  bearerTextBuyer: {
    color: colors.stamp,
  },
  lockedPill: {
    width: 86,
    minHeight: 48,
    borderWidth: 1,
    borderColor: colors.stampRule,
    borderRadius: radius.input,
    backgroundColor: colors.stampSoft,
    paddingHorizontal: gap.g2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  lockedPillText: {
    color: colors.stamp,
    fontWeight: '600',
  },
  lockReasonText: {
    fontSize: 12,
    lineHeight: 16,
  },
  selectBox: {
    minHeight: 50,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderWidth: 1,
    borderBottomWidth: 2,
    borderColor: colors.ruleStrong,
    borderRadius: radius.input,
    backgroundColor: colors.paper,
    paddingHorizontal: gap.g3,
    paddingVertical: gap.g1,
  },
  selectFieldBox: {
    minHeight: 50,
    borderWidth: 1,
    borderBottomWidth: 2,
    borderColor: colors.ruleStrong,
    borderRadius: radius.input,
    backgroundColor: colors.paper,
    paddingHorizontal: gap.g3,
    alignItems: 'center',
    justifyContent: 'center',
  },
  ovRateCol: {
    flex: 0.8,
    alignItems: 'flex-end',
  },
  ovBtnCol: {
    flex: 0.7,
    alignItems: 'flex-end',
  },
  versionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: gap.g2,
    paddingHorizontal: gap.g1,
    borderBottomWidth: 1,
    borderBottomColor: colors.rule,
    minHeight: 48,
  },
  versionDetail: {
    padding: gap.g2,
    backgroundColor: colors.sheet,
    borderRadius: radius.base,
    gap: gap.g1,
    marginBottom: gap.g2,
  },
  activeVersion: {
    color: colors.stamp,
  },
  flex14: {
    flex: 1.4,
    minWidth: 0,
  },
});
