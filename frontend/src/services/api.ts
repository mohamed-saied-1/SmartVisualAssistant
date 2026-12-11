import { CAPTION_TIMEOUT_MS, REQUEST_TIMEOUT_MS } from "../constants";
import type {
  AnalysisResponse,
  ConfigResponse,
  HealthResponse,
  SamplesResponse,
  UiProblem,
} from "../types";

const BASE = (import.meta.env.VITE_API_BASE_URL as string | undefined) ?? "";

export class ApiRequestError extends Error {
  constructor(
    public readonly problem: UiProblem,
    public readonly status: number | null,
  ) {
    super(problem.message);
  }
  get isBusy() {
    return this.status === 429;
  }
  get isAborted() {
    return this.problem.kind === "aborted";
  }
}

function problemFromCode(code: string, message: string, hint?: string | null): UiProblem {
  const fatal = ["detector_missing", "dependency_missing", "internal_error"].includes(code);
  const titles: Record<string, string> = {
    detector_missing: "YOLO checkpoint not found",
    dependency_missing: "A Python dependency is missing",
    busy: "Detector busy",
    inference_failed: "Inference failed",
  };
  return { kind: code, title: titles[code] ?? "Request failed", message, hint: hint ?? undefined, fatal };
}

function unreachableProblem(): UiProblem {
  return {
    kind: "api_unreachable",
    title: "Local API not reachable",
    message: "The Smart Visual Assistant API is not answering on 127.0.0.1:8000.",
    hint: "Start it with scripts\\start_smart_visual_assistant.ps1 (or: python -m src.api) and wait a moment.",
  };
}

/** fetch() with a timeout, caller cancellation and normalised errors. */
async function request<T>(
  path: string,
  init: RequestInit = {},
  opts: { timeoutMs?: number; signal?: AbortSignal } = {},
): Promise<T> {
  const controller = new AbortController();
  let timedOut = false;
  const timer = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, opts.timeoutMs ?? REQUEST_TIMEOUT_MS);
  const onAbort = () => controller.abort();
  opts.signal?.addEventListener("abort", onAbort);
  try {
    const response = await fetch(`${BASE}${path}`, { ...init, signal: controller.signal });
    if (!response.ok) {
      let body: { error?: { code?: string; message?: string; hint?: string | null } } = {};
      try {
        body = await response.json();
      } catch {
        /* non-JSON error body */
      }
      const e = body.error;
      if (!e?.code) {
        // Every error from our API carries a JSON envelope. Anything else (for example the dev
        // proxy answering 500/502 while nothing listens on :8000) means the API is not there.
        throw new ApiRequestError(unreachableProblem(), response.status);
      }
      throw new ApiRequestError(problemFromCode(e.code, e.message ?? `The API answered with HTTP ${response.status}.`, e.hint), response.status);
    }
    return (await response.json()) as T;
  } catch (error) {
    if (error instanceof ApiRequestError) throw error;
    if (timedOut) {
      throw new ApiRequestError(
        { kind: "timeout", title: "Inference timed out", message: "The local API did not answer in time.", hint: "The first request can be slow while models load." },
        null,
      );
    }
    if (error instanceof DOMException && error.name === "AbortError") {
      throw new ApiRequestError({ kind: "aborted", title: "Cancelled", message: "Request cancelled." }, null);
    }
    throw new ApiRequestError(unreachableProblem(), null);
  } finally {
    clearTimeout(timer);
    opts.signal?.removeEventListener("abort", onAbort);
  }
}

export const getHealth = (signal?: AbortSignal) => request<HealthResponse>("/api/health", {}, { timeoutMs: 6000, signal });
export const getConfig = (signal?: AbortSignal) => request<ConfigResponse>("/api/config", {}, { timeoutMs: 6000, signal });
export const getSamples = (signal?: AbortSignal) => request<SamplesResponse>("/api/samples", {}, { timeoutMs: 6000, signal });
export const sampleImageUrl = (id: number) => `${BASE}/api/samples/${id}/image`;

export function analyzeImage(
  file: Blob,
  opts: { confidence: number; caption: boolean; signal?: AbortSignal; filename?: string },
): Promise<AnalysisResponse> {
  const form = new FormData();
  form.append("image", file, opts.filename ?? (file instanceof File ? file.name : "image"));
  form.append("confidence", String(opts.confidence));
  form.append("caption", String(opts.caption));
  // The first request may include model loading, so allow the long timeout.
  return request<AnalysisResponse>("/api/analyze", { method: "POST", body: form }, {
    timeoutMs: CAPTION_TIMEOUT_MS,
    signal: opts.signal,
  });
}

export function analyzeFrame(
  frame: Blob,
  opts: { confidence: number; caption: boolean; signal?: AbortSignal },
): Promise<AnalysisResponse> {
  const form = new FormData();
  form.append("frame", frame, "frame.jpg");
  form.append("confidence", String(opts.confidence));
  form.append("caption", String(opts.caption));
  return request<AnalysisResponse>("/api/live/analyze", { method: "POST", body: form }, {
    timeoutMs: opts.caption ? CAPTION_TIMEOUT_MS : REQUEST_TIMEOUT_MS,
    signal: opts.signal,
  });
}
