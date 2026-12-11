"""Non-destructive configuration discovery for the Smart Visual Assistant API.

The real ``config.yaml`` lives in the full project folder. It is only *read*
here. When it is absent or invalid, documented defaults are used and the
reason is reported through ``/api/health`` -- the file is never created or
overwritten, and nothing is downloaded.
"""

from __future__ import annotations

import os
from dataclasses import dataclass
from pathlib import Path
from typing import Any, Optional

DEFAULT_DETECTOR = "models/yolo11n.pt"
DEFAULT_CAPTIONER = "Salesforce/blip-image-captioning-base"
DEFAULT_SPACY_MODEL = "en_core_web_sm"
DEFAULT_SAMPLE_DIR = "data/sample_images"
DEFAULT_CONFIDENCE = 0.25
DEFAULT_DEVICE = "auto"
DEFAULT_MAX_SAMPLES = 30


def default_project_root() -> Path:
    """Project root = the folder that contains ``src/`` (override: SVA_PROJECT_ROOT)."""
    override = os.environ.get("SVA_PROJECT_ROOT")
    if override:
        return Path(override).expanduser().resolve()
    return Path(__file__).resolve().parents[2]


@dataclass(frozen=True)
class ApiSettings:
    project_root: Path
    config_path: Path
    config_found: bool
    config_note: Optional[str]
    detector_path: Path
    caption_model: str
    confidence_default: float
    device: str
    spacy_model: str
    sample_dir: Path
    max_samples: int


def _section(config: dict[str, Any], name: str) -> dict[str, Any]:
    value = config.get(name, {})
    return value if isinstance(value, dict) else {}


def _resolve_under_root(root: Path, value: str) -> Path:
    path = Path(value).expanduser()
    return path if path.is_absolute() else (root / path).resolve()


def _resolve_caption_model(root: Path, value: str) -> str:
    """Use a local directory when one exists; otherwise keep the HF id as written."""
    candidate = _resolve_under_root(root, value)
    return str(candidate) if candidate.is_dir() else value


def load_api_settings(
    project_root: Optional[Path] = None,
    config_path: Optional[Path] = None,
) -> ApiSettings:
    root = (project_root or default_project_root()).resolve()
    path = config_path or (root / "config.yaml")
    config: dict[str, Any] = {}
    found = path.is_file()
    note: Optional[str] = None

    if not found:
        note = (
            f"config.yaml was not found at {path}. Built-in defaults are in use "
            "(the file is never created or overwritten by the UI)."
        )
    else:
        try:
            import yaml  # PyYAML is part of the main project requirements.

            loaded = yaml.safe_load(path.read_text(encoding="utf-8"))
            if isinstance(loaded, dict):
                config = loaded
            else:
                note = f"{path.name} must contain a YAML mapping; built-in defaults are in use."
        except ImportError:
            note = "PyYAML is not installed, so config.yaml was not read; built-in defaults are in use."
        except OSError as error:
            note = f"{path.name} could not be read ({type(error).__name__}); built-in defaults are in use."
        except Exception as error:  # noqa: BLE001 - yaml.YAMLError is not a ValueError
            note = f"{path.name} is not valid YAML ({type(error).__name__}); built-in defaults are in use."

    models = _section(config, "models")
    inference = _section(config, "inference")
    paths = _section(config, "paths")
    nlp = _section(config, "nlp")

    try:
        confidence = float(inference.get("confidence_threshold", DEFAULT_CONFIDENCE))
        if not 0.0 <= confidence <= 1.0:
            raise ValueError
    except (TypeError, ValueError):
        confidence = DEFAULT_CONFIDENCE
    try:
        max_samples = int(inference.get("max_test_images", DEFAULT_MAX_SAMPLES))
        if max_samples < 1:
            raise ValueError
    except (TypeError, ValueError):
        max_samples = DEFAULT_MAX_SAMPLES

    device = inference.get("device", DEFAULT_DEVICE)
    if not isinstance(device, str) or not device.strip():
        device = DEFAULT_DEVICE
    detector = models.get("detector", DEFAULT_DETECTOR)
    captioner = models.get("captioner", DEFAULT_CAPTIONER)
    sample_dir = paths.get("sample_images", DEFAULT_SAMPLE_DIR)
    spacy_model = nlp.get("spacy_model", DEFAULT_SPACY_MODEL)

    return ApiSettings(
        project_root=root,
        config_path=path,
        config_found=found and note is None,
        config_note=note,
        detector_path=_resolve_under_root(root, str(detector)),
        caption_model=_resolve_caption_model(root, str(captioner)),
        confidence_default=confidence,
        device=device,
        spacy_model=str(spacy_model),
        sample_dir=_resolve_under_root(root, str(sample_dir)),
        max_samples=max_samples,
    )
