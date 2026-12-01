"""Avaliações dos clientes: só aparecem na loja depois de aprovadas aqui."""

from __future__ import annotations

from datetime import datetime, timezone

from bson import ObjectId
from bson.errors import InvalidId
from fastapi import APIRouter, Depends, HTTPException, Request

from .db import PRODUCTS, REVIEWS, get_db
from .security import audit, current_admin, verify_csrf
from .web import flash, read_form, redirect, render

router = APIRouter(prefix="/avaliacoes")
STATUS = {"PENDING": "Aguardando", "APPROVED": "Publicadas", "REJECTED": "Recusadas"}


async def refresh_rating(product_id: str) -> None:
    """Atualiza a nota média do produto (usada nos cartões da loja)."""
    rows = await (await get_db()[REVIEWS].aggregate([
        {"$match": {"productId": product_id, "status": "APPROVED"}},
        {"$group": {"_id": None, "avg": {"$avg": "$rating"}, "count": {"$sum": 1}}},
    ])).to_list(1)
    avg, count = (round(rows[0]["avg"], 1), rows[0]["count"]) if rows else (None, 0)
    if ObjectId.is_valid(product_id):
        await get_db()[PRODUCTS].update_one({"_id": ObjectId(product_id)}, {"$set": {"ratingAvg": avg, "ratingCount": count}})


@router.get("")
async def list_reviews(request: Request, admin: dict = Depends(current_admin)):
    tab = request.query_params.get("situacao", "PENDING")
    if tab not in STATUS:
        tab = "PENDING"
    db = get_db()
    items = await db[REVIEWS].find({"status": tab}).sort("updatedAt", -1).to_list(200)
    ids = [ObjectId(r["productId"]) for r in items if ObjectId.is_valid(r.get("productId", ""))]
    products = {str(p["_id"]): p for p in await db[PRODUCTS].find({"_id": {"$in": ids}}, {"name": 1, "slug": 1, "images": 1}).to_list(len(ids) or 1)}
    for r in items:
        r["product"] = products.get(r.get("productId"), {})
    counts = {k: await db[REVIEWS].count_documents({"status": k}) for k in STATUS}
    return render(request, "reviews.html", admin, items=items, tab=tab, counts=counts, STATUS=STATUS)


@router.post("/{review_id}/{action}")
async def moderate(review_id: str, action: str, request: Request, admin: dict = Depends(current_admin)):
    form, _ = await read_form(request)
    verify_csrf(request, form.get("csrf_token"))
    status = {"aprovar": "APPROVED", "recusar": "REJECTED"}.get(action)
    if status is None:
        raise HTTPException(404)
    try:
        oid = ObjectId(review_id)
    except (InvalidId, TypeError):
        raise HTTPException(404) from None
    review = await get_db()[REVIEWS].find_one({"_id": oid})
    if review is None:
        raise HTTPException(404)
    await get_db()[REVIEWS].update_one(
        {"_id": oid},
        {"$set": {"status": status, "moderatedAt": datetime.now(timezone.utc), "moderatedBy": admin["email"]}},
    )
    await refresh_rating(review.get("productId", ""))
    await audit(admin, f"avaliacao.{action}", review_id, f"{review.get('rating')} estrelas")
    flash(request, "Avaliação publicada na loja." if status == "APPROVED" else "Avaliação recusada (não aparece na loja).")
    return redirect(f"/avaliacoes?situacao={review.get('status', 'PENDING')}")
