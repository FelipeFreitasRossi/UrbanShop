"""Página inicial do painel: indicadores e gráficos."""

from __future__ import annotations

from fastapi import APIRouter, Depends, Request

from .analytics import LOW_STOCK, overview
from .security import current_admin
from .web import render

router = APIRouter()


@router.get("/")
async def dashboard(request: Request, admin: dict = Depends(current_admin)):
    data = await overview()
    return render(request, "dashboard.html", admin, low_stock_limit=LOW_STOCK, **data)
