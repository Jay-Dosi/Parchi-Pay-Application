export const colors = {
  // Light sage parchment — cool-neutral, greens read cleanly
  paper: '#F2F5EE',
  sheet: '#FAFCF8',
  ink: '#1A1C18',
  ink2: '#3C4034',
  ink3: '#666B5C',
  rule: '#C4CDB8',
  ruleStrong: '#8A9680',

  // Banyan / neem — deep old-tree green, brand accent
  stamp: '#1E5C38',
  stampHover: '#174830',
  stampSoft: '#E0EEE6',
  stampRule: '#90C49A',
  stampOnDark: 'rgba(255,255,255,0.68)',
  stampOnDarkFaint: 'rgba(255,255,255,0.32)',

  // Standing crop — fresh unripe wheat, success
  ok: '#4A8028',
  okSoft: '#E6F0DC',
  okRule: '#A0C880',

  // Turmeric / sarson — mustard blossom, warning
  warn: '#A87800',
  warnSoft: '#F5EDD0',
  warnRule: '#D4B860',

  mark: '#DFE0D4',
  focus: '#1E5C38',

  printBg: '#FFFFFF',
  printInk: '#000000',
  backdrop: 'rgba(26, 28, 24, 0.5)',
} as const;

export const radius = {
  base: 6,
  input: 8,
  panel: 14,
} as const;

export const gap = {
  g1: 4,
  g2: 8,
  g3: 12,
  g4: 16,
  g5: 20,
  g6: 24,
  g8: 32,
} as const;

export const fonts = {
  sans: 'IBMPlexSansDevanagari_400Regular',
  sansBold: 'IBMPlexSansDevanagari_600SemiBold',
  mono: 'IBMPlexMono_400Regular',
  monoBold: 'IBMPlexMono_600SemiBold',
  serifBold: 'NotoSerifDevanagari_600SemiBold',
} as const;
