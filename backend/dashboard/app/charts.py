"""Gráficos gerados em Python (matplotlib) e entregues como SVG dentro da página.

Visual da marca: fundo escuro, barras douradas, grade discreta.
Cada barra recebe um <title> para mostrar o valor ao passar o mouse.
"""

from __future__ import annotations

import html
import io
import math
import logging
import re
from collections.abc import Callable, Sequence

import matplotlib

matplotlib.use("Agg")
from matplotlib.figure import Figure  # noqa: E402
from matplotlib.ticker import FuncFormatter, MaxNLocator  # noqa: E402

logging.getLogger("matplotlib.font_manager").setLevel(logging.ERROR)

GOLD = "#C9A24D"
GOLD_SOFT = "#8C7234"
TEXT = "#EDEDED"
TEXT_DIM = "#9A9A9A"
GRID = "#2A2A2A"

matplotlib.rcParams.update(
    {
        "svg.fonttype": "none",  # texto continua texto (leve e acessível)
        "font.family": "sans-serif",
        "font.sans-serif": ["Manrope", "Segoe UI", "Helvetica Neue", "Arial", "DejaVu Sans"],
        "font.size": 10,
        "axes.edgecolor": GRID,
        "axes.labelcolor": TEXT_DIM,
        "xtick.color": TEXT_DIM,
        "ytick.color": TEXT_DIM,
        "text.color": TEXT,
    }
)

_SVG_SIZE = re.compile(r'<svg([^>]*?)\swidth="[^"]+"\sheight="[^"]+"')


def _to_svg(fig: Figure, tooltips: dict[str, str]) -> str:
    buf = io.StringIO()
    fig.savefig(buf, format="svg", transparent=True, bbox_inches="tight", pad_inches=0.12)
    svg = buf.getvalue()
    svg = svg[svg.index("<svg"):]  # remove cabeçalho XML/DOCTYPE
    svg = _SVG_SIZE.sub(r'<svg\1 width="100%" role="img"', svg, count=1)
    svg = re.sub(r"<metadata>.*?</metadata>", "", svg, flags=re.S)
    for gid, tip in tooltips.items():
        svg = svg.replace(f'<g id="{gid}">', f'<g id="{gid}" class="mark"><title>{html.escape(tip)}</title>', 1)
    return svg


def _style(ax) -> None:
    ax.set_facecolor("none")
    for side in ("top", "right", "left"):
        ax.spines[side].set_visible(False)
    ax.spines["bottom"].set_color(GRID)
    ax.tick_params(length=0, pad=6)
    ax.set_axisbelow(True)


def hbar(
    labels: Sequence[str],
    values: Sequence[float],
    fmt: Callable[[float], str],
    chart_id: str,
) -> str:
    """Barras horizontais ordenadas (maior em cima). Bom para nomes compridos."""
    labels = list(labels)[::-1]
    values = list(values)[::-1]
    height = max(1.4, 0.34 * len(labels) + 0.45)
    fig = Figure(figsize=(5.2, height), dpi=100)
    ax = fig.add_subplot()
    _style(ax)
    bars = ax.barh(range(len(values)), values, height=0.58, color=GOLD, edgecolor="none")
    short = [label if len(label) <= 24 else label[:23] + "…" for label in labels]
    ax.set_yticks(range(len(values)), short, color=TEXT, fontsize=10)
    ax.xaxis.set_major_locator(MaxNLocator(nbins=5, integer=True))
    ax.xaxis.set_major_formatter(FuncFormatter(lambda v, _: fmt(v)))
    ax.grid(axis="x", color=GRID, linewidth=0.8)
    peak = max(values) if values else 0
    ax.set_xlim(0, peak * 1.18 if peak else 1)
    tooltips = {}
    for i, (bar, label, value) in enumerate(zip(bars, labels, values)):
        gid = f"{chart_id}-{i}"
        bar.set_gid(gid)
        tooltips[gid] = f"{label}: {fmt(value)}"
        ax.text(bar.get_width() + peak * 0.015, bar.get_y() + bar.get_height() / 2, fmt(value),
                va="center", ha="left", fontsize=9, color=TEXT)
    return _to_svg(fig, tooltips)


def columns(
    labels: Sequence[str],
    values: Sequence[float],
    fmt: Callable[[float], str],
    chart_id: str,
    every: int = 5,
) -> str:
    """Colunas por dia (série temporal). Mostra um rótulo a cada `every` dias."""
    fig = Figure(figsize=(5.2, 2.3), dpi=100)
    ax = fig.add_subplot()
    _style(ax)
    colors = [GOLD if v else GOLD_SOFT for v in values]
    bars = ax.bar(range(len(values)), values, width=0.72, color=colors, edgecolor="none")
    ax.set_xticks(range(0, len(labels), every), [labels[i] for i in range(0, len(labels), every)])
    ax.yaxis.set_major_locator(MaxNLocator(nbins=4))
    ax.yaxis.set_major_formatter(FuncFormatter(lambda v, _: fmt(v)))
    ax.grid(axis="y", color=GRID, linewidth=0.8)
    ax.set_xlim(-0.6, len(values) - 0.4)
    tooltips = {}
    for i, (bar, label, value) in enumerate(zip(bars, labels, values)):
        gid = f"{chart_id}-{i}"
        bar.set_gid(gid)
        tooltips[gid] = f"{label}: {fmt(value)}"
    return _to_svg(fig, tooltips)


def donut(
    labels: Sequence[str],
    values: Sequence[float],
    colors: Sequence[str],
    fmt: Callable[[float], str],
    center_value: str,
    center_label: str,
    chart_id: str,
) -> str:
    """Gráfico de pizza (rosca) desenhado em SVG pelo Python.

    Anel fino com respiro entre as fatias, valor total no centro e animação de
    entrada (desligada para quem prefere menos movimento). Passar o mouse numa
    fatia mostra o valor exato.
    """
    total = float(sum(values)) or 1.0
    radius = 42.0
    circumference = 2 * math.pi * radius
    gap = 2.2 if len(values) > 1 else 0.0
    offset = 0.0
    segments = []
    for i, (label, value, color) in enumerate(zip(labels, values, colors)):
        length = circumference * (value / total)
        visible = max(length - gap, 0.6)
        tip = html.escape(f"{label}: {fmt(value)} ({value / total:.0%})".replace(".", ","))
        segments.append(
            f'<circle class="slice" data-slice="{chart_id}-{i}" cx="60" cy="60" r="{radius}" fill="none" '
            f'stroke="{color}" stroke-width="13" '
            f'style="--len:{visible:.2f};--c:{circumference:.2f};--d:{i * 70}ms" '
            f'stroke-dasharray="{visible:.2f} {circumference:.2f}" stroke-dashoffset="{-offset:.2f}" '
            f'transform="rotate(-90 60 60)"><title>{tip}</title></circle>'
        )
        offset += length
    # Texto do centro sempre cabe dentro do anel.
    size = 18 if len(center_value) <= 4 else 14 if len(center_value) <= 7 else 11.5
    return (
        f'<svg class="donut" viewBox="0 0 120 120" role="img" aria-label="{html.escape(center_value)} {html.escape(center_label)}">'
        f'<circle cx="60" cy="60" r="{radius}" fill="none" stroke="#1d1d1d" stroke-width="13"/>'
        + "".join(segments)
        + f'<text x="60" y="58" text-anchor="middle" class="donut-value" style="font-size:{size}px">{html.escape(center_value)}</text>'
        f'<text x="60" y="72" text-anchor="middle" class="donut-label">{html.escape(center_label)}</text>'
        "</svg>"
    )
