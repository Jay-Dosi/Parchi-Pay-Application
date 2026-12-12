import React, { useEffect, useState } from 'react';
import { AccessibilityInfo, StyleSheet, Text, View } from 'react-native';
import { SafeAreaProvider, useSafeAreaInsets } from 'react-native-safe-area-context';
import { useFonts } from 'expo-font';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import {
  IBMPlexMono_400Regular,
  IBMPlexMono_600SemiBold,
} from '@expo-google-fonts/ibm-plex-mono';
import {
  IBMPlexSansDevanagari_400Regular,
  IBMPlexSansDevanagari_600SemiBold,
} from '@expo-google-fonts/ibm-plex-sans-devanagari';
import { NotoSerifDevanagari_600SemiBold } from '@expo-google-fonts/noto-serif-devanagari';
import { AppLockGate } from './components/AppLockGate';
import { Banner } from './components/Banner';
import { AppNavigator } from './navigation/AppNavigator';
import { AuthScreen } from './screens/auth/AuthScreen';
import { AppStateProvider, useAppState } from './state/AppStateContext';
import { colors, gap, radius } from './theme/tokens';
import { textStyles } from './theme/typography';

void SplashScreen.preventAutoHideAsync().catch(() => {});

function RootContent() {
  const { ready, runtimeGuard, initError, boot, locked, setLocked, authAccount, toastMessage } = useAppState();
  const insets = useSafeAreaInsets();
  const [reduceMotion, setReduceMotion] = useState(false);

  const [fontsLoaded] = useFonts({
    IBMPlexSansDevanagari_400Regular,
    IBMPlexSansDevanagari_600SemiBold,
    IBMPlexMono_400Regular,
    IBMPlexMono_600SemiBold,
    NotoSerifDevanagari_600SemiBold,
  });

  useEffect(() => {
    void AccessibilityInfo.isReduceMotionEnabled().then(setReduceMotion).catch(() => {});
  }, []);

  useEffect(() => {
    if (ready && fontsLoaded) {
      void SplashScreen.hideAsync().catch(() => {});
    }
  }, [ready, fontsLoaded]);

  if (!ready || !fontsLoaded) {
    return <View style={styles.splashHold} />;
  }

  if (!runtimeGuard.ok || initError) {
    return (
      <View style={[styles.errorScreen, { paddingTop: Math.max(insets.top, gap.g6) }]}>
        <Text style={textStyles.labelHi}>Parchi-Pay Startup Error</Text>
        <Banner variant="stamp">
          {initError ?? runtimeGuard.errorMessage ?? 'Runtime guard failed'}
        </Banner>
        {runtimeGuard.checks.map((c) => (
          <Text key={c.name} style={textStyles.mono}>
            {c.pass ? 'PASS' : 'FAIL'}: {c.name}
          </Text>
        ))}
      </View>
    );
  }

  if (!authAccount) {
    return (
      <View style={styles.root}>
        <AuthScreen />
        {toastMessage ? (
          <View
            pointerEvents="none"
            accessibilityLiveRegion="polite"
            style={[
              styles.toast,
              { bottom: Math.max(insets.bottom + 24, 28) },
              reduceMotion && styles.toastStatic,
            ]}
          >
            <Text style={styles.toastText}>{toastMessage}</Text>
          </View>
        ) : null}
      </View>
    );
  }

  if (locked) {
    return (
      <AppLockGate
        uiLang={boot.settings.uiLang}
        onUnlocked={() => setLocked(false)}
      />
    );
  }

  return (
    <View style={styles.root}>
      <AppNavigator />
      {toastMessage ? (
        <View
          pointerEvents="none"
          accessibilityLiveRegion="polite"
          style={[
            styles.toast,
            { bottom: Math.max(insets.bottom + 72, 80) },
            reduceMotion && styles.toastStatic,
          ]}
        >
          <Text style={styles.toastText}>{toastMessage}</Text>
        </View>
      ) : null}
    </View>
  );
}

export default function App() {
  return (
    <SafeAreaProvider>
      <StatusBar style="dark" />
      <AppStateProvider>
        <RootContent />
      </AppStateProvider>
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: colors.paper,
  },
  splashHold: {
    flex: 1,
    backgroundColor: colors.paper,
  },
  errorScreen: {
    flex: 1,
    backgroundColor: colors.paper,
    padding: gap.g5,
    gap: gap.g3,
  },
  toast: {
    position: 'absolute',
    left: gap.g4,
    right: gap.g4,
    backgroundColor: colors.ink,
    borderRadius: radius.base,
    paddingVertical: gap.g2,
    paddingHorizontal: gap.g4,
    alignItems: 'center',
  },
  toastStatic: {
    opacity: 1,
  },
  toastText: {
    color: colors.sheet,
    fontSize: 14,
    lineHeight: 20,
  },
});
