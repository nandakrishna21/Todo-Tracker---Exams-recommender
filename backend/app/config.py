from functools import lru_cache
from typing import List

from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", env_file_encoding="utf-8", extra="ignore")

    app_name: str = "LifeOS API"
    environment: str = "development"
    secret_key: str = "dev-only-change-me-please-32-characters"
    access_token_expire_minutes: int = 60 * 24 * 30
    cookie_secure: bool = False
    cookie_name: str = "lifeos_token"
    csrf_cookie_name: str = "lifeos_csrf"
    database_url: str = "sqlite:///./lifeos.db"
    allowed_origins: str = "http://localhost:5180,http://127.0.0.1:5180,http://localhost:5173,http://127.0.0.1:5173,https://nandakrishna21.github.io"

    gemini_api_key: str = ""
    gemini_model: str = "gemini-3.8-flash"
    openrouter_api_key: str = ""
    openrouter_model: str = "openai/gpt-4o-mini"
    ollama_base_url: str = "http://localhost:11434"
    ollama_model: str = "llama3.1"
    ai_request_timeout: int = 20

    push_vapid_public_key: str = ""
    push_vapid_private_key: str = ""
    push_contact_email: str = "admin@lifeos.app"
    push_cron_secret: str = ""

    @property
    def origins(self) -> List[str]:
        return [o.strip() for o in self.allowed_origins.split(",") if o.strip()]


@lru_cache()
def get_settings() -> Settings:
    return Settings()


settings = get_settings()
