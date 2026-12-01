"""Tabela de frete por região (lida pela API Java em shipping/ShippingService.java)."""

from __future__ import annotations

from datetime import datetime, timezone

from fastapi import APIRouter, Depends, Request

from .catalog import format_money, parse_money
from .db import SETTINGS, get_db
from .security import audit, owner_required, verify_csrf
from .web import flash, read_form, redirect, render

router = APIRouter(prefix="/frete")

REGIONS = {
    "SUDESTE": ("Sudeste", "SP, RJ, MG, ES"),
    "SUL": ("Sul", "PR, SC, RS"),
    "CENTRO_OESTE": ("Centro-Oeste", "DF, GO, MT, MS"),
    "NORDESTE": ("Nordeste", "BA, SE, AL, PE, PB, RN, CE, PI, MA"),
    "NORTE": ("Norte", "PA, AM, AP, RR, RO, AC, TO"),
}
# Mesmos valores iniciais da API (até a loja salvar os seus).
DEFAULTS = {
    "SUDESTE": (1990, 3, 6),
    "SUL": (2490, 4, 8),
    "CENTRO_OESTE": (2790, 5, 9),
    "NORDESTE": (2990, 6, 12),
    "NORTE": (3490, 8, 15),
}
DEFAULT_FREE_FROM = 29900


async def load_settings() -> dict:
    doc = await get_db()[SETTINGS].find_one({"_id": "shipping"}) or {}
    regions = doc.get("regions") or {}
    out = {}
    for key in REGIONS:
        price, min_d, max_d = DEFAULTS[key]
        r = regions.get(key) or {}
        out[key] = {
            "price": format_money(r.get("priceCents", price)),
            "min_days": r.get("minDays", min_d),
            "max_days": r.get("maxDays", max_d),
        }
    free = doc.get("freeFromCents", DEFAULT_FREE_FROM)
    return {"regions": out, "free_from": format_money(free) if free else "", "updated": doc.get("updatedAt"),
            "updated_by": doc.get("updatedBy")}


@router.get("")
async def shipping_page(request: Request, admin: dict = Depends(owner_required)):
    data = await load_settings()
    return render(request, "shipping.html", admin, data=data, errors={}, REGIONS=REGIONS)


@router.post("")
async def save_shipping(request: Request, admin: dict = Depends(owner_required)):
    form, _ = await read_form(request)
    verify_csrf(request, form.get("csrf_token"))
    errors: dict = {}
    regions: dict = {}
    shown: dict = {}
    for key in REGIONS:
        raw_price = (form.get(f"{key}_price") or "").strip()
        price = 0 if raw_price in ("0", "0,00", "") else parse_money(raw_price)
        try:
            min_d = int(form.get(f"{key}_min") or 0)
            max_d = int(form.get(f"{key}_max") or 0)
        except ValueError:
            min_d = max_d = 0
        shown[key] = {"price": raw_price, "min_days": min_d or "", "max_days": max_d or ""}
        if price is None or price > 100_000:
            errors[key] = "Valor do frete inválido (até R$ 1.000,00)."
        elif not (1 <= min_d <= max_d <= 60):
            errors[key] = "Prazo inválido: o mínimo precisa ser menor ou igual ao máximo (1 a 60 dias)."
        regions[key] = {"priceCents": price or 0, "minDays": min_d, "maxDays": max_d}

    free_raw = (form.get("free_from") or "").strip()
    free = 0 if not free_raw else parse_money(free_raw)
    if free is None:
        errors["free_from"] = "Valor inválido. Deixe vazio para não ter frete grátis."

    if errors:
        data = {"regions": shown, "free_from": free_raw}
        return render(request, "shipping.html", admin, status_code=422, data=data, errors=errors, REGIONS=REGIONS)

    await get_db()[SETTINGS].update_one(
        {"_id": "shipping"},
        {"$set": {"regions": regions, "freeFromCents": free or 0, "updatedAt": datetime.now(timezone.utc),
                  "updatedBy": admin["email"]}},
        upsert=True,
    )
    await audit(admin, "frete.salvar", "tabela", f"frete grátis a partir de {free or 0}")
    flash(request, "Tabela de frete salva. A loja passa a usar os novos valores em até 1 minuto.")
    return redirect("/frete")
