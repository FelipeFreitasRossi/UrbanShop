"""Cadastro, edição, destaque e promoção de produtos."""

from __future__ import annotations

import math
import re
from datetime import datetime, timezone

from bson import ObjectId
from bson.errors import InvalidId
from fastapi import APIRouter, Depends, HTTPException, Request
from pymongo.errors import DuplicateKeyError

from .catalog import CATEGORIES, SIZE_GROUPS, STATUSES, new_sku, parse_product_form, size_group_for
from .config import get_settings
from .db import PRODUCTS, get_db
from starlette.concurrency import run_in_threadpool

from .media import UploadError, save_product_image
from .sample_data import sample_products
from .security import audit, current_admin, verify_csrf
from .web import flash, read_form, redirect, render

router = APIRouter(prefix="/produtos")
PAGE_SIZE = 20


def _oid(value: str) -> ObjectId:
    try:
        return ObjectId(value)
    except (InvalidId, TypeError):
        raise HTTPException(404) from None


async def _find(product_id: str) -> dict:
    product = await get_db()[PRODUCTS].find_one({"_id": _oid(product_id)})
    if product is None:
        raise HTTPException(404)
    return product


def _form_from_product(p: dict) -> dict:
    """Converte o documento do banco para os campos do formulário."""
    return {
        "name": p.get("name", ""),
        "slug": p.get("slug", ""),
        "description": p.get("description", ""),
        "category": p.get("category", ""),
        "gender": p.get("gender", "unissex"),
        "status": p.get("status", "DRAFT"),
        "price_cents": p.get("priceCents"),
        "on_sale": bool(p.get("onSale")),
        "promo_cents": p.get("promoPriceCents"),
        "featured": bool(p.get("featured")),
        "stock_by_size": p.get("stockBySize") or _legacy_stock(p),
        "sku": p.get("sku", ""),
        "sizes": p.get("sizes", []),
        "colors": p.get("colors", []),
        "images": "\n".join(p.get("images", [])),
    }


def _form_from_post(form: dict, data: dict) -> dict:
    """Mantém o que a pessoa digitou quando há erro no formulário."""
    return {
        "name": form.get("name", ""),
        "slug": form.get("slug", ""),
        "description": form.get("description", ""),
        "category": form.get("category", ""),
        "gender": form.get("gender", ""),
        "status": form.get("status", ""),
        "price_raw": form.get("price", ""),
        "on_sale": form.get("on_sale") == "on",
        "promo_raw": form.get("promo_price", ""),
        "featured": form.get("featured") == "on",
        "stock_by_size": {k[6:]: v for k, v in form.items() if k.startswith("stock_") and str(v).strip() != ""},
        "sku": form.get("sku", ""),
        "sizes": form.get("sizes", []),
        "colors": data.get("colors", []),
        "images": "\n".join(data.get("images", [])) or form.get("images", ""),
    }


def _empty_form() -> dict:
    return {"gender": "unissex", "status": "PUBLISHED", "stock_by_size": {}, "sizes": [], "colors": [], "images": ""}


def _legacy_stock(p: dict) -> dict:
    """Produtos antigos (estoque único): mostra o total no primeiro tamanho para o lojista redistribuir."""
    sizes = p.get("sizes") or []
    if not sizes:
        return {}
    stock = int(p.get("stock", 0))
    return {sizes[0]: stock, **{s: 0 for s in sizes[1:]}}


def _page(request: Request, admin: dict, form: dict, errors: dict, product: dict | None, status_code: int = 200):
    return render(
        request,
        "product_form.html",
        admin,
        status_code=status_code,
        form=form,
        errors=errors,
        product=product,
        size_groups=SIZE_GROUPS,
        size_group_of={slug: size_group_for(slug) for slug in CATEGORIES},
    )


async def _unique_slug(slug: str, ignore_id: ObjectId | None = None) -> str:
    db = get_db()
    candidate, n = slug, 2
    while await db[PRODUCTS].find_one({"slug": candidate, "_id": {"$ne": ignore_id}}, {"_id": 1}):
        candidate = f"{slug}-{n}"[:90]
        n += 1
    return candidate


async def _save_uploads(files) -> tuple[list[str], list[str]]:
    urls, problems = [], []
    for upload in files[:8]:
        data = await upload.read(8 * 1024 * 1024 + 1)
        try:
            # Em outra thread: processar a foto e enviar ao Cloudinary não trava o painel.
            urls.append(await run_in_threadpool(save_product_image, data, upload.filename or "foto"))
        except UploadError as exc:
            problems.append(str(exc))
    return urls, problems


# ---------------------------------------------------------------- lista

@router.get("")
async def list_products(request: Request, admin: dict = Depends(current_admin)):
    q = request.query_params
    search = q.get("q", "").strip()[:60]
    category = q.get("categoria", "")
    status = q.get("status", "")
    flag = q.get("filtro", "")
    try:
        page = max(1, int(q.get("pagina", "1")))
    except ValueError:
        page = 1

    query: dict = {}
    if search:
        pattern = re.compile(re.escape(search), re.IGNORECASE)
        query["$or"] = [{"name": pattern}, {"sku": pattern}]
    if category in CATEGORIES:
        query["category"] = category
    if status in STATUSES:
        query["status"] = status
    if flag == "destaque":
        query["featured"] = True
    elif flag == "promocao":
        query["onSale"] = True
    elif flag == "exemplo":
        query["sample"] = True
    elif flag == "estoque-baixo":
        query["stock"] = {"$lte": 5}

    db = get_db()
    total = await db[PRODUCTS].count_documents(query)
    pages = max(1, math.ceil(total / PAGE_SIZE))
    page = min(page, pages)
    products = (
        await db[PRODUCTS]
        .find(query)
        .sort([("updatedAt", -1), ("_id", -1)])
        .skip((page - 1) * PAGE_SIZE)
        .limit(PAGE_SIZE)
        .to_list(PAGE_SIZE)
    )
    samples = await db[PRODUCTS].count_documents({"sample": True})
    return render(
        request,
        "products.html",
        admin,
        products=products,
        total=total,
        page=page,
        pages=pages,
        filters={"q": search, "categoria": category, "status": status, "filtro": flag},
        samples=samples,
    )


# ---------------------------------------------------------------- criar

@router.get("/novo")
async def new_product(request: Request, admin: dict = Depends(current_admin)):
    return _page(request, admin, _empty_form(), {}, None)


@router.post("/novo")
async def create_product(request: Request, admin: dict = Depends(current_admin)):
    form, files = await read_form(request)
    verify_csrf(request, form.get("csrf_token"))
    settings = get_settings()

    uploaded, problems = await _save_uploads(files)
    if uploaded:
        form["images"] = "\n".join(filter(None, [form.get("images", ""), *uploaded]))
    result = parse_product_form(form, settings.media_base_url)
    if problems:
        result.errors["uploads"] = " ".join(problems)
    if not result.data.get("images") and "images" not in result.errors:
        result.errors["images"] = "Adicione pelo menos uma foto (link ou arquivo)."
    if not result.ok:
        return _page(request, admin, _form_from_post(form, result.data), result.errors, None, 422)

    data = result.data
    data["slug"] = await _unique_slug(data["slug"])
    data["sku"] = data["sku"] or new_sku(data["category"])
    now = datetime.now(timezone.utc)
    data.update(salesCount=0, sample=False, createdAt=now, updatedAt=now, updatedBy=admin["email"])
    try:
        inserted = await get_db()[PRODUCTS].insert_one(data)
    except DuplicateKeyError:
        result.errors["sku"] = "Já existe um produto com esse SKU."
        return _page(request, admin, _form_from_post(form, data), result.errors, None, 409)

    await audit(admin, "produto.criar", str(inserted.inserted_id), data["name"])
    flash(request, f"Produto “{data['name']}” cadastrado.")
    return redirect("/produtos")


# ---------------------------------------------------------------- editar

@router.get("/{product_id}")
async def edit_product(product_id: str, request: Request, admin: dict = Depends(current_admin)):
    product = await _find(product_id)
    return _page(request, admin, _form_from_product(product), {}, product)


@router.post("/{product_id}")
async def update_product(product_id: str, request: Request, admin: dict = Depends(current_admin)):
    product = await _find(product_id)
    form, files = await read_form(request)
    verify_csrf(request, form.get("csrf_token"))
    settings = get_settings()

    uploaded, problems = await _save_uploads(files)
    if uploaded:
        form["images"] = "\n".join(filter(None, [form.get("images", ""), *uploaded]))
    result = parse_product_form(form, settings.media_base_url)
    if problems:
        result.errors["uploads"] = " ".join(problems)
    if not result.data.get("images") and "images" not in result.errors:
        result.errors["images"] = "Adicione pelo menos uma foto (link ou arquivo)."
    if not result.ok:
        return _page(request, admin, _form_from_post(form, result.data), result.errors, product, 422)

    data = result.data
    data["slug"] = await _unique_slug(data["slug"], product["_id"])
    data["sku"] = data["sku"] or product.get("sku") or new_sku(data["category"])
    data.update(updatedAt=datetime.now(timezone.utc), updatedBy=admin["email"])
    try:
        await get_db()[PRODUCTS].update_one({"_id": product["_id"]}, {"$set": data})
    except DuplicateKeyError:
        result.errors["sku"] = "Já existe um produto com esse SKU."
        return _page(request, admin, _form_from_post(form, data), result.errors, product, 409)

    await audit(admin, "produto.editar", product_id, data["name"])
    flash(request, f"Produto “{data['name']}” atualizado.")
    return redirect("/produtos")


# ---------------------------------------------------------------- ações rápidas

@router.post("/{product_id}/destaque")
async def toggle_featured(product_id: str, request: Request, admin: dict = Depends(current_admin)):
    form, _ = await read_form(request)
    verify_csrf(request, form.get("csrf_token"))
    product = await _find(product_id)
    featured = not product.get("featured", False)
    await get_db()[PRODUCTS].update_one(
        {"_id": product["_id"]},
        {"$set": {"featured": featured, "updatedAt": datetime.now(timezone.utc), "updatedBy": admin["email"]}},
    )
    await audit(admin, "produto.destaque", product_id, "ligado" if featured else "desligado")
    flash(request, f"“{product['name']}” {'agora está em destaque' if featured else 'saiu dos destaques'}.")
    return redirect(form.get("back") if str(form.get("back", "")).startswith("/produtos") else "/produtos")


@router.post("/{product_id}/excluir")
async def delete_product(product_id: str, request: Request, admin: dict = Depends(current_admin)):
    form, _ = await read_form(request)
    verify_csrf(request, form.get("csrf_token"))
    product = await _find(product_id)
    db = get_db()
    if product.get("salesCount", 0) > 0:
        # Produto com vendas não é apagado (o histórico de pedidos depende dele): é arquivado.
        await db[PRODUCTS].update_one(
            {"_id": product["_id"]},
            {"$set": {"status": "ARCHIVED", "updatedAt": datetime.now(timezone.utc), "updatedBy": admin["email"]}},
        )
        await audit(admin, "produto.arquivar", product_id, product["name"])
        flash(request, f"“{product['name']}” tem vendas, então foi arquivado (não aparece mais na loja).")
    else:
        await db[PRODUCTS].delete_one({"_id": product["_id"]})
        await audit(admin, "produto.excluir", product_id, product["name"])
        flash(request, f"“{product['name']}” foi excluído.")
    return redirect("/produtos")


# ---------------------------------------------------------------- exemplos

@router.post("/exemplos/adicionar")
async def add_samples(request: Request, admin: dict = Depends(current_admin)):
    form, _ = await read_form(request)
    verify_csrf(request, form.get("csrf_token"))
    db = get_db()
    added = 0
    for item in sample_products():
        if await db[PRODUCTS].find_one({"slug": item["slug"]}, {"_id": 1}):
            continue
        await db[PRODUCTS].insert_one({**item, "updatedBy": admin["email"]})
        added += 1
    await audit(admin, "produto.exemplos.adicionar", "-", f"{added} produtos")
    flash(request, f"{added} produtos de exemplo adicionados." if added else "Os produtos de exemplo já estavam cadastrados.")
    return redirect("/produtos")


@router.post("/exemplos/remover")
async def remove_samples(request: Request, admin: dict = Depends(current_admin)):
    form, _ = await read_form(request)
    verify_csrf(request, form.get("csrf_token"))
    result = await get_db()[PRODUCTS].delete_many({"sample": True, "salesCount": {"$in": [0, None]}})
    await audit(admin, "produto.exemplos.remover", "-", f"{result.deleted_count} produtos")
    flash(request, f"{result.deleted_count} produtos de exemplo removidos.")
    return redirect("/produtos")
