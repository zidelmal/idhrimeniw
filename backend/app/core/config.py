from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_prefix="IDHRIMENIW_", env_file=".env", extra="ignore")

    app_name: str = "IdhrimenIw API"
    version: str = "0.1.0"
    database_url: str = "postgresql+asyncpg://idhrimeniw:idhrimeniw@localhost:5432/idhrimeniw"


settings = Settings()
