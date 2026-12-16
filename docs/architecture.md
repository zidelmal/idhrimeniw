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
| `engine/` | Pure TypeScript, no React/Expo: money, currencies, FX (`RateBook`), balances, periods, statistics, CSV and backup import, backup crypto. Unit-tested. |
| `db/` | `expo-sqlite` schema + forward-only migrations (`PRAGMA user_version`), repository functions, React hooks. |
| `i18n/` | Typed FR/EN dictionaries (a test enforces key and placeholder parity). |
| `app/` | Expo Router screens: `(tabs)` + modal forms. |
| `components/` | UI kit, pickers, charts (`react-native-svg`). |

## Periods, search and drill-down

- **One period model.** `engine/period.ts` defines a period as a granularity (day, week, month, year, all) and an anchor
  date. Weeks start on Monday; all date maths is UTC-based so a local timezone never shifts a day. `PeriodBar` is the single
  control used by Operations, Statistics and account pages.
- **Statistics and Operations share filters.** Tapping a category, a chart slice or an account opens an in-place window
  (`components/operations-sheet.tsx`) with the same period, accounts and currency, so closing it returns to the same view.
  Operations can also be opened with route parameters (`accountId(s)`, `categoryIds`, `kind`, `currency`, period).
- **Search** (`lib/search.ts`) is local and accent-insensitive: every word must appear in the note, category, account,
  type, date, currency or amount (written with a dot or a comma). While a text is typed it covers all periods.
- **Multi-currency display.** Totals convert into the main currency with `RateBook`; rows in another currency show an
  approximate equivalent at the rate of the operation date.

## Import

`engine/csv-import.ts` (My Money CSV) and `engine/money-manager.ts` (Money Manager `.mmbackup`, a zip holding a SQLite file
read in memory) produce the same neutral rows. `lib/import-operations.ts` writes them: every import creates **new** accounts
(a name clash gets the currency appended), derives the opening balance from an optional current balance, skips exact
duplicates and rebuilds transfers as linked legs. A cross-currency transfer without a known rate is reported, not guessed.

## Sync readiness (local half, no server yet)

The app stays offline-first; the database is already prepared so that an optional, paid cloud sync can be added later
without changing how the app works today (schema v2, `db/schema.ts`, `db/sync.ts`).

- **Identity.** All ids are UUIDs, generated on-device. Balances are derived from operations, never stored, so two
  devices can never disagree about a balance, only about rows.
- **`updated_at`** (UTC, millisecond ISO string) on accounts, categories, operations and rates drives last-writer-wins
  conflict resolution. Built-in categories are seeded at the epoch so any real edit beats the seed.
- **Triggers do the bookkeeping** (insert/update/delete on those four tables), so no write path can forget it:
  they stamp `updated_at`, append to the `change_log` outbox and, on delete, record a row in `tombstones`.
  Live tables never contain deleted rows, so no query needs a `deleted_at` filter.
- **Outbox API** (`db/sync.ts`): `getPendingChanges` returns one entry per changed row with its latest state (or a
  deletion), `acknowledgeChanges(cursor)` drops what the server has stored. Editing a row ten times offline sends it once.
- **Remote changes** are applied with `sync_meta.applying_remote = '1'` and their own `updated_at`, so they are not
  reported back as local edits.
- **`device_id`** lives in `sync_meta`, not in `settings`, so it is never exported in a backup: restoring a backup on a
  new phone cannot clone another device's identity.
- **Transfers** edit their legs in place (stable ids). A sync engine must treat the legs sharing a `transfer_id` as one
  unit (apply the group whose newest `updated_at` wins) so concurrent edits cannot mix legs from two versions.
- **Restore / erase** delete rows through the same triggers, so they propagate as deletions; restoring the same ids
  clears their tombstones.
- Not done yet: the server, authentication, the pull side (applying remote changes), tombstone pruning once every device
  has acknowledged, and end-to-end encryption of the payloads (the sync format should be an encrypted change record).

## Privacy

No analytics, no ads, no accounts. The only network calls are exchange-rate lookups, and they only happen when the user
taps "Update rates" / "Fetch online" or turns on the opt-in "Update automatically" setting (off by default, at most twice a
day). A request carries just the main currency code in the URL (plus the usual IP address any HTTP request reveals).
Backups are encrypted locally (PBKDF2-SHA256 → AES-256-GCM).

## Online exchange rates

`lib/rate-fetch.ts` tries free, key-less sources in order: fawazahmed0/currency-api on jsDelivr, its Cloudflare mirror, then
the ExchangeRate-API open endpoint (attribution shown on the rates screen). Frankfurter (ECB) was dropped: it does not
cover currencies such as DZD or QAR. One request per refresh returns every rate against the main currency.

- Pure logic lives in `engine/rate-feed.ts` (parsing, planning, row building); `lib/refresh-rates.ts` wires it to the database.
- Only currencies used by accounts are stored, as `1 main = r quote` rows with source `api`, dated with the provider's date.
- **User rates win.** A pair whose latest stored rate is `manual` or comes from a `transfer` is skipped, and the UI says so:
  sources publish indicative official rates, which can be far from what a user actually gets (parallel markets,
  exchange offices). Deleting the manual rate lets online updates take over again.
- Failures are silent for the automatic path and reported on demand; stored rates keep working offline.

## Adding a language

Add `xx.ts` next to `fr.ts` (typed `Record<TranslationKey, string>`), register it in `i18n/index.ts`, add the code to
`RTL_LANGUAGES` if right-to-left, expose it in Settings, and wire `I18nManager.forceRTL` (not done yet; requires an app reload).
