"""Regras de situação dos pedidos (a API Java cria; a loja avança pelo painel)."""

from __future__ import annotations

import re
from datetime import datetime, timezone

from bson import ObjectId

from .db import COUPONS, ORDERS, PRODUCTS, get_db
from .loyalty import credit_order

STATUS_LABELS = {
    "PENDING_PAYMENT": "Aguardando pagamento",
    "PAID": "Pagamento confirmado",
    "PREPARING": "Em preparação",
    "SHIPPED": "Saiu para entrega",
    "DELIVERED": "Entregue",
    "CANCELED": "Cancelado",
}

FLOW = ["PENDING_PAYMENT", "PAID", "PREPARING", "SHIPPED", "DELIVERED"]
NEXT = {"PENDING_PAYMENT": "PAID", "PAID": "PREPARING", "PREPARING": "SHIPPED", "SHIPPED": "DELIVERED"}
NEXT_ACTION = {
    "PENDING_PAYMENT": "Confirmar pagamento manualmente",
    "PAID": "Começar a preparar",
    "PREPARING": "Marcar como saiu para entrega",
    "SHIPPED": "Confirmar entrega",
}
CANCELABLE = {"PENDING_PAYMENT", "PAID", "PREPARING"}
OPEN = ["PENDING_PAYMENT", "PAID", "PREPARING", "SHIPPED"]

# Texto do e-mail que o comprador recebe em cada mudança.
EMAIL_TEXT = {
    "PAID": ("Pagamento confirmado", "Recebemos o pagamento do seu pedido. Agora é com a gente: já vamos separar suas peças."),
    "PREPARING": ("Pedido em preparação", "Suas peças estão sendo separadas e embaladas com cuidado."),
    "SHIPPED": ("Seu pedido saiu para entrega", "Seu pedido está a caminho! Acompanhe pelo app."),
    "DELIVERED": (
        "Pedido entregue",
        "Seu pedido foi entregue. Esperamos que você curta muito suas peças! "
        "Os pontos desta compra já estão no seu cartão Urban Club.",
    ),
    "CANCELED": ("Pedido cancelado", "Seu pedido foi cancelado. Se tiver dúvidas, fale com a gente."),
}

NUMBER_RE = re.compile(r"^URB-\d{6}-[A-Z0-9]{5}$")


class StatusError(ValueError):
    pass


def clean_tracking(carrier: str, code: str, url: str) -> dict | None:
    carrier, code, url = carrier.strip()[:60], code.strip()[:60], url.strip()[:300]
    if url and not url.startswith("https://"):
        raise StatusError("O link de rastreio precisa começar com https://")
    if code and not re.fullmatch(r"[A-Za-z0-9\- ]{4,60}", code):
        raise StatusError("Código de rastreio inválido.")
    if not (carrier or code or url):
        return None
    return {"carrier": carrier or None, "code": code or None, "url": url or None}


async def change_status(order: dict, new_status: str, admin_email: str, tracking: dict | None = None, note: str = "") -> None:
    current = order["status"]
    if new_status == "CANCELED":
        if current not in CANCELABLE:
            raise StatusError("Este pedido não pode mais ser cancelado.")
    elif NEXT.get(current) != new_status:
        raise StatusError("Essa mudança de situação não é permitida.")

    now = datetime.now(timezone.utc)
    db = get_db()
    items = order.get("items", [])
    update: dict = {
        "$set": {"status": new_status, "updatedAt": now, "updatedBy": admin_email},
        "$push": {"statusHistory": {"status": new_status, "at": now, "by": admin_email, "note": note[:200] or None}},
    }
    count_sales = new_status == "PAID" and not order.get("salesCounted")
    undo_sales = new_status == "CANCELED" and order.get("salesCounted")
    if count_sales:
        update["$set"]["salesCounted"] = True
        update["$set"]["payment.status"] = "CONFIRMED"
    if undo_sales:
        update["$set"]["salesCounted"] = False
    if new_status == "SHIPPED" and tracking:
        update["$set"]["tracking"] = tracking
    if new_status == "DELIVERED":
        update["$set"]["deliveredAt"] = now

    # Só aplica se ninguém mudou o pedido enquanto a tela estava aberta.
    result = await db[ORDERS].update_one({"_id": order["_id"], "status": current}, update)
    if result.modified_count == 0:
        raise StatusError("O pedido foi alterado por outra pessoa. Recarregue a página.")

    for item in items:
        if not ObjectId.is_valid(item.get("productId", "")):
            continue
        pid = ObjectId(item["productId"])
        qty = int(item.get("quantity", 0))
        inc: dict = {}
        if count_sales:
            inc["salesCount"] = qty  # alimenta "Mais vendidos" na loja
        if new_status == "CANCELED":
            inc["stock"] = qty  # devolve ao estoque
            size = item.get("size")
            if size and "." not in size and not size.startswith("$"):
                inc[f"stockBySize.{size}"] = qty
            if undo_sales:
                inc["salesCount"] = -qty
        if inc:
            await db[PRODUCTS].update_one({"_id": pid}, {"$inc": inc})

    if new_status == "CANCELED":
        # O cupom usado volta a valer (inclusive os do Urban Club).
        coupon = order.get("coupon") or {}
        if coupon.get("code"):
            await db[COUPONS].update_one(
                {"code": coupon["code"], "usedCount": {"$gt": 0}},
                {"$inc": {"usedCount": -1}, "$pull": {"usedBy": order.get("userId")}},
            )
    if new_status == "DELIVERED":
        await credit_order(order)
