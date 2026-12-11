"""FastAPI application for the Smart Visual Assistant (local use only).

Run from the project root:  python -m src.api   (binds to 127.0.0.1:8000)
"""

import logging
import mimetypes
import threading
import time
from typing import Annotated, Any, List, Optional, Sequence

from fastapi import FastAPI, File, Form, Request, UploadFile
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.middleware.trustedhost import TrustedHostMiddleware
from fastapi.responses import FileResponse, JSONResponse
from starlette.exceptions import HTTPException as StarletteHTTPException

from src.api.errors import ApiError
from src.api.images import MAX_FRAME_BYTES, MAX_UPLOAD_BYTES, decode_image
from src.api.inference_service import AnalysisOutcome, InferenceService
from src.api.schemas import (
    AnalysisResponse,
    CaptionNLPModel,
    ConfigResponse,
    DetectionModel,
    HealthResponse,
    LiveDefaults,
    SampleItem,
    SamplesResponse,
)
from src.api.settings import ApiSettings, load_api_settings

LOGGER = logging.getLogger("sva.api")
API_VERSION = "1.0.0"

ALLOWED_ORIGINS = [
    "http://127.0.0.1:5173",
    "http://localhost:5173",
    "http://127.0.0.1:4173",
    "http://localhost:4173",
]
ALLOWED_HOSTS = ["127.0.0.1", "localhost"]
_MULTIPART_OVERHEAD = 1024 * 1024

LIVE_DEFAULTS = LiveDefaults(
    interval_ms=1200,
    min_interval_ms=500,
    max_interval_ms=5000,
    frame_max_width=800,
    jpeg_quality=0.75,
    auto_describe_interval_ms=10000,
    request_timeout_ms=20000,
    caption_timeout_ms=120000,
)


def _error_response(status: int, code: str, message: str, hint: Optional[str] = None) -> JSONResponse:
    return JSONResponse(
        status_code=status,
        content={"success": False, "error": {"code": code, "message": message, "hint": hint}},
    )


def to_response(outcome: AnalysisOutcome) -> AnalysisResponse:
    nlp = outcome.caption_nlp
    return AnalysisResponse(
        detections=[
            DetectionModel(label=d.label, confidence=d.confidence, class_id=d.class_id, bbox=tuple(d.bbox))
            for d in outcome.detections
        ],
        object_counts=outcome.object_counts,
        inferred_category=outcome.inferred_category,
        caption=outcome.caption or None,
        caption_status=outcome.caption_status,
        caption_error=outcome.caption_error,
        caption_generated_at=outcome.caption_generated_at,
        description=outcome.description,
        description_source=outcome.description_source,
        detection_summary=outcome.detection_summary,
        caption_mentions=outcome.caption_mentions,
        caption_does_not_mention=outcome.caption_does_not_mention,
        caption_nlp=None
        if nlp is None
        else CaptionNLPModel(
            sentence_count=len(nlp.sentences),
            word_count=len(nlp.tokens),
            keywords=list(nlp.keywords),
            mentioned_detected_classes=list(nlp.mentioned_detected_classes),
            keywords_not_matching_detected_classes=list(nlp.keywords_not_matching_detected_classes),
            noun_phrases=list(nlp.noun_phrases),
            named_entities=[list(e) for e in nlp.named_entities],
            noun_phrases_matching_detections=list(nlp.noun_phrases_matching_detections),
            noun_phrases_without_detection_match=list(nlp.noun_phrases_without_detection_match),
            nlp_backend=nlp.nlp_backend,
        ),
        image_width=outcome.image_width,
        image_height=outcome.image_height,
        inference_ms=outcome.inference_ms,
        detector_ms=outcome.detector_ms,
        caption_ms=outcome.caption_ms,
        includes_model_load=outcome.includes_model_load,
        confidence_threshold=outcome.confidence_threshold,
        device=outcome.device,
        warnings=outcome.warnings,
    )


def _read_limited(upload: UploadFile, limit: int) -> bytes:
    data = upload.file.read(limit + 1)
    if len(data) > limit:
        raise ApiError(413, "image_too_large", f"Images must be {limit // (1024 * 1024)} MiB or smaller.")
    return data


class _SampleCatalog:
    """Index-based view of the local sample bank (never accepts a file path)."""

    def __init__(self, settings: ApiSettings) -> None:
        self._settings = settings
        self._lock = threading.Lock()
        self._cache: tuple[float, List[Any]] = (0.0, [])

    def items(self) -> List[Any]:
        with self._lock:
            now = time.monotonic()
            if now - self._cache[0] < 5.0 and self._cache[0] > 0:
                return self._cache[1]
            try:
                from src.utils.image_utils import list_local_images

                paths = list_local_images(self._settings.sample_dir, max_images=self._settings.max_samples)
            except (FileNotFoundError, ValueError, OSError):
                paths = []
            self._cache = (now, paths)
            return paths


def create_app(
    settings: Optional[ApiSettings] = None,
    service: Optional[InferenceService] = None,
    allowed_hosts: Sequence[str] = tuple(ALLOWED_HOSTS),
) -> FastAPI:
    settings = settings or (service.settings if service else load_api_settings())
    service = service or InferenceService(settings)
    catalog = _SampleCatalog(settings)

    app = FastAPI(
        title="Smart Visual Assistant API",
        version=API_VERSION,
        description="Local-only API reusing YOLO11n, BLIP, caption NLP and scene fusion.",
    )
    app.state.service = service
    app.add_middleware(TrustedHostMiddleware, allowed_hosts=list(allowed_hosts))
    app.add_middleware(
        CORSMiddleware,
        allow_origins=ALLOWED_ORIGINS,
        allow_methods=["GET", "POST"],
        allow_headers=["Content-Type"],
    )

    @app.middleware("http")
    async def limit_request_size(request: Request, call_next):  # type: ignore[no-untyped-def]
        if request.method == "POST":
            length = request.headers.get("content-length")
            if length and length.isdigit() and int(length) > MAX_UPLOAD_BYTES + _MULTIPART_OVERHEAD:
                return _error_response(413, "image_too_large", "The request is too large (20 MiB maximum).")
        return await call_next(request)

    @app.exception_handler(ApiError)
    async def handle_api_error(_: Request, error: ApiError) -> JSONResponse:
        return _error_response(error.status_code, error.code, error.message, error.hint)

    @app.exception_handler(RequestValidationError)
    async def handle_validation_error(_: Request, error: RequestValidationError) -> JSONResponse:
        first = error.errors()[0] if error.errors() else {}
        where = ".".join(str(p) for p in first.get("loc", ()) if p != "body")
        return _error_response(
            422, "invalid_request", "The request is missing or has an invalid value.", f"{where}: {first.get('msg', '')}".strip(": ")
        )

    @app.exception_handler(StarletteHTTPException)
    async def handle_http_error(_: Request, error: StarletteHTTPException) -> JSONResponse:
        return _error_response(error.status_code, "http_error", str(error.detail))

    @app.exception_handler(Exception)
    async def handle_unexpected(_: Request, error: Exception) -> JSONResponse:
        LOGGER.error("Unhandled API error", exc_info=error)
        return _error_response(500, "internal_error", "Something went wrong on the server.", "See the API console for details.")

    @app.get("/api/health", response_model=HealthResponse)
    def health() -> HealthResponse:
        info = service.health(samples_available=len(catalog.items()))
        return HealthResponse(
            status=info["status"],
            version=API_VERSION,
            config={"found": settings.config_found, "note": settings.config_note},
            device=info["device"],
            detector=info["detector"],
            captioner=info["captioner"],
            nlp=info["nlp"],
            samples_available=info["samples_available"],
            models_loaded=info["models_loaded"],
        )

    @app.get("/api/config", response_model=ConfigResponse)
    def config() -> ConfigResponse:
        return ConfigResponse(
            confidence_default=settings.confidence_default,
            max_upload_bytes=MAX_UPLOAD_BYTES,
            allowed_image_types=["image/jpeg", "image/png", "image/webp"],
            live=LIVE_DEFAULTS,
            samples_available=len(catalog.items()),
        )

    @app.get("/api/samples", response_model=SamplesResponse)
    def samples() -> SamplesResponse:
        items = [SampleItem(id=i, name=p.name) for i, p in enumerate(catalog.items())]
        return SamplesResponse(available=bool(items), samples=items)

    @app.get("/api/samples/{index}/image")
    def sample_image(index: int) -> FileResponse:
        items = catalog.items()
        if index < 0 or index >= len(items):
            raise ApiError(404, "sample_not_found", "That sample does not exist.")
        path = items[index]
        return FileResponse(path, media_type=mimetypes.guess_type(path.name)[0] or "application/octet-stream")

    @app.post("/api/analyze", response_model=AnalysisResponse)
    def analyze(
        image: Annotated[UploadFile, File(description="JPEG, PNG or WebP, up to 20 MiB")],
        confidence: Annotated[Optional[float], Form(ge=0, le=1)] = None,
        caption: Annotated[bool, Form()] = True,
    ) -> AnalysisResponse:
        decoded = decode_image(_read_limited(image, MAX_UPLOAD_BYTES), max_bytes=MAX_UPLOAD_BYTES)
        outcome = service.analyze(decoded, confidence=confidence, include_caption=caption, wait_seconds=60.0)
        return to_response(outcome)

    @app.post("/api/live/analyze", response_model=AnalysisResponse)
    def live_analyze(
        frame: Annotated[UploadFile, File(description="One JPEG frame from the browser camera")],
        confidence: Annotated[Optional[float], Form(ge=0, le=1)] = None,
        caption: Annotated[bool, Form()] = False,
    ) -> AnalysisResponse:
        decoded = decode_image(_read_limited(frame, MAX_FRAME_BYTES), max_bytes=MAX_FRAME_BYTES)
        # Live frames never queue: a busy detector answers 429 immediately.
        outcome = service.analyze(
            decoded,
            confidence=confidence,
            include_caption=caption,
            wait_seconds=60.0 if caption else 0.0,
        )
        return to_response(outcome)

    return app


app = create_app()
