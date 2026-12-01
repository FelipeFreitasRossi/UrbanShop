"""Cupons de desconto: o lojista cria, pausa e acompanha o uso."""

from __future__ import annotations

from datetime import datetime, timezone

from bson import ObjectId
from bson.errors import InvalidId
from fastapi import APIRouter, Depends, HTTPException, Request
from pymongo.errors import DuplicateKeyError

from .coupons import COUPON_TYPES, coupon_label, form_from_coupon, parse_coupon_form
from .db import COUPONS, get_db
from .security import audit, current_admin, verify_csrf
from .web import flash, read_form, redirect, render

router = APIRouter(prefix="/cupons")


def _oid(value: str) -> ObjectId:
    try:
        return ObjectId(value)
    except (InvalidId, TypeError):
        raise HTTPException(404) from None


async def _find(coupon_id: str) -> dict:
    coupon = await get_db()[COUPONS].find_one({"_id": _oid(coupon_id)})
    if coupon is None:
        raise HTTPException(404)
    return coupon


def _page(request, admin, form, errors, coupon, status_code=200):
    return render(
        request, "coupon_form.html", admin, status_code=status_code, form=form, errors=errors, coupon=coupon,
        COUPON_TYPES=COUPON_TYPES,
    )


@router.get("")
async def list_coupons(request: Request, admin: dict = Depends(current_admin)):
    origin = request.query_params.get("origem", "loja")
    query = {"source": "URBAN_CLUB"} if origin == "club" else {"source": {"$ne": "URBAN_CLUB"}}
    coupons = await get_db()[COUPONS].find(query).sort([("active", -1), ("createdAt", -1)]).to_list(300)
    for c in coupons:
        c["label"] = coupon_label(c)
    return render(
        request, "coupons.html", admin, coupons=coupons, origin=origin, now=datetime.now(timezone.utc),
        COUPON_TYPES=COUPON_TYPES,
    )


@router.get("/novo")
async def new_coupon(request: Request, admin: dict = Depends(current_admin)):
    return _page(request, admin, {"active": True, "one_per_customer": True}, {}, None)


@router.post("/novo")
async def create_coupon(request: Request, admin: dict = Depends(current_admin)):
    form, _ = await read_form(request)
    verify_csrf(request, form.get("csrf_token"))
    result = parse_coupon_form(form)
    if not result.ok:
        return _page(request, admin, {**form, "active": form.get("active") == "on",
                                      "one_per_customer": form.get("one_per_customer") == "on"}, result.errors, None, 422)
    now = datetime.now(timezone.utc)
    data = {**result.data, "usedCount": 0, "usedBy": [], "userId": None, "source": "LOJA",
            "createdAt": now, "updatedAt": now, "updatedBy": admin["email"]}
    try:
        await get_db()[COUPONS].insert_one(data)
    except DuplicateKeyError:
        return _page(request, admin, form, {"code": "Já existe um cupom com este código."}, None, 422)
    await audit(admin, "cupom.criar", data["code"], coupon_label(data))
    flash(request, f"Cupom {data['code']} criado.")
    return redirect("/cupons")


@router.get("/{coupon_id}")
async def edit_coupon(coupon_id: str, request: Request, admin: dict = Depends(current_admin)):
    coupon = await _find(coupon_id)
    return _page(request, admin, form_from_coupon(coupon), {}, coupon)


@router.post("/{coupon_id}")
async def update_coupon(coupon_id: str, request: Request, admin: dict = Depends(current_admin)):
    coupon = await _find(coupon_id)
    form, _ = await read_form(request)
    verify_csrf(request, form.get("csrf_token"))
    if coupon.get("source") == "URBAN_CLUB":
        raise HTTPException(403)
    result = parse_coupon_form(form)
    if not result.ok:
        return _page(request, admin, {**form, "active": form.get("active") == "on",
                                      "one_per_customer": form.get("one_per_customer") == "on"}, result.errors, coupon, 422)
    data = {**result.data, "updatedAt": datetime.now(timezone.utc), "updatedBy": admin["email"]}
    try:
        await get_db()[COUPONS].update_one({"_id": coupon["_id"]}, {"$set": data})
    except DuplicateKeyError:
        return _page(request, admin, form, {"code": "Já existe um cupom com este código."}, coupon, 422)
    await audit(admin, "cupom.editar", data["code"], coupon_label(data))
    flash(request, f"Cupom {data['code']} atualizado.")
    return redirect("/cupons")


@router.post("/{coupon_id}/ativar")
async def toggle_coupon(coupon_id: str, request: Request, admin: dict = Depends(current_admin)):
    form, _ = await read_form(request)
    verify_csrf(request, form.get("csrf_token"))
    coupon = await _find(coupon_id)
    active = not coupon.get("active", True)
    await get_db()[COUPONS].update_one(
        {"_id": coupon["_id"]},
        {"$set": {"active": active, "updatedAt": datetime.now(timezone.utc), "updatedBy": admin["email"]}},
    )
    await audit(admin, "cupom.ativar", coupon["code"], "ativo" if active else "pausado")
    flash(request, f"Cupom {coupon['code']} {'ativado' if active else 'pausado'}.")
    return redirect("/cupons" + ("?origem=club" if coupon.get("source") == "URBAN_CLUB" else ""))


@router.post("/{coupon_id}/excluir")
async def delete_coupon(coupon_id: str, request: Request, admin: dict = Depends(current_admin)):
    form, _ = await read_form(request)
    verify_csrf(request, form.get("csrf_token"))
    coupon = await _find(coupon_id)
    if coupon.get("source") == "URBAN_CLUB":
        raise HTTPException(403)
    if coupon.get("usedCount", 0) > 0:
        await get_db()[COUPONS].update_one({"_id": coupon["_id"]}, {"$set": {"active": False}})
        flash(request, f"{coupon['code']} já foi usado em pedidos, então foi pausado em vez de excluído.")
    else:
        await get_db()[COUPONS].delete_one({"_id": coupon["_id"]})
        flash(request, f"Cupom {coupon['code']} excluído.")
    await audit(admin, "cupom.excluir", coupon["code"], "")
    return redirect("/cupons")
