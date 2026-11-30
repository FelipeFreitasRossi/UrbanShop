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

# Cores validadas para daltonismo (modo escuro, fundo #121212). Cada categoria e cada
# situação tem sempre a mesma cor, em todos os gráficos.
CATEGORY_COLORS = {
    "camisetas": "#338ced",
    "moletons": "#e76624",
    "shorts": "#9887ef",
    "tenis": "#00a888",
    "bones": "#d28e05",
    "calcas": "#e24d8b",
    "corta-vento": "#0aac23",
}
OTHER_COLOR = "#6b6b6b"
STATUS_COLORS = {
    "PENDING_PAYMENT": "#d28e05",
    "PAID": "#338ced",
    "PREPARING": "#e76624",
    "SHIPPED": "#9887ef",
    "DELIVERED": "#0aac23",
    "CANCELED": "#e24d8b",
}
STATUS_NAMES = {
    "PENDING_PAYMENT": "Aguardando pagamento",
    "PAID": "Pagamento confirmado",
    "PREPARING": "Em preparação",
    "SHIPPED": "Saiu para entrega",
    "DELIVERED": "Entregue",
    "CANCELED": "Cancelado",
}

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

    revenue_by_category = await (await db[ORDERS].aggregate(
        [
            {"$match": {"status": {"$in": PAID_STATUSES}}},
            {"$unwind": "$items"},
            {"$addFields": {"pid": {"$convert": {"input": "$items.productId", "to": "objectId", "onError": None, "onNull": None}}}},
            {"$lookup": {"from": PRODUCTS, "localField": "pid", "foreignField": "_id", "as": "product"}},
            {
                "$group": {
                    "_id": {"$ifNull": [{"$first": "$product.category"}, "outros"]},
                    "revenue": {"$sum": {"$multiply": ["$items.quantity", "$items.unitPriceCents"]}},
                }
            },
        ]
    )).to_list(20)

    by_status = await (await db[ORDERS].aggregate(
        [{"$group": {"_id": "$status", "count": {"$sum": 1}}}]
    )).to_list(10)

    recent_customers = await latest_customers(5)

    # Série diária completa (dias sem venda = 0)
    revenue_by_day = {row["_id"]: row["revenue"] for row in daily}
    days = [(since + timedelta(days=i + 1)).date() for i in range(30)]
    day_labels = [d.strftime("%d/%m") for d in days]
    day_values = [revenue_by_day.get(d.isoformat(), 0) for d in days]

    tier_counts = {row["_id"]: row["count"] for row in by_tier}
    signups_by_day = {row["_id"]: row["count"] for row in signups}
    signup_values = [signups_by_day.get(d.isoformat(), 0) for d in days]

    pies = await run_in_threadpool(_render_pies, by_category, revenue_by_category, by_status)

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
        "pies": pies,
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


def _slices(rows: list[dict], key: str, names: dict, colors: dict, value_key: str) -> list[dict]:
    """Fatias na ordem fixa das cores (não por tamanho), para a cor seguir sempre a mesma categoria."""
    values = {row["_id"]: row[value_key] for row in rows if row.get(value_key)}
    total = sum(values.values())
    slices = [
        {"key": k, "label": names.get(k, k), "value": values[k], "color": colors[k]}
        for k in colors
        if values.get(k)
    ]
    other = sum(v for k, v in values.items() if k not in colors)
    if other:
        slices.append({"key": "outros", "label": "Outros", "value": other, "color": OTHER_COLOR})
    for item in slices:
        item["share"] = f"{item['value'] / total:.0%}" if total else "0%"
    return slices


def _pie(slices, fmt, center_value, center_label, chart_id) -> dict | None:
    if not slices:
        return None
    return {
        "svg": charts.donut(
            [s["label"] for s in slices], [s["value"] for s in slices], [s["color"] for s in slices],
            fmt, center_value, center_label, chart_id,
        ),
        "legend": [{**s, "text": fmt(s["value"])} for s in slices],
        "id": chart_id,
    }


def _render_pies(by_category, revenue_by_category, by_status) -> dict:
    catalog = _slices(by_category, "_id", CATEGORIES, CATEGORY_COLORS, "count")
    revenue = _slices(revenue_by_category, "_id", CATEGORIES, CATEGORY_COLORS, "revenue")
    statuses = _slices(by_status, "_id", STATUS_NAMES, STATUS_COLORS, "count")
    total_catalog = sum(s["value"] for s in catalog)
    total_revenue = sum(s["value"] for s in revenue)
    total_orders = sum(s["value"] for s in statuses)
    return {
        "catalog": _pie(catalog, _int_fmt, _int_fmt(total_catalog), "produtos", "pcat"),
        "revenue": _pie(revenue, lambda v: money_br(int(v)), _money_fmt(total_revenue), "faturado", "prev"),
        "status": _pie(statuses, _int_fmt, _int_fmt(total_orders), "pedidos", "psta"),
    }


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
