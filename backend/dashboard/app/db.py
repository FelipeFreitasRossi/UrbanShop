"""Conexão com o MongoDB Atlas (o mesmo banco da API Java)."""

from __future__ import annotations

from pymongo import ASCENDING, DESCENDING, AsyncMongoClient
from pymongo.asynchronous.database import AsyncDatabase
from pymongo.errors import OperationFailure

from .config import get_settings

_client: AsyncMongoClient | None = None

# Coleções
PRODUCTS = "products"
REWARDS = "loyalty_rewards"
ADMINS = "admin_users"
ORDERS = "orders"  # escrita pela API Java a partir da Etapa 6 (checkout)
USERS = "users"
ADDRESSES = "addresses"
LOYALTY_CARDS = "loyalty_cards"
NEWSLETTER = "newsletter"
AUDIT = "admin_audit"
COUPONS = "coupons"
SETTINGS = "settings"
LOYALTY_TX = "loyalty_transactions"
REDEMPTIONS = "loyalty_redemptions"
REVIEWS = "reviews"


def get_db() -> AsyncDatabase:
    global _client
    settings = get_settings()
    if _client is None:
        _client = AsyncMongoClient(
            settings.mongodb_uri,
            appname="urbanshop-dashboard",
            serverSelectionTimeoutMS=10_000,
            tz_aware=True,
        )
    return _client[settings.mongodb_database]


async def close_db() -> None:
    global _client
    if _client is not None:
        await _client.close()
        _client = None


async def _ensure(collection, keys, **options) -> None:
    """Cria o índice; se já existir um igual com outro nome/opção, mantém o atual."""
    try:
        await collection.create_index(keys, **options)
    except OperationFailure as exc:  # IndexOptionsConflict / IndexKeySpecsConflict
        if exc.code not in (85, 86):
            raise


async def ensure_indexes() -> None:
    db = get_db()
    await _ensure(db[PRODUCTS], [("slug", ASCENDING)], name="slug_1", unique=True)
    await _ensure(db[PRODUCTS], [("sku", ASCENDING)], name="sku_1", unique=True)
    await _ensure(db[PRODUCTS], [("status", ASCENDING), ("createdAt", DESCENDING)], name="status_1_createdAt_-1")
    await _ensure(db[PRODUCTS], [("status", ASCENDING), ("category", ASCENDING)], name="status_1_category_1")
    await _ensure(db[PRODUCTS], [("status", ASCENDING), ("featured", ASCENDING)], name="status_1_featured_1")
    await _ensure(db[PRODUCTS], [("status", ASCENDING), ("onSale", ASCENDING)], name="status_1_onSale_1")
    await _ensure(db[PRODUCTS], [("status", ASCENDING), ("salesCount", DESCENDING)], name="status_1_salesCount_-1")
    await _ensure(db[ORDERS], [("number", ASCENDING)], name="number_1", unique=True)
    await _ensure(db[ORDERS], [("userId", ASCENDING), ("createdAt", DESCENDING)], name="userId_1_createdAt_-1")
    await _ensure(db[ORDERS], [("status", ASCENDING), ("createdAt", DESCENDING)], name="status_1_createdAt_-1")
    await _ensure(db[ORDERS], [("seenByStore", ASCENDING)], name="seenByStore_1")
    await _ensure(
        db[ORDERS],
        [("userId", ASCENDING), ("requestId", ASCENDING)],
        name="userId_1_requestId_1",
        unique=True,
        partialFilterExpression={"requestId": {"$type": "string"}},
    )
    await _ensure(db[REWARDS], [("active", ASCENDING), ("pointsCost", ASCENDING)], name="active_1_pointsCost_1")
    await _ensure(db[ADMINS], [("email", ASCENDING)], name="email_1", unique=True)
    await _ensure(db[COUPONS], [("code", ASCENDING)], name="code_1", unique=True)
    await _ensure(db[COUPONS], [("userId", ASCENDING)], name="userId_1", sparse=True)
    await _ensure(db[LOYALTY_TX], [("userId", ASCENDING), ("createdAt", DESCENDING)], name="userId_1_createdAt_-1")
    await _ensure(
        db[LOYALTY_TX],
        [("orderId", ASCENDING)],
        name="orderId_1",
        unique=True,
        partialFilterExpression={"orderId": {"$type": "objectId"}},
    )
    await _ensure(db[REDEMPTIONS], [("userId", ASCENDING), ("createdAt", DESCENDING)], name="userId_1_createdAt_-1")
    await _ensure(db[REVIEWS], [("status", ASCENDING), ("createdAt", DESCENDING)], name="status_1_createdAt_-1")
    await _ensure(db[REDEMPTIONS], [("status", ASCENDING), ("createdAt", DESCENDING)], name="status_1_createdAt_-1")
    await _ensure(db[AUDIT], [("createdAt", DESCENDING)], name="createdAt_-1")
