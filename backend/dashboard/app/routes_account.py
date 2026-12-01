"""Minha conta (administrador): trocar a senha e ligar a verificação em duas etapas."""

from __future__ import annotations

from datetime import datetime, timezone

from fastapi import APIRouter, Depends, Request

from . import totp
from .db import ADMINS, get_db
from .security import audit, check_password, current_admin, hash_password, password_problem, start_session, verify_csrf
from .web import flash, read_form, redirect, render

router = APIRouter(prefix="/conta")


async def _full(admin: dict) -> dict:
    return await get_db()[ADMINS].find_one({"_id": admin["_id"]}) or {}


def _page(request, admin, status_code=200, **extra):
    pending = request.session.get("totp_setup")
    ctx = {"setup_key": totp.pretty(pending) if pending else None,
           "setup_uri": totp.otpauth_uri(pending, admin.get("email", "")) if pending else None}
    ctx.update(extra)
    return render(request, "account.html", admin, status_code=status_code, **ctx)


@router.get("")
async def account(request: Request, admin: dict = Depends(current_admin)):
    full = await _full(admin)
    return _page(request, admin, recovery_left=len(full.get("recoveryCodes") or []))


@router.post("/senha")
async def change_password(request: Request, admin: dict = Depends(current_admin)):
    form, _ = await read_form(request)
    verify_csrf(request, form.get("csrf_token"))
    full = await _full(admin)
    current = str(form.get("current", ""))[:200]
    new = str(form.get("new", ""))[:200]
    errors: dict = {}
    if not check_password(current, full.get("passwordHash")):
        errors["current"] = "Senha atual incorreta."
    problem = password_problem(new)
    if problem:
        errors["new"] = problem
    elif new != str(form.get("confirm", "")):
        errors["confirm"] = "As senhas não conferem."
    elif check_password(new, full.get("passwordHash")):
        errors["new"] = "Use uma senha diferente da atual."
    if errors:
        return _page(request, admin, 422, errors=errors, recovery_left=len(full.get("recoveryCodes") or []))

    version = int(full.get("sessionVersion", 0)) + 1
    await get_db()[ADMINS].update_one(
        {"_id": admin["_id"]},
        {"$set": {"passwordHash": hash_password(new), "mustChangePassword": False, "sessionVersion": version,
                  "updatedAt": datetime.now(timezone.utc)}},
    )
    # Outras sessões abertas com a senha antiga são encerradas; esta continua.
    start_session(request, {**full, "sessionVersion": version})
    await audit(admin, "conta.senha", admin["email"], "")
    flash(request, "Senha alterada. Outras sessões abertas foram encerradas.")
    return redirect("/conta")


@router.post("/2fa/iniciar")
async def totp_start(request: Request, admin: dict = Depends(current_admin)):
    form, _ = await read_form(request)
    verify_csrf(request, form.get("csrf_token"))
    request.session["totp_setup"] = totp.new_secret()
    return redirect("/conta#2fa")


@router.post("/2fa/cancelar")
async def totp_cancel(request: Request, admin: dict = Depends(current_admin)):
    form, _ = await read_form(request)
    verify_csrf(request, form.get("csrf_token"))
    request.session.pop("totp_setup", None)
    return redirect("/conta")


@router.post("/2fa/ativar")
async def totp_enable(request: Request, admin: dict = Depends(current_admin)):
    form, _ = await read_form(request)
    verify_csrf(request, form.get("csrf_token"))
    secret = request.session.get("totp_setup")
    if not secret:
        return redirect("/conta")
    counter = totp.verify(secret, str(form.get("code", "")))
    if counter is None:
        return _page(request, admin, 422, totp_error="Código incorreto. Confira se a hora do celular está automática.")
    codes = totp.recovery_codes()
    await get_db()[ADMINS].update_one(
        {"_id": admin["_id"]},
        {"$set": {"totpEnabled": True, "totpSecret": secret, "totpLastCounter": counter,
                  "recoveryCodes": [totp.hash_recovery(c) for c in codes], "updatedAt": datetime.now(timezone.utc)}},
    )
    request.session.pop("totp_setup", None)
    await audit(admin, "conta.2fa.ativar", admin["email"], "")
    flash(request, "Verificação em duas etapas ativada.")
    return _page(request, {**admin, "totpEnabled": True}, new_codes=codes, recovery_left=len(codes))


@router.post("/2fa/codigos")
async def totp_new_codes(request: Request, admin: dict = Depends(current_admin)):
    form, _ = await read_form(request)
    verify_csrf(request, form.get("csrf_token"))
    full = await _full(admin)
    if not full.get("totpEnabled"):
        return redirect("/conta")
    if not check_password(str(form.get("password", ""))[:200], full.get("passwordHash")):
        return _page(request, admin, 422, codes_error="Senha incorreta.", recovery_left=len(full.get("recoveryCodes") or []))
    codes = totp.recovery_codes()
    await get_db()[ADMINS].update_one({"_id": admin["_id"]}, {"$set": {"recoveryCodes": [totp.hash_recovery(c) for c in codes]}})
    await audit(admin, "conta.2fa.codigos", admin["email"], "")
    return _page(request, admin, new_codes=codes, recovery_left=len(codes))


@router.post("/2fa/desativar")
async def totp_disable(request: Request, admin: dict = Depends(current_admin)):
    form, _ = await read_form(request)
    verify_csrf(request, form.get("csrf_token"))
    full = await _full(admin)
    ok_password = check_password(str(form.get("password", ""))[:200], full.get("passwordHash"))
    ok_code = totp.verify(full.get("totpSecret", ""), str(form.get("code", "")), full.get("totpLastCounter")) is not None
    if not (ok_password and ok_code):
        return _page(request, admin, 422, disable_error="Senha ou código incorretos.",
                     recovery_left=len(full.get("recoveryCodes") or []))
    await get_db()[ADMINS].update_one(
        {"_id": admin["_id"]},
        {"$set": {"totpEnabled": False, "updatedAt": datetime.now(timezone.utc)},
         "$unset": {"totpSecret": "", "totpLastCounter": "", "recoveryCodes": ""}},
    )
    await audit(admin, "conta.2fa.desativar", admin["email"], "")
    flash(request, "Verificação em duas etapas desativada.")
    return redirect("/conta")
