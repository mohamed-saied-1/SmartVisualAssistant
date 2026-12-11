import type { LiveSettings } from "./types";

/** Fallbacks used until /api/config answers (the API is the source of truth). */
export const DEFAULT_LIVE_SETTINGS: LiveSettings = {
  intervalMs: 1200,
  confidence: 0.25,
  frameMaxWidth: 800,
  jpegQuality: 0.75,
  autoDescribe: false,
  autoDescribeIntervalMs: 10_000,
};

export const MIN_INTERVAL_MS = 500;
export const MAX_INTERVAL_MS = 5000;
export const REQUEST_TIMEOUT_MS = 20_000;
export const CAPTION_TIMEOUT_MS = 120_000;
export const MAX_UPLOAD_BYTES = 20 * 1024 * 1024;
export const ACCEPTED_IMAGE_TYPES = ["image/jpeg", "image/png", "image/webp"];
export const STATS_WINDOW = 20;
export const RETRY_BACKOFF_MS = [1500, 3000, 5000];
export const API_LABEL = "127.0.0.1:8000";
