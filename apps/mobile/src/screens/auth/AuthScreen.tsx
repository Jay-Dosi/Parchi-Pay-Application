import React, { useEffect, useRef, useState } from 'react';
import {
  AccessibilityInfo,
  Animated,
  Easing,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Banner } from '../../components/Banner';
import { Button } from '../../components/Button';
import { Field } from '../../components/Field';
import { KeyboardAwareScrollView } from '../../components/KeyboardAwareScrollView';
import { DEMO_ACCOUNT_PHONE, DEMO_ACCOUNT_PIN } from '../../data/repo/auth';
import { useAppState } from '../../state/AppStateContext';
import { colors, fonts, gap, radius } from '../../theme/tokens';
import { textStyles } from '../../theme/typography';

function MiniParchiBadge({ isHi }: { isHi: boolean }) {
  const slideAnim = useRef(new Animated.Value(0)).current;
  const stampAnim = useRef(new Animated.Value(0)).current;
  const [reduceMotion, setReduceMotion] = useState(false);

  useEffect(() => {
    let mounted = true;
    void AccessibilityInfo.isReduceMotionEnabled()
      .then((enabled) => {
        if (mounted) setReduceMotion(enabled);
      })
      .catch(() => {});
    return () => {
      mounted = false;
    };
  }, []);

  useEffect(() => {
    if (reduceMotion) {
      slideAnim.setValue(1);
      stampAnim.setValue(1);
      return;
    }

    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(slideAnim, {
          toValue: 0,
          duration: 0,
          useNativeDriver: true,
        }),
        Animated.timing(stampAnim, {
          toValue: 0,
          duration: 0,
          useNativeDriver: true,
        }),
        Animated.timing(slideAnim, {
          toValue: 1,
          duration: 1050,
          easing: Easing.out(Easing.cubic),
          useNativeDriver: true,
        }),
        Animated.timing(stampAnim, {
          toValue: 1,
          duration: 300,
          easing: Easing.out(Easing.back(1.4)),
          useNativeDriver: true,
        }),
        Animated.delay(1500),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [reduceMotion, slideAnim, stampAnim]);

  const slipTranslateY = slideAnim.interpolate({
    inputRange: [0, 1],
    outputRange: [-26, 0],
  });

  const stampScale = stampAnim.interpolate({
    inputRange: [0, 1],
    outputRange: [0.65, 1],
  });

  return (
    <View style={styles.printerUnit} accessible={false}>
      <View style={styles.printerSlot} />
      <View style={styles.printerMask}>
        <Animated.View
          style={[
            styles.miniSlip,
            {
              opacity: slideAnim,
              transform: [{ translateY: slipTranslateY }],
            },
          ]}
        >
          <View style={styles.miniSlipLineStrong} />
          <View style={styles.miniSlipLine} />
          <View style={styles.miniSlipLineShort} />
          <Animated.View
            style={[
              styles.miniSeal,
              {
                opacity: stampAnim,
                transform: [{ scale: stampScale }],
              },
            ]}
          >
            <Text style={styles.miniSealText}>{isHi ? 'पक्की' : 'OK'}</Text>
          </Animated.View>
        </Animated.View>
      </View>
    </View>
  );
}

export function AuthScreen() {
  const insets = useSafeAreaInsets();
  const { boot, patchSettings, signIn, signUp, signInDemo, showToast } = useAppState();
  const isHi = boot.settings.uiLang === 'hi';

  const [mode, setMode] = useState<'login' | 'signup'>('login');
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [name, setName] = useState('');
  const [firmName, setFirmName] = useState('');
  const [mandiName, setMandiName] = useState('Indore Mandi');
  const [showPassword, setShowPassword] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [busy, setBusy] = useState(false);

  const scrollRef = useRef<React.ComponentRef<typeof ScrollView>>(null);
  const phoneRef = useRef<React.ComponentRef<typeof TextInput>>(null);
  const firmRef = useRef<React.ComponentRef<typeof TextInput>>(null);
  const mandiRef = useRef<React.ComponentRef<typeof TextInput>>(null);
  const passwordRef = useRef<React.ComponentRef<typeof TextInput>>(null);
  const confirmPasswordRef = useRef<React.ComponentRef<typeof TextInput>>(null);

  function scrollBottomFieldIntoView() {
    setTimeout(() => {
      scrollRef.current?.scrollToEnd({ animated: true });
    }, 120);
  }

  async function handleLogin() {
    setErrorMsg('');
    setBusy(true);
    try {
      const acct = await signIn({ phone, password });
      showToast(isHi ? `स्वागत है, ${acct.name}` : `Welcome back, ${acct.name}`);
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : isHi
            ? 'मोबाइल नंबर या पासवर्ड गलत है'
            : 'Invalid mobile number or password',
      );
    } finally {
      setBusy(false);
    }
  }

  async function handleSignUp() {
    setErrorMsg('');
    if (password !== confirmPassword) {
      setErrorMsg(isHi ? 'दोनों पासवर्ड मेल नहीं खा रहे' : 'Passwords do not match');
      return;
    }
    setBusy(true);
    try {
      const acct = await signUp({
        name,
        phone,
        firmNameHi: firmName,
        firmNameEn: firmName,
        mandiName,
        password,
      });
      showToast(isHi ? `खाता बन गया: ${acct.firmNameHi}` : `Account created: ${acct.firmNameEn}`);
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : isHi
            ? 'खाता बनाने में समस्या आई'
            : 'Could not create account',
      );
    } finally {
      setBusy(false);
    }
  }

  async function handleDemoAccess() {
    setErrorMsg('');
    setBusy(true);
    try {
      const acct = await signInDemo();
      showToast(isHi ? `डेमो खाता खुला: ${acct.firmNameHi}` : `Signed in to ${acct.firmNameEn}`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Demo sign-in failed');
    } finally {
      setBusy(false);
    }
  }

  function switchMode(next: 'login' | 'signup') {
    setMode(next);
    setErrorMsg('');
  }

  return (
    <KeyboardAvoidingView
      style={styles.root}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      <KeyboardAwareScrollView
        ref={scrollRef}
        contentContainerStyle={[
          styles.scrollContent,
          {
            paddingTop: Math.max(insets.top + gap.g5, gap.g6),
            paddingBottom: Math.max(insets.bottom + gap.g5, gap.g6),
          },
        ]}
        showsVerticalScrollIndicator
      >
        <View style={styles.cardWrap}>
          {/* Center-top unboxed brand header with animated Parchi emblem */}
          <View style={styles.brandHero}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Switch language"
              onPress={() => {
                const nextUiLang = isHi ? 'en' : 'hi';
                void patchSettings({
                  uiLang: nextUiLang,
                  speechLang: nextUiLang === 'hi' ? 'hi-IN' : 'en-IN',
                });
              }}
              style={({ pressed }) => [styles.langPill, pressed && styles.langPillPressed]}
            >
              <Text style={textStyles.monoBold}>{isHi ? 'EN' : 'हिन्दी'}</Text>
            </Pressable>
            <MiniParchiBadge isHi={isHi} />
            <Text style={styles.brandHi}>पर्ची-पे</Text>
            <Text style={styles.brandSub}>BOLI · HISAAB · BHAROSA</Text>
          </View>

          {/* Single clean form sheet */}
          <View style={styles.formSheet}>
            {/* Clean underline tabs */}
            <View style={styles.modeTabs}>
              <Pressable
                accessibilityRole="tab"
                accessibilityState={{ selected: mode === 'login' }}
                onPress={() => switchMode('login')}
                style={[styles.modeTab, mode === 'login' && styles.modeTabActive]}
              >
                <Text style={mode === 'login' ? styles.modeTabTextActive : styles.modeTabText}>
                  {isHi ? 'लॉग इन' : 'Login'}
                </Text>
              </Pressable>
              <Pressable
                accessibilityRole="tab"
                accessibilityState={{ selected: mode === 'signup' }}
                onPress={() => switchMode('signup')}
                style={[styles.modeTab, mode === 'signup' && styles.modeTabActive]}
              >
                <Text style={mode === 'signup' ? styles.modeTabTextActive : styles.modeTabText}>
                  {isHi ? 'नया खाता (Sign Up)' : 'Sign Up'}
                </Text>
              </Pressable>
            </View>

            <Text style={styles.sheetSubtitle}>
              {mode === 'login'
                ? isHi
                  ? 'अपने मोबाइल नंबर और पिन से प्रवेश करें'
                  : 'Sign in with your mobile number & PIN'
                : isHi
                  ? 'ऑफ़लाइन खाता 30 सेकंड में तैयार'
                  : 'Create an offline trader account on this device'}
            </Text>

            {errorMsg ? (
              <Banner variant="stamp" style={styles.mb3}>
                {errorMsg}
              </Banner>
            ) : null}

            <View style={styles.formStack}>
              {mode === 'signup' && (
                <Field
                  label={isHi ? 'प्रोप्राइटर / आपका नाम *' : 'Proprietor / Full Name *'}
                  value={name}
                  onChangeText={setName}
                  placeholder={isHi ? 'जैसे: रामेश्वर पाटीदार' : 'e.g. Rameshwar Patidar'}
                  returnKeyType="next"
                  onSubmitEditing={() => phoneRef.current?.focus()}
                />
              )}

              <Field
                ref={phoneRef}
                label={isHi ? 'मोबाइल नंबर (10 अंक) *' : 'Mobile Number (10 digits) *'}
                value={phone}
                onChangeText={setPhone}
                placeholder="9826011001"
                keyboardType="phone-pad"
                maxLength={12}
                mono
                returnKeyType="next"
                onSubmitEditing={() =>
                  mode === 'signup' ? firmRef.current?.focus() : passwordRef.current?.focus()
                }
              />

              {mode === 'signup' && (
                <>
                  <Field
                    ref={firmRef}
                    label={isHi ? 'आढ़त / फर्म का नाम *' : 'Firm / Shop Name *'}
                    value={firmName}
                    onChangeText={setFirmName}
                    placeholder={isHi ? 'जैसे: श्री गणेश आढ़त' : 'e.g. Sri Ganesh Aadhat'}
                    returnKeyType="next"
                    onSubmitEditing={() => mandiRef.current?.focus()}
                  />
                  <Field
                    ref={mandiRef}
                    label={isHi ? 'मंडी का नाम' : 'Mandi Name'}
                    value={mandiName}
                    onChangeText={setMandiName}
                    placeholder="Indore Mandi"
                    returnKeyType="next"
                    onSubmitEditing={() => passwordRef.current?.focus()}
                  />
                </>
              )}

              <Field
                ref={passwordRef}
                label={isHi ? 'पासवर्ड / पिन (कम से कम 4 अक्षर) *' : 'Password / PIN (min 4 chars) *'}
                value={password}
                onChangeText={setPassword}
                placeholder="••••"
                secureTextEntry={!showPassword}
                autoCapitalize="none"
                mono
                returnKeyType={mode === 'signup' ? 'next' : 'done'}
                onFocus={mode === 'signup' ? scrollBottomFieldIntoView : undefined}
                onSubmitEditing={() => {
                  if (mode === 'signup') {
                    confirmPasswordRef.current?.focus();
                  } else {
                    void handleLogin();
                  }
                }}
              />

              {mode === 'signup' && (
                <Field
                  ref={confirmPasswordRef}
                  label={isHi ? 'पासवर्ड दोबारा लिखें *' : 'Confirm Password / PIN *'}
                  value={confirmPassword}
                  onChangeText={setConfirmPassword}
                  placeholder="••••"
                  secureTextEntry={!showPassword}
                  autoCapitalize="none"
                  mono
                  returnKeyType="done"
                  onFocus={scrollBottomFieldIntoView}
                  onSubmitEditing={() => void handleSignUp()}
                />
              )}

              <View style={styles.helperRow}>
                <Pressable
                  accessibilityRole="button"
                  onPress={() => setShowPassword((v) => !v)}
                  style={styles.helperHit}
                >
                  <Text style={styles.mutedLinkText}>
                    {showPassword
                      ? isHi
                        ? 'पासवर्ड छुपाएँ'
                        : 'Hide password'
                      : isHi
                        ? 'पासवर्ड देखें'
                        : 'Show password'}
                  </Text>
                </Pressable>
                <Pressable
                  accessibilityRole="button"
                  onPress={() => switchMode(mode === 'login' ? 'signup' : 'login')}
                  style={styles.helperHit}
                >
                  <Text style={styles.linkText}>
                    {mode === 'login'
                      ? isHi
                        ? 'नया खाता बनाएँ →'
                        : 'New here? Sign Up →'
                      : isHi
                        ? 'पहले से खाता है? लॉग इन →'
                        : 'Have an account? Login →'}
                  </Text>
                </Pressable>
              </View>

              <Button
                title={
                  busy
                    ? '…'
                    : mode === 'login'
                      ? isHi
                        ? 'लॉग इन करें'
                        : 'Sign In'
                      : isHi
                        ? 'खाता बनाएँ और शुरू करें'
                        : 'Create Account & Continue'
                }
                variant="primary"
                disabled={busy}
                onPress={() => void (mode === 'login' ? handleLogin() : handleSignUp())}
              />
            </View>
          </View>

          {/* Clean unboxed Demo Quick Access footer */}
          <View style={styles.demoFooter}>
            <Text style={[textStyles.small, styles.demoHint]}>
              {isHi
                ? `डेमो खाता: ${DEMO_ACCOUNT_PHONE} · पिन ${DEMO_ACCOUNT_PIN}`
                : `Demo account: ${DEMO_ACCOUNT_PHONE} · PIN ${DEMO_ACCOUNT_PIN}`}
            </Text>
            <Button
              title={isHi ? 'डेमो खाता खोलें' : 'Continue with Demo Account'}
              variant="secondary"
              disabled={busy}
              onPress={() => void handleDemoAccess()}
              style={styles.demoBtn}
            />
          </View>
        </View>
      </KeyboardAwareScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: colors.paper,
  },
  scrollContent: {
    flexGrow: 1,
    justifyContent: 'flex-start',
    paddingHorizontal: gap.g4,
  },
  cardWrap: {
    width: '100%',
    maxWidth: 440,
    alignSelf: 'center',
    gap: gap.g4,
  },
  brandHero: {
    position: 'relative',
    alignItems: 'center',
    justifyContent: 'center',
    paddingTop: gap.g1,
    gap: gap.g1,
  },
  brandHi: {
    fontFamily: fonts.serifBold,
    fontSize: 32,
    lineHeight: 48,
    paddingTop: 4,
    textAlign: 'center',
    color: colors.ink,
  },
  brandSub: {
    fontFamily: fonts.monoBold,
    fontSize: 11,
    lineHeight: 16,
    letterSpacing: 0.8,
    textAlign: 'center',
    color: colors.stamp,
  },
  langPill: {
    position: 'absolute',
    top: 0,
    right: 0,
    zIndex: 2,
    borderWidth: 1,
    borderBottomWidth: 2,
    borderColor: colors.ruleStrong,
    backgroundColor: colors.sheet,
    borderRadius: radius.input,
    paddingHorizontal: gap.g3,
    paddingVertical: gap.g2,
    minHeight: 40,
    minWidth: 50,
    alignItems: 'center',
    justifyContent: 'center',
  },
  langPillPressed: {
    borderBottomWidth: 1,
    backgroundColor: colors.stampSoft,
  },
  printerUnit: {
    width: 54,
    alignItems: 'center',
    flexShrink: 0,
  },
  printerSlot: {
    width: 50,
    height: 6,
    backgroundColor: colors.ink,
    borderRadius: radius.base,
  },
  printerMask: {
    width: 48,
    height: 54,
    overflow: 'hidden',
    alignItems: 'center',
    paddingTop: 2,
  },
  miniSlip: {
    width: 42,
    backgroundColor: colors.sheet,
    borderWidth: 1,
    borderColor: colors.ruleStrong,
    borderRadius: radius.base,
    padding: 5,
    gap: 3,
  },
  miniSlipLineStrong: {
    height: 3,
    width: '85%',
    backgroundColor: colors.ink,
    borderRadius: 2,
  },
  miniSlipLine: {
    height: 2,
    width: '95%',
    backgroundColor: colors.ink3,
    borderRadius: 2,
  },
  miniSlipLineShort: {
    height: 2,
    width: '65%',
    backgroundColor: colors.ink3,
    borderRadius: 2,
  },
  miniSeal: {
    alignSelf: 'flex-end',
    marginTop: 1,
    paddingHorizontal: 3,
    borderWidth: 1,
    borderColor: colors.stamp,
    backgroundColor: colors.stampSoft,
    borderRadius: 2,
  },
  miniSealText: {
    fontFamily: fonts.sansBold,
    fontSize: 7,
    lineHeight: 10,
    color: colors.stamp,
  },
  formSheet: {
    backgroundColor: colors.sheet,
    borderWidth: 1,
    borderColor: colors.rule,
    borderRadius: radius.panel,
    padding: gap.g5,
  },
  modeTabs: {
    flexDirection: 'row',
    borderBottomWidth: 1,
    borderBottomColor: colors.rule,
    marginBottom: gap.g3,
  },
  modeTab: {
    flex: 1,
    minHeight: 44,
    alignItems: 'center',
    justifyContent: 'center',
    paddingBottom: gap.g2,
    borderBottomWidth: 2,
    borderBottomColor: 'transparent',
  },
  modeTabActive: {
    borderBottomColor: colors.stamp,
  },
  modeTabText: {
    fontFamily: fonts.sansBold,
    fontSize: 15,
    color: colors.ink3,
  },
  modeTabTextActive: {
    fontFamily: fonts.sansBold,
    fontSize: 15,
    color: colors.stamp,
  },
  sheetSubtitle: {
    fontFamily: fonts.sans,
    fontSize: 13,
    lineHeight: 19,
    color: colors.ink2,
    marginBottom: gap.g3,
  },
  formStack: {
    gap: gap.g3,
  },
  helperRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: gap.g1,
  },
  helperHit: {
    minHeight: 36,
    justifyContent: 'center',
  },
  mutedLinkText: {
    fontFamily: fonts.sansBold,
    fontSize: 13,
    color: colors.ink2,
  },
  linkText: {
    fontFamily: fonts.sansBold,
    fontSize: 13,
    color: colors.stamp,
  },
  demoFooter: {
    alignItems: 'center',
    gap: gap.g2,
    paddingTop: gap.g1,
  },
  demoHint: {
    textAlign: 'center',
    color: colors.ink2,
  },
  demoBtn: {
    width: '100%',
  },
  mb3: {
    marginBottom: gap.g3,
  },
});
