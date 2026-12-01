"""Pontos do Urban Club (as mesmas regras da API Java em loyalty/LoyaltyRules.java).

- Cada R$ 1,00 em produtos (sem frete, já com o desconto do cupom) = 1 ponto × multiplicador do nível.
- Os pontos entram quando a loja confirma a ENTREGA do pedido.
- O nível sobe pelos pontos acumulados na vida; resgatar pontos não rebaixa o nível.
"""

from __future__ import annotations

import logging
from datetime import datetime, timezone

from pymongo.errors import DuplicateKeyError

from .db import LOYALTY_CARDS, LOYALTY_TX, ORDERS, get_db

log = logging.getLogger("urbanshop.loyalty")

TIER_ORDER = ["URBAN_BASIC", "URBAN_SILVER", "URBAN_GOLD", "URBAN_BLACK"]
THRESHOLDS = {"URBAN_BASIC": 0, "URBAN_SILVER": 1_000, "URBAN_GOLD": 3_000, "URBAN_BLACK": 7_000}
MULTIPLIERS = {"URBAN_BASIC": 1.0, "URBAN_SILVER": 1.25, "URBAN_GOLD": 1.5, "URBAN_BLACK": 2.0}


def tier_for(lifetime_points: int) -> str:
    tier = "URBAN_BASIC"
    for name in TIER_ORDER:
        if lifetime_points >= THRESHOLDS[name]:
            tier = name
    return tier


def points_for(order: dict, tier: str) -> int:
    base_cents = max(0, int(order.get("subtotalCents") or 0) - int(order.get("discountCents") or 0))
    return int((base_cents // 100) * MULTIPLIERS.get(tier, 1.0))


async def credit_order(order: dict) -> int:
    """Credita os pontos do pedido entregue (uma única vez). Devolve quantos pontos entraram."""
    db = get_db()
    user_id = order.get("userId")
    if not user_id:
        return 0
    card = await db[LOYALTY_CARDS].find_one({"userId": user_id})
    if card is None:
        log.warning("Pedido %s entregue, mas o cliente não tem cartão Urban Club.", order.get("number"))
        return 0

    tier = card.get("tier") or "URBAN_BASIC"
    points = points_for(order, tier)
    if points <= 0:
        return 0

    # Marca o pedido primeiro: se dois cliques chegarem juntos, só um credita.
    claimed = await db[ORDERS].update_one(
        {"_id": order["_id"], "pointsCredited": {"$ne": True}},
        {"$set": {"pointsCredited": True, "pointsEarned": points}},
    )
    if claimed.modified_count == 0:
        return 0

    now = datetime.now(timezone.utc)
    try:
        await db[LOYALTY_TX].insert_one(
            {
                "userId": user_id,
                "type": "EARN",
                "points": points,
                "description": f"Compra {order.get('number')}",
                "orderId": order["_id"],
                "createdAt": now,
            }
        )
    except DuplicateKeyError:
        return 0

    updated = await db[LOYALTY_CARDS].find_one_and_update(
        {"_id": card["_id"]},
        {"$inc": {"pointsBalance": points, "lifetimePoints": points, "version": 1}, "$set": {"updatedAt": now}},
        return_document=True,
    )
    if updated:
        new_tier = tier_for(int(updated.get("lifetimePoints") or 0))
        if TIER_ORDER.index(new_tier) > TIER_ORDER.index(updated.get("tier") or "URBAN_BASIC"):
            await db[LOYALTY_CARDS].update_one(
                {"_id": card["_id"]}, {"$set": {"tier": new_tier, "updatedAt": now}, "$inc": {"version": 1}}
            )
    return points
