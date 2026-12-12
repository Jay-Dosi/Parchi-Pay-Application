import React, { useCallback, useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import * as LocalAuthentication from 'expo-local-authentication';
import { getAndroidDict } from '../i18n';
import { colors, gap, radius } from '../theme/tokens';
import { textStyles } from '../theme/typography';
import { Button } from './Button';
import { LockIcon } from './Icons';

interface AppLockGateProps {
  uiLang: 'hi' | 'en';
  onUnlocked: () => void;
}

export function AppLockGate({ uiLang, onUnlocked }: AppLockGateProps) {
  const adict = getAndroidDict(uiLang);
  const [errorMsg, setErrorMsg] = useState('');
  const [busy, setBusy] = useState(false);

  const attemptUnlock = useCallback(async () => {
    setBusy(true);
    setErrorMsg('');
    try {
      const hasHardware = await LocalAuthentication.hasHardwareAsync();
      const enrolled = await LocalAuthentication.isEnrolledAsync();
      if (!hasHardware || !enrolled) {
        onUnlocked();
        return;
      }
      const res = await LocalAuthentication.authenticateAsync({
        promptMessage: adict.appLockPrompt,
        cancelLabel: uiLang === 'hi' ? 'रद्द करें' : 'Cancel',
        disableDeviceFallback: false,
      });
      if (res.success) {
        onUnlocked();
      } else {
        setErrorMsg(adict.appLockFailed);
      }
    } catch {
      setErrorMsg(adict.appLockFailed);
    } finally {
      setBusy(false);
    }
  }, [adict.appLockFailed, adict.appLockPrompt, onUnlocked, uiLang]);

  useEffect(() => {
    void attemptUnlock();
  }, [attemptUnlock]);

  return (
    <View style={styles.container}>
      <View style={styles.card}>
        <LockIcon size={32} color={colors.stamp} />
        <Text style={textStyles.labelHi}>{adict.appLockTitle}</Text>
        <Text style={textStyles.small}>{adict.appLockPrompt}</Text>
        {errorMsg ? <Text style={[textStyles.small, styles.error]}>{errorMsg}</Text> : null}
        <Button
          title={adict.appLockUnlock}
          variant="primary"
          disabled={busy}
          onPress={() => void attemptUnlock()}
        />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.paper,
    alignItems: 'center',
    justifyContent: 'center',
    padding: gap.g5,
  },
  card: {
    width: '100%',
    maxWidth: 360,
    backgroundColor: colors.sheet,
    borderWidth: 1,
    borderColor: colors.ruleStrong,
    borderRadius: radius.panel,
    padding: gap.g5,
    alignItems: 'center',
    gap: gap.g3,
  },
  error: {
    color: colors.stamp,
    textAlign: 'center',
  },
});
