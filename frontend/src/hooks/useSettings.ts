import { useCallback, useEffect, useState } from "react";
import { DEFAULT_LIVE_SETTINGS, MAX_INTERVAL_MS, MIN_INTERVAL_MS } from "../constants";
import type { ConfigResponse, LiveSettings } from "../types";

const KEY = "sva.settings.v1";
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

function sanitize(raw: Partial<LiveSettings>, base: LiveSettings): LiveSettings {
  const num = (v: unknown, fallback: number) => (typeof v === "number" && Number.isFinite(v) ? v : fallback);
  return {
    intervalMs: clamp(num(raw.intervalMs, base.intervalMs), MIN_INTERVAL_MS, MAX_INTERVAL_MS),
    confidence: clamp(num(raw.confidence, base.confidence), 0.05, 0.95),
    frameMaxWidth: clamp(num(raw.frameMaxWidth, base.frameMaxWidth), 320, 1280),
    jpegQuality: clamp(num(raw.jpegQuality, base.jpegQuality), 0.4, 0.95),
    autoDescribe: typeof raw.autoDescribe === "boolean" ? raw.autoDescribe : base.autoDescribe,
    autoDescribeIntervalMs: clamp(num(raw.autoDescribeIntervalMs, base.autoDescribeIntervalMs), 8000, 60_000),
  };
}

/** Live settings, remembered per browser in localStorage (a convenience only; always optional). */
export function useSettings(config: ConfigResponse | null) {
  const [settings, setSettings] = useState<LiveSettings>(() => {
    try {
      const stored = window.localStorage.getItem(KEY);
      return sanitize(stored ? JSON.parse(stored) : {}, DEFAULT_LIVE_SETTINGS);
    } catch {
      return DEFAULT_LIVE_SETTINGS;
    }
  });
  const [hasStored, setHasStored] = useState(() => {
    try {
      return window.localStorage.getItem(KEY) !== null;
    } catch {
      return false;
    }
  });

  // First run: adopt the API's defaults (never override something the user chose).
  useEffect(() => {
    if (!config || hasStored) return;
    setSettings((s) =>
      sanitize(
        {
          ...s,
          confidence: config.confidence_default,
          intervalMs: config.live.interval_ms,
          frameMaxWidth: config.live.frame_max_width,
          jpegQuality: config.live.jpeg_quality,
          autoDescribeIntervalMs: config.live.auto_describe_interval_ms,
        },
        s,
      ),
    );
  }, [config, hasStored]);

  const update = useCallback((patch: Partial<LiveSettings>) => {
    setSettings((current) => {
      const next = sanitize({ ...current, ...patch }, current);
      try {
        window.localStorage.setItem(KEY, JSON.stringify(next));
      } catch {
        /* storage may be unavailable; settings then last for this session only */
      }
      return next;
    });
    setHasStored(true);
  }, []);

  const reset = useCallback(() => {
    try {
      window.localStorage.removeItem(KEY);
    } catch {
      /* ignore */
    }
    setHasStored(false);
    setSettings(
      sanitize(
        config
          ? { confidence: config.confidence_default, intervalMs: config.live.interval_ms, frameMaxWidth: config.live.frame_max_width, jpegQuality: config.live.jpeg_quality, autoDescribe: false, autoDescribeIntervalMs: config.live.auto_describe_interval_ms }
          : DEFAULT_LIVE_SETTINGS,
        DEFAULT_LIVE_SETTINGS,
      ),
    );
  }, [config]);

  return { settings, update, reset };
}
