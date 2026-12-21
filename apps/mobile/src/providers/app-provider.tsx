import * as Localization from 'expo-localization';
import { useSQLiteContext } from 'expo-sqlite';
import { createContext, useCallback, useContext, useEffect, useMemo, type ReactNode } from 'react';
import { Appearance } from 'react-native';

import { useLoad } from '@/db/events';
import { getSettings, setSetting } from '@/db/repo';
import { DEFAULT_SETTINGS, type Settings } from '@/db/types';
import { formatMoney } from '@/engine/money';
import { LOCALE_TAG, resolveLanguage, translate, type Language, type TranslationKey } from '@/i18n';

type Ctx = {
  settings: Settings;
  language: Language;
  locale: string;
  t: (key: TranslationKey, params?: Record<string, string | number>) => string;
  /** Format a minor-unit amount for display in the user's locale. */
  money: (minor: number, currency: string) => string;
  /** Like `money`, but shows dots when the user chose to hide amounts. For the home and accounts screens. */
  amount: (minor: number, currency: string) => string;
  update: <K extends keyof Settings>(key: K, value: Settings[K]) => Promise<void>;
};

const AppContext = createContext<Ctx | null>(null);

export function AppProvider({ children }: { children: ReactNode }) {
  const db = useSQLiteContext();
  const { data } = useLoad(() => getSettings(db), [db]);
  const settings = data ?? DEFAULT_SETTINGS;

  const deviceLocale = Localization.getLocales()[0]?.languageTag ?? 'en';
  const language = resolveLanguage(settings.language, deviceLocale);
  const locale = LOCALE_TAG[language];

  useEffect(() => {
    // react-native-web does not implement setColorScheme (the theme override is native-only).
    Appearance.setColorScheme?.(settings.theme === 'system' ? 'unspecified' : settings.theme);
  }, [settings.theme]);

  const t = useCallback<Ctx['t']>((key, params) => translate(language, key, params), [language]);
  const money = useCallback((minor: number, currency: string) => formatMoney(minor, currency, locale), [locale]);
  const hide = settings.hideAmounts;
  const amount = useCallback((minor: number, currency: string) => (hide ? '****' : formatMoney(minor, currency, locale)), [hide, locale]);
  const update = useCallback<Ctx['update']>((key, value) => setSetting(db, key, value), [db]);

  const value = useMemo(() => ({ settings, language, locale, t, money, amount, update }), [settings, language, locale, t, money, amount, update]);

  // Wait for settings so the first paint already has the right language / theme.
  if (!data) return null;
  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
}

export function useApp(): Ctx {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error('useApp must be used inside AppProvider');
  return ctx;
}
