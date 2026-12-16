# IdhrimenIw

Free, ad-free, offline-first personal finance app: all your accounts, all your currencies, one place.
No account, no server, no subscription — your data stays on your phone.

## Features (v1)

- Unlimited accounts, each in its own currency (ISO 4217, correct decimals per currency)
- Income and expenses with built-in categories, plus your own (emoji or image)
- Transfers between accounts — the exchange rate is **required** when currencies differ; optional fees
- Dashboard: total wealth converted into your main currency, month summary, accounts, recent operations
- Statistics: income vs expenses, savings rate, spending by category, monthly trend, wealth over time, daily spending
- Exchange rates: manual, automatically learned from transfers, optional online update (free sources, ~340 currencies incl. DZD/QAR); your own rates are never overwritten
- Search and filters (account, category, dates, amounts, notes)
- Encrypted backup/restore (AES-256-GCM), CSV export, app lock (biometrics / device code), dark mode
- French and English (Arabic later: one more dictionary file + enabling the right-to-left layout switch)

## Layout

| Path | Content |
| --- | --- |
| `apps/mobile` | Expo / React Native app (SQLite is the source of truth) |
| `backend` | FastAPI + PostgreSQL — optional, **not used by the app yet** (reserved for future sync) |
| `packages/financial-spec` | Shared financial rules and test vectors (for a future second implementation) |
| `docs` | Architecture notes |

## Develop

```bash
cd apps/mobile
npm install
npx expo start        # Expo Go / dev build
npm run lint && npm run typecheck && npm test
```

See [docs/architecture.md](docs/architecture.md). Licensed under [BSD-3-Clause](LICENSE).
