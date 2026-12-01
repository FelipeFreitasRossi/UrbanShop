"""Resgates do Urban Club: brindes e experiências que a loja precisa entregar ao cliente."""

from __future__ import annotations

from datetime import datetime, timezone

from bson import ObjectId
from bson.errors import InvalidId
from fastapi import APIRouter, Depends, HTTPException, Request

from .db import LOYALTY_CARDS, LOYALTY_TX, REDEMPTIONS, USERS, get_db
from .security import audit, current_admin, verify_csrf
from .web import flash, read_form, redirect, render

router = APIRouter(prefix="/recompensas/resgates")

STATUS = {"PENDING": "Aguardando a loja", "DONE": "Entregue", "ISSUED": "Cupom gerado", "CANCELED": "Cancelado"}


@router.get("")
async def list_redemptions(request: Request, admin: dict = Depends(current_admin)):
    tab = request.query_params.get("situacao", "PENDING")
    query = {} if tab == "todos" else {"status": tab}
    db = get_db()
    items = await db[REDEMPTIONS].find(query).sort("createdAt", -1).to_list(200)
    ids = [ObjectId(r["userId"]) for r in items if ObjectId.is_valid(r.get("userId", ""))]
    users = {str(u["_id"]): u for u in await db[USERS].find({"_id": {"$in": ids}}, {"name": 1, "email": 1}).to_list(len(ids) or 1)}
    for r in items:
        u = users.get(r.get("userId"), {})
        r["customerName"] = u.get("name", "Cliente")
        r["customerEmail"] = u.get("email", "")
    counts = {k: await db[REDEMPTIONS].count_documents({"status": k}) for k in STATUS}
    # LGPD: registra quem consultou dados de clientes.
    await audit(admin, "resgates.listar", tab, "")
    return render(request, "redemptions.html", admin, items=items, tab=tab, counts=counts, STATUS=STATUS)


async def _find(redemption_id: str) -> dict:
    try:
        oid = ObjectId(redemption_id)
    except (InvalidId, TypeError):
        raise HTTPException(404) from None
    doc = await get_db()[REDEMPTIONS].find_one({"_id": oid})
    if doc is None:
        raise HTTPException(404)
    return doc


@router.post("/{redemption_id}/entregue")
async def mark_done(redemption_id: str, request: Request, admin: dict = Depends(current_admin)):
    form, _ = await read_form(request)
    verify_csrf(request, form.get("csrf_token"))
    r = await _find(redemption_id)
    result = await get_db()[REDEMPTIONS].update_one(
        {"_id": r["_id"], "status": "PENDING"},
        {"$set": {"status": "DONE", "updatedAt": datetime.now(timezone.utc), "updatedBy": admin["email"]}},
    )
    if result.modified_count:
        await audit(admin, "resgate.entregue", redemption_id, r.get("rewardTitle", ""))
        flash(request, f"“{r.get('rewardTitle')}” marcado como entregue.")
    return redirect("/recompensas/resgates")


@router.post("/{redemption_id}/cancelar")
async def cancel(redemption_id: str, request: Request, admin: dict = Depends(current_admin)):
    """Cancela um brinde/experiência que não pôde ser entregue e devolve os pontos ao cliente."""
    form, _ = await read_form(request)
    verify_csrf(request, form.get("csrf_token"))
    r = await _find(redemption_id)
    db = get_db()
    now = datetime.now(timezone.utc)
    result = await db[REDEMPTIONS].update_one(
        {"_id": r["_id"], "status": "PENDING"},
        {"$set": {"status": "CANCELED", "updatedAt": now, "updatedBy": admin["email"]}},
    )
    if result.modified_count:
        points = int(r.get("points") or 0)
        await db[LOYALTY_CARDS].update_one(
            {"userId": r["userId"]}, {"$inc": {"pointsBalance": points, "version": 1}, "$set": {"updatedAt": now}}
        )
        await db[LOYALTY_TX].insert_one({
            "userId": r["userId"], "type": "REFUND", "points": points,
            "description": f"Estorno: {r.get('rewardTitle')}", "createdAt": now,
        })
        await audit(admin, "resgate.cancelar", redemption_id, r.get("rewardTitle", ""))
        flash(request, f"Resgate cancelado e {points} pontos devolvidos ao cliente.")
    return redirect("/recompensas/resgates")
