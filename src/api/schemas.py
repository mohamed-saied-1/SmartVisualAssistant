"""Typed request/response contract of the Smart Visual Assistant API (v1)."""

from typing import Dict, List, Literal, Optional, Tuple

from pydantic import BaseModel, Field


class DetectionModel(BaseModel):
    label: str
    confidence: float
    class_id: int
    # (x1, y1, x2, y2) in pixels of the analysed image (image_width x image_height).
    bbox: Tuple[float, float, float, float]


class CaptionNLPModel(BaseModel):
    sentence_count: int
    word_count: int
    keywords: List[str]
    mentioned_detected_classes: List[str]
    keywords_not_matching_detected_classes: List[str]
    noun_phrases: List[str]
    named_entities: List[List[str]]
    noun_phrases_matching_detections: List[str]
    noun_phrases_without_detection_match: List[str]
    nlp_backend: str


class AnalysisResponse(BaseModel):
    success: bool = True
    detections: List[DetectionModel]
    object_counts: Dict[str, int]
    inferred_category: Optional[str] = None
    caption: Optional[str] = None
    caption_status: Literal["not_requested", "generated", "unavailable"]
    caption_error: Optional[str] = None
    caption_generated_at: Optional[str] = Field(
        default=None, description="UTC ISO-8601 time the caption was generated."
    )
    description: str = Field(description="Evidence-aware text from fuse_scene().")
    description_source: Literal["detection_only", "detection_and_blip_caption"]
    detection_summary: str
    caption_mentions: List[str] = []
    caption_does_not_mention: List[str] = []
    caption_nlp: Optional[CaptionNLPModel] = None
    image_width: int
    image_height: int
    inference_ms: float
    detector_ms: float
    caption_ms: Optional[float] = None
    includes_model_load: bool = Field(
        description="True when this call also loaded model weights (timing is not steady-state)."
    )
    confidence_threshold: float
    device: str
    warnings: List[str] = []


class ComponentStatus(BaseModel):
    available: bool
    state: str
    message: str
    location: Optional[str] = None


class DeviceStatus(BaseModel):
    requested: str
    resolved: Optional[str] = None
    note: Optional[str] = None


class ConfigStatus(BaseModel):
    found: bool
    note: Optional[str] = None


class HealthResponse(BaseModel):
    status: Literal["ok", "degraded"]
    service: str = "smart-visual-assistant"
    version: str
    config: ConfigStatus
    device: DeviceStatus
    detector: ComponentStatus
    captioner: ComponentStatus
    nlp: ComponentStatus
    samples_available: int
    models_loaded: Dict[str, bool]


class LiveDefaults(BaseModel):
    interval_ms: int
    min_interval_ms: int
    max_interval_ms: int
    frame_max_width: int
    jpeg_quality: float
    auto_describe_interval_ms: int
    request_timeout_ms: int
    caption_timeout_ms: int


class ConfigResponse(BaseModel):
    confidence_default: float
    max_upload_bytes: int
    allowed_image_types: List[str]
    live: LiveDefaults
    samples_available: int


class SampleItem(BaseModel):
    id: int
    name: str


class SamplesResponse(BaseModel):
    available: bool
    samples: List[SampleItem]
