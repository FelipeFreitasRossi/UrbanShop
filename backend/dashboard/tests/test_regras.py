"""Testes das regras do painel (não precisam do banco).

Rode na pasta backend/dashboard:
    pip install -r requirements-dev.txt
    python -m pytest
"""

import base64
import os

os.environ.setdefault("MONGODB_URI", "mongodb://localhost:27017")
os.environ.setdefault("SESSION_SECRET", "x" * 40)

from app import totp  # noqa: E402
from app.coupons import normalize_code, parse_coupon_form  # noqa: E402
from app.loyalty import points_for, tier_for  # noqa: E402


def test_totp_vetor_oficial_rfc6238():
    secret = base64.b32encode(b"12345678901234567890").decode().rstrip("=")
    assert totp._code(secret, 59 // 30) == "287082"


def test_totp_aceita_codigo_atual_e_bloqueia_reuso():
    import time

    secret = totp.new_secret()
    counter = int(time.time()) // 30
    code = totp._code(secret, counter)
    used = totp.verify(secret, code)
    assert used is not None
    assert totp.verify(secret, code, last_counter=used) is None
    assert totp.verify(secret, "000000x") is None


def test_codigos_de_recuperacao():
    codes = totp.recovery_codes()
    assert len(codes) == 8 and len(set(codes)) == 8
    assert totp.hash_recovery(codes[0].lower()) == totp.hash_recovery(codes[0])


def test_pontos_e_niveis_iguais_a_api():
    assert tier_for(0) == "URBAN_BASIC"
    assert tier_for(1000) == "URBAN_SILVER"
    assert tier_for(3000) == "URBAN_GOLD"
    assert tier_for(7000) == "URBAN_BLACK"
    order = {"subtotalCents": 25_990, "discountCents": 2_000}
    assert points_for(order, "URBAN_BASIC") == 239
    assert points_for(order, "URBAN_BLACK") == 478


def test_cupom_valido():
    r = parse_coupon_form({"code": "bem vindo-10", "type": "PERCENT", "value": "10", "active": "on"})
    assert r.ok, r.errors
    assert r.data["code"] == "BEMVINDO-10"
    assert normalize_code(" frete!gratis ") == "FRETEGRATIS"


def test_cupom_regras():
    assert not parse_coupon_form({"code": "UC-1234", "type": "PERCENT", "value": "10"}).ok  # reservado ao Urban Club
    assert not parse_coupon_form({"code": "X", "type": "PERCENT", "value": "10"}).ok
    assert not parse_coupon_form({"code": "DEZ", "type": "PERCENT", "value": "95"}).ok
    r = parse_coupon_form({"code": "FIXO", "type": "FIXED", "value": "50,00", "min_subtotal": "40,00"})
    assert "min_subtotal" in r.errors
    r = parse_coupon_form({"code": "DATAS", "type": "FREE_SHIPPING", "valid_from": "2026-12-10", "valid_until": "2026-12-01"})
    assert "valid_until" in r.errors
