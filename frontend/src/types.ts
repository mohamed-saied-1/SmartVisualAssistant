/** API contract (mirrors src/api/schemas.py). */
export interface Detection {
  label: string;
  confidence: number;
  class_id: number;
  /** [x1, y1, x2, y2] in pixels of the analysed image. */
  bbox: [number, number, number, number];
}

export interface CaptionNLP {
  sentence_count: number;
  word_count: number;
  keywords: string[];
  mentioned_detected_classes: string[];
  keywords_not_matching_detected_classes: string[];
  noun_phrases: string[];
  named_entities: string[][];
  noun_phrases_matching_detections: string[];
  noun_phrases_without_detection_match: string[];
  nlp_backend: string;
}

export type CaptionStatus = "not_requested" | "generated" | "unavailable";

export interface AnalysisResponse {
  success: boolean;
  detections: Detection[];
  object_counts: Record<string, number>;
  inferred_category: string | null;
  caption: string | null;
  caption_status: CaptionStatus;
  caption_error: string | null;
  caption_generated_at: string | null;
  description: string;
  description_source: "detection_only" | "detection_and_blip_caption";
  detection_summary: string;
  caption_mentions: string[];
  caption_does_not_mention: string[];
  caption_nlp: CaptionNLP | null;
  image_width: number;
  image_height: number;
  inference_ms: number;
  detector_ms: number;
  caption_ms: number | null;
  includes_model_load: boolean;
  confidence_threshold: number;
  device: string;
  warnings: string[];
}

export interface ComponentStatus {
  available: boolean;
  state: string;
  message: string;
  location: string | null;
}

export interface HealthResponse {
  status: "ok" | "degraded";
  version: string;
  config: { found: boolean; note: string | null };
  device: { requested: string; resolved: string | null; note: string | null };
  detector: ComponentStatus;
  captioner: ComponentStatus;
  nlp: ComponentStatus;
  samples_available: number;
  models_loaded: { detector: boolean; captioner: boolean };
}

export interface ConfigResponse {
  confidence_default: number;
  max_upload_bytes: number;
  allowed_image_types: string[];
  live: {
    interval_ms: number;
    min_interval_ms: number;
    max_interval_ms: number;
    frame_max_width: number;
    jpeg_quality: number;
    auto_describe_interval_ms: number;
    request_timeout_ms: number;
    caption_timeout_ms: number;
  };
  samples_available: number;
}

export interface SamplesResponse {
  available: boolean;
  samples: { id: number; name: string }[];
}

/** A user-presentable problem (camera, API or inference). */
export interface UiProblem {
  kind: string;
  title: string;
  message: string;
  hint?: string;
  /** Retrying automatically will not help; wait for the user to act. */
  fatal?: boolean;
}

export interface LiveSettings {
  intervalMs: number;
  confidence: number;
  frameMaxWidth: number;
  jpegQuality: number;
  autoDescribe: boolean;
  autoDescribeIntervalMs: number;
}
