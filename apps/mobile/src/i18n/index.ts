import { en, type TranslationKey } from './en';
import { fr } from './fr';

export type Language = 'fr' | 'en';
export type { TranslationKey };

const DICTS: Record<Language, Record<TranslationKey, string>> = { en, fr };

/** Languages that read right-to-left. Add 'ar' here when the Arabic dictionary lands. */
export const RTL_LANGUAGES: readonly string[] = ['ar'];

export function resolveLanguage(pref: 'system' | 'fr' | 'en', deviceLocale: string): Language {
  if (pref !== 'system') return pref;
  return deviceLocale.toLowerCase().startsWith('fr') ? 'fr' : 'en';
}

export function translate(lang: Language, key: TranslationKey, params?: Record<string, string | number>): string {
  let s = DICTS[lang][key] ?? en[key];
  if (params) for (const [k, v] of Object.entries(params)) s = s.split(`{${k}}`).join(String(v));
  return s;
}

export const LOCALE_TAG: Record<Language, string> = { fr: 'fr-FR', en: 'en-US' };
