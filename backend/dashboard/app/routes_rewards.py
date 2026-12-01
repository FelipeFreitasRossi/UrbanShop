"""Recompensas do Urban Club (trocadas por pontos)."""

from __future__ import annotations

from datetime import datetime, timezone

from bson import ObjectId
from bson.errors import InvalidId
from fastapi import APIRouter, Depends, HTTPException, Request

from .catalog import BRT, format_money, parse_reward_form
from .config import get_settings
from .db import REDEMPTIONS, REWARDS, get_db
from .security import audit, current_admin, verify_csrf
from .web import flash, read_form, redirect, render

router = APIRouter(prefix="/recompensas")


def _oid(value: str) -> ObjectId:
    try:
        return ObjectId(value)
    except (InvalidId, TypeError):
        raise HTTPException(404) from None


async def _find(reward_id: str) -> dict:
    reward = await get_db()[REWARDS].find_one({"_id": _oid(reward_id)})
    if reward is None:
        raise HTTPException(404)
    return reward


def _form_from_reward(r: dict) -> dict:
    value = r.get("value")
    if r.get("type") == "DESCONTO_FIXO" and value is not None:
        value = format_money(value)
    until = r.get("validUntil")
    return {
        "title": r.get("title", ""),
        "description": r.get("description", ""),
        "type": r.get("type", ""),
        "value": "" if value is None else value,
        "points_cost": r.get("pointsCost", ""),
        "min_tier": r.get("minTier", "URBAN_BASIC"),
        "stock": "" if r.get("stock") is None else r["stock"],
        "valid_until": until.astimezone(BRT).date().isoformat() if until else "",
        "image_url": r.get("imageUrl") or "",
        "active": r.get("active", True),
    }


def _form_from_post(form: dict) -> dict:
    return {**form, "active": form.get("active") == "on"}


def _page(request, admin, form, errors, reward, status_code=200):
    return render(request, "reward_form.html", admin, status_code=status_code, form=form, errors=errors, reward=reward)


@router.get("")
async def list_rewards(request: Request, admin: dict = Depends(current_admin)):
    rewards = await get_db()[REWARDS].find().sort([("active", -1), ("pointsCost", 1)]).to_list(200)
    pending = await get_db()[REDEMPTIONS].count_documents({"status": "PENDING"})
    return render(request, "rewards.html", admin, rewards=rewards, now=datetime.now(timezone.utc), pending=pending)


@router.get("/nova")
async def new_reward(request: Request, admin: dict = Depends(current_admin)):
    return _page(request, admin, {"active": True, "min_tier": "URBAN_BASIC"}, {}, None)


@router.post("/nova")
async def create_reward(request: Request, admin: dict = Depends(current_admin)):
    form, _ = await read_form(request)
    verify_csrf(request, form.get("csrf_token"))
    result = parse_reward_form(form, get_settings().media_base_url)
    if not result.ok:
        return _page(request, admin, _form_from_post(form), result.errors, None, 422)
    now = datetime.now(timezone.utc)
    data = {**result.data, "redeemedCount": 0, "createdAt": now, "updatedAt": now, "updatedBy": admin["email"]}
    inserted = await get_db()[REWARDS].insert_one(data)
    await audit(admin, "recompensa.criar", str(inserted.inserted_id), data["title"])
    flash(request, f"Recompensa “{data['title']}” criada.")
    return redirect("/recompensas")


@router.get("/{reward_id}")
async def edit_reward(reward_id: str, request: Request, admin: dict = Depends(current_admin)):
    reward = await _find(reward_id)
    return _page(request, admin, _form_from_reward(reward), {}, reward)


@router.post("/{reward_id}")
async def update_reward(reward_id: str, request: Request, admin: dict = Depends(current_admin)):
    reward = await _find(reward_id)
    form, _ = await read_form(request)
    verify_csrf(request, form.get("csrf_token"))
    result = parse_reward_form(form, get_settings().media_base_url)
    if not result.ok:
        return _page(request, admin, _form_from_post(form), result.errors, reward, 422)
    data = {**result.data, "updatedAt": datetime.now(timezone.utc), "updatedBy": admin["email"]}
    await get_db()[REWARDS].update_one({"_id": reward["_id"]}, {"$set": data})
    await audit(admin, "recompensa.editar", reward_id, data["title"])
    flash(request, f"Recompensa “{data['title']}” atualizada.")
    return redirect("/recompensas")


@router.post("/{reward_id}/ativar")
async def toggle_reward(reward_id: str, request: Request, admin: dict = Depends(current_admin)):
    form, _ = await read_form(request)
    verify_csrf(request, form.get("csrf_token"))
    reward = await _find(reward_id)
    active = not reward.get("active", True)
    await get_db()[REWARDS].update_one(
        {"_id": reward["_id"]},
        {"$set": {"active": active, "updatedAt": datetime.now(timezone.utc), "updatedBy": admin["email"]}},
    )
    await audit(admin, "recompensa.ativar", reward_id, "ativa" if active else "pausada")
    flash(request, f"“{reward['title']}” {'ativada' if active else 'pausada'}.")
    return redirect("/recompensas")


@router.post("/{reward_id}/excluir")
async def delete_reward(reward_id: str, request: Request, admin: dict = Depends(current_admin)):
    form, _ = await read_form(request)
    verify_csrf(request, form.get("csrf_token"))
    reward = await _find(reward_id)
    if reward.get("redeemedCount", 0) > 0:
        await get_db()[REWARDS].update_one({"_id": reward["_id"]}, {"$set": {"active": False}})
        flash(request, f"“{reward['title']}” já foi resgatada por clientes, então foi pausada em vez de excluída.")
    else:
        await get_db()[REWARDS].delete_one({"_id": reward["_id"]})
        flash(request, f"“{reward['title']}” foi excluída.")
    await audit(admin, "recompensa.excluir", reward_id, reward["title"])
    return redirect("/recompensas")
