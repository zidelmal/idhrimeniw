# Architecture

## Principles

- **Offline-first, no server.** The mobile app is complete on its own; SQLite on the device is the source of truth.
  `backend/` is parked until we decide to add optional sync.
- **Money = integer minor units.** Never floats for stored amounts. Decimals per currency come from `engine/currencies.ts`
  (0 for JPY, 2 for EUR, 3 for KWD…). Conversions round half away from zero.
- **Transfers are linked legs.** A transfer is two operations (`transfer_out`, `transfer_in`) sharing a `transfer_id`,
  plus an optional `fee` operation on the source account. The effective rate is derived from the two stored amounts and
  also saved in `exchange_rates` (source `transfer`). Cross-currency transfers require both amounts (hence a rate).
- **Rates are history.** Conversions (net worth, statistics) use the latest rate on or before the operation date and
  fall back to inverse and triangulated rates. Missing rates are surfaced to the user, never guessed.
- **Operations are editable** (this is a personal tracker, not an accounting system); transfers are edited/deleted as a unit.

## Code map (`apps/mobile/src`)

| Folder | Role |
| --- | --- |
| `engine/` | Pure TypeScript, no React/Expo: money, currencies, FX (`RateBook`), balances, statistics, CSV, backup crypto. Unit-tested. |
| `db/` | `expo-sqlite` schema + forward-only migrations (`PRAGMA user_version`), repository functions, React hooks. |
| `i18n/` | Typed FR/EN dictionaries (a test enforces key and placeholder parity). |
| `app/` | Expo Router screens: `(tabs)` + modal forms. |
| `components/` | UI kit, pickers, charts (`react-native-svg`). |

## Privacy

No analytics, no ads, no accounts. The only network call is the optional, user-triggered rate suggestion
(sends two currency codes to the Frankfurter API). Backups are encrypted locally (PBKDF2-SHA256 → AES-256-GCM).

## Adding a language

Add `xx.ts` next to `fr.ts` (typed `Record<TranslationKey, string>`), register it in `i18n/index.ts`, add the code to
`RTL_LANGUAGES` if right-to-left, expose it in Settings, and wire `I18nManager.forceRTL` (not done yet; requires an app reload).
