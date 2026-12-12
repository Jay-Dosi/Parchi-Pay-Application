import React, { useCallback, useRef, useState } from 'react';
import {
  Pressable,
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
import { EyeIcon, EyeOffIcon } from './Icons';
import { useScrollFocusedIntoView, type MeasurableInput } from './KeyboardAwareScrollView';

interface FieldProps extends TextInputProps {
  label?: string;
  containerStyle?: StyleProp<ViewStyle>;
  mono?: boolean;
  invalid?: boolean;
}

export const Field = React.forwardRef<React.ComponentRef<typeof TextInput>, FieldProps>(function Field(
  { label, containerStyle, style, mono = false, invalid = false, editable, onFocus, onBlur, secureTextEntry, ...rest },
  ref,
) {
  const [focused, setFocused] = useState(false);
  const [hidden, setHidden] = useState(secureTextEntry ?? false);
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
          secureTextEntry && styles.bezelRow,
        ]}
      >
        <TextInput
          ref={setCombinedRef}
          editable={editable}
          placeholderTextColor={colors.ink3}
          selectionColor={colors.ink}
          underlineColorAndroid="transparent"
          secureTextEntry={hidden}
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
            secureTextEntry && styles.inputFlex,
            mono && styles.mono,
            focused && !disabled && styles.inputFocused,
            invalid && !disabled && styles.inputInvalid,
            disabled && styles.inputDisabled,
            style,
          ]}
          {...rest}
        />
        {secureTextEntry ? (
          <Pressable
            onPress={() => setHidden((h) => !h)}
            accessibilityRole="button"
            accessibilityLabel={hidden ? 'Show password' : 'Hide password'}
            hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
            style={styles.eyeBtn}
          >
            {hidden ? <EyeIcon size={18} color={colors.ink3} /> : <EyeOffIcon size={18} color={colors.ink3} />}
          </Pressable>
        ) : null}
      </View>
    </View>
  );
});

const styles = StyleSheet.create({
  label: {
    marginBottom: gap.g1,
  },
  bezel: {
    borderWidth: 1,
    borderColor: colors.rule,
    borderRadius: radius.input,
    backgroundColor: colors.printBg,
  },
  bezelFocused: {
    borderColor: colors.ink,
    borderWidth: 1.5,
    backgroundColor: colors.mark,
  },
  bezelInvalid: {
    borderColor: colors.stamp,
    borderWidth: 1.5,
    backgroundColor: colors.stampSoft,
  },
  bezelDisabled: {
    borderWidth: 0,
    backgroundColor: 'transparent',
  },
  input: {
    backgroundColor: 'transparent',
    borderWidth: 0,
    borderRadius: radius.input,
    minHeight: 44,
    paddingHorizontal: gap.g3,
    paddingVertical: gap.g2,
    fontFamily: fonts.sans,
    fontSize: 16,
    lineHeight: 24,
    color: colors.ink,
  },
  inputFocused: {},
  inputInvalid: {},
  inputDisabled: {
    color: colors.ink3,
  },
  bezelRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  inputFlex: {
    flex: 1,
  },
  eyeBtn: {
    paddingHorizontal: gap.g3,
    justifyContent: 'center',
    alignSelf: 'stretch',
  },
  mono: {
    fontFamily: fonts.mono,
    fontVariant: ['tabular-nums'],
  },
});
