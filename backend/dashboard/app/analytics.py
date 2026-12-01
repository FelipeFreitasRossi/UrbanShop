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


PERIODS = {7: "7 dias", 30: "30 dias", 90: "90 dias"}
WEEKDAYS = ["segunda-feira", "terça-feira", "quarta-feira", "quinta-feira", "sexta-feira", "sábado", "domingo"]
MONTHS = ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro",
          "outubro", "novembro", "dezembro"]


def _delta(current: float, previous: float) -> dict | None:
    """Variação contra o período anterior. None quando não há base de comparação."""
    if not previous:
        return None
    pct = (current - previous) / previous * 100
    return {"pct": f"{abs(pct):.0f}%", "up": pct >= 0, "flat": abs(pct) < 0.5}


def _ago(moment: datetime, now: datetime) -> str:
    minutes = int((now - moment).total_seconds() // 60)
    if minutes < 60:
        return f"há {max(minutes, 1)} min"
    hours = minutes // 60
    if hours < 24:
        return f"há {hours} h"
    days = hours // 24
    return "há 1 dia" if days == 1 else f"há {days} dias"


def _series(rows: list[dict], days: list, key: str) -> list[float]:
    by_day = {row["_id"]: row.get(key, 0) for row in rows}
    return [by_day.get(d.isoformat(), 0) for d in days]


async def _daily(collection, match: dict, value: dict | None = None) -> list[dict]:
    group: dict = {
        "_id": {"$dateToString": {"format": "%Y-%m-%d", "date": "$createdAt", "timezone": "-03:00"}},
        "count": {"$sum": 1},
    }
    if value:
        group["value"] = value
    return await (await collection.aggregate([{"$match": match}, {"$group": group}])).to_list(400)


async def overview(period: int = 30) -> dict:
    db = get_db()
    period = period if period in PERIODS else 30
    now = datetime.now(BRT)
    start = (now - timedelta(days=period - 1)).replace(hour=0, minute=0, second=0, microsecond=0)
    prev_start = start - timedelta(days=period)
    days = [(start + timedelta(days=i)).date() for i in range(period)]
    published = {"status": "PUBLISHED"}
    paid = {"status": {"$in": PAID_STATUSES}}
    in_period = {"createdAt": {"$gte": start}}
    in_previous = {"createdAt": {"$gte": prev_start, "$lt": start}}

    # ---------------- vendas (período atual x anterior)
    async def totals(window: dict) -> tuple[int, int]:
        rows = await (await db[ORDERS].aggregate(
            [{"$match": {**paid, **window}}, {"$group": {"_id": None, "n": {"$sum": 1}, "v": {"$sum": "$totalCents"}}}]
        )).to_list(1)
        return (rows[0]["n"], rows[0]["v"]) if rows else (0, 0)

    orders_now, revenue_now = await totals(in_period)
    orders_prev, revenue_prev = await totals(in_previous)
    ticket_now = revenue_now // orders_now if orders_now else 0
    ticket_prev = revenue_prev // orders_prev if orders_prev else 0
    customers_now = await db[USERS].count_documents(in_period)
    customers_prev = await db[USERS].count_documents(in_previous)

    sales_daily = await _daily(db[ORDERS], {**paid, **in_period}, {"$sum": "$totalCents"})
    signup_daily = await _daily(db[USERS], in_period)
    revenue_series = _series(sales_daily, days, "value")
    orders_series = _series(sales_daily, days, "count")
    signup_series = _series(signup_daily, days, "count")
    ticket_series = [r / o if o else 0 for r, o in zip(revenue_series, orders_series)]

    hero = [
        {"label": "Faturamento", "value": money_br(revenue_now), "delta": _delta(revenue_now, revenue_prev),
         "spark": charts.sparkline(revenue_series), "href": "/vendas?status=todos"},
        {"label": "Pedidos pagos", "value": _int_fmt(orders_now), "delta": _delta(orders_now, orders_prev),
         "spark": charts.sparkline(orders_series), "href": "/vendas?status=todos"},
        {"label": "Ticket médio", "value": money_br(ticket_now), "delta": _delta(ticket_now, ticket_prev),
         "spark": charts.sparkline(ticket_series), "href": None},
        {"label": "Novos clientes", "value": _int_fmt(customers_now), "delta": _delta(customers_now, customers_prev),
         "spark": charts.sparkline(signup_series), "href": "/clientes"},
    ]

    # ---------------- saúde da loja (agora)
    health = {
        "published": await db[PRODUCTS].count_documents(published),
        "featured": await db[PRODUCTS].count_documents({**published, "featured": True}),
        "on_sale": await db[PRODUCTS].count_documents({**published, "onSale": True}),
        "low_stock": await db[PRODUCTS].count_documents({**published, "stock": {"$lte": LOW_STOCK}}),
        "customers": await db[USERS].count_documents({}),
        "customers_verified": await db[USERS].count_documents({"emailVerified": True}),
        "members": await db[LOYALTY_CARDS].count_documents({}),
        "newsletter": await db[NEWSLETTER].count_documents({}),
    }

    # ---------------- precisa de atenção
    open_orders = await db[ORDERS].find(
        {"status": {"$in": ["PAID", "PREPARING", "PENDING_PAYMENT"]}},
        {"number": 1, "status": 1, "totalCents": 1, "createdAt": 1, "customer.name": 1, "seenByStore": 1},
    ).sort("createdAt", 1).limit(40).to_list(40)
    action_order = {"PAID": 0, "PREPARING": 1, "PENDING_PAYMENT": 2}
    open_orders.sort(key=lambda o: action_order.get(o["status"], 9))
    todo = {
        "prepare": sum(1 for o in open_orders if o["status"] == "PAID"),
        "ship": sum(1 for o in open_orders if o["status"] == "PREPARING"),
        "waiting": sum(1 for o in open_orders if o["status"] == "PENDING_PAYMENT"),
    }
    attention = [
        {
            "number": o["number"],
            "status": o["status"],
            "status_label": STATUS_NAMES.get(o["status"], o["status"]),
            "action": {"PAID": "Preparar", "PREPARING": "Enviar", "PENDING_PAYMENT": "Aguardando cliente"}[o["status"]],
            "customer": (o.get("customer") or {}).get("name", ""),
            "total": money_br(o.get("totalCents")),
            "ago": _ago(o["createdAt"], now) if o.get("createdAt") else "",
            "new": not o.get("seenByStore", True),
        }
        for o in open_orders[:4]
    ]
    low_stock = await db[PRODUCTS].find(
        {**published, "stock": {"$lte": LOW_STOCK}}, {"name": 1, "stock": 1, "images": 1}
    ).sort("stock", 1).limit(3).to_list(3)

    # ---------------- mais vendidos no período
    top = await (await db[ORDERS].aggregate(
        [
            {"$match": {**paid, **in_period}},
            {"$unwind": "$items"},
            {
                "$group": {
                    "_id": "$items.productId",
                    "name": {"$last": "$items.name"},
                    "image": {"$last": "$items.image"},
                    "quantity": {"$sum": "$items.quantity"},
                    "revenue": {"$sum": {"$multiply": ["$items.quantity", "$items.unitPriceCents"]}},
                }
            },
            {"$sort": {"quantity": -1, "revenue": -1}},
            {"$limit": 5},
        ]
    )).to_list(5)
    top_peak = max((t["quantity"] for t in top), default=1) or 1
    top_rows = [
        {
            "name": t.get("name") or "Produto",
            "image": t.get("image"),
            "quantity": t["quantity"],
            "revenue": money_br(t["revenue"]),
            "width": f"{t['quantity'] / top_peak * 100:.0f}%",
        }
        for t in top
    ]

    # ---------------- pizzas
    by_category = await (await db[PRODUCTS].aggregate(
        [{"$match": published}, {"$group": {"_id": "$category", "count": {"$sum": 1}}}]
    )).to_list(20)
    revenue_by_category = await (await db[ORDERS].aggregate(
        [
            {"$match": {**paid, **in_period}},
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
        [{"$match": in_period}, {"$group": {"_id": "$status", "count": {"$sum": 1}}}]
    )).to_list(10)
    pies = _render_pies(by_category, revenue_by_category, by_status)

    # ---------------- Urban Club por nível
    tiers_rows = await (await db[LOYALTY_CARDS].aggregate([{"$group": {"_id": "$tier", "count": {"$sum": 1}}}])).to_list(10)
    tier_counts = {row["_id"]: row["count"] for row in tiers_rows}
    tier_peak = max(tier_counts.values(), default=0) or 1
    tiers = [
        {"label": label, "count": tier_counts.get(key, 0), "width": f"{tier_counts.get(key, 0) / tier_peak * 100:.0f}%"}
        for key, label in TIERS.items()
    ]

    # ---------------- gráficos de colunas
    every = 1 if period <= 7 else 5 if period <= 30 else 15
    labels = [d.strftime("%d/%m") for d in days]
    revenue_chart = charts.bars(labels, revenue_series, money_br, _money_fmt, every) if any(revenue_series) else None
    signup_every = 2 if period <= 7 else 10 if period <= 30 else 30
    signup_chart = (
        charts.bars(labels, signup_series, lambda v: f"{_int_fmt(v)} cadastro(s)", _int_fmt, signup_every, w=380, h=190)
        if any(signup_series)
        else None
    )
    # Resumo embaixo do gráfico de faturamento.
    selling_days = [v for v in revenue_series if v]
    best_index = max(range(len(revenue_series)), key=lambda i: revenue_series[i]) if any(revenue_series) else None
    revenue_stats = {
        "best_day": f"{labels[best_index]} · {money_br(int(revenue_series[best_index]))}" if best_index is not None else "—",
        "daily_avg": money_br(int(revenue_now / period)) if revenue_now else money_br(0),
        "selling_days": f"{len(selling_days)} de {period}",
    }

    hour = now.hour
    return {
        "period": period,
        "periods": PERIODS,
        "period_label": PERIODS[period],
        "today": f"{WEEKDAYS[now.weekday()]}, {now.day} de {MONTHS[now.month - 1]}",
        "greeting": "Bom dia" if 5 <= hour < 12 else "Boa tarde" if hour < 18 else "Boa noite",
        "hero": hero,
        "health": health,
        "todo": todo,
        "attention": attention,
        "low_stock": low_stock,
        "top": top_rows,
        "pies": pies,
        "tiers": tiers,
        "has_members": any(t["count"] for t in tiers),
        "revenue_chart": revenue_chart,
        "revenue_total": money_br(revenue_now),
        "revenue_stats": revenue_stats,
        "signup_chart": signup_chart,
        "recent_customers": await latest_customers(5),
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
