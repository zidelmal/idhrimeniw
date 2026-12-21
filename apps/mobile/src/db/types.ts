import type { Minor } from '@/engine/money';
import type { Reminder } from '@/engine/reminders';
import type { TxKind } from '@/engine/stats';

export type AccountType = 'checking' | 'savings' | 'cash' | 'card' | 'investment' | 'other';

export type Account = {
  id: string;
  name: string;
  type: AccountType;
  currency: string;
  icon: string;
  color: string;
  openingBalance: Minor;
  archived: boolean;
  sortOrder: number;
};

export type CategoryKind = 'expense' | 'income';

export type Category = {
  id: string;
  /** i18n key for built-in categories, null for custom ones. */
  nameKey: string | null;
  name: string | null;
  kind: CategoryKind;
  iconType: 'emoji' | 'image';
  /** An emoji, or a local file URI when iconType is "image". */
  icon: string;
  color: string;
  isDefault: boolean;
  archived: boolean;
  sortOrder: number;
};

export type Transaction = {
  id: string;
  accountId: string;
  categoryId: string | null;
  kind: TxKind;
  /** Signed minor units in the account's currency. */
  amount: Minor;
  currency: string;
  date: string;
  note: string;
  transferId: string | null;
  createdAt: string;
};

export type RateRow = {
  base: string;
  quote: string;
  rate: number;
  asOf: string;
  source: 'manual' | 'api' | 'transfer';
};

export type Settings = {
  mainCurrency: string;
  language: 'system' | 'fr' | 'en';
  theme: 'system' | 'light' | 'dark';
  lockEnabled: boolean;
  onboarded: boolean;
  /** Refresh exchange rates online when the app opens (opt-in: it is the app's only automatic network call). */
  autoRates: boolean;
  /** ISO timestamp of the last successful online refresh. */
  ratesFetchedAt: string | null;
  /** Daily reminders to record the day's operations (local notifications; nothing leaves the phone). */
  reminders: Reminder[];
  /** Last currencies used in the converter (null = pick sensible defaults). */
  /** ISO date of the last backup made or sent from this phone (null = never). */
  lastBackupAt: string | null;
  /** Hide the amounts on the home and accounts screens (for use in public). */
  hideAmounts: boolean;
  converterFrom: string | null;
  converterTo: string | null;
};

export const DEFAULT_SETTINGS: Settings = {
  mainCurrency: 'EUR',
  language: 'system',
  theme: 'system',
  lockEnabled: false,
  onboarded: false,
  autoRates: false,
  ratesFetchedAt: null,
  reminders: [],
  lastBackupAt: null,
  hideAmounts: false,
  converterFrom: null,
  converterTo: null,
};
