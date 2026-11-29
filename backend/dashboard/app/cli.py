"""Comandos do painel (rode dentro de backend\\dashboard, com o .venv ativado).

    python -m app.cli configurar         cria/atualiza o .env (copia o MongoDB da API Java)
    python -m app.cli criar-admin        cria o login do dono da loja (ou troca a senha)
    python -m app.cli exemplos           cadastra os produtos de exemplo com fotos reais
    python -m app.cli remover-exemplos   apaga os produtos de exemplo
    python -m app.cli verificar          testa a conexão com o MongoDB
"""

from __future__ import annotations

import argparse
import getpass
import re
import secrets
import socket
import sys
from datetime import datetime, timezone
from pathlib import Path

BASE_DIR = Path(__file__).resolve().parent.parent
ENV_FILE = BASE_DIR / ".env"
JAVA_ENV = BASE_DIR.parent / "api" / ".env"
EMAIL_RE = re.compile(r"^[^\s@]+@[^\s@]+\.[^\s@]+$")


def _ok(msg: str) -> None:
    print(f"  [OK] {msg}")


def _fail(msg: str) -> None:
    print(f"  [ERRO] {msg}")
    sys.exit(1)


def _read_env(path: Path) -> dict[str, str]:
    values: dict[str, str] = {}
    if path.exists():
        for line in path.read_text(encoding="utf-8-sig").splitlines():
            if "=" in line and not line.lstrip().startswith("#"):
                key, _, value = line.partition("=")
                values[key.strip()] = value.strip()
    return values


def _lan_ip() -> str:
    """IP do computador na rede local (não envia nada pela rede)."""
    sock = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
    try:
        sock.connect(("8.8.8.8", 80))
        return sock.getsockname()[0]
    except OSError:
        return "localhost"
    finally:
        sock.close()


# ---------------------------------------------------------------- configurar

def configurar() -> None:
    print("\nUrbanShop Painel - configurar .env\n")
    current = _read_env(ENV_FILE)
    java = _read_env(JAVA_ENV)

    uri = current.get("MONGODB_URI") or java.get("MONGODB_URI", "")
    if uri:
        _ok("Conexão do MongoDB " + ("mantida do .env atual." if current.get("MONGODB_URI") else "copiada de backend\\api\\.env."))
    else:
        print("  Não achei backend\\api\\.env. Cole a connection string do Atlas (não aparece na tela):")
        uri = getpass.getpass("  MONGODB_URI: ").strip()
        if not uri.startswith("mongodb"):
            _fail("Connection string inválida. Nada foi alterado.")

    database = current.get("MONGODB_DATABASE") or java.get("MONGODB_DATABASE") or "urbanshop"
    secret = current.get("SESSION_SECRET", "")
    if len(secret) < 32:
        secret = secrets.token_urlsafe(48)
        _ok("Chave da sessão gerada.")

    ip = _lan_ip()
    typed = input(f"  IP deste computador na rede [{ip}]: ").strip()
    ip = typed or ip
    media = f"http://{ip}:8000/media"

    lines = [
        "# Gerado por: python -m app.cli configurar  (NÃO envie para o GitHub)",
        f"MONGODB_URI={uri}",
        f"MONGODB_DATABASE={database}",
        f"SESSION_SECRET={secret}",
        f"MEDIA_BASE_URL={media}",
        f"COOKIE_SECURE={current.get('COOKIE_SECURE', 'false')}",
        "",
    ]
    ENV_FILE.write_text("\n".join(lines), encoding="utf-8")
    _ok(f".env salvo. Fotos enviadas pelo painel usarão {media}")
    print("\n  Próximo passo:  python -m app.cli criar-admin\n")


# ---------------------------------------------------------------- banco (síncrono)

def _db():
    from pymongo import MongoClient

    from .config import ConfigError, get_settings

    try:
        settings = get_settings()
    except ConfigError as exc:
        _fail(str(exc))
    client = MongoClient(settings.mongodb_uri, serverSelectionTimeoutMS=10_000, tz_aware=True)
    try:
        client.admin.command("ping")
    except Exception as exc:  # noqa: BLE001
        _fail(f"Não consegui conectar ao MongoDB: {exc}")
    return client[settings.mongodb_database]


def criar_admin() -> None:
    from .security import hash_password, password_problem

    print("\nUrbanShop Painel - login do administrador\n")
    db = _db()
    name = input("  Nome: ").strip()[:80]
    email = input("  E-mail de acesso: ").strip().lower()
    if not EMAIL_RE.match(email):
        _fail("E-mail inválido.")
    password = getpass.getpass("  Senha (não aparece na tela): ")
    problem = password_problem(password)
    if problem:
        _fail(problem)
    if getpass.getpass("  Repita a senha: ") != password:
        _fail("As senhas não conferem.")

    now = datetime.now(timezone.utc)
    existing = db.admin_users.find_one({"email": email})
    fields = {
        "name": name or (existing or {}).get("name") or "Administrador",
        "passwordHash": hash_password(password),
        "active": True,
        "failedLogins": 0,
        "lockedUntil": None,
        "updatedAt": now,
    }
    if existing:
        db.admin_users.update_one({"_id": existing["_id"]}, {"$set": fields})
        _ok(f"Senha de {email} atualizada.")
    else:
        db.admin_users.create_index("email", unique=True, name="email_1")
        db.admin_users.insert_one({"email": email, "role": "OWNER", "createdAt": now, **fields})
        _ok(f"Administrador {email} criado.")
    print("\n  Agora rode:  uvicorn app.main:app --reload --host 0.0.0.0 --port 8000")
    print("  E abra:      http://localhost:8000\n")


def exemplos() -> None:
    from .sample_data import sample_products

    db = _db()
    added = 0
    for item in sample_products():
        if db.products.find_one({"slug": item["slug"]}, {"_id": 1}):
            continue
        db.products.insert_one(item)
        added += 1
    _ok(f"{added} produtos de exemplo cadastrados." if added else "Os produtos de exemplo já estavam cadastrados.")


def remover_exemplos() -> None:
    db = _db()
    result = db.products.delete_many({"sample": True, "salesCount": {"$in": [0, None]}})
    _ok(f"{result.deleted_count} produtos de exemplo removidos.")


def verificar() -> None:
    db = _db()
    _ok(f"Conectado ao banco '{db.name}'.")
    for name in ("products", "loyalty_rewards", "admin_users", "users", "orders"):
        print(f"     {name:<16} {db[name].count_documents({})}")


def main() -> None:
    commands = {
        "configurar": configurar,
        "criar-admin": criar_admin,
        "exemplos": exemplos,
        "remover-exemplos": remover_exemplos,
        "verificar": verificar,
    }
    parser = argparse.ArgumentParser(prog="python -m app.cli", description="Comandos do painel UrbanShop")
    parser.add_argument("comando", choices=commands)
    commands[parser.parse_args().comando]()


if __name__ == "__main__":
    main()
