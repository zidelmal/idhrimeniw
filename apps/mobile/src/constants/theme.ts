import '@/global.css';

import { Platform } from 'react-native';

export const Colors = {
  light: {
    text: '#11181C',
    background: '#F5F6F2',
    card: '#FFFFFF',
    backgroundElement: '#ECEEE8',
    backgroundSelected: '#DDE0D8',
    textSecondary: '#60646C',
    border: '#E2E4DC',
    accent: '#0E7C66',
    onAccent: '#FFFFFF',
    positive: '#1B8A4B',
    negative: '#D13B3B',
  },
  dark: {
    text: '#F2F4F3',
    background: '#0E1A20',
    card: '#152B35',
    backgroundElement: '#1D3642',
    backgroundSelected: '#27475A',
    textSecondary: '#A3B1B8',
    border: '#24414F',
    accent: '#5FD3B3',
    onAccent: '#08241C',
    positive: '#5FD38A',
    negative: '#FF7A7A',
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
