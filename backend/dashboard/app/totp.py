"""Verificação em duas etapas (TOTP, RFC 6238) — compatível com Google Authenticator,
Microsoft Authenticator, Authy e 1Password. Implementada só com a biblioteca padrão."""

from __future__ import annotations

import base64
import hashlib
import hmac
import secrets
import struct
import time
from urllib.parse import quote

DIGITS = 6
PERIOD = 30


def new_secret() -> str:
    """Chave de 160 bits em Base32 (o formato que os apps de autenticação usam)."""
    return base64.b32encode(secrets.token_bytes(20)).decode("ascii").rstrip("=")


def pretty(secret: str) -> str:
    """'ABCDEFGH...' → 'ABCD EFGH ...' (mais fácil de digitar no celular)."""
    return " ".join(secret[i : i + 4] for i in range(0, len(secret), 4))


def _code(secret: str, counter: int) -> str:
    key = base64.b32decode(secret + "=" * (-len(secret) % 8), casefold=True)
    digest = hmac.new(key, struct.pack(">Q", counter), hashlib.sha1).digest()
    offset = digest[-1] & 0x0F
    value = struct.unpack(">I", digest[offset : offset + 4])[0] & 0x7FFFFFFF
    return str(value % 10**DIGITS).zfill(DIGITS)


def verify(secret: str, code: str, last_counter: int | None = None, window: int = 1) -> int | None:
    """Confere o código (aceita 30 s antes/depois por diferença de relógio).
    Devolve o contador usado (para impedir reutilizar o mesmo código) ou None."""
    code = "".join(c for c in (code or "") if c.isdigit())
    if len(code) != DIGITS or not secret:
        return None
    now = int(time.time()) // PERIOD
    for delta in range(-window, window + 1):
        counter = now + delta
        if last_counter is not None and counter <= last_counter:
            continue
        if hmac.compare_digest(_code(secret, counter), code):
            return counter
    return None


def otpauth_uri(secret: str, account: str, issuer: str = "UrbanShop Painel") -> str:
    return (
        f"otpauth://totp/{quote(issuer)}:{quote(account)}"
        f"?secret={secret}&issuer={quote(issuer)}&algorithm=SHA1&digits={DIGITS}&period={PERIOD}"
    )


def recovery_codes(n: int = 8) -> list[str]:
    alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"
    return ["-".join("".join(secrets.choice(alphabet) for _ in range(4)) for _ in range(2)) for _ in range(n)]


def hash_recovery(code: str) -> str:
    return hashlib.sha256(code.strip().upper().replace(" ", "").encode()).hexdigest()
