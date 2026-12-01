"""UrbanShop — Painel administrativo (FastAPI).

Rode com:  uvicorn app.main:app --reload --port 8000
Abra:      http://localhost:8000
"""

from __future__ import annotations

import logging
from contextlib import asynccontextmanager

from pathlib import Path
from urllib.parse import urlsplit

from fastapi import FastAPI, Request
from fastapi.responses import PlainTextResponse
from fastapi.staticfiles import StaticFiles
from starlette.exceptions import HTTPException
from starlette.middleware.sessions import SessionMiddleware

from . import (
    routes_account,
    routes_auth,
    routes_coupons,
    routes_customers,
    routes_dashboard,
    routes_orders,
    routes_products,
    routes_redemptions,
    routes_reviews,
    routes_rewards,
    routes_shipping,
    routes_team,
)
from .config import MEDIA_DIR, get_settings
from .db import close_db, ensure_indexes
from .security import SESSION_HOURS, LoginRequired, PasswordChangeRequired
from .web import redirect, render, templates

log = logging.getLogger("urbanshop.dashboard")
settings = get_settings()
MAX_BODY_BYTES = 40 * 1024 * 1024
_media = urlsplit(settings.media_base_url)
MEDIA_ORIGIN = f"{_media.scheme}://{_media.netloc}" if _media.netloc else ""


@asynccontextmanager
async def lifespan(_: FastAPI):
    try:
        await ensure_indexes()
        log.info("Índices do MongoDB verificados.")
    except Exception as exc:  # o painel ainda abre e mostra o erro nas páginas
        log.error("Não foi possível falar com o MongoDB: %s", exc)
    yield
    await close_db()


app = FastAPI(
    title="UrbanShop · Painel",
    lifespan=lifespan,
    docs_url=None,  # sem /docs públicos
    redoc_url=None,
    openapi_url=None,
)


@app.middleware("http")
async def security_headers(request: Request, call_next):
    length = request.headers.get("content-length")
    if length and length.isdigit() and int(length) > MAX_BODY_BYTES:
        return PlainTextResponse("Envio muito grande.", status_code=413)
    response = await call_next(request)
    h = response.headers
    h.setdefault(
        "Content-Security-Policy",
        f"default-src 'self'; img-src 'self' https: data: blob: {MEDIA_ORIGIN}; style-src 'self' 'unsafe-inline'; script-src 'self'; font-src 'self'; frame-ancestors 'none'; "
        "form-action 'self'; base-uri 'none'; object-src 'none'",
    )
    h.setdefault("X-Content-Type-Options", "nosniff")
    h.setdefault("X-Frame-Options", "DENY")
    h.setdefault("Referrer-Policy", "no-referrer")
    h.setdefault("Permissions-Policy", "camera=(), microphone=(), geolocation=()")
    if not request.url.path.startswith(("/static", "/media")):
        h.setdefault("Cache-Control", "no-store")
        h.setdefault("X-Robots-Tag", "noindex, nofollow")
    return response


app.add_middleware(
    SessionMiddleware,
    secret_key=settings.session_secret,
    session_cookie="urbanshop_admin",
    max_age=SESSION_HOURS * 3600,
    same_site="strict",
    https_only=settings.cookie_secure,
)

MEDIA_DIR.mkdir(parents=True, exist_ok=True)
app.mount("/static", StaticFiles(directory=str(Path(__file__).parent / "static")), name="static")
app.mount("/media", StaticFiles(directory=str(MEDIA_DIR)), name="media")

app.include_router(routes_auth.router)
app.include_router(routes_account.router)
app.include_router(routes_team.router)
app.include_router(routes_dashboard.router)
app.include_router(routes_products.router)
app.include_router(routes_redemptions.router)  # antes de /recompensas/{id}
app.include_router(routes_rewards.router)
app.include_router(routes_coupons.router)
app.include_router(routes_reviews.router)
app.include_router(routes_shipping.router)
app.include_router(routes_customers.router)
app.include_router(routes_orders.router)


@app.get("/robots.txt", include_in_schema=False)
async def robots():
    return PlainTextResponse("User-agent: *\nDisallow: /\n")


@app.exception_handler(LoginRequired)
async def login_required(request: Request, _: LoginRequired):
    return redirect("/login")


@app.exception_handler(PasswordChangeRequired)
async def password_change_required(request: Request, _: PasswordChangeRequired):
    return redirect("/conta")


@app.exception_handler(HTTPException)
async def http_error(request: Request, exc: HTTPException):
    messages = {404: "Página não encontrada.", 405: "Ação não permitida."}
    text = exc.detail if isinstance(exc.detail, str) and exc.status_code not in messages else messages.get(exc.status_code, "Algo deu errado.")
    return render(request, "error.html", status_code=exc.status_code, message=text)


@app.exception_handler(Exception)
async def unexpected_error(request: Request, exc: Exception):
    log.exception("Erro inesperado em %s", request.url.path)
    # Aqui a sessão pode não estar disponível, então a página de erro é montada sem ela.
    return templates.TemplateResponse(
        request,
        "error.html",
        {
            "admin": None,
            "csrf": "",
            "flashes": [],
            "path": request.url.path,
            "message": "Não foi possível concluir. Verifique se o MongoDB está acessível e tente de novo.",
        },
        status_code=500,
    )
