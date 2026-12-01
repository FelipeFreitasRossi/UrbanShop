"""Equipe (só o dono): quem acessa o painel, com qual perfil, e o registro de atividades."""

from __future__ import annotations

import re
import secrets
from datetime import datetime, timezone

from bson import ObjectId
from bson.errors import InvalidId
from fastapi import APIRouter, Depends, HTTPException, Request
from pymongo.errors import DuplicateKeyError

from .db import ADMINS, AUDIT, get_db
from .security import ROLES, audit, hash_password, owner_required, verify_csrf
from .web import flash, read_form, redirect, render

router = APIRouter(prefix="/equipe")
EMAIL_RE = re.compile(r"^[^\s@]+@[^\s@]+\.[^\s@]+$")


def _temp_password() -> str:
    """Senha provisória forte e fácil de ditar (ex.: Kq7m-Xp3r-Ab9t)."""
    alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghjkmnpqrstuvwxyz23456789"
    return "-".join("".join(secrets.choice(alphabet) for _ in range(4)) for _ in range(3)) + "1a"


async def _find(member_id: str) -> dict:
    try:
        oid = ObjectId(member_id)
    except (InvalidId, TypeError):
        raise HTTPException(404) from None
    member = await get_db()[ADMINS].find_one({"_id": oid}, {"passwordHash": 0, "totpSecret": 0, "recoveryCodes": 0})
    if member is None:
        raise HTTPException(404)
    return member


async def _owners_active() -> int:
    return await get_db()[ADMINS].count_documents({"role": {"$in": ["OWNER", None]}, "active": {"$ne": False}})


@router.get("")
async def team(request: Request, admin: dict = Depends(owner_required)):
    members = await get_db()[ADMINS].find({}, {"passwordHash": 0, "totpSecret": 0, "recoveryCodes": 0}).sort("createdAt", 1).to_list(100)
    for m in members:
        m.setdefault("role", "OWNER")
    temp = request.session.pop("temp_password", None)
    return render(request, "team.html", admin, members=members, ROLES=ROLES, errors={}, form={"role": "STAFF"},
                  temp_password=temp)


@router.post("")
async def add_member(request: Request, admin: dict = Depends(owner_required)):
    form, _ = await read_form(request)
    verify_csrf(request, form.get("csrf_token"))
    name = str(form.get("name", "")).strip()[:80]
    email = str(form.get("email", "")).strip().lower()[:160]
    role = str(form.get("role", "STAFF"))
    errors = {}
    if len(name) < 2:
        errors["name"] = "Informe o nome."
    if not EMAIL_RE.match(email):
        errors["email"] = "E-mail inválido."
    if role not in ROLES:
        errors["role"] = "Escolha o perfil."
    temp = _temp_password()
    if not errors:
        now = datetime.now(timezone.utc)
        try:
            await get_db()[ADMINS].insert_one({
                "name": name, "email": email, "role": role, "passwordHash": hash_password(temp), "active": True,
                "mustChangePassword": True, "failedLogins": 0, "lockedUntil": None, "sessionVersion": 0,
                "createdAt": now, "updatedAt": now, "createdBy": admin["email"],
            })
        except DuplicateKeyError:
            errors["email"] = "Já existe um acesso com este e-mail."
    if errors:
        members = await get_db()[ADMINS].find({}, {"passwordHash": 0, "totpSecret": 0, "recoveryCodes": 0}).sort("createdAt", 1).to_list(100)
        for m in members:
            m.setdefault("role", "OWNER")
        return render(request, "team.html", admin, status_code=422, members=members, ROLES=ROLES, errors=errors,
                      form={"name": name, "email": email, "role": role})
    await audit(admin, "equipe.adicionar", email, ROLES[role])
    request.session["temp_password"] = {"email": email, "password": temp}
    return redirect("/equipe")


@router.post("/{member_id}/senha")
async def reset_password(member_id: str, request: Request, admin: dict = Depends(owner_required)):
    form, _ = await read_form(request)
    verify_csrf(request, form.get("csrf_token"))
    member = await _find(member_id)
    if member["_id"] == admin["_id"]:
        flash(request, "Para trocar a sua senha, use Minha conta.", "error")
        return redirect("/equipe")
    temp = _temp_password()
    await get_db()[ADMINS].update_one(
        {"_id": member["_id"]},
        {"$set": {"passwordHash": hash_password(temp), "mustChangePassword": True, "failedLogins": 0, "lockedUntil": None,
                  "updatedAt": datetime.now(timezone.utc)}, "$inc": {"sessionVersion": 1}},
    )
    await audit(admin, "equipe.senha", member["email"], "senha provisória gerada")
    request.session["temp_password"] = {"email": member["email"], "password": temp}
    return redirect("/equipe")


@router.post("/{member_id}/ativar")
async def toggle_member(member_id: str, request: Request, admin: dict = Depends(owner_required)):
    form, _ = await read_form(request)
    verify_csrf(request, form.get("csrf_token"))
    member = await _find(member_id)
    active = not member.get("active", True)
    if member["_id"] == admin["_id"]:
        flash(request, "Você não pode desativar o seu próprio acesso.", "error")
        return redirect("/equipe")
    if not active and member.get("role", "OWNER") == "OWNER" and await _owners_active() <= 1:
        flash(request, "A loja precisa de pelo menos um dono ativo.", "error")
        return redirect("/equipe")
    await get_db()[ADMINS].update_one(
        {"_id": member["_id"]},
        {"$set": {"active": active, "updatedAt": datetime.now(timezone.utc)}, "$inc": {"sessionVersion": 1}},
    )
    await audit(admin, "equipe.ativar", member["email"], "ativo" if active else "desativado")
    flash(request, f"Acesso de {member['email']} {'reativado' if active else 'desativado'}.")
    return redirect("/equipe")


@router.post("/{member_id}/perfil")
async def change_role(member_id: str, request: Request, admin: dict = Depends(owner_required)):
    form, _ = await read_form(request)
    verify_csrf(request, form.get("csrf_token"))
    member = await _find(member_id)
    role = str(form.get("role", ""))
    if role not in ROLES:
        raise HTTPException(400, "Perfil inválido.")
    if member.get("role", "OWNER") == "OWNER" and role != "OWNER" and await _owners_active() <= 1:
        flash(request, "A loja precisa de pelo menos um dono ativo.", "error")
        return redirect("/equipe")
    await get_db()[ADMINS].update_one(
        {"_id": member["_id"]}, {"$set": {"role": role, "updatedAt": datetime.now(timezone.utc)}}
    )
    await audit(admin, "equipe.perfil", member["email"], ROLES[role])
    flash(request, f"{member['email']} agora tem o perfil {ROLES[role]}.")
    return redirect("/equipe")


@router.get("/atividades")
async def activity(request: Request, admin: dict = Depends(owner_required)):
    q = request.query_params.get("q", "").strip()[:60]
    query = {}
    if q:
        pattern = re.compile(re.escape(q), re.IGNORECASE)
        query = {"$or": [{"adminEmail": pattern}, {"action": pattern}, {"target": pattern}]}
    items = await get_db()[AUDIT].find(query).sort("createdAt", -1).to_list(300)
    return render(request, "activity.html", admin, items=items, q=q)
