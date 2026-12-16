from fastapi import FastAPI

from app.api.v1.router import api_router
from app.core.config import settings

app = FastAPI(
    title=settings.app_name,
    description="Optional sync backend for IdhrimenIw. The mobile app works fully offline.",
    version=settings.version,
)
app.include_router(api_router, prefix="/api/v1")
