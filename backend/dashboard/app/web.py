"""Ajudantes compartilhados pelas páginas: templates, avisos (flash) e formulários."""

from __future__ import annotations

from datetime import datetime
from pathlib import Path

from fastapi import Request
from fastapi.responses import RedirectResponse
from fastapi.templating import Jinja2Templates
from starlette.datastructures import UploadFile

from .catalog import BRT, CATEGORIES, GENDERS, REWARD_TYPES, STATUSES, TIERS, format_money, money_br
from .security import csrf_token

templates = Jinja2Templates(directory=str(Path(__file__).parent / "templates"))
templates.env.globals.update(
    CATEGORIES=CATEGORIES,
    GENDERS=GENDERS,
    STATUSES=STATUSES,
    REWARD_TYPES=REWARD_TYPES,
    TIERS=TIERS,
)
_STATIC = Path(__file__).parent / "static"


def asset(name: str) -> str:
    """URL do arquivo estático com a data de modificação: o navegador sempre baixa a versão nova
    (evita o visual "quebrado" por CSS antigo guardado em cache)."""
    try:
        version = int((_STATIC / name).stat().st_mtime)
    except OSError:
        version = 0
    return f"/static/{name}?v={version}"


templates.env.globals["asset"] = asset
templates.env.filters["money"] = money_br
templates.env.filters["money_input"] = format_money


def _br_date(value: datetime | None, with_time: bool = False) -> str:
    if not value:
        return "—"
    local = value.astimezone(BRT)
    return local.strftime("%d/%m/%Y %H:%M" if with_time else "%d/%m/%Y")


templates.env.filters["br_date"] = _br_date


def flash(request: Request, message: str, kind: str = "ok") -> None:
    messages = request.session.setdefault("flash", [])
    messages.append({"kind": kind, "text": message})
    request.session["flash"] = messages[-5:]


def render(request: Request, name: str, admin: dict | None = None, status_code: int = 200, **context):
    context.update(
        admin=admin,
        csrf=csrf_token(request),
        flashes=request.session.pop("flash", []),
        path=request.url.path,
    )
    return templates.TemplateResponse(request, name, context, status_code=status_code)


def redirect(url: str) -> RedirectResponse:
    return RedirectResponse(url, status_code=303)


async def read_form(request: Request) -> tuple[dict, list[UploadFile]]:
    """Lê o formulário em um dict simples. Campos repetidos viram listas."""
    form = await request.form(max_files=8, max_fields=200)
    multi = {"sizes", "color_name", "color_hex"}
    data: dict = {}
    files: list[UploadFile] = []
    for key, value in form.multi_items():
        if isinstance(value, UploadFile):
            if value.filename:
                files.append(value)
            continue
        if key in multi:
            data.setdefault(key, []).append(value)
        else:
            data[key] = value
    return data, files
