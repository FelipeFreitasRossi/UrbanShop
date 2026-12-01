# Painel UrbanShop (Python / FastAPI)
# Build:  docker build -t urbanshop-painel .
# Rodar:  docker run --env-file .env -p 8000:8000 urbanshop-painel
FROM python:3.12-slim

ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1
WORKDIR /app

COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt

COPY app ./app

# Roda sem permissões de administrador dentro do contêiner.
RUN useradd --create-home painel && mkdir -p /app/media && chown -R painel /app
USER painel

EXPOSE 8000
# --proxy-headers: atrás do HTTPS do provedor (Render, Railway...), o painel sabe que a conexão é segura.
CMD ["sh", "-c", "uvicorn app.main:app --host 0.0.0.0 --port ${PORT:-8000} --proxy-headers --forwarded-allow-ips='*'"]
