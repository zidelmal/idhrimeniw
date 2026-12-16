<div align="center">

# IdhrimenIw

**Your money, in every currency, on your phone only.**

Free, ad-free, offline-first personal finance. No account, no server, no subscription.

*Idhrimen iw* means “my money” in Kabyle.

</div>

## Why

Most budgeting apps assume one currency, one bank and a cloud account. IdhrimenIw is built for people whose money lives in several places — a salary in euros, savings in dinars, expenses in riyals — and who want to see it all together without handing their data to anyone.

- **Private by design.** Everything is stored in a SQLite database on your device. No analytics, no ads, no sign-up.
- **Multi-currency first.** Every account has its own currency; totals and statistics are converted into your main currency, with the original amount always visible.
- **Honest about rates.** Rates are history, not guesses. Your own rates are never overwritten, and missing rates are flagged instead of invented.

## Features

**Track**
- Unlimited accounts in any ISO 4217 currency (correct decimals per currency)
- Income, expenses and categories (built-in, or your own with an emoji or an image)
- Transfers between accounts; the rate is required when currencies differ, fees are optional
- Amount field with a built-in calculator (`12+8,5` works)

**Understand**
- Home: total wealth in your main currency, a collapsible breakdown by currency, this month at a glance, recent operations
- One period bar everywhere (day · week · month · year · all) with previous/next arrows
- Statistics: spending and income by category, flows over time, income vs expenses, accounts, wealth over time; tap a bar for its value, tap a category to see its operations in a window
- Account pages: balance, period summary, top categories
- Search across notes, categories, accounts, amounts and dates (accent-insensitive); filters by account, category and currency

**Convert**
- Offline-capable currency converter
- Rates: manual, learned from your transfers, or an optional online update from free key-less sources (about 340 currencies, including DZD and QAR)

**Bring your data**
- Import from a My Money CSV export or a Money Manager backup (`.mmbackup`), always into new accounts
- Encrypted backup and restore (PBKDF2 → AES-256-GCM), CSV export
- App lock (biometrics or device code), dark mode, French and English

## Status

Early and in daily use by its author. Android is the primary target; the app also runs in a browser for development. iOS builds need an Apple developer account and are not distributed yet. Expect rough edges and keep backups.

## Project layout

| Path | Content |
| --- | --- |
| [`apps/mobile`](apps/mobile) | Expo / React Native app (SQLite is the source of truth) |
| [`backend`](backend) | FastAPI + PostgreSQL, optional and **not used by the app yet** (reserved for sync) |
| [`packages/financial-spec`](packages/financial-spec) | Shared financial rules and test vectors |
| [`docs`](docs) | Architecture notes and brand assets |

## Develop

Requirements: a current Node.js LTS.

```bash
cd apps/mobile
npm install
npx expo start            # press w for the web preview, or run it on an emulator or a development build
```

Checks:

```bash
npm run lint && npm run typecheck && npm test
```

Build an Android APK locally (needs JDK 17 and the Android SDK):

```bash
npx expo prebuild --platform android
cd android && ./gradlew assembleRelease -PreactNativeArchitectures=arm64-v8a
```

Release builds are signed with your own keystore; never commit it. See [docs/architecture.md](docs/architecture.md) for how the code is organised and why.

## Privacy

No telemetry and no accounts. The only network calls are exchange-rate lookups, made when you ask for them or when you turn on the opt-in automatic update (off by default). A request carries just your main currency code. Your files, backups and imports never leave the device.

## License

[BSD-3-Clause](LICENSE) © 2026 Amine ZIDELMAL
