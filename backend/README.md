# IdhrimenIw — backend

FastAPI + SQLAlchemy 2 + PostgreSQL. Optional: the mobile app works offline without it.

```bash
uv sync
cp .env.example .env
uv run uvicorn app.main:app --reload   # http://127.0.0.1:8000/docs
uv run pytest && uv run ruff check . && uv run mypy
```
