"""Entrar e sair do painel (com verificação em duas etapas opcional)."""

from __future__ import annotations

from datetime import datetime, timezone

from fastapi import APIRouter, Request

from . import totp
from .db import ADMINS, get_db
from .security import (
    audit,
    authenticate,
    begin_two_factor,
    client_ip,
    end_session,
    login_limiter,
    pending_admin,
    start_session,
    verify_csrf,
)
from .web import flash, read_form, redirect, render

router = APIRouter()


@router.get("/login")
async def login_page(request: Request):
    if request.session.get("admin_id"):
        return redirect("/")
    return render(request, "login.html")


@router.post("/login")
async def login(request: Request):
    form, _ = await read_form(request)
    verify_csrf(request, form.get("csrf_token"))
    email = str(form.get("email", ""))[:160]
    password = str(form.get("password", ""))[:200]

    if not login_limiter.allow(client_ip(request)):
        return render(request, "login.html", status_code=429, email=email,
                      error="Muitas tentativas. Aguarde alguns minutos e tente de novo.")

    admin, error = await authenticate(email, password)
    if admin is None:
        return render(request, "login.html", status_code=401, email=email, error=error)

    if admin.get("totpEnabled"):
        begin_two_factor(request, admin)
        return redirect("/login/codigo")

    return await _finish(request, admin)


async def _finish(request: Request, admin: dict):
    start_session(request, admin)
    await audit(admin, "painel.entrar", client_ip(request), "")
    if admin.get("mustChangePassword"):
        flash(request, "Crie sua senha definitiva para continuar.")
        return redirect("/conta")
    flash(request, f"Bem-vindo, {admin.get('name', '').split(' ')[0] or 'administrador'}!")
    return redirect("/")


@router.get("/login/codigo")
async def two_factor_page(request: Request):
    if await pending_admin(request) is None:
        return redirect("/login")
    return render(request, "login_2fa.html")


@router.post("/login/codigo")
async def two_factor(request: Request):
    form, _ = await read_form(request)
    verify_csrf(request, form.get("csrf_token"))
    admin = await pending_admin(request)
    if admin is None:
        flash(request, "O tempo para digitar o código acabou. Entre de novo.", "error")
        return redirect("/login")
    if not login_limiter.allow(client_ip(request)):
        return render(request, "login_2fa.html", status_code=429, error="Muitas tentativas. Aguarde alguns minutos.")

    tries = int(request.session.get("pending_tries", 0)) + 1
    request.session["pending_tries"] = tries
    if tries > 5:
        end_session(request)
        flash(request, "Muitos códigos errados. Entre de novo.", "error")
        return redirect("/login")

    code = str(form.get("code", "")).strip()[:20]
    db = get_db()
    counter = totp.verify(admin.get("totpSecret", ""), code, admin.get("totpLastCounter"))
    if counter is not None:
        # O mesmo código não pode ser usado duas vezes.
        await db[ADMINS].update_one({"_id": admin["_id"]}, {"$set": {"totpLastCounter": counter}})
        return await _finish(request, admin)

    hashed = totp.hash_recovery(code)
    if hashed in (admin.get("recoveryCodes") or []):
        await db[ADMINS].update_one(
            {"_id": admin["_id"]},
            {"$pull": {"recoveryCodes": hashed}, "$set": {"updatedAt": datetime.now(timezone.utc)}},
        )
        left = len(admin.get("recoveryCodes") or []) - 1
        response = await _finish(request, admin)
        flash(request, f"Você usou um código de recuperação. Restam {left}. Gere novos em Minha conta.", "error")
        return response

    return render(request, "login_2fa.html", status_code=401, error="Código incorreto. Confira o app autenticador.")


@router.post("/logout")
async def logout(request: Request):
    form, _ = await read_form(request)
    verify_csrf(request, form.get("csrf_token"))
    end_session(request)
    return redirect("/login")
