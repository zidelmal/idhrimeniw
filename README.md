# IdhrimenIw

Free, ad-free, offline-first personal finance app: all your accounts, all your currencies, one place.

## Layout

| Path | Content |
| --- | --- |
| `apps/mobile` | Expo / React Native app (SQLite local source of truth) |
| `backend` | FastAPI + PostgreSQL, optional sync/backup service |
| `packages/financial-spec` | Shared financial rules and test vectors (money, FX, ledger) |
| `docs` | Architecture and decision records |

## Principles

- Offline-first: no server needed for core features.
- Money is stored as integer minor units (never floats); ISO 4217 currencies.
- Immutable ledger; corrections are reversing entries.

See [docs/architecture.md](docs/architecture.md). Licensed under [BSD-3-Clause](LICENSE).
