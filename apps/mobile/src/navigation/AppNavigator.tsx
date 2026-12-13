import React, { useMemo } from 'react';
import { StyleSheet, useWindowDimensions, View } from 'react-native';
import {
  createBottomTabNavigator,
  type BottomTabBarProps,
} from '@react-navigation/bottom-tabs';
import {
  DefaultTheme,
  NavigationContainer,
  type InitialState,
  type LinkingOptions,
} from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { LedgerIcon, MicIcon, QrScanIcon, ReportIcon, TrendIcon } from '../components/Icons';
import { TabBarItem } from '../components/TabBarItem';
import { TopBar } from '../components/TopBar';
import { loadLastRoute, saveLastRoute } from '../data/draft';
import { isDemoAccount } from '../data/repo/auth';
import { getDict } from '../i18n';
import { AajScreen } from '../screens/aaj/AajScreen';
import { DarScreen } from '../screens/dar/DarScreen';
import { HisaabScreen } from '../screens/hisaab/HisaabScreen';
import { SelfTestScreen } from '../screens/hisaab/SelfTestScreen';
import { KhataScreen } from '../screens/khata/KhataScreen';
import { SlipScreen } from '../screens/slip/SlipScreen';
import { VerifyScreen } from '../screens/verify/VerifyScreen';
import { useAppState } from '../state/AppStateContext';
import { colors, gap } from '../theme/tokens';
import type { AajStackParamList, HisaabStackParamList, RootTabParamList, VerifyStackParamList } from './types';

const Tab = createBottomTabNavigator<RootTabParamList>();
const AajStackNav = createNativeStackNavigator<AajStackParamList>();
const HisaabStackNav = createNativeStackNavigator<HisaabStackParamList>();
const VerifyStackNav = createNativeStackNavigator<VerifyStackParamList>();

const ParchiTheme = {
  ...DefaultTheme,
  colors: {
    ...DefaultTheme.colors,
    primary: colors.stamp,
    background: colors.paper,
    card: colors.sheet,
    text: colors.ink,
    border: colors.rule,
    notification: colors.stamp,
  },
};

const linking: LinkingOptions<RootTabParamList> = {
  prefixes: ['parchipay://'],
  config: {
    screens: {
      VerifyTab: {
        screens: {
          VerifyMain: 'verify',
        },
      },
    },
  },
};

function AajStack() {
  return (
    <AajStackNav.Navigator id="AajStack" screenOptions={{ headerShown: false, animation: 'none' }}>
      <AajStackNav.Screen name="AajMain" component={AajScreen} />
      <AajStackNav.Screen name="Slip" component={SlipScreen} />
    </AajStackNav.Navigator>
  );
}

function HisaabStack() {
  return (
    <HisaabStackNav.Navigator id="HisaabStack" screenOptions={{ headerShown: false, animation: 'none' }}>
      <HisaabStackNav.Screen name="HisaabMain" component={HisaabScreen} />
      <HisaabStackNav.Screen name="SelfTest" component={SelfTestScreen} />
    </HisaabStackNav.Navigator>
  );
}

function VerifyStack() {
  return (
    <VerifyStackNav.Navigator id="VerifyStack" screenOptions={{ headerShown: false, animation: 'none' }}>
      <VerifyStackNav.Screen name="VerifyMain" component={VerifyScreen} />
    </VerifyStackNav.Navigator>
  );
}

function CustomTabBar({
  state,
  navigation,
  isTablet,
  uiLang,
}: BottomTabBarProps & { isTablet: boolean; uiLang: 'hi' | 'en' }) {
  const dict = getDict(uiLang);
  const insets = useSafeAreaInsets();

  const labels: Record<keyof RootTabParamList, { hi: string; en: string }> = {
    AajTab: dict.nav.aaj,
    KhataTab: dict.nav.khata,
    DarTab: dict.nav.dar,
    VerifyTab: dict.nav.verify,
    HisaabTab: dict.nav.hisaab,
  };

  return (
    <View
      accessibilityRole="tablist"
      style={[
        isTablet
          ? styles.railBar
          : [styles.bottomBar, { paddingBottom: Math.max(insets.bottom, gap.g1) }],
      ]}
    >
      {state.routes.map((route, index) => {
        const focused = state.index === index;
        const routeName = route.name as keyof RootTabParamList;
        const lbl = labels[routeName];
        const iconColor = focused ? colors.stamp : colors.ink2;
        const icon =
          routeName === 'AajTab' ? (
            <MicIcon size={28} color={iconColor} />
          ) : routeName === 'KhataTab' ? (
            <LedgerIcon size={20} color={iconColor} />
          ) : routeName === 'DarTab' ? (
            <TrendIcon size={20} color={iconColor} />
          ) : routeName === 'VerifyTab' ? (
            <QrScanIcon size={20} color={iconColor} />
          ) : (
            <ReportIcon size={20} color={iconColor} />
          );
        return (
          <TabBarItem
            key={route.key}
            hi={lbl.hi}
            en={lbl.en}
            uiLang={uiLang}
            active={focused}
            rail={isTablet}
            icon={icon}
            hideLabel={routeName === 'AajTab' && !isTablet}
            onPress={() => {
              const event = navigation.emit({
                type: 'tabPress',
                target: route.key,
                canPreventDefault: true,
              });
              if (!focused && !event.defaultPrevented) {
                navigation.navigate(route.name);
              }
            }}
          />
        );
      })}
    </View>
  );
}

export function AppNavigator() {
  const { width } = useWindowDimensions();
  const isTablet = width >= 840;
  const { boot, authAccount, patchSettings } = useAppState();

  const initialState = useMemo<InitialState | undefined>(() => {
    try {
      const raw = loadLastRoute();
      if (!raw) return undefined;
      return JSON.parse(raw) as InitialState;
    } catch {
      return undefined;
    }
  }, []);

  return (
    <View style={styles.shell}>
      <TopBar
        settings={boot.settings}
        todayDate={boot.today}
        todayCount={boot.todaySettlements.length}
        isDemo={isDemoAccount(authAccount?.id)}
        onToggleLang={(uiLang) =>
          void patchSettings({
            uiLang,
            speechLang: uiLang === 'hi' ? 'hi-IN' : 'en-IN',
          })
        }
      />

      <View style={styles.body}>
        <NavigationContainer
          theme={ParchiTheme}
          linking={linking}
          initialState={initialState}
          onStateChange={(state) => {
            if (state) {
              saveLastRoute(JSON.stringify(state));
            }
          }}
        >
          <Tab.Navigator
            id="RootTabs"
            initialRouteName="AajTab"
            screenOptions={{
              headerShown: false,
              animation: 'none',
              tabBarPosition: isTablet ? 'left' : 'bottom',
              tabBarHideOnKeyboard: true,
            }}
            tabBar={(props) => (
              <CustomTabBar
                {...props}
                isTablet={isTablet}
                uiLang={boot.settings.uiLang}
              />
            )}
          >
            <Tab.Screen name="KhataTab" component={KhataScreen} />
            <Tab.Screen name="DarTab" component={DarScreen} />
            <Tab.Screen name="AajTab" component={AajStack} />
            <Tab.Screen name="VerifyTab" component={VerifyStack} />
            <Tab.Screen name="HisaabTab" component={HisaabStack} />
          </Tab.Navigator>
        </NavigationContainer>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  shell: {
    flex: 1,
    backgroundColor: colors.paper,
  },
  body: {
    flex: 1,
  },
  bottomBar: {
    flexDirection: 'row',
    backgroundColor: colors.sheet,
    borderTopWidth: 1,
    borderTopColor: colors.ruleStrong,
  },
  railBar: {
    width: 188,
    backgroundColor: colors.sheet,
    borderRightWidth: 1,
    borderRightColor: colors.rule,
    paddingVertical: gap.g4,
    paddingHorizontal: gap.g2,
    gap: gap.g2,
  },
});
