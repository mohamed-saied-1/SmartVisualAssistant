"""Command-line entry point for local Smart Scene Analyzer inference."""

from __future__ import annotations

import argparse
import json
from pathlib import Path
from typing import Sequence

from src.analysis.caption_nlp import analyze_caption_nlp
from src.analysis.scene_fusion import fuse_scene
from src.captioning.captioner import BLIPCaptioner
from src.detection.detector import YOLODetector
from src.utils.image_utils import load_rgb_image


def build_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--image", type=Path, required=True, help="Local input image path.")
    parser.add_argument("--config", type=Path, default=Path("config.yaml"))
    parser.add_argument("--weights", type=Path, help="Override the local YOLO checkpoint path.")
    parser.add_argument("--confidence", type=float, help="Override the detection confidence threshold.")
    parser.add_argument("--device", choices=("auto", "cpu"), help="Override the inference device.")
    parser.add_argument("--skip-caption", action="store_true", help="Run detection only to reduce model memory.")
    return parser


def run_analysis(arguments: argparse.Namespace) -> dict[str, object]:
    """Run local detection and optional captioning for one image."""
    try:
        import yaml
    except ImportError as error:
        raise RuntimeError(
            "PyYAML is required to read project configuration. Install the project requirements."
        ) from error
    config = yaml.safe_load(arguments.config.read_text(encoding="utf-8"))
    if not isinstance(config, dict):
        raise ValueError(f"Configuration must contain a YAML mapping: {arguments.config}")
    model_config = config.get("models", {})
    inference_config = config.get("inference", {})
    nlp_config = config.get("nlp", {})
    if (
        not isinstance(model_config, dict)
        or not isinstance(inference_config, dict)
        or not isinstance(nlp_config, dict)
    ):
        raise ValueError("Configuration 'models', 'inference', and 'nlp' values must be mappings.")

    weights = arguments.weights or Path(model_config.get("detector", "models/yolo11n.pt"))
    confidence = (
        arguments.confidence
        if arguments.confidence is not None
        else inference_config.get("confidence_threshold", 0.25)
    )
    device = arguments.device or inference_config.get("device", "auto")
    image = load_rgb_image(arguments.image)
    detections = YOLODetector(
        weights,
        confidence_threshold=confidence,
        device=device,
    ).predict(image)
    caption = ""
    if not arguments.skip_caption:
        caption_model = model_config.get(
            "captioner",
            "Salesforce/blip-image-captioning-base",
        )
        caption = BLIPCaptioner(caption_model, device=device).generate_caption(image)

    result = fuse_scene(detections, caption)
    caption_nlp = analyze_caption_nlp(
        caption,
        detections,
        spacy_model=nlp_config.get("spacy_model", "en_core_web_sm"),
    )
    return {
        "image": str(arguments.image),
        "detections": [
            {
                "label": item.label,
                "confidence": item.confidence,
                "bbox_xyxy": item.bbox,
                "class_id": item.class_id,
            }
            for item in detections
        ],
        "caption": caption or None,
        "caption_nlp": {
            "sentence_count": len(caption_nlp.sentences),
            "word_count": len(caption_nlp.tokens),
            "keywords": list(caption_nlp.keywords),
            "mentioned_detected_classes": list(caption_nlp.mentioned_detected_classes),
            "keywords_not_matching_detected_classes": list(
                caption_nlp.keywords_not_matching_detected_classes
            ),
            "noun_phrases": list(caption_nlp.noun_phrases),
            "named_entities": [list(entity) for entity in caption_nlp.named_entities],
            "noun_phrases_matching_detections": list(
                caption_nlp.noun_phrases_matching_detections
            ),
            "noun_phrases_without_detection_match": list(
                caption_nlp.noun_phrases_without_detection_match
            ),
            "nlp_backend": caption_nlp.nlp_backend,
        },
        "object_counts": result.inventory.counts,
        "inferred_category": result.inferred_category,
        "description": result.description,
    }


def main(argv: Sequence[str] | None = None) -> int:
    arguments = build_parser().parse_args(argv)
    try:
        result = run_analysis(arguments)
    except (OSError, ValueError, RuntimeError) as error:
        raise SystemExit(f"Analysis failed: {error}") from error
    print(json.dumps(result, indent=2))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
