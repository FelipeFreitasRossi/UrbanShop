"""Senhas, sessão do painel, proteção CSRF e limite de tentativas de login."""

from __future__ import annotations

import secrets
import time
from collections import defaultdict, deque
from datetime import datetime, timedelta, timezone

import bcrypt
from bson import ObjectId
from bson.errors import InvalidId
from fastapi import HTTPException, Request

from .db import ADMINS, AUDIT, get_db

BCRYPT_ROUNDS = 12
MAX_FAILED_LOGINS = 5
LOCK_MINUTES = 15
SESSION_HOURS = 8

# Hash "falso" usado quando o e-mail não existe, para o tempo de resposta ser igual
# (assim ninguém descobre quais e-mails são de administradores).
_DUMMY_HASH = bcrypt.hashpw(secrets.token_bytes(16), bcrypt.gensalt(BCRYPT_ROUNDS))


# ---------------------------------------------------------------- senhas

def hash_password(password: str) -> str:
    return bcrypt.hashpw(password.encode("utf-8"), bcrypt.gensalt(BCRYPT_ROUNDS)).decode("ascii")


def check_password(password: str, hashed: str | None) -> bool:
    raw = password.encode("utf-8")
    if len(raw) > 72:  # limite do bcrypt
        bcrypt.checkpw(b"x", _DUMMY_HASH)
        return False
    try:
        if not hashed:
            bcrypt.checkpw(raw, _DUMMY_HASH)
            return False
        return bcrypt.checkpw(raw, hashed.encode("ascii"))
    except ValueError:
        return False


def password_problem(password: str) -> str | None:
    """Regra de senha forte para administradores."""
    if len(password) < 10:
        return "A senha precisa ter pelo menos 10 caracteres."
    if len(password.encode("utf-8")) > 72:
        return "A senha pode ter no máximo 72 caracteres."
    if not any(c.isalpha() for c in password) or not any(c.isdigit() for c in password):
        return "Use letras e números na senha."
    return None


# ---------------------------------------------------------------- limite por IP

class LoginRateLimiter:
    """No máximo `limit` tentativas de login por IP a cada `window` segundos."""

    def __init__(self, limit: int = 10, window: int = 300) -> None:
        self.limit = limit
        self.window = window
        self._hits: dict[str, deque[float]] = defaultdict(deque)

    def allow(self, key: str) -> bool:
        now = time.monotonic()
        hits = self._hits[key]
        while hits and now - hits[0] > self.window:
            hits.popleft()
        if len(hits) >= self.limit:
            return False
        hits.append(now)
        if len(self._hits) > 10_000:  # evita crescer sem limite
            self._hits.clear()
        return True


login_limiter = LoginRateLimiter()


def client_ip(request: Request) -> str:
    return request.client.host if request.client else "desconhecido"


# ---------------------------------------------------------------- login

async def authenticate(email: str, password: str) -> tuple[dict | None, str | None]:
    """Retorna (admin, None) se der certo; (None, mensagem) se não."""
    generic = "E-mail ou senha incorretos."
    db = get_db()
    admin = await db[ADMINS].find_one({"email": email.strip().lower()})
    now = datetime.now(timezone.utc)

    if admin is None:
        check_password(password, None)
        return None, generic

    locked_until = admin.get("lockedUntil")
    if locked_until and locked_until > now:
        check_password(password, None)
        minutes = max(1, int((locked_until - now).total_seconds() // 60) + 1)
        return None, f"Acesso bloqueado por segurança. Tente de novo em {minutes} min."

    if not admin.get("active", True) or not check_password(password, admin.get("passwordHash")):
        if admin.get("active", True):
            failed = int(admin.get("failedLogins", 0)) + 1
            update: dict = {"failedLogins": failed}
            if failed >= MAX_FAILED_LOGINS:
                update = {"failedLogins": 0, "lockedUntil": now + timedelta(minutes=LOCK_MINUTES)}
            await db[ADMINS].update_one({"_id": admin["_id"]}, {"$set": update})
        return None, generic

    await db[ADMINS].update_one(
        {"_id": admin["_id"]},
        {"$set": {"failedLogins": 0, "lockedUntil": None, "lastLoginAt": now}},
    )
    return admin, None


def start_session(request: Request, admin: dict) -> None:
    request.session.clear()
    request.session.update(
        {
            "admin_id": str(admin["_id"]),
            "csrf": secrets.token_urlsafe(32),
            "auth_at": int(time.time()),
        }
    )


def end_session(request: Request) -> None:
    request.session.clear()


class LoginRequired(Exception):
    """Lançada quando a página exige login; o main.py redireciona para /login."""


async def current_admin(request: Request) -> dict:
    admin_id = request.session.get("admin_id")
    auth_at = int(request.session.get("auth_at", 0))
    if not admin_id or time.time() - auth_at > SESSION_HOURS * 3600:
        request.session.clear()
        raise LoginRequired()
    try:
        oid = ObjectId(admin_id)
    except (InvalidId, TypeError):
        request.session.clear()
        raise LoginRequired() from None
    admin = await get_db()[ADMINS].find_one({"_id": oid}, {"passwordHash": 0})
    if admin is None or not admin.get("active", True):
        request.session.clear()
        raise LoginRequired()
    return admin


# ---------------------------------------------------------------- CSRF

def csrf_token(request: Request) -> str:
    token = request.session.get("csrf")
    if not token:
        token = secrets.token_urlsafe(32)
        request.session["csrf"] = token
    return token


def verify_csrf(request: Request, sent: object) -> None:
    expected = request.session.get("csrf")
    if not expected or not isinstance(sent, str) or not secrets.compare_digest(expected, sent):
        raise HTTPException(status_code=400, detail="Sessão expirada. Recarregue a página e tente de novo.")


# ---------------------------------------------------------------- auditoria

async def audit(admin: dict, action: str, target: str, detail: str = "") -> None:
    """Registra quem fez o quê no painel (útil para segurança e suporte)."""
    await get_db()[AUDIT].insert_one(
        {
            "adminId": admin["_id"],
            "adminEmail": admin.get("email"),
            "action": action,
            "target": target,
            "detail": detail[:300],
            "createdAt": datetime.now(timezone.utc),
        }
    )
