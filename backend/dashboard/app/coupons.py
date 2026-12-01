"""Cupons de desconto (lidos pela API Java no checkout)."""

from __future__ import annotations

import re
from datetime import date, datetime, time

from .catalog import BRT, FormResult, _int, _text, parse_money

COUPON_TYPES = {
    "PERCENT": "Desconto em %",
    "FIXED": "Desconto em R$",
    "FREE_SHIPPING": "Frete grátis",
}
CODE_RE = re.compile(r"^[A-Z0-9][A-Z0-9-]{2,29}$")


def normalize_code(raw: str) -> str:
    return re.sub(r"[^A-Z0-9-]", "", (raw or "").strip().upper())[:30]


def coupon_label(c: dict) -> str:
    if c.get("type") == "PERCENT":
        return f"{c.get('value')}% off"
    if c.get("type") == "FIXED":
        from .catalog import money_br

        return f"{money_br(c.get('value'))} off"
    return "Frete grátis"


def parse_coupon_form(form: dict) -> FormResult:
    r = FormResult()
    d = r.data

    d["code"] = normalize_code(_text(form, "code", 40))
    if not CODE_RE.match(d["code"]):
        r.errors["code"] = "Use de 3 a 30 letras, números ou hífen. Ex.: BEMVINDO10"
    elif d["code"].startswith("UC-"):
        r.errors["code"] = "Códigos que começam com UC- são reservados ao Urban Club."

    d["description"] = _text(form, "description", 120)

    d["type"] = _text(form, "type", 20)
    if d["type"] not in COUPON_TYPES:
        r.errors["type"] = "Escolha o tipo."

    d["value"] = 0
    if d["type"] == "PERCENT":
        pct = _int(form, "value")
        if pct is None or not 1 <= pct <= 90:
            r.errors["value"] = "Informe um desconto entre 1 e 90%."
        d["value"] = pct or 0
    elif d["type"] == "FIXED":
        cents = parse_money(_text(form, "value", 20))
        if cents is None:
            r.errors["value"] = "Informe o valor do desconto, ex.: 20,00."
        d["value"] = cents or 0

    min_raw = _text(form, "min_subtotal", 20)
    d["minSubtotalCents"] = 0
    if min_raw:
        cents = parse_money(min_raw)
        if cents is None:
            r.errors["min_subtotal"] = "Valor mínimo inválido. Deixe vazio para qualquer valor."
        d["minSubtotalCents"] = cents or 0
    if d["type"] == "FIXED" and d["value"] and d["minSubtotalCents"] and d["value"] >= d["minSubtotalCents"]:
        r.errors["min_subtotal"] = "O pedido mínimo precisa ser maior que o desconto."

    uses_raw = _text(form, "max_uses", 12)
    d["maxUses"] = None
    if uses_raw:
        uses = _int(form, "max_uses")
        if uses is None or uses < 1:
            r.errors["max_uses"] = "Quantidade inválida. Deixe vazio para ilimitado."
        d["maxUses"] = uses

    d["oneUsePerCustomer"] = form.get("one_per_customer") == "on"

    d["validFrom"] = None
    d["validUntil"] = None
    for field, key, end in (("valid_from", "validFrom", False), ("valid_until", "validUntil", True)):
        raw = _text(form, field, 10)
        if raw:
            try:
                day = date.fromisoformat(raw)
                d[key] = datetime.combine(day, time(23, 59, 59) if end else time(0, 0), tzinfo=BRT)
            except ValueError:
                r.errors[field] = "Data inválida."
    if d["validFrom"] and d["validUntil"] and d["validUntil"] < d["validFrom"]:
        r.errors["valid_until"] = "A data final precisa ser depois da inicial."

    d["active"] = form.get("active") == "on"
    return r


def form_from_coupon(c: dict) -> dict:
    from .catalog import format_money

    value = c.get("value")
    if c.get("type") == "FIXED":
        value = format_money(value)
    return {
        "code": c.get("code", ""),
        "description": c.get("description") or "",
        "type": c.get("type", ""),
        "value": "" if not value else value,
        "min_subtotal": format_money(c["minSubtotalCents"]) if c.get("minSubtotalCents") else "",
        "max_uses": "" if c.get("maxUses") is None else c["maxUses"],
        "one_per_customer": c.get("oneUsePerCustomer", False),
        "valid_from": c["validFrom"].astimezone(BRT).date().isoformat() if c.get("validFrom") else "",
        "valid_until": c["validUntil"].astimezone(BRT).date().isoformat() if c.get("validUntil") else "",
        "active": c.get("active", True),
    }
