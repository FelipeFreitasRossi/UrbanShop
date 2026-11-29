"""Entrar e sair do painel."""

from __future__ import annotations

from fastapi import APIRouter, Request

from .security import authenticate, client_ip, end_session, login_limiter, start_session, verify_csrf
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

    start_session(request, admin)
    flash(request, f"Bem-vindo, {admin.get('name', '').split(' ')[0] or 'administrador'}!")
    return redirect("/")


@router.post("/logout")
async def logout(request: Request):
    form, _ = await read_form(request)
    verify_csrf(request, form.get("csrf_token"))
    end_session(request)
    return redirect("/login")
