"""Upload de fotos de produto.

Cada arquivo é aberto com o Pillow (para garantir que é mesmo uma imagem),
redimensionado, limpo de metadados (EXIF/GPS) e salvo como WebP com nome aleatório.
"""

from __future__ import annotations

import io
import secrets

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
            folder = MEDIA_DIR / "products"
            folder.mkdir(parents=True, exist_ok=True)
            name = f"{secrets.token_hex(12)}.webp"
            img.save(folder / name, "WEBP", quality=82, method=6)  # sem EXIF
    except (UnidentifiedImageError, OSError, Image.DecompressionBombError, SyntaxError):
        raise UploadError(f"“{original_name}” não é uma imagem válida.") from None
    return f"{get_settings().media_base_url}/products/{name}"
