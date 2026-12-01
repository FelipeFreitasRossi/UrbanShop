"""Vendas: pedidos recebidos, detalhes e atualização da situação."""

from __future__ import annotations

import math

from fastapi import APIRouter, Depends, HTTPException, Request
from fastapi.responses import JSONResponse, Response
from starlette.background import BackgroundTask

from .catalog import money_br
from .db import ORDERS, get_db
from .mailer import send_status_email
from .orders import (
    CANCELABLE,
    EMAIL_TEXT,
    FLOW,
    NEXT,
    NEXT_ACTION,
    NUMBER_RE,
    OPEN,
    STATUS_LABELS,
    StatusError,
    change_status,
    clean_tracking,
)
from .security import audit, current_admin, owner_required, verify_csrf
from .web import flash, read_form, redirect, render

router = APIRouter(prefix="/vendas")
PAGE_SIZE = 25


async def _find(number: str) -> dict:
    if not NUMBER_RE.match(number or ""):
        raise HTTPException(404)
    order = await get_db()[ORDERS].find_one({"number": number})
    if order is None:
        raise HTTPException(404)
    return order


@router.get("")
async def list_orders(request: Request, admin: dict = Depends(current_admin)):
    q = request.query_params
    status = q.get("status", "abertos")
    search = q.get("q", "").strip().upper()[:20]
    try:
        page = max(1, int(q.get("pagina", "1")))
    except ValueError:
        page = 1

    query: dict = {}
    if status == "abertos":
        query["status"] = {"$in": OPEN}
    elif status in STATUS_LABELS:
        query["status"] = status
    if search:
        query["number"] = {"$regex": "^" + "".join(c for c in search if c.isalnum() or c == "-")}

    db = get_db()
    total = await db[ORDERS].count_documents(query)
    pages = max(1, math.ceil(total / PAGE_SIZE))
    page = min(page, pages)
    orders = (
        await db[ORDERS].find(query, {"shippingAddress": 0, "statusHistory": 0})
        .sort("createdAt", -1).skip((page - 1) * PAGE_SIZE).limit(PAGE_SIZE).to_list(PAGE_SIZE)
    )
    counts = {
        row["_id"]: row["n"]
        for row in await (await db[ORDERS].aggregate([{"$group": {"_id": "$status", "n": {"$sum": 1}}}])).to_list(10)
    }
    return render(
        request, "orders.html", admin,
        orders=orders, total=total, page=page, pages=pages, status=status, search=search,
        counts=counts, open_count=sum(counts.get(s, 0) for s in OPEN), labels=STATUS_LABELS,
    )


@router.get("/exportar.csv")
async def export_csv(request: Request, admin: dict = Depends(owner_required)):
    """Planilha de vendas (abre no Excel). Só o dono; fica registrado no Registro de atividades."""
    import csv
    import io
    from datetime import datetime, timedelta, timezone

    try:
        days = max(1, min(366, int(request.query_params.get("dias", "90"))))
    except ValueError:
        days = 90
    since = datetime.now(timezone.utc) - timedelta(days=days)
    orders = await get_db()[ORDERS].find({"createdAt": {"$gte": since}}).sort("createdAt", -1).to_list(20000)

    buf = io.StringIO()
    w = csv.writer(buf, delimiter=";")
    w.writerow(["Pedido", "Data", "Situação", "Cliente", "E-mail", "Cidade", "UF", "Itens", "Produtos (R$)",
                "Desconto (R$)", "Cupom", "Frete (R$)", "Total (R$)", "Pagamento"])
    br = lambda cents: f"{(cents or 0) / 100:.2f}".replace(".", ",")  # noqa: E731
    for o in orders:
        c = o.get("customer") or {}
        a = o.get("shippingAddress") or {}
        created = o.get("createdAt")
        w.writerow([
            o.get("number"), created.strftime("%d/%m/%Y %H:%M") if created else "",
            STATUS_LABELS.get(o.get("status"), o.get("status")), c.get("name") or "", c.get("email") or "",
            a.get("city") or "", a.get("state") or "", sum(int(i.get("quantity", 0)) for i in o.get("items", [])),
            br(o.get("subtotalCents")), br(o.get("discountCents")), (o.get("coupon") or {}).get("code") or "",
            br(o.get("shippingCents")), br(o.get("totalCents")),
            (o.get("payment") or {}).get("paidWith") or (o.get("payment") or {}).get("method") or "",
        ])
    await audit(admin, "vendas.exportar", f"{days} dias", f"{len(orders)} pedidos")
    # BOM: o Excel reconhece os acentos.
    return Response("\ufeff" + buf.getvalue(), media_type="text/csv; charset=utf-8",
                    headers={"Content-Disposition": f'attachment; filename="vendas-{days}d.csv"'})


@router.get("/novos.json")
async def new_orders(request: Request, admin: dict = Depends(current_admin)):
    """Consultado pelo painel a cada 20 s para avisar de pedido novo."""
    db = get_db()
    unseen = await db[ORDERS].count_documents({"seenByStore": False})
    latest = await db[ORDERS].find_one({}, {"number": 1, "totalCents": 1, "customer.name": 1}, sort=[("createdAt", -1)])
    return JSONResponse(
        {
            "unseen": unseen,
            "latest": None if latest is None else {
                "number": latest["number"],
                "total": money_br(latest.get("totalCents")),
                "customer": (latest.get("customer") or {}).get("name", ""),
            },
        },
        headers={"Cache-Control": "no-store"},
    )


@router.get("/{number}")
async def order_detail(number: str, request: Request, admin: dict = Depends(current_admin)):
    order = await _find(number)
    if not order.get("seenByStore"):
        await get_db()[ORDERS].update_one({"_id": order["_id"]}, {"$set": {"seenByStore": True}})
    await audit(admin, "venda.ver", number)
    return render(
        request, "order.html", admin,
        order=order, labels=STATUS_LABELS, flow=FLOW, next_status=NEXT.get(order["status"]),
        next_action=NEXT_ACTION.get(order["status"]), cancelable=order["status"] in CANCELABLE,
    )


@router.post("/{number}/status")
async def update_status(number: str, request: Request, admin: dict = Depends(current_admin)):
    order = await _find(number)
    form, _ = await read_form(request)
    verify_csrf(request, form.get("csrf_token"))
    new_status = str(form.get("status", ""))
    try:
        tracking = clean_tracking(str(form.get("carrier", "")), str(form.get("code", "")), str(form.get("url", "")))
        await change_status(order, new_status, admin["email"], tracking, str(form.get("note", "")))
    except StatusError as exc:
        flash(request, str(exc), "error")
        return redirect(f"/vendas/{number}")

    await audit(admin, "venda.status", number, new_status)
    flash(request, f"Pedido {number}: {STATUS_LABELS[new_status].lower()}.")
    response = redirect(f"/vendas/{number}")
    customer = order.get("customer") or {}
    title, text = EMAIL_TEXT[new_status]
    response.background = BackgroundTask(send_status_email, customer.get("email", ""), customer.get("name", ""), number, title, text)
    return response
