"""Local image discovery, loading, and detection visualization helpers."""

from __future__ import annotations

from pathlib import Path
from typing import TYPE_CHECKING, Sequence

from src.detection.detector import Detection

if TYPE_CHECKING:
    from PIL import Image


SUPPORTED_IMAGE_EXTENSIONS = frozenset({".jpg", ".jpeg", ".png", ".webp"})


def list_local_images(directory: str | Path, max_images: int = 30) -> list[Path]:
    """Return a deterministic, bounded list of local images; never fetches files."""
    root = Path(directory).expanduser()
    if isinstance(max_images, bool) or not isinstance(max_images, int) or max_images < 1:
        raise ValueError("max_images must be a positive integer.")
    if not root.is_dir():
        raise FileNotFoundError(f"Image directory does not exist: {root}")

    return sorted(
        (
            path
            for path in root.rglob("*")
            if path.is_file() and path.suffix.casefold() in SUPPORTED_IMAGE_EXTENSIONS
        ),
        key=lambda path: str(path).casefold(),
    )[:max_images]


def load_rgb_image(path: str | Path) -> Image.Image:
    """Load a local image as a detached RGB Pillow image."""
    try:
        from PIL import Image
    except ImportError as error:
        raise RuntimeError(
            "Pillow is required to load images. Install the project requirements."
        ) from error

    image_path = Path(path).expanduser()
    if not image_path.is_file():
        raise FileNotFoundError(f"Image file does not exist: {image_path}")
    with Image.open(image_path) as image:
        return image.convert("RGB").copy()


def draw_detections(
    image: Image.Image,
    detections: Sequence[Detection],
    line_width: int = 3,
) -> Image.Image:
    """Return a copy of the RGB image annotated with boxes and confidence."""
    if line_width < 1:
        raise ValueError("line_width must be positive.")
    try:
        from PIL import ImageDraw
    except ImportError as error:
        raise RuntimeError(
            "Pillow is required to annotate images. Install the project requirements."
        ) from error

    annotated = image.convert("RGB").copy()
    draw = ImageDraw.Draw(annotated)
    width, height = annotated.size
    for detection in detections:
        x1, y1, x2, y2 = detection.bbox
        box = (
            max(0, min(width - 1, round(x1))),
            max(0, min(height - 1, round(y1))),
            max(0, min(width - 1, round(x2))),
            max(0, min(height - 1, round(y2))),
        )
        draw.rectangle(box, outline="lime", width=line_width)
        draw.text(
            (box[0], max(0, box[1] - 14)),
            f"{detection.label} {detection.confidence:.2f}",
            fill="lime",
        )
    return annotated
