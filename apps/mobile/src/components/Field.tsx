import React, { useCallback, useRef, useState } from 'react';
import {
  StyleSheet,
  Text,
  TextInput,
  View,
  type StyleProp,
  type TextInputProps,
  type ViewStyle,
} from 'react-native';
import { colors, fonts, gap, radius } from '../theme/tokens';
import { textStyles } from '../theme/typography';
import { useScrollFocusedIntoView, type MeasurableInput } from './KeyboardAwareScrollView';

interface FieldProps extends TextInputProps {
  label?: string;
  containerStyle?: StyleProp<ViewStyle>;
  mono?: boolean;
  invalid?: boolean;
}

export const Field = React.forwardRef<React.ComponentRef<typeof TextInput>, FieldProps>(function Field(
  { label, containerStyle, style, mono = false, invalid = false, editable, onFocus, onBlur, ...rest },
  ref,
) {
  const [focused, setFocused] = useState(false);
  const internalRef = useRef<React.ComponentRef<typeof TextInput>>(null);
  const scrollFocusedIntoView = useScrollFocusedIntoView();
  const disabled = editable === false;

  const setCombinedRef = useCallback(
    (node: React.ComponentRef<typeof TextInput> | null) => {
      internalRef.current = node;
      if (typeof ref === 'function') {
        ref(node);
      } else if (ref) {
        ref.current = node;
      }
    },
    [ref],
  );

  return (
    <View style={containerStyle}>
      {label ? <Text style={[textStyles.labelEn, styles.label]}>{label}</Text> : null}
      <View
        style={[
          styles.bezel,
          disabled && styles.bezelDisabled,
          focused && !disabled && styles.bezelFocused,
          invalid && !disabled && styles.bezelInvalid,
        ]}
      >
        <TextInput
          ref={setCombinedRef}
          editable={editable}
          placeholderTextColor={colors.ink3}
          selectionColor={colors.ink}
          underlineColorAndroid="transparent"
          onFocus={(e) => {
            setFocused(true);
            scrollFocusedIntoView(internalRef.current as unknown as MeasurableInput | null);
            onFocus?.(e);
          }}
          onBlur={(e) => {
            setFocused(false);
            onBlur?.(e);
          }}
          style={[
            styles.input,
            mono && styles.mono,
            focused && !disabled && styles.inputFocused,
            invalid && !disabled && styles.inputInvalid,
            disabled && styles.inputDisabled,
            style,
          ]}
          {...rest}
        />
      </View>
    </View>
  );
});

const styles = StyleSheet.create({
  label: {
    marginBottom: gap.g1,
  },
  bezel: {
    backgroundColor: colors.paper,
    borderWidth: 1,
    borderColor: colors.rule,
    borderRadius: radius.input + 2,
    padding: 2,
  },
  bezelFocused: {
    backgroundColor: colors.mark,
    borderColor: colors.ruleStrong,
  },
  bezelInvalid: {
    backgroundColor: colors.stampSoft,
    borderColor: colors.stampRule,
  },
  bezelDisabled: {
    backgroundColor: 'transparent',
    borderWidth: 0,
    padding: 0,
  },
  input: {
    backgroundColor: colors.printBg,
    borderWidth: 1,
    borderColor: colors.ruleStrong,
    borderRadius: radius.input,
    minHeight: 44,
    paddingHorizontal: gap.g3,
    paddingVertical: gap.g2,
    fontFamily: fonts.sans,
    fontSize: 16,
    lineHeight: 24,
    color: colors.ink,
  },
  inputFocused: {
    borderWidth: 1.5,
    borderColor: colors.ink,
  },
  inputInvalid: {
    borderWidth: 1.5,
    borderColor: colors.stamp,
  },
  inputDisabled: {
    backgroundColor: colors.paper,
    borderColor: colors.rule,
    color: colors.ink3,
  },
  mono: {
    fontFamily: fonts.mono,
    fontVariant: ['tabular-nums'],
  },
});
