"""Produtos de EXEMPLO para testar e apresentar a loja.

- Fotos reais do Pexels (licença gratuita, uso comercial permitido): https://www.pexels.com/license/
- Todos ficam marcados com `sample: True` e aparecem com o selo "Exemplo" no painel.
- Nenhuma venda é inventada: `salesCount` começa em 0.
- Para apagar todos de uma vez: botão "Remover exemplos" no painel
  ou `python -m app.cli remover-exemplos`.
"""

from __future__ import annotations

from datetime import datetime, timedelta, timezone

from .catalog import CLOTHING_SIZES, SHOE_SIZES


def pexels(photo_id: int, width: int = 1200) -> str:
    return f"https://images.pexels.com/photos/{photo_id}/pexels-photo-{photo_id}.jpeg?auto=compress&cs=tinysrgb&w={width}"


ALL = CLOTHING_SIZES[1:]  # P a XG
SHOES = SHOE_SIZES[3:]  # 38 a 44

# (nome, categoria, público, preço, promo, destaque, estoque, cores, tamanhos, fotos, descrição)
_ITEMS = [
    ("Camiseta Oversized Essential Preta", "camisetas", "unissex", 14990, None, True, 40,
     [("Preto", "#111111")], ALL, [8532616, 8532638],
     "Malha 100% algodão penteado fio 30.1, gramatura 240 g/m². Modelagem ampla com ombro caído e gola canelada reforçada."),
    ("Camiseta Oversized Essential Branca", "camisetas", "unissex", 14990, 11990, False, 35,
     [("Branco", "#F4F4F2")], ALL, [17858295, 9558713],
     "A básica que combina com tudo. Algodão encorpado, caimento reto e acabamento que não deforma depois da lavagem."),
    ("Camiseta Oversized Concrete", "camisetas", "masculino", 15990, None, False, 22,
     [("Cinza", "#6E6E6E")], ALL, [9726634],
     "Tom cinza concreto inspirado na arquitetura da cidade. Malha pesada e modelagem boxy."),
    ("Camiseta Oversized Noir Feminina", "camisetas", "feminino", 13990, None, True, 18,
     [("Preto", "#111111")], CLOTHING_SIZES[:5], [9558567],
     "Oversized pensada para o corpo feminino: comprimento médio, mangas amplas e algodão macio."),
    ("Moletom Hoodie Shadow", "moletons", "unissex", 32990, None, True, 25,
     [("Preto", "#111111")], ALL, [30095394, 16581246],
     "Moletom flanelado 80% algodão com capuz forrado, bolso canguru e punhos com elastano."),
    ("Hoodie Night Shift", "moletons", "masculino", 34990, 27990, False, 14,
     [("Preto", "#151515")], ALL, [32430590],
     "Capuz estruturado, modelagem oversized e toque peletizado por dentro para as noites frias."),
    ("Moletom Oversized Cloud", "moletons", "feminino", 29990, None, False, 16,
     [("Cinza mescla", "#A7A7A7")], CLOTHING_SIZES[:5], [6311646],
     "Conforto de nuvem: moletom felpado, caimento solto e barra com ribana."),
    ("Hoodie Rosé", "moletons", "feminino", 29990, 23990, False, 4,
     [("Rosé", "#D9A6A0")], CLOTHING_SIZES[:5], [10877553],
     "Tom rosé queimado, capuz duplo e modelagem ampla. Combina com jogger e tênis branco."),
    ("Bermuda Jeans Street", "shorts", "masculino", 19990, None, False, 20,
     [("Azul médio", "#4A6A8C")], ALL, [18503337],
     "Jeans 100% algodão com lavagem média, modelagem reta e barra a fio."),
    ("Short Training Preto", "shorts", "unissex", 12990, 9990, False, 30,
     [("Preto", "#111111")], ALL, [7671459],
     "Tecido leve de secagem rápida, cós com elástico e cordão. Do treino ao rolê."),
    ("Tênis Court Branco", "tenis", "unissex", 39990, None, True, 15,
     [("Branco", "#F4F4F2")], SHOES, [10497369, 10658185],
     "Cabedal em couro sintético, solado de borracha vulcanizada e palmilha macia. O branco que fecha qualquer look."),
    ("Tênis Shadow Runner", "tenis", "unissex", 42990, 36990, False, 12,
     [("Preto", "#111111")], SHOES, [19577862],
     "Todo preto, cabedal em tela respirável e entressola com amortecimento para o dia inteiro."),
    ("Tênis Monochrome High", "tenis", "masculino", 45990, None, False, 3,
     [("Preto e branco", "#222222")], SHOES, [18155790],
     "Cano alto em contraste preto e branco, ilhoses metálicos e solado robusto."),
    ("Boné Dad Hat Preto", "bones", "unissex", 8990, None, False, 50,
     [("Preto", "#111111")], ["Único"], [1484797],
     "Aba curva, 6 gomos em sarja de algodão e fecho ajustável em metal."),
    ("Boné Street Classic", "bones", "unissex", 9990, 7990, False, 28,
     [("Preto", "#111111")], ["Único"], [31407395],
     "Modelagem clássica, copa estruturada e ajuste traseiro."),
    ("Calça Cargo Grafite", "calcas", "masculino", 27990, None, True, 18,
     [("Grafite", "#4B4B4B")], ALL, [17400728],
     "Sarja com elastano, bolsos cargo laterais e barra com regulagem. Modelagem wide."),
    ("Calça Cargo Utility", "calcas", "unissex", 25990, None, False, 10,
     [("Verde militar", "#4B5320")], ALL, [18036895],
     "Bolsos utilitários, tecido resistente e caimento solto para o dia a dia na cidade."),
    ("Corta-vento Storm", "corta-vento", "unissex", 37990, 31990, True, 9,
     [("Preto", "#111111")], ALL, [17167935],
     "Tecido repelente à água, capuz embutido, zíper frontal e forro em tela. Leve e dobrável."),
]


def _split_stock(total: int, sizes: list[str], seed: int) -> dict[str, int]:
    """Divide o estoque de exemplo entre os tamanhos (mais nos tamanhos do meio, como numa loja real)."""
    if not sizes:
        return {}
    weights = [1 + min(i, len(sizes) - 1 - i) for i in range(len(sizes))]
    share = [total * w // sum(weights) for w in weights]
    share[len(sizes) // 2] += total - sum(share)
    if seed % 4 == 0 and len(sizes) > 2:  # alguns exemplos com um tamanho esgotado
        share[len(sizes) // 2] += share[-1]
        share[-1] = 0
    return dict(zip(sizes, share))


def _slug(name: str) -> str:
    from .catalog import slugify

    return slugify(name)


def sample_products() -> list[dict]:
    now = datetime.now(timezone.utc)
    products = []
    for i, (name, cat, gender, price, promo, featured, stock, colors, sizes, photos, desc) in enumerate(_ITEMS):
        created = now - timedelta(days=i * 3)  # datas diferentes para a aba "Novidades"
        products.append(
            {
                "name": name,
                "slug": _slug(name),
                "description": desc,
                "category": cat,
                "gender": gender,
                "status": "PUBLISHED",
                "images": [pexels(p) for p in photos],
                "priceCents": price,
                "promoPriceCents": promo,
                "onSale": promo is not None,
                "effectivePriceCents": promo or price,
                "featured": featured,
                "stock": stock,
                "stockBySize": _split_stock(stock, list(sizes), i),
                "sku": f"URB-EX-{i + 1:03d}",
                "sizes": list(sizes),
                "colors": [{"name": n, "hex": h} for n, h in colors],
                "salesCount": 0,
                "sample": True,
                "createdAt": created,
                "updatedAt": now,
            }
        )
    return products
