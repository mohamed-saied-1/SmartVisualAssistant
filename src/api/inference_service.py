"""One shared, lazily initialised inference service for every API endpoint.

Still-image and live-frame requests both go through ``InferenceService.analyze``
so they cannot drift apart. It reuses the existing project modules
(``YOLODetector``, ``BLIPCaptioner``, ``analyze_caption_nlp``, ``fuse_scene``);
it never downloads weights and never loads a model before it is needed.
"""

from __future__ import annotations

import importlib.util
import logging
import sys
import threading
import time
from dataclasses import dataclass, field
from datetime import datetime, timezone
from typing import Any, Callable, Dict, List, Optional, Protocol

from src.analysis.caption_nlp import CaptionNLP, analyze_caption_nlp
from src.analysis.scene_fusion import fuse_scene
from src.api.errors import ApiError
from src.api.settings import ApiSettings
from src.detection.detector import Detection, validate_confidence_threshold

LOGGER = logging.getLogger("sva.inference")

CAPTION_RETRY_SECONDS = 60.0  # do not re-attempt a failed BLIP load on every request
_HEALTH_CACHE_SECONDS = 5.0


class DetectorLike(Protocol):
    def predict(self, image: Any, confidence_threshold: Optional[float] = None) -> List[Detection]: ...


class CaptionerLike(Protocol):
    def generate_caption(self, image: Any) -> str: ...


@dataclass
class AnalysisOutcome:
    detections: List[Detection]
    object_counts: Dict[str, int]
    inferred_category: Optional[str]
    caption: str
    caption_status: str
    caption_error: Optional[str]
    caption_generated_at: Optional[str]
    description: str
    description_source: str
    detection_summary: str
    caption_mentions: List[str]
    caption_does_not_mention: List[str]
    caption_nlp: Optional[CaptionNLP]
    image_width: int
    image_height: int
    inference_ms: float
    detector_ms: float
    caption_ms: Optional[float]
    includes_model_load: bool
    confidence_threshold: float
    device: str
    warnings: List[str] = field(default_factory=list)


def summarize_counts(counts: Dict[str, int]) -> str:
    """Detection-only sentence (same pluralisation rule as ``fuse_scene``)."""
    if not counts:
        return "No objects detected at the current confidence threshold."
    parts = ", ".join(
        f"{count} {label}{'' if count == 1 or label.endswith('s') else 's'}"
        for label, count in counts.items()
    )
    return f"Detected objects: {parts}."


def _has_module(name: str) -> bool:
    try:
        return importlib.util.find_spec(name) is not None
    except (ImportError, ValueError):
        return False


def _short(error: BaseException, limit: int = 280) -> str:
    text = " ".join(str(error).split())
    return text if len(text) <= limit else text[: limit - 1] + "…"


class InferenceService:
    def __init__(
        self,
        settings: ApiSettings,
        *,
        detector_factory: Optional[Callable[[], DetectorLike]] = None,
        captioner_factory: Optional[Callable[[], CaptionerLike]] = None,
    ) -> None:
        self.settings = settings
        # Dependency/file probes in health() only apply to the built-in factories.
        self._custom_detector = detector_factory is not None
        self._custom_captioner = captioner_factory is not None
        self._detector_factory = detector_factory or self._default_detector_factory
        self._captioner_factory = captioner_factory or self._default_captioner_factory
        self._detector: Optional[DetectorLike] = None
        self._captioner: Optional[CaptionerLike] = None
        self._detector_lock = threading.Lock()  # serialises YOLO (shared model)
        self._caption_lock = threading.Lock()  # serialises BLIP (shared model)
        self._detector_ready = False
        self._caption_ready = False
        self._caption_failure: Optional[tuple[str, float]] = None
        self._device: Optional[str] = None
        self._device_note: Optional[str] = None
        self._health_cache: Optional[tuple[float, Dict[str, Any]]] = None

    # ------------------------------------------------------------------ device
    def _resolve_device(self) -> str:
        if self._device is not None:
            return self._device
        if not _has_module("torch"):
            raise ApiError(
                503,
                "dependency_missing",
                "PyTorch is not installed in this Python environment.",
                "Activate the project's virtual environment (the one used for main.py) and start the API again.",
            )
        from src.utils.device_utils import resolve_torch_device

        requested = self.settings.device
        try:
            self._device = resolve_torch_device(requested)
            if requested == "auto" and self._device == "cpu":
                self._device_note = "No CUDA device found; running on CPU."
        except (RuntimeError, ValueError) as error:
            self._device = "cpu"
            self._device_note = f"Requested device '{requested}' is unavailable ({_short(error, 120)}); using CPU."
            LOGGER.warning(self._device_note)
        return self._device

    # --------------------------------------------------------- default factories
    def _default_detector_factory(self) -> DetectorLike:
        path = self.settings.detector_path
        if not path.is_file():
            raise ApiError(
                503,
                "detector_missing",
                f"YOLO checkpoint not found at {path}.",
                "Place yolo11n.pt at that path (or change models.detector in config.yaml). "
                "Automatic downloads are disabled.",
            )
        for module in ("torch", "ultralytics"):
            if not _has_module(module):
                raise ApiError(
                    503,
                    "dependency_missing",
                    f"The '{module}' package is not installed in this Python environment.",
                    "Activate the project's virtual environment and start the API again.",
                )
        from src.detection.detector import YOLODetector

        return YOLODetector(
            path,
            confidence_threshold=self.settings.confidence_default,
            device=self._resolve_device(),
        )

    def _default_captioner_factory(self) -> CaptionerLike:
        for module in ("torch", "transformers"):
            if not _has_module(module):
                raise RuntimeError(f"The '{module}' package is not installed.")
        from src.captioning.captioner import BLIPCaptioner

        return BLIPCaptioner(self.settings.caption_model, device=self._resolve_device())

    # ------------------------------------------------------------------- health
    def _captioner_status(self) -> Dict[str, Any]:
        model = self.settings.caption_model
        if self._caption_ready:
            return {"available": True, "state": "ready", "message": "BLIP is loaded.", "location": model}
        if self._caption_failure and time.monotonic() - self._caption_failure[1] < CAPTION_RETRY_SECONDS:
            return {
                "available": False,
                "state": "unavailable",
                "message": f"The last BLIP load failed: {self._caption_failure[0]}",
                "location": model,
            }
        if self._custom_captioner:
            return {"available": True, "state": "available", "message": "Custom captioner configured.", "location": model}
        for module in ("torch", "transformers"):
            if not _has_module(module):
                return {
                    "available": False,
                    "state": "dependency_missing",
                    "message": f"The '{module}' package is not installed; captions are disabled.",
                    "location": model,
                }
        from pathlib import Path

        local = Path(model)
        if local.is_dir():
            has_config = (local / "config.json").is_file()
            has_weights = any((local / n).is_file() for n in ("model.safetensors", "pytorch_model.bin"))
            if has_config and has_weights:
                return {"available": True, "state": "available", "message": "Local BLIP files found; loaded on first caption.", "location": model}
            return {"available": False, "state": "missing", "message": "The local BLIP folder is incomplete (config or weights missing).", "location": model}
        try:
            from huggingface_hub import try_to_load_from_cache

            cached = try_to_load_from_cache(model, "config.json")
            weights = any(
                isinstance(try_to_load_from_cache(model, name), str)
                for name in ("model.safetensors", "pytorch_model.bin")
            )
            if isinstance(cached, str) and weights:
                return {"available": True, "state": "available", "message": "BLIP found in the local Hugging Face cache; loaded on first caption.", "location": model}
        except Exception:  # noqa: BLE001 - invalid repo id, missing hub package, etc.
            pass
        return {
            "available": False,
            "state": "missing",
            "message": "BLIP model files were not found locally. Captions are disabled; detection still works. Downloads are disabled.",
            "location": model,
        }

    def health(self, samples_available: int = 0) -> Dict[str, Any]:
        """Cheap status; never loads a model (results cached for a few seconds)."""
        now = time.monotonic()
        if self._health_cache and now - self._health_cache[0] < _HEALTH_CACHE_SECONDS:
            return {**self._health_cache[1], "samples_available": samples_available}

        path = self.settings.detector_path
        if self._detector_ready:
            detector = {"available": True, "state": "ready", "message": "YOLO is loaded.", "location": str(path)}
        elif self._custom_detector:
            detector = {"available": True, "state": "available", "message": "Custom detector configured.", "location": str(path)}
        elif not path.is_file():
            detector = {
                "available": False,
                "state": "missing",
                "message": f"YOLO checkpoint not found. Expected file: {path}",
                "location": str(path),
            }
        elif not (_has_module("torch") and _has_module("ultralytics")):
            detector = {
                "available": False,
                "state": "dependency_missing",
                "message": "PyTorch/Ultralytics are not installed in this Python environment.",
                "location": str(path),
            }
        else:
            detector = {"available": True, "state": "available", "message": "Checkpoint found; loaded on first frame.", "location": str(path)}

        if self._device is None and "torch" in sys.modules:
            try:
                self._resolve_device()
            except ApiError:
                pass
        spacy_ok = _has_module("spacy") and _has_module(self.settings.spacy_model)
        nlp = {
            "available": True,
            "state": "spacy" if spacy_ok else "heuristic",
            "message": (
                f"spaCy ({self.settings.spacy_model})"
                if spacy_ok
                else "Local heuristic (spaCy model not installed)."
            ),
            "location": None,
        }
        payload = {
            "status": "ok" if detector["available"] else "degraded",
            "device": {
                "requested": self.settings.device,
                "resolved": self._device,
                "note": self._device_note,
            },
            "detector": detector,
            "captioner": self._captioner_status(),
            "nlp": nlp,
            "models_loaded": {"detector": self._detector_ready, "captioner": self._caption_ready},
        }
        self._health_cache = (now, payload)
        return {**payload, "samples_available": samples_available}

    # ------------------------------------------------------------------ analysis
    def analyze(
        self,
        image: Any,
        *,
        confidence: Optional[float] = None,
        include_caption: bool = False,
        wait_seconds: float = 30.0,
    ) -> AnalysisOutcome:
        """Detect (always) and caption (only when asked) one RGB PIL image."""
        try:
            threshold = (
                self.settings.confidence_default
                if confidence is None
                else validate_confidence_threshold(confidence)
            )
        except ValueError as error:
            raise ApiError(422, "invalid_parameter", str(error)) from error

        width, height = image.size
        warnings: List[str] = []

        if not self._detector_lock.acquire(timeout=wait_seconds):
            raise ApiError(429, "busy", "The detector is busy with another request.", "Try again in a moment.")
        try:
            first_load = not self._detector_ready
            started = time.perf_counter()
            if self._detector is None:
                self._detector = self._detector_factory()
            detections = self._predict(self._detector, image, threshold)
            self._detector_ready = True
            self._health_cache = None
            detector_ms = (time.perf_counter() - started) * 1000.0
        finally:
            self._detector_lock.release()

        caption = ""
        caption_ms: Optional[float] = None
        caption_error: Optional[str] = None
        generated_at: Optional[str] = None
        status = "not_requested"
        if include_caption:
            caption, caption_ms, caption_error = self._caption(image, wait_seconds)
            if caption:
                status = "generated"
                generated_at = datetime.now(timezone.utc).isoformat(timespec="seconds")
            else:
                status = "unavailable"
                warnings.append(caption_error or "BLIP captioning is unavailable.")

        post_started = time.perf_counter()
        scene = fuse_scene(detections, caption)
        nlp: Optional[CaptionNLP] = None
        if caption:
            try:
                nlp = analyze_caption_nlp(caption, detections, spacy_model=self.settings.spacy_model)
            except ValueError as error:  # NLP is optional; never fail the request for it
                LOGGER.warning("Caption NLP skipped: %s", error)
                warnings.append("Caption NLP could not be computed.")
        post_ms = (time.perf_counter() - post_started) * 1000.0

        device = self._device or self.settings.device
        if self._device_note and self._device_note not in warnings and "unavailable" in self._device_note:
            warnings.append(self._device_note)

        return AnalysisOutcome(
            detections=detections,
            object_counts=dict(scene.inventory.counts),
            inferred_category=scene.inferred_category,
            caption=caption,
            caption_status=status,
            caption_error=caption_error if status == "unavailable" else None,
            caption_generated_at=generated_at,
            description=scene.description,
            description_source="detection_and_blip_caption" if caption else "detection_only",
            detection_summary=summarize_counts(scene.inventory.counts),
            caption_mentions=list(scene.caption_mentions),
            caption_does_not_mention=list(scene.caption_does_not_mention),
            caption_nlp=nlp,
            image_width=width,
            image_height=height,
            inference_ms=round(detector_ms + (caption_ms or 0.0) + post_ms, 1),
            detector_ms=round(detector_ms, 1),
            caption_ms=None if caption_ms is None else round(caption_ms, 1),
            includes_model_load=first_load,
            confidence_threshold=threshold,
            device=device,
            warnings=warnings,
        )

    def _predict(self, detector: DetectorLike, image: Any, threshold: float) -> List[Detection]:
        try:
            return list(detector.predict(image, confidence_threshold=threshold))
        except ApiError:
            raise
        except FileNotFoundError as error:
            raise ApiError(
                503,
                "detector_missing",
                f"YOLO checkpoint not found at {self.settings.detector_path}.",
                "Place yolo11n.pt at that path. Automatic downloads are disabled.",
            ) from error
        except Exception as error:  # noqa: BLE001 - technical detail stays in the local log
            LOGGER.exception("Object detection failed")
            raise ApiError(
                500,
                "inference_failed",
                "Object detection failed.",
                f"See the API console for details ({type(error).__name__}).",
            ) from error

    def _caption(self, image: Any, wait_seconds: float) -> tuple[str, Optional[float], Optional[str]]:
        """Return (caption, ms, error). Never raises: BLIP is optional."""
        failure = self._caption_failure
        if failure and not self._caption_ready and time.monotonic() - failure[1] < CAPTION_RETRY_SECONDS:
            return "", None, failure[0]
        if not self._caption_lock.acquire(timeout=wait_seconds):
            return "", None, "The captioner is busy with another request."
        try:
            started = time.perf_counter()
            try:
                if self._captioner is None:
                    self._captioner = self._captioner_factory()
                text = self._captioner.generate_caption(image)
            except ApiError as error:
                return self._caption_failed(error.message)
            except (RuntimeError, FileNotFoundError, OSError, ValueError, ImportError) as error:
                LOGGER.warning("BLIP captioning unavailable: %s", error)
                self._captioner = None
                return self._caption_failed(f"BLIP captioning is unavailable: {_short(error)}")
            except Exception as error:  # noqa: BLE001
                LOGGER.exception("BLIP captioning failed")
                return self._caption_failed(f"BLIP captioning failed ({type(error).__name__}).")
            self._caption_ready = True
            self._caption_failure = None
            self._health_cache = None
            return text, (time.perf_counter() - started) * 1000.0, None
        finally:
            self._caption_lock.release()

    def _caption_failed(self, message: str) -> tuple[str, Optional[float], Optional[str]]:
        if not self._caption_ready:  # only remember load failures, not one-off generation errors
            self._caption_failure = (message, time.monotonic())
            self._health_cache = None
        return "", None, message
