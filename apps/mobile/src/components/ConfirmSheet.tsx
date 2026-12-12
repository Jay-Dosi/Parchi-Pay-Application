import React from 'react';
import { Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { formatINR, formatWeightQuintals } from '@parchi/core';
import type { Dict } from '../i18n';
import { colors, gap, radius } from '../theme/tokens';
import { textStyles } from '../theme/typography';
import { Button } from './Button';

interface ConfirmSheetProps {
  visible: boolean;
  dict: Dict;
  grams: number;
  bhavPaise: number;
  payablePaise: number;
  busy: boolean;
  warningNote?: string;
  onReadBack?: () => void;
  onConfirm: () => void;
  onCancel: () => void;
}

export function ConfirmSheet({
  visible,
  dict,
  grams,
  bhavPaise,
  payablePaise,
  busy,
  warningNote,
  onReadBack,
  onConfirm,
  onCancel,
}: ConfirmSheetProps) {
  return (
    <Modal
      visible={visible}
      transparent
      animationType="none"
      onRequestClose={onCancel}
    >
      <Pressable style={styles.backdrop} onPress={onCancel}>
        <Pressable style={styles.sheet} onPress={() => {}}>
          <Text style={textStyles.bodyBold}>{dict.aaj.confirmAsk}</Text>
          <Text style={[textStyles.monoBold, styles.figures]}>
            {formatWeightQuintals(grams)} · {formatINR(bhavPaise)}/q · {formatINR(payablePaise)}
          </Text>
          {warningNote ? <Text style={textStyles.warnText}>{warningNote}</Text> : null}
          {onReadBack && (
            <Button
              title={dict.aaj.sunao}
              variant="secondary"
              size="sm"
              onPress={onReadBack}
            />
          )}
          <View style={styles.actions}>
            <Button
              title={busy ? '…' : dict.aaj.confirmYes}
              variant="primary"
              disabled={busy}
              onPress={onConfirm}
              style={styles.actionBtn}
            />
            <Button
              title={dict.aaj.confirmChange}
              variant="secondary"
              onPress={onCancel}
              style={styles.actionBtn}
            />
          </View>
        </Pressable>
      </Pressable>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: colors.backdrop,
    justifyContent: 'flex-end',
  },
  sheet: {
    backgroundColor: colors.sheet,
    borderTopWidth: 2,
    borderColor: colors.ruleStrong,
    borderTopLeftRadius: radius.panel,
    borderTopRightRadius: radius.panel,
    padding: gap.g5,
    gap: gap.g3,
  },
  figures: {
    fontSize: 16,
    lineHeight: 24,
    color: colors.ink,
  },
  actions: {
    flexDirection: 'row',
    gap: gap.g2,
    marginTop: gap.g2,
  },
  actionBtn: {
    flex: 1,
  },
});
