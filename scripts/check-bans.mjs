#!/usr/bin/env node
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';

const ROOT = resolve(import.meta.dirname, '..');
const MOBILE_SRC = join(ROOT, 'apps', 'mobile', 'src');
const TOKENS_TS = join(MOBILE_SRC, 'theme', 'tokens.ts');
const MOBILE_PKG = join(ROOT, 'apps', 'mobile', 'package.json');

const violations = [];

function walk(dir) {
  const entries = readdirSync(dir);
  const files = [];
  for (const entry of entries) {
    const full = join(dir, entry);
    const st = statSync(full);
    if (st.isDirectory()) {
      files.push(...walk(full));
    } else if (st.isFile() && /\.(ts|tsx|js|jsx|css)$/.test(entry)) {
      files.push(full);
    }
  }
  return files;
}

const EMOJI_RE = /[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}\u{2300}-\u{23FF}]/u;
const GRADIENT_RE = /expo-linear-gradient|LinearGradient|gradient\s*\(/i;
const BLUR_RE = /expo-blur|BlurView|backdrop-filter|filter\s*:\s*blur/i;
const SHADOW_RE = /\b(shadowColor|shadowOffset|shadowOpacity|shadowRadius|boxShadow)\b/;
const ELEVATION_RE = /\belevation\s*:\s*([1-9]\d*(\.\d+)?|0\.\d*[1-9]\d*)/;
const COLOUR_LITERAL_RE = /#[0-9a-fA-F]{3,8}\b|rgba?\s*\(|hsla?\s*\(/i;
const BANNED_IMPORT_RE =
  /from\s+['"](expo-linear-gradient|expo-blur|react-native-reanimated|lottie-react-native|moti|@expo\/vector-icons|react-native-vector-icons|react-native-paper|native-base|tamagui|@tamagui\/|@gluestack-ui\/)/;
const CAN_OPEN_URL_RE = /\bcanOpenURL\b/;

function isBluePurpleTeal(hex) {
  const clean = hex.replace('#', '');
  if (clean.length !== 6) return false;
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  // Blue/teal/purple typically have blue channel noticeably above red, or high cyan/purple saturation
  return b > r + 20 && b > 100;
}

function checkFile(filePath) {
  const rel = relative(ROOT, filePath).replaceAll('\\', '/');
  const content = readFileSync(filePath, 'utf8');
  const lines = content.split(/\r?\n/);
  const isTokens = resolve(filePath) === resolve(TOKENS_TS);

  lines.forEach((line, idx) => {
    const lineNo = idx + 1;
    if (GRADIENT_RE.test(line)) {
      violations.push(`${rel}:${lineNo}: banned gradient (${line.trim()})`);
    }
    if (BLUR_RE.test(line)) {
      violations.push(`${rel}:${lineNo}: banned blur (${line.trim()})`);
    }
    if (SHADOW_RE.test(line)) {
      violations.push(`${rel}:${lineNo}: banned shadow prop (${line.trim()})`);
    }
    if (ELEVATION_RE.test(line)) {
      violations.push(`${rel}:${lineNo}: banned elevation > 0 (${line.trim()})`);
    }
    if (EMOJI_RE.test(line)) {
      violations.push(`${rel}:${lineNo}: banned emoji character`);
    }
    if (BANNED_IMPORT_RE.test(line)) {
      violations.push(`${rel}:${lineNo}: banned UI/animation/icon library import (${line.trim()})`);
    }
    if (CAN_OPEN_URL_RE.test(line)) {
      violations.push(`${rel}:${lineNo}: banned Linking.canOpenURL usage`);
    }
    if (!isTokens && COLOUR_LITERAL_RE.test(line)) {
      violations.push(`${rel}:${lineNo}: colour literal outside theme/tokens.ts (${line.trim()})`);
    }
    if (isTokens) {
      const hexMatches = line.match(/#[0-9a-fA-F]{6}\b/g) ?? [];
      for (const hex of hexMatches) {
        if (isBluePurpleTeal(hex)) {
          violations.push(`${rel}:${lineNo}: banned blue/purple/teal token (${hex})`);
        }
      }
    }
  });
}

// Check package.json dependencies for banned kits
const pkg = JSON.parse(readFileSync(MOBILE_PKG, 'utf8'));
const allDeps = { ...(pkg.dependencies ?? {}), ...(pkg.devDependencies ?? {}) };
for (const dep of Object.keys(allDeps)) {
  if (
    /^(expo-linear-gradient|expo-blur|react-native-paper|native-base|tamagui|@gluestack-ui\/|@expo\/vector-icons|react-native-vector-icons|lottie-react-native|moti)/.test(
      dep,
    )
  ) {
    violations.push(`apps/mobile/package.json: banned dependency ${dep}`);
  }
}

const filesToCheck = walk(MOBILE_SRC);
for (const f of filesToCheck) {
  checkFile(f);
}

if (violations.length > 0) {
  console.error('Ban check failed:\n' + violations.map((v) => '  - ' + v).join('\n'));
  process.exit(1);
}

console.log(`Ban check passed (${filesToCheck.length} files checked).`);
