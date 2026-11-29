"""Números e gráficos do painel. Tudo vem do banco — nada é inventado.

Vendas: lidas da coleção `orders`, que a API Java vai preencher no checkout (Etapa 6).
Formato esperado de cada pedido:
    {
      "status": "PAID" | "SHIPPED" | "DELIVERED" | ...,
      "items": [{"productId": "...", "name": "...", "quantity": 2, "unitPriceCents": 18990}],
      "totalCents": 37980,
      "createdAt": <data>
    }
Enquanto não houver pedidos pagos, os gráficos de vendas mostram um aviso em vez de números.
"""

from __future__ import annotations

from datetime import datetime, timedelta

from starlette.concurrency import run_in_threadpool

from . import charts
from .catalog import BRT, CATEGORIES, TIERS, money_br
from .db import ADDRESSES, LOYALTY_CARDS, NEWSLETTER, ORDERS, PRODUCTS, USERS, get_db

PAID_STATUSES = ["PAID", "PREPARING", "SHIPPED", "DELIVERED"]
LOW_STOCK = 5


def _int_fmt(v: float) -> str:
    return f"{int(round(v)):,}".replace(",", ".")


def _money_fmt(v: float) -> str:
    reais = v / 100
    if reais >= 1000:
        return f"R$ {reais / 1000:.1f} mil".replace(".", ",")
    return f"R$ {reais:.0f}"


async def overview() -> dict:
    db = get_db()
    since = datetime.now(BRT) - timedelta(days=30)
    published = {"status": "PUBLISHED"}

    kpis = {
        "published": await db[PRODUCTS].count_documents(published),
        "featured": await db[PRODUCTS].count_documents({**published, "featured": True}),
        "on_sale": await db[PRODUCTS].count_documents({**published, "onSale": True}),
        "low_stock": await db[PRODUCTS].count_documents({**published, "stock": {"$lte": LOW_STOCK}}),
        "customers": await db[USERS].count_documents({}),
        "customers_verified": await db[USERS].count_documents({"emailVerified": True}),
        "customers_30d": await db[USERS].count_documents({"createdAt": {"$gte": since}}),
        "members": await db[LOYALTY_CARDS].count_documents({}),
        "newsletter": await db[NEWSLETTER].count_documents({}),
        "orders_todo": await db[ORDERS].count_documents({"status": {"$in": ["PENDING_PAYMENT", "PAID", "PREPARING"]}}),
    }

    paid_recent = {"status": {"$in": PAID_STATUSES}, "createdAt": {"$gte": since}}
    totals = await (await db[ORDERS].aggregate(
        [{"$match": paid_recent}, {"$group": {"_id": None, "orders": {"$sum": 1}, "revenue": {"$sum": "$totalCents"}}}]
    )).to_list(1)
    kpis["orders_30d"] = totals[0]["orders"] if totals else 0
    kpis["revenue_30d"] = money_br(totals[0]["revenue"]) if totals else money_br(0)

    top = await (await db[ORDERS].aggregate(
        [
            {"$match": {"status": {"$in": PAID_STATUSES}}},
            {"$unwind": "$items"},
            {
                "$group": {
                    "_id": "$items.productId",
                    "name": {"$last": "$items.name"},
                    "quantity": {"$sum": "$items.quantity"},
                    "revenue": {"$sum": {"$multiply": ["$items.quantity", "$items.unitPriceCents"]}},
                }
            },
            {"$sort": {"quantity": -1, "revenue": -1}},
            {"$limit": 10},
        ]
    )).to_list(10)

    daily = await (await db[ORDERS].aggregate(
        [
            {"$match": paid_recent},
            {
                "$group": {
                    "_id": {"$dateToString": {"format": "%Y-%m-%d", "date": "$createdAt", "timezone": "-03:00"}},
                    "revenue": {"$sum": "$totalCents"},
                }
            },
        ]
    )).to_list(40)

    by_category = await (await db[PRODUCTS].aggregate(
        [{"$match": published}, {"$group": {"_id": "$category", "count": {"$sum": 1}}}, {"$sort": {"count": -1}}]
    )).to_list(20)

    by_tier = await (await db[LOYALTY_CARDS].aggregate(
        [{"$group": {"_id": "$tier", "count": {"$sum": 1}}}]
    )).to_list(10)

    low_stock = await db[PRODUCTS].find(
        {**published, "stock": {"$lte": LOW_STOCK}},
        {"name": 1, "stock": 1, "images": 1},
    ).sort("stock", 1).limit(8).to_list(8)

    signups = await (await db[USERS].aggregate(
        [
            {"$match": {"createdAt": {"$gte": since}}},
            {
                "$group": {
                    "_id": {"$dateToString": {"format": "%Y-%m-%d", "date": "$createdAt", "timezone": "-03:00"}},
                    "count": {"$sum": 1},
                }
            },
        ]
    )).to_list(40)

    recent_customers = await latest_customers(5)

    # Série diária completa (dias sem venda = 0)
    revenue_by_day = {row["_id"]: row["revenue"] for row in daily}
    days = [(since + timedelta(days=i + 1)).date() for i in range(30)]
    day_labels = [d.strftime("%d/%m") for d in days]
    day_values = [revenue_by_day.get(d.isoformat(), 0) for d in days]

    tier_counts = {row["_id"]: row["count"] for row in by_tier}
    signups_by_day = {row["_id"]: row["count"] for row in signups}
    signup_values = [signups_by_day.get(d.isoformat(), 0) for d in days]

    graphs = await run_in_threadpool(
        _render,
        top,
        day_labels,
        day_values,
        by_category,
        [(TIERS[t], tier_counts.get(t, 0)) for t in TIERS],
        signup_values,
    )

    return {
        "kpis": kpis,
        "top": [
            {"name": row.get("name") or "Produto", "quantity": row["quantity"], "revenue": money_br(row["revenue"])}
            for row in top
        ],
        "low_stock": low_stock,
        "categories": [
            {"label": CATEGORIES.get(row["_id"], row["_id"] or "Sem categoria"), "count": row["count"]}
            for row in by_category
        ],
        "graphs": graphs,
        "recent_customers": recent_customers,
    }


async def latest_customers(limit: int, skip: int = 0, query: dict | None = None) -> list[dict]:
    """Clientes reais da coleção `users`, com cidade (endereço principal) e Urban Club.

    Só dados necessários para a gestão da loja: CPF, telefone e endereço completo não são exibidos (LGPD).
    """
    db = get_db()
    users = (
        await db[USERS]
        .find(query or {}, {"name": 1, "email": 1, "emailVerified": 1, "active": 1, "createdAt": 1, "lastLoginAt": 1, "roles": 1})
        .sort([("createdAt", -1), ("_id", -1)])
        .skip(skip)
        .limit(limit)
        .to_list(limit)
    )
    ids = [str(u["_id"]) for u in users]
    if not ids:
        return []
    cards = {
        c["userId"]: c
        for c in await db[LOYALTY_CARDS]
        .find({"userId": {"$in": ids}}, {"userId": 1, "tier": 1, "pointsBalance": 1})
        .to_list(len(ids))
    }
    addresses: dict[str, dict] = {}
    for a in await db[ADDRESSES].find(
        {"userId": {"$in": ids}}, {"userId": 1, "city": 1, "state": 1, "isDefault": 1}
    ).to_list(len(ids) * 3):
        if a["userId"] not in addresses or a.get("isDefault"):
            addresses[a["userId"]] = a
    rows = []
    for u in users:
        uid = str(u["_id"])
        card = cards.get(uid, {})
        addr = addresses.get(uid, {})
        rows.append(
            {
                "name": u.get("name") or "—",
                "email": u.get("email") or "—",
                "verified": bool(u.get("emailVerified")),
                "active": u.get("active", True),
                "admin": "ADMIN" in (u.get("roles") or []),
                "created_at": u.get("createdAt"),
                "last_login": u.get("lastLoginAt"),
                "city": " / ".join(filter(None, [addr.get("city"), addr.get("state")])) or "—",
                "tier": TIERS.get(card.get("tier"), "—") if card else "—",
                "points": int(card.get("pointsBalance", 0)) if card else 0,
            }
        )
    return rows


def _render(top, day_labels, day_values, by_category, tiers, signup_values) -> dict:
    out: dict[str, str | None] = {"top": None, "revenue": None, "categories": None, "tiers": None, "signups": None}
    if any(signup_values):
        out["signups"] = charts.columns(day_labels, signup_values, _int_fmt, "sig")
    if top:
        out["top"] = charts.hbar([r.get("name") or "Produto" for r in top], [r["quantity"] for r in top],
                                 lambda v: f"{_int_fmt(v)} un.", "top")
    if any(day_values):
        out["revenue"] = charts.columns(day_labels, day_values, _money_fmt, "rev")
    if by_category:
        out["categories"] = charts.hbar(
            [CATEGORIES.get(r["_id"], r["_id"] or "Sem categoria") for r in by_category],
            [r["count"] for r in by_category],
            _int_fmt,
            "cat",
        )
    if any(count for _, count in tiers):
        out["tiers"] = charts.hbar([t for t, _ in tiers], [c for _, c in tiers], _int_fmt, "tier")
    return out
