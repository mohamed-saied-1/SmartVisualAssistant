import { useCallback, useEffect, useRef, useState } from "react";
import { ACCEPTED_IMAGE_TYPES, MAX_UPLOAD_BYTES } from "../constants";
import { makeFrameVisuals } from "../lib/crops";
import type { FrameVisuals } from "../lib/crops";
import { toCaption, toScene } from "../lib/scene";
import type { CaptionInfo, Scene } from "../lib/scene";
import { analyzeImage, ApiRequestError } from "../services/api";
import type { UiProblem } from "../types";

export type ImageStatus = "idle" | "ready" | "analyzing" | "done" | "error";

/** Still-image mode: same API service and same result shapes as the live camera. */
export function useImageAnalysis() {
  const [source, setSource] = useState<{ blob: Blob; name: string } | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [status, setStatus] = useState<ImageStatus>("idle");
  const [scene, setScene] = useState<Scene | null>(null);
  const [caption, setCaption] = useState<CaptionInfo | null>(null);
  const [problem, setProblem] = useState<UiProblem | null>(null);
  const [visuals, setVisuals] = useState<FrameVisuals | null>(null);
  const [durationMs, setDurationMs] = useState<number | null>(null);
  const [warnings, setWarnings] = useState<string[]>([]);
  const controller = useRef<AbortController | null>(null);

  const reset = useCallback(() => {
    controller.current?.abort();
    setScene(null);
    setVisuals(null);
    setCaption(null);
    setProblem(null);
    setDurationMs(null);
    setWarnings([]);
  }, []);

  const select = useCallback(
    (blob: Blob, name: string): boolean => {
      reset();
      if (!ACCEPTED_IMAGE_TYPES.includes(blob.type)) {
        setProblem({ kind: "bad_type", title: "Unsupported file", message: "Please choose a JPG, PNG or WebP image." });
        setStatus("error");
        return false;
      }
      if (blob.size > MAX_UPLOAD_BYTES) {
        setProblem({ kind: "too_large", title: "Image is too large", message: "Images must be 20 MiB or smaller." });
        setStatus("error");
        return false;
      }
      setSource({ blob, name });
      setStatus("ready");
      return true;
    },
    [reset],
  );

  const analyze = useCallback(
    async (opts: { confidence: number; caption: boolean }, override?: { blob: Blob; name: string }) => {
      const target = override ?? source;
      if (!target) return;
      controller.current?.abort();
      const current = new AbortController();
      controller.current = current;
      setStatus("analyzing");
      setProblem(null);
      try {
        const result = await analyzeImage(target.blob, { ...opts, filename: target.name, signal: current.signal });
        if (current.signal.aborted) return;
        const scene = toScene(result);
        setScene(scene);
        void makeFrameVisuals(target.blob, result.image_width, result.image_height, result.detections.map((d) => d.bbox), scene.receivedAt).then(
          (v) => !current.signal.aborted && setVisuals(v),
        );
        setCaption(toCaption(result, "upload"));
        setDurationMs(result.inference_ms);
        setWarnings(result.warnings);
        setStatus("done");
      } catch (error) {
        if (current.signal.aborted || (error instanceof ApiRequestError && error.isAborted)) return;
        setProblem(error instanceof ApiRequestError ? error.problem : { kind: "unknown", title: "Unexpected error", message: "Analysis failed." });
        setStatus("error");
      }
    },
    [source],
  );

  // Object URL lifetime is tied to the blob: created and revoked as a pair, so it is
  // also correct under React StrictMode's simulated unmount/remount in development.
  const blob = source?.blob ?? null;
  useEffect(() => {
    if (!blob) {
      setPreviewUrl(null);
      return;
    }
    const url = URL.createObjectURL(blob);
    setPreviewUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [blob]);

  useEffect(() => () => controller.current?.abort(), []);

  return { source, previewUrl, status, scene, visuals, caption, problem, durationMs, warnings, select, analyze };
}
