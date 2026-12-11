"""Fuse detector and captioner output while preserving evidence provenance."""

from __future__ import annotations

from dataclasses import dataclass
from typing import Iterable

from src.analysis.caption_nlp import caption_mentions_label
from src.analysis.scene_analyzer import (
    ObjectInventory,
    build_object_inventory,
    infer_scene_category,
)
from src.detection.detector import Detection


@dataclass(frozen=True)
class SceneAnalysis:
    """Structured fused output with detections kept distinct from caption text."""

    inventory: ObjectInventory
    caption: str
    inferred_category: str | None
    caption_mentions: tuple[str, ...]
    caption_does_not_mention: tuple[str, ...]
    description: str


def _caption_mentions(label: str, caption: str) -> bool:
    return caption_mentions_label(caption, label)


def fuse_scene(detections: Iterable[Detection], caption: str = "") -> SceneAnalysis:
    """Create an evidence-aware description without adding spatial claims."""
    inventory = build_object_inventory(detections)
    normalized_caption = caption.strip()
    labels = tuple(inventory.counts)
    mentioned = tuple(
        label for label in labels if _caption_mentions(label, normalized_caption)
    )
    not_mentioned = tuple(label for label in labels if label not in mentioned)
    category = infer_scene_category(inventory.counts)

    if inventory.counts:
        object_summary = ", ".join(
            f"{count} {label}{'' if count == 1 or label.endswith('s') else 's'}"
            for label, count in inventory.counts.items()
        )
        evidence_line = f"Detected objects: {object_summary}."
    else:
        evidence_line = "Detected objects: none above the configured confidence threshold."

    if normalized_caption:
        caption_line = f"BLIP caption (model-generated, unverified): {normalized_caption}"
    else:
        caption_line = "BLIP caption: not provided."

    if mentioned:
        consistency_line = (
            "Caption/detection check: explicitly mentioned detected classes: "
            + ", ".join(mentioned)
            + "."
        )
    else:
        consistency_line = (
            "Caption/detection check: no detected classes were explicitly named "
            "in the caption."
        )
    if not_mentioned:
        consistency_line += (
            " Detected classes not mentioned by the caption: "
            + ", ".join(not_mentioned)
            + ". This is not evidence that the caption is incorrect."
        )

    category_line = (
        f"Scene category (inferred from detected objects): {category}."
        if category
        else "Scene category: insufficient detector evidence to infer one."
    )
    description = " ".join(
        (evidence_line, caption_line, consistency_line, category_line)
    )
    return SceneAnalysis(
        inventory=inventory,
        caption=normalized_caption,
        inferred_category=category,
        caption_mentions=mentioned,
        caption_does_not_mention=not_mentioned,
        description=description,
    )
