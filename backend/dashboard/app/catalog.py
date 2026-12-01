"""Regras do catálogo: categorias, tamanhos, preços e validação dos formulários.

Tudo aqui é função pura (sem banco), para ficar fácil de testar.
Os nomes dos campos salvos no MongoDB são lidos pela API Java (ProductController).
"""

from __future__ import annotations

import re
import secrets
import unicodedata
from dataclasses import dataclass, field
from datetime import date, datetime, time, timedelta, timezone
from decimal import Decimal, InvalidOperation, ROUND_HALF_UP

CATEGORIES: dict[str, str] = {
    "camisetas": "Camisetas oversized",
    "moletons": "Moletons",
    "shorts": "Shorts",
    "tenis": "Tênis",
    "bones": "Bonés",
    "calcas": "Calças",
    "corta-vento": "Corta-vento",
}

GENDERS: dict[str, str] = {"unissex": "Unissex", "masculino": "Masculino", "feminino": "Feminino"}

STATUSES: dict[str, str] = {"PUBLISHED": "Publicado", "DRAFT": "Rascunho", "ARCHIVED": "Arquivado"}

CLOTHING_SIZES = ["PP", "P", "M", "G", "GG", "XG"]
SHOE_SIZES = [str(n) for n in range(35, 45)]
ONE_SIZE = ["Único"]

SIZE_GROUPS: dict[str, list[str]] = {"roupas": CLOTHING_SIZES, "calcados": SHOE_SIZES, "unico": ONE_SIZE}


def size_group_for(category: str) -> str:
    if category == "tenis":
        return "calcados"
    if category == "bones":
        return "unico"
    return "roupas"


REWARD_TYPES: dict[str, str] = {
    "DESCONTO_PERCENTUAL": "Desconto em %",
    "DESCONTO_FIXO": "Desconto em R$",
    "FRETE_GRATIS": "Frete grátis",
    "PRODUTO_BRINDE": "Produto brinde",
    "EXPERIENCIA": "Experiência exclusiva",
}

TIERS: dict[str, str] = {
    "URBAN_BASIC": "Urban Basic",
    "URBAN_SILVER": "Urban Silver",
    "URBAN_GOLD": "Urban Gold",
    "URBAN_BLACK": "Urban Black",
}

BRT = timezone(timedelta(hours=-3), "BRT")  # horário de Brasília (sem horário de verão)
MAX_PRICE_CENTS = 10_000_000  # R$ 100.000,00
MAX_IMAGES = 8
HEX_RE = re.compile(r"^#[0-9a-fA-F]{6}$")
SLUG_RE = re.compile(r"^[a-z0-9]+(?:-[a-z0-9]+)*$")


# ---------------------------------------------------------------- utilidades

def slugify(text: str) -> str:
    normalized = unicodedata.normalize("NFKD", text).encode("ascii", "ignore").decode("ascii")
    slug = re.sub(r"[^a-z0-9]+", "-", normalized.lower()).strip("-")
    return slug[:80].strip("-")


def parse_money(raw: str) -> int | None:
    """'189,90' / '189.90' / 'R$ 1.299,90' -> centavos. None se inválido."""
    text = (raw or "").replace("R$", "").replace(" ", "").strip()
    if not text:
        return None
    if "," in text and "." in text:
        text = text.replace(".", "").replace(",", ".")
    elif "," in text:
        text = text.replace(",", ".")
    try:
        value = Decimal(text)
    except InvalidOperation:
        return None
    if not value.is_finite() or value <= 0:
        return None
    cents = int((value * 100).quantize(Decimal("1"), rounding=ROUND_HALF_UP))
    return cents if cents <= MAX_PRICE_CENTS else None


def format_money(cents: int | None) -> str:
    if cents is None:
        return ""
    reais, cent = divmod(int(cents), 100)
    return f"{reais:,}".replace(",", ".") + f",{cent:02d}"


def money_br(cents: int | None) -> str:
    return f"R$ {format_money(cents)}" if cents is not None else "—"


def new_sku(category: str) -> str:
    prefix = slugify(category).replace("-", "")[:3].upper() or "URB"
    return f"URB-{prefix}-{secrets.token_hex(3).upper()}"


def _text(form: dict, name: str, limit: int) -> str:
    value = form.get(name, "")
    return value.strip()[:limit] if isinstance(value, str) else ""


def _int(form: dict, name: str) -> int | None:
    try:
        return int(_text(form, name, 12))
    except ValueError:
        return None


def is_allowed_image_url(url: str, media_base_url: str) -> bool:
    if len(url) > 600 or any(c.isspace() for c in url):
        return False
    if url.startswith("https://"):
        return True
    # Fotos enviadas pelo próprio painel (em desenvolvimento ficam em http://IP:8000/media)
    return url.startswith(media_base_url + "/")


# ---------------------------------------------------------------- produto

@dataclass
class FormResult:
    data: dict = field(default_factory=dict)
    errors: dict[str, str] = field(default_factory=dict)

    @property
    def ok(self) -> bool:
        return not self.errors


def parse_product_form(form: dict, media_base_url: str) -> FormResult:
    """Valida o formulário de produto. `form` é um dict simples (listas para campos múltiplos)."""
    r = FormResult()
    d = r.data

    d["name"] = _text(form, "name", 90)
    if len(d["name"]) < 3:
        r.errors["name"] = "Informe o nome do produto (mínimo 3 letras)."

    slug = slugify(_text(form, "slug", 90) or d["name"])
    if not slug or not SLUG_RE.match(slug):
        r.errors["slug"] = "Endereço inválido. Use letras, números e hífen."
    d["slug"] = slug

    d["description"] = _text(form, "description", 2000)
    if len(d["description"]) < 10:
        r.errors["description"] = "Escreva uma descrição (mínimo 10 caracteres)."

    d["category"] = _text(form, "category", 30)
    if d["category"] not in CATEGORIES:
        r.errors["category"] = "Escolha uma categoria."

    d["gender"] = _text(form, "gender", 20)
    if d["gender"] not in GENDERS:
        r.errors["gender"] = "Escolha para quem é o produto."

    d["status"] = _text(form, "status", 20)
    if d["status"] not in STATUSES:
        r.errors["status"] = "Escolha a situação do produto."

    price = parse_money(_text(form, "price", 20))
    if price is None:
        r.errors["price"] = "Informe um preço válido, ex.: 189,90."
    d["priceCents"] = price

    on_sale = form.get("on_sale") == "on"
    promo_raw = _text(form, "promo_price", 20)
    promo: int | None = None
    if on_sale:
        if promo_raw.endswith("%"):
            try:
                pct = Decimal(promo_raw[:-1].replace(",", ".").strip())
            except InvalidOperation:
                pct = Decimal(0)
            if price and 1 <= pct <= 90:
                promo = int((Decimal(price) * (100 - pct) / 100).quantize(Decimal("1"), rounding=ROUND_HALF_UP))
            else:
                r.errors["promo_price"] = "Use um desconto entre 1% e 90%."
        else:
            promo = parse_money(promo_raw)
            if promo is None:
                r.errors["promo_price"] = "Informe o preço promocional (ex.: 149,90) ou um desconto (ex.: 20%)."
        if promo is not None and price is not None and promo >= price:
            r.errors["promo_price"] = "O preço promocional precisa ser menor que o preço normal."
    d["promoPriceCents"] = promo if on_sale else None
    d["onSale"] = bool(on_sale and promo is not None)
    d["effectivePriceCents"] = d["promoPriceCents"] if d["onSale"] else price

    d["featured"] = form.get("featured") == "on"


    d["sku"] = _text(form, "sku", 40).upper()
    if d["sku"] and not re.fullmatch(r"[A-Z0-9-]{3,40}", d["sku"]):
        r.errors["sku"] = "SKU: use letras, números e hífen."

    # Estoque separado por tamanho: cada tamanho vendido tem a sua quantidade.
    # Campo vazio = tamanho não vendido; 0 = vendido, mas esgotado.
    group = SIZE_GROUPS[size_group_for(d.get("category", ""))]
    stock_by_size: dict[str, int] = {}
    for size in group:
        raw = _text(form, f"stock_{size}", 8)
        if raw == "":
            continue
        try:
            qty = int(raw)
        except ValueError:
            qty = -1
        if not 0 <= qty <= 100_000:
            r.errors["sizes"] = f"Estoque inválido no tamanho {size}."
            continue
        stock_by_size[size] = qty
    d["sizes"] = [size for size in group if size in stock_by_size]
    d["stockBySize"] = stock_by_size
    d["stock"] = sum(stock_by_size.values())
    if not d["sizes"] and "category" not in r.errors and "sizes" not in r.errors:
        r.errors["sizes"] = "Informe a quantidade de pelo menos um tamanho."

    colors = []
    for name, hex_ in zip(form.get("color_name", []), form.get("color_hex", [])):
        name = (name or "").strip()[:30]
        if not name:
            continue
        if not HEX_RE.match(hex_ or ""):
            r.errors["colors"] = f"Cor inválida para “{name}”."
            continue
        colors.append({"name": name, "hex": hex_.upper()})
    d["colors"] = colors[:6]

    images: list[str] = []
    for line in _text(form, "images", 6000).splitlines():
        url = line.strip()
        if not url:
            continue
        if not is_allowed_image_url(url, media_base_url):
            r.errors["images"] = "Use links de imagem que comecem com https://"
            continue
        if url not in images:
            images.append(url)
    d["images"] = images[:MAX_IMAGES]
    return r


# ---------------------------------------------------------------- recompensa

def parse_reward_form(form: dict, media_base_url: str) -> FormResult:
    r = FormResult()
    d = r.data

    d["title"] = _text(form, "title", 80)
    if len(d["title"]) < 3:
        r.errors["title"] = "Dê um nome para a recompensa."

    d["description"] = _text(form, "description", 600)
    if len(d["description"]) < 10:
        r.errors["description"] = "Explique a recompensa (mínimo 10 caracteres)."

    d["type"] = _text(form, "type", 30)
    if d["type"] not in REWARD_TYPES:
        r.errors["type"] = "Escolha o tipo."

    d["value"] = None
    if d["type"] == "DESCONTO_PERCENTUAL":
        pct = _int(form, "value")
        if pct is None or not 1 <= pct <= 90:
            r.errors["value"] = "Informe um desconto entre 1 e 90%."
        d["value"] = pct
    elif d["type"] == "DESCONTO_FIXO":
        cents = parse_money(_text(form, "value", 20))
        if cents is None:
            r.errors["value"] = "Informe o valor do desconto, ex.: 30,00."
        d["value"] = cents

    points = _int(form, "points_cost")
    if points is None or not 1 <= points <= 1_000_000:
        r.errors["points_cost"] = "Informe quantos pontos a recompensa custa."
    d["pointsCost"] = points or 0

    d["minTier"] = _text(form, "min_tier", 20)
    if d["minTier"] not in TIERS:
        r.errors["min_tier"] = "Escolha o nível mínimo."

    stock_raw = _text(form, "stock", 12)
    d["stock"] = None
    if stock_raw:
        stock = _int(form, "stock")
        if stock is None or stock < 0:
            r.errors["stock"] = "Quantidade inválida. Deixe vazio para ilimitado."
        d["stock"] = stock

    d["validUntil"] = None
    until = _text(form, "valid_until", 10)
    if until:
        try:
            day = date.fromisoformat(until)
            d["validUntil"] = datetime.combine(day, time(23, 59, 59), tzinfo=BRT)
        except ValueError:
            r.errors["valid_until"] = "Data inválida."

    d["imageUrl"] = _text(form, "image_url", 600) or None
    if d["imageUrl"] and not is_allowed_image_url(d["imageUrl"], media_base_url):
        r.errors["image_url"] = "Use um link de imagem que comece com https://"

    d["active"] = form.get("active") == "on"
    return r
