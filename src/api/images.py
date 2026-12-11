"""Strict validation and decoding of uploaded images and camera frames."""

from __future__ import annotations

import io

from PIL import Image, ImageOps, UnidentifiedImageError

from src.api.errors import ApiError

MAX_UPLOAD_BYTES = 20 * 1024 * 1024  # same limit as the Streamlit app
MAX_FRAME_BYTES = 8 * 1024 * 1024  # a browser JPEG frame is normally ~100 KB
MAX_PIXELS = 50_000_000
ALLOWED_FORMATS = frozenset({"JPEG", "MPO", "PNG", "WEBP"})  # MPO = some phone JPEGs


def decode_image(data: bytes, *, max_bytes: int = MAX_UPLOAD_BYTES) -> Image.Image:
    """Return a detached, EXIF-oriented RGB image or raise a user-safe ``ApiError``."""
    if not data:
        raise ApiError(400, "empty_upload", "The uploaded file is empty.")
    if len(data) > max_bytes:
        raise ApiError(
            413,
            "image_too_large",
            f"Images must be {max_bytes // (1024 * 1024)} MiB or smaller.",
        )
    try:
        with Image.open(io.BytesIO(data)) as image:
            if image.format not in ALLOWED_FORMATS:
                raise ApiError(
                    415,
                    "unsupported_image_type",
                    "Only JPEG, PNG and WebP images are supported.",
                )
            if image.width * image.height > MAX_PIXELS:
                raise ApiError(
                    413,
                    "image_dimensions_too_large",
                    "The image has too many pixels. Please use a smaller image.",
                )
            image.load()
            oriented = ImageOps.exif_transpose(image)
            return oriented.convert("RGB").copy()
    except ApiError:
        raise
    except Image.DecompressionBombError as error:
        raise ApiError(
            413,
            "image_dimensions_too_large",
            "The image has too many pixels. Please use a smaller image.",
        ) from error
    except (UnidentifiedImageError, OSError, ValueError, SyntaxError) as error:
        raise ApiError(
            400, "invalid_image", "The uploaded file is not a readable image."
        ) from error
