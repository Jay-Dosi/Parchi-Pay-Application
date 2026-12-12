import type { ConfigContext, ExpoConfig } from 'expo/config';
import {
  AndroidConfig,
  withAndroidStyles,
  withDangerousMod,
  withGradleProperties,
  withProjectBuildGradle,
  withSettingsGradle,
} from 'expo/config-plugins';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';

const tokensSource = readFileSync(resolve(__dirname, 'src/theme/tokens.ts'), 'utf8');
const paperMatch = tokensSource.match(/paper:\s*['"](#[0-9a-fA-F]{6})['"]/);
const PAPER_BG = paperMatch?.[1] ?? '#F2EDE3';

const MAVEN_MIRROR_URL = 'https://maven-central.storage-download.googleapis.com/maven2/';

function withMavenMirror(config: ExpoConfig): ExpoConfig {
  const mirrorSnippet = `maven { url "${MAVEN_MIRROR_URL}" }`;

  const withProject = withProjectBuildGradle(config, (cfg) => {
    if (!cfg.modResults.contents.includes(MAVEN_MIRROR_URL)) {
      cfg.modResults.contents = cfg.modResults.contents.replace(
        /\bmavenCentral\(\)/g,
        `${mirrorSnippet}\n    mavenCentral()`,
      );
    }
    return cfg;
  });

  return withSettingsGradle(withProject, (cfg) => {
    if (!cfg.modResults.contents.includes(MAVEN_MIRROR_URL)) {
      cfg.modResults.contents = cfg.modResults.contents.replace(
        /\bmavenCentral\(\)/g,
        `${mirrorSnippet}\n    mavenCentral()`,
      );
    }
    return cfg;
  });
}

function withSherpaOnnxConfig(config: ExpoConfig): ExpoConfig {
  const withProps = withGradleProperties(config, (cfg) => {
    const props = [
      { type: 'property' as const, key: 'sherpaOnnxDisableFfmpeg', value: 'true' },
      { type: 'property' as const, key: 'sherpaOnnxDisableLibarchive', value: 'true' },
    ];
    for (const p of props) {
      const existing = cfg.modResults.find((item) => item.type === 'property' && item.key === p.key);
      if (existing && existing.type === 'property') {
        existing.value = p.value;
      } else {
        cfg.modResults.push(p);
      }
    }
    return cfg;
  });

  return withDangerousMod(withProps, [
    'android',
    (cfg) => {
      const proguardPath = resolve(cfg.modRequest.platformProjectRoot, 'app/proguard-rules.pro');
      if (existsSync(proguardPath)) {
        const current = readFileSync(proguardPath, 'utf8');
        const rules = [
          '-keep class com.sherpaonnx.** { *; }',
          '-keep class com.k2fsa.sherpa.onnx.** { *; }',
          '-keep class androidx.work.** { *; }',
          '-keep class * extends androidx.room.RoomDatabase',
          '-keep @androidx.room.Entity class *',
          '-dontwarn androidx.work.**',
        ];
        const missing = rules.filter((r) => !current.includes(r));
        if (missing.length > 0) {
          writeFileSync(proguardPath, `${current.trimEnd()}\n\n# sherpa-onnx\n${missing.join('\n')}\n`, 'utf8');
        }
      }
      return cfg;
    },
  ]);
}

function withDisableForceDark(config: ExpoConfig): ExpoConfig {
  return withAndroidStyles(config, (cfg) => {
    const styles = cfg.modResults;
    const appTheme = styles.resources.style?.find((s) => s.$.name === 'AppTheme');
    if (appTheme) {
      AndroidConfig.Styles.assignStylesValue(styles, {
        add: true,
        parent: {
          name: 'AppTheme',
          parent: appTheme.$.parent ?? 'Theme.AppCompat.Light.NoActionBar',
        },
        name: 'android:forceDarkAllowed',
        value: 'false',
      });
    }
    return cfg;
  });
}

export default ({ config }: ConfigContext): ExpoConfig => {
  const base: ExpoConfig = {
    ...config,
    name: 'Parchi-Pay',
    slug: 'parchi-pay',
    owner: 'parchi-pay',
    version: '1.0.0',
    scheme: 'parchipay',
    platforms: ['android'],
    orientation: 'default',
    userInterfaceStyle: 'light',
    icon: './assets/icon.png',
    android: {
      package: 'com.parchipay.app',
      adaptiveIcon: {
        foregroundImage: './assets/adaptive-icon.png',
        backgroundColor: PAPER_BG,
      },
      permissions: ['android.permission.RECORD_AUDIO'],
      softwareKeyboardLayoutMode: 'resize',
      intentFilters: [
        {
          action: 'VIEW',
          autoVerify: false,
          data: [
            {
              scheme: 'parchipay',
              host: 'verify',
            },
          ],
          category: ['BROWSABLE', 'DEFAULT'],
        },
      ],
    },
    plugins: [
      'expo-sqlite',
      'expo-font',
      'expo-secure-store',
      [
        'expo-splash-screen',
        {
          image: './assets/splash.png',
          imageWidth: 220,
          resizeMode: 'contain',
          backgroundColor: PAPER_BG,
        },
      ],
      [
        'expo-speech-recognition',
        {
          microphonePermission:
            'Allow Parchi-Pay to use the microphone to dictate mandi settlements in Hindi and English.',
          androidSpeechServicePackages: [
            'com.google.android.googlequicksearchbox',
            'com.google.android.as',
            'com.google.android.tts',
          ],
        },
      ],
      [
        'expo-camera',
        {
          cameraPermission: 'Allow Parchi-Pay to scan slip verification QR codes.',
          recordAudioAndroid: false,
        },
      ],
      [
        'expo-local-authentication',
        {
          faceIDPermission: 'Allow Parchi-Pay to unlock with device biometrics or PIN.',
        },
      ],
    ],
    extra: {
      demoToolsEnabled: process.env.EXPO_PUBLIC_DEMO_TOOLS !== 'false',
      aiBackendUrl: process.env.EXPO_PUBLIC_AI_BACKEND_URL ?? '',
      eas: {
        projectId: '0f647701-6589-4804-9a82-915aeb388ccf',
      },
    },
  };

  return withMavenMirror(withSherpaOnnxConfig(withDisableForceDark(base)));
};
