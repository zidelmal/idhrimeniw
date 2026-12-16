# Architecture

- **Mobile**: Expo + TypeScript, SQLite as source of truth, works fully offline.
- **Backend** (optional): FastAPI, SQLAlchemy 2, Alembic, PostgreSQL — sync and remote backup only.
- **Financial engine**: Python and TypeScript implementations must pass the same vectors in `packages/financial-spec`.
- **Ledger**: double-entry, immutable entries, amounts in integer minor units, FX rate stored per operation.
