"""Upload de fotos de produto.

Cada arquivo é aberto com o Pillow (para garantir que é mesmo uma imagem),
redimensionado, limpo de metadados (EXIF/GPS) e salvo como WebP com nome aleatório.

Onde a foto fica:
- Sem configuração: na pasta media/ do painel (bom para testes no seu computador).
- Com CLOUDINARY_URL no .env (cloudinary://CHAVE:SEGREDO@NOME): no Cloudinary, que entrega
  as fotos por CDN — o recomendado quando a loja estiver no ar.
"""

from __future__ import annotations

import hashlib
import io
import json
import os
import secrets
import time
import urllib.request
from urllib.parse import urlsplit

from PIL import Image, ImageOps, UnidentifiedImageError

from .config import MEDIA_DIR, get_settings

MAX_UPLOAD_BYTES = 8 * 1024 * 1024  # 8 MB por foto
MAX_SIDE = 1600
ALLOWED_FORMATS = {"JPEG", "PNG", "WEBP"}

Image.MAX_IMAGE_PIXELS = 40_000_000  # evita "bombas" de descompressão


class UploadError(ValueError):
    pass


def save_product_image(data: bytes, original_name: str) -> str:
    """Valida, otimiza e salva a foto. Retorna a URL pública."""
    if not data:
        raise UploadError(f"“{original_name}” está vazio.")
    if len(data) > MAX_UPLOAD_BYTES:
        raise UploadError(f"“{original_name}” passa de 8 MB.")
    try:
        with Image.open(io.BytesIO(data)) as probe:
            fmt = probe.format
            probe.verify()
        if fmt not in ALLOWED_FORMATS:
            raise UploadError(f"“{original_name}”: envie JPG, PNG ou WebP.")
        with Image.open(io.BytesIO(data)) as img:
            img = ImageOps.exif_transpose(img)
            img = img.convert("RGBA" if img.mode in ("RGBA", "LA", "P") else "RGB")
            img.thumbnail((MAX_SIDE, MAX_SIDE), Image.Resampling.LANCZOS)
            out = io.BytesIO()
            img.save(out, "WEBP", quality=82, method=6)  # sem EXIF
    except (UnidentifiedImageError, OSError, Image.DecompressionBombError, SyntaxError):
        raise UploadError(f"“{original_name}” não é uma imagem válida.") from None

    name = secrets.token_hex(12)
    cloud = os.getenv("CLOUDINARY_URL", "").strip()
    if cloud:
        return _upload_cloudinary(cloud, out.getvalue(), name)
    folder = MEDIA_DIR / "products"
    folder.mkdir(parents=True, exist_ok=True)
    (folder / f"{name}.webp").write_bytes(out.getvalue())
    return f"{get_settings().media_base_url}/products/{name}.webp"


def _upload_cloudinary(url: str, data: bytes, public_id: str) -> str:
    """Envio assinado para o Cloudinary (o segredo fica só no .env do painel)."""
    parts = urlsplit(url)
    if parts.scheme != "cloudinary" or not parts.username or not parts.password or not parts.hostname:
        raise UploadError("CLOUDINARY_URL inválida. Formato: cloudinary://CHAVE:SEGREDO@NOME_DA_CONTA")
    api_key, secret, cloud = parts.username, parts.password, parts.hostname
    timestamp = str(int(time.time()))
    params = {"folder": "urbanshop/products", "public_id": public_id, "timestamp": timestamp}
    to_sign = "&".join(f"{k}={params[k]}" for k in sorted(params)) + secret
    fields = {**params, "api_key": api_key, "signature": hashlib.sha1(to_sign.encode()).hexdigest()}

    boundary = secrets.token_hex(16)
    body = io.BytesIO()
    for key, value in fields.items():
        body.write(f'--{boundary}\r\nContent-Disposition: form-data; name="{key}"\r\n\r\n{value}\r\n'.encode())
    body.write(f'--{boundary}\r\nContent-Disposition: form-data; name="file"; filename="{public_id}.webp"\r\n'
               "Content-Type: image/webp\r\n\r\n".encode())
    body.write(data)
    body.write(f"\r\n--{boundary}--\r\n".encode())
    request = urllib.request.Request(
        f"https://api.cloudinary.com/v1_1/{cloud}/image/upload",
        data=body.getvalue(),
        headers={"Content-Type": f"multipart/form-data; boundary={boundary}"},
        method="POST",
    )
    try:
        with urllib.request.urlopen(request, timeout=30) as response:  # noqa: S310 (URL fixa, HTTPS)
            result = json.loads(response.read())
    except Exception as exc:  # noqa: BLE001
        raise UploadError(f"Não foi possível enviar a foto para o Cloudinary ({exc}).") from None
    secure = result.get("secure_url")
    if not isinstance(secure, str) or not secure.startswith("https://"):
        raise UploadError("O Cloudinary não devolveu o endereço da foto.")
    return secure
