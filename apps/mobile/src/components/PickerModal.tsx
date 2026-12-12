import React, { useMemo, useState } from 'react';
import { FlatList, Modal, Pressable, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { useKeyboardInset } from '../hooks/useKeyboardInset';
import { colors, gap, radius } from '../theme/tokens';
import { textStyles } from '../theme/typography';
import { Button } from './Button';
import { Field } from './Field';

export interface PickerOption<T extends string = string> {
  value: T;
  label: string;
  sublabel?: string;
}

interface PickerModalProps<T extends string = string> {
  visible: boolean;
  title: string;
  options: Array<PickerOption<T>>;
  selectedValue?: T;
  searchable?: boolean;
  searchPlaceholder?: string;
  cancelLabel: string;
  onSelect: (value: T) => void;
  onClose: () => void;
}

export function PickerModal<T extends string = string>({
  visible,
  title,
  options,
  selectedValue,
  searchable = false,
  searchPlaceholder = 'Search…',
  cancelLabel,
  onSelect,
  onClose,
}: PickerModalProps<T>) {
  const [query, setQuery] = useState('');
  const keyboardHeight = useKeyboardInset();
  const { height: windowHeight } = useWindowDimensions();

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return options;
    return options.filter(
      (o) =>
        o.label.toLowerCase().includes(q) ||
        (o.sublabel && o.sublabel.toLowerCase().includes(q)),
    );
  }, [options, query]);

  const sheetMaxHeight =
    keyboardHeight > 0
      ? Math.max(220, windowHeight - keyboardHeight - 48)
      : Math.round(windowHeight * 0.78);

  return (
    <Modal visible={visible} transparent animationType="none" onRequestClose={onClose}>
      <Pressable
        style={[styles.backdrop, keyboardHeight > 0 && { paddingBottom: keyboardHeight }]}
        onPress={onClose}
      >
        <Pressable style={[styles.sheet, { maxHeight: sheetMaxHeight }]} onPress={() => {}}>
          <View style={styles.header}>
            <Text style={textStyles.labelHi}>{title}</Text>
            <Button title={cancelLabel} variant="ghost" size="sm" onPress={onClose} />
          </View>

          {searchable && (
            <Field
              placeholder={searchPlaceholder}
              value={query}
              onChangeText={setQuery}
              containerStyle={styles.searchBox}
            />
          )}

          <FlatList
            data={filtered}
            keyExtractor={(item) => item.value}
            style={styles.list}
            keyboardShouldPersistTaps="handled"
            renderItem={({ item }) => {
              const active = item.value === selectedValue;
              return (
                <Pressable
                  accessibilityRole="button"
                  onPress={() => {
                    setQuery('');
                    onSelect(item.value);
                  }}
                  style={[styles.row, active && styles.rowActive]}
                >
                  <Text style={[textStyles.body, active && styles.rowActiveText]}>{item.label}</Text>
                  {item.sublabel ? (
                    <Text style={textStyles.labelEn}>{item.sublabel}</Text>
                  ) : null}
                </Pressable>
              );
            }}
          />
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
    padding: gap.g4,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderBottomWidth: 1,
    borderBottomColor: colors.rule,
    paddingBottom: gap.g2,
    marginBottom: gap.g3,
  },
  searchBox: {
    marginBottom: gap.g2,
  },
  list: {
    flexGrow: 0,
  },
  row: {
    minHeight: 48,
    paddingVertical: gap.g2,
    paddingHorizontal: gap.g3,
    borderBottomWidth: 1,
    borderBottomColor: colors.rule,
    justifyContent: 'center',
  },
  rowActive: {
    backgroundColor: colors.paper,
  },
  rowActiveText: {
    color: colors.stamp,
  },
});
