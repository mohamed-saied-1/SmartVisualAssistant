"""Local-checkpoint YOLO object detection."""

from __future__ import annotations

from dataclasses import dataclass
from functools import lru_cache
from pathlib import Path
from typing import TYPE_CHECKING

from src.utils.device_utils import resolve_torch_device

if TYPE_CHECKING:
    from PIL import Image


@dataclass(frozen=True)
class Detection:
    """One detected object, with an ``(x1, y1, x2, y2)`` pixel bounding box."""

    label: str
    confidence: float
    bbox: tuple[float, float, float, float]
    class_id: int


def validate_confidence_threshold(value: float) -> float:
    """Return a valid confidence threshold or raise ``ValueError``."""
    if isinstance(value, bool) or not isinstance(value, (int, float)):
        raise ValueError("Confidence threshold must be a number between 0 and 1.")
    if not 0 <= value <= 1:
        raise ValueError("Confidence threshold must be between 0 and 1.")
    return float(value)


@lru_cache(maxsize=2)
def _load_model(weights_path: str, device: str) -> object:
    try:
        from ultralytics import YOLO
    except ImportError as error:
        raise RuntimeError(
            "Ultralytics is required for object detection. Install the project "
            "requirements before running inference."
        ) from error

    model = YOLO(weights_path)
    model.to(device)
    return model


class YOLODetector:
    """Run YOLO inference using an explicitly provided local checkpoint.

    Checkpoints are never downloaded by this class. Pass a path to a checkpoint
    already present on disk; model initialization is lazy and cached by path
    and device.
    """

    def __init__(
        self,
        weights_path: str | Path = "models/yolo11n.pt",
        confidence_threshold: float = 0.25,
        device: str = "auto",
    ) -> None:
        self.weights_path = Path(weights_path).expanduser().resolve()
        self.confidence_threshold = validate_confidence_threshold(confidence_threshold)
        self.device = device

    def load_model(self) -> object:
        """Load the checkpoint on demand, refusing missing local weights."""
        if not self.weights_path.is_file():
            raise FileNotFoundError(
                f"YOLO checkpoint not found at {self.weights_path}. Acquire "
                "yolo11n.pt separately and place it there; automatic downloads "
                "are disabled."
            )
        return _load_model(
            str(self.weights_path),
            resolve_torch_device(self.device),
        )

    def predict(
        self,
        image: str | Path | Image.Image,
        confidence_threshold: float | None = None,
    ) -> list[Detection]:
        """Detect objects in a local image path or Pillow image."""
        threshold = (
            self.confidence_threshold
            if confidence_threshold is None
            else validate_confidence_threshold(confidence_threshold)
        )
        results = self.load_model().predict(
            source=str(image) if isinstance(image, (str, Path)) else image,
            conf=threshold,
            device=resolve_torch_device(self.device),
            verbose=False,
        )
        if not results:
            return []

        result = results[0]
        boxes = result.boxes
        if boxes is None or len(boxes) == 0:
            return []

        coordinates = boxes.xyxy.detach().cpu().tolist()
        class_ids = boxes.cls.detach().cpu().tolist()
        confidences = boxes.conf.detach().cpu().tolist()
        names = result.names
        return [
            Detection(
                label=str(names[int(class_id)]),
                confidence=float(confidence),
                bbox=tuple(float(coordinate) for coordinate in box),
                class_id=int(class_id),
            )
            for box, class_id, confidence in zip(coordinates, class_ids, confidences)
        ]
