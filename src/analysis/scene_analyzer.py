"""Object inventory and conservative scene-category inference."""

from __future__ import annotations

from collections import Counter
from dataclasses import dataclass
from typing import Iterable

from src.detection.detector import Detection


_CATEGORY_CUES: dict[str, dict[str, int]] = {
    "bedroom": {"bed": 2},
    "kitchen": {
        "refrigerator": 2,
        "oven": 2,
        "microwave": 2,
        "toaster": 2,
        "kitchen": 2,
    },
    "living_room": {"couch": 2, "sofa": 2, "tv": 1, "television": 1},
    "office": {"keyboard": 1, "monitor": 1, "laptop": 1, "desk": 1},
    "street": {"traffic light": 2, "stop sign": 2, "bus": 1},
}


@dataclass(frozen=True)
class ObjectInventory:
    """Grouped detection counts and the original evidence."""

    detections: tuple[Detection, ...]
    counts: dict[str, int]


def build_object_inventory(detections: Iterable[Detection]) -> ObjectInventory:
    """Group detected classes without changing or filtering their evidence."""
    items = tuple(detections)
    return ObjectInventory(items, dict(sorted(Counter(item.label for item in items).items())))


def infer_scene_category(counts: dict[str, int]) -> str | None:
    """Infer a broad scene only when detector labels provide a clear cue."""
    normalized_counts = {label.casefold().strip(): count for label, count in counts.items()}
    scores = {
        category: sum(
            weight
            for cue, weight in cues.items()
            if normalized_counts.get(cue, 0) > 0
        )
        for category, cues in _CATEGORY_CUES.items()
    }
    strongest_score = max(scores.values(), default=0)
    if strongest_score < 2:
        return None
    strongest = [
        category for category, score in scores.items() if score == strongest_score
    ]
    return strongest[0] if len(strongest) == 1 else None
