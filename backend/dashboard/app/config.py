"""Configurações do painel, lidas do arquivo .env (nunca do código)."""

from __future__ import annotations

import os
from dataclasses import dataclass
from functools import lru_cache
from pathlib import Path

from dotenv import dotenv_values, load_dotenv

BASE_DIR = Path(__file__).resolve().parent.parent
MEDIA_DIR = BASE_DIR / "media"

load_dotenv(BASE_DIR / ".env")

# E-mail (Gmail) e endereço do app: reaproveitados do .env da API Java,
# assim a senha de app do Google fica configurada em um lugar só.
_JAVA_ENV = dotenv_values(BASE_DIR.parent / "api" / ".env") if (BASE_DIR.parent / "api" / ".env").exists() else {}


def _env(name: str, default: str = "") -> str:
    value = os.getenv(name)
    if value is None or not value.strip():
        value = _JAVA_ENV.get(name) or default
    return value.strip()


class ConfigError(RuntimeError):
    pass


@dataclass(frozen=True)
class Settings:
    mongodb_uri: str
    mongodb_database: str
    session_secret: str
    media_base_url: str
    cookie_secure: bool
    mail_host: str
    mail_port: int
    mail_username: str
    mail_password: str
    mail_from: str
    frontend_url: str


@lru_cache
def get_settings() -> Settings:
    uri = os.getenv("MONGODB_URI", "").strip()
    secret = os.getenv("SESSION_SECRET", "").strip()
    missing = [name for name, value in (("MONGODB_URI", uri), ("SESSION_SECRET", secret)) if not value]
    if missing:
        raise ConfigError(
            f"Faltam variáveis no .env: {', '.join(missing)}. "
            "Rode: python -m app.cli configurar"
        )
    if len(secret) < 32:
        raise ConfigError("SESSION_SECRET muito curta. Rode: python -m app.cli configurar")
    return Settings(
        mongodb_uri=uri,
        mongodb_database=os.getenv("MONGODB_DATABASE", "urbanshop").strip() or "urbanshop",
        session_secret=secret,
        media_base_url=os.getenv("MEDIA_BASE_URL", "http://localhost:8000/media").strip().rstrip("/"),
        cookie_secure=os.getenv("COOKIE_SECURE", "false").strip().lower() == "true",
        mail_host=_env("MAIL_HOST"),
        mail_port=int(_env("MAIL_PORT", "587") or 587),
        mail_username=_env("MAIL_USERNAME"),
        mail_password=_env("MAIL_PASSWORD"),
        mail_from=_env("MAIL_FROM") or _env("MAIL_USERNAME"),
        frontend_url=_env("FRONTEND_URL", "http://localhost:8081").rstrip("/"),
    )
