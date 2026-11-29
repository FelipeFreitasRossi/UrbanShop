"""Clientes cadastrados na loja (dados reais da coleção `users`, criada pela API Java)."""

from __future__ import annotations

import math
import re

from fastapi import APIRouter, Depends, Request

from .analytics import latest_customers
from .db import USERS, get_db
from .security import audit, current_admin
from .web import render

router = APIRouter(prefix="/clientes")
PAGE_SIZE = 25


@router.get("")
async def list_customers(request: Request, admin: dict = Depends(current_admin)):
    q = request.query_params
    search = q.get("q", "").strip()[:60]
    status = q.get("status", "")
    try:
        page = max(1, int(q.get("pagina", "1")))
    except ValueError:
        page = 1

    query: dict = {}
    if search:
        pattern = re.compile(re.escape(search), re.IGNORECASE)
        query["$or"] = [{"name": pattern}, {"email": pattern}]
    if status == "confirmados":
        query["emailVerified"] = True
    elif status == "pendentes":
        query["emailVerified"] = {"$ne": True}

    db = get_db()
    total = await db[USERS].count_documents(query)
    all_customers = await db[USERS].count_documents({})
    verified = await db[USERS].count_documents({"emailVerified": True})
    pages = max(1, math.ceil(total / PAGE_SIZE))
    page = min(page, pages)
    customers = await latest_customers(PAGE_SIZE, (page - 1) * PAGE_SIZE, query)

    # LGPD: registra quem consultou dados pessoais de clientes.
    await audit(admin, "clientes.listar", f"pagina {page}", f"busca={search!r} status={status!r}")
    return render(
        request,
        "customers.html",
        admin,
        customers=customers,
        total=total,
        all_customers=all_customers,
        verified=verified,
        page=page,
        pages=pages,
        filters={"q": search, "status": status},
    )
