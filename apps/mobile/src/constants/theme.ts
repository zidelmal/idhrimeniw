import '@/global.css';

import { Platform } from 'react-native';

/** Palette taken from the app icon: blue background, green pouch, gold coins, red tassels. */
export const Colors = {
  light: {
    text: '#0B2440',
    background: '#F8F4E8',
    card: '#FFFFFF',
    backgroundElement: '#EDE6D0',
    backgroundSelected: '#E0D7BA',
    textSecondary: '#5B6F86',
    border: '#E3DCC6',
    accent: '#157A44',
    onAccent: '#FFFFFF',
    hero: '#0F5C99',
    onHero: '#FFFFFF',
    gold: '#F6C445',
    positive: '#157A44',
    negative: '#C2262E',
  },
  dark: {
    text: '#EAF1F8',
    background: '#071F38',
    card: '#0E2E4F',
    backgroundElement: '#153A60',
    backgroundSelected: '#1E4A78',
    textSecondary: '#8FA8C0',
    border: '#1E4670',
    accent: '#34C77B',
    onAccent: '#04281A',
    hero: '#11609F',
    onHero: '#FFFFFF',
    gold: '#F6C445',
    positive: '#34C77B',
    negative: '#FF6B6B',
  },
} as const;

export type ThemeColor = keyof typeof Colors.light & keyof typeof Colors.dark;

export const Fonts = Platform.select({
  ios: { sans: 'system-ui', serif: 'ui-serif', rounded: 'ui-rounded', mono: 'ui-monospace' },
  default: { sans: 'normal', serif: 'serif', rounded: 'normal', mono: 'monospace' },
  web: {
    sans: 'var(--font-display)',
    serif: 'var(--font-serif)',
    rounded: 'var(--font-rounded)',
    mono: 'var(--font-mono)',
  },
});

export const Spacing = { half: 2, one: 4, two: 8, three: 16, four: 24, five: 32, six: 64 } as const;
export const Radius = { sm: 8, md: 14, lg: 20, pill: 999 } as const;
export const BottomTabInset = Platform.select({ ios: 50, android: 80 }) ?? 0;
export const MaxContentWidth = 800;
