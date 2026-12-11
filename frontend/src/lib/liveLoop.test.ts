import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ApiRequestError } from "../services/api";
import type { AnalysisResponse, LiveSettings } from "../types";
import { LiveLoop } from "./liveLoop";
import type { CapturedFrame, LiveLoopDeps } from "./liveLoop";

const settings: LiveSettings = {
  intervalMs: 1000,
  confidence: 0.3,
  frameMaxWidth: 800,
  jpegQuality: 0.75,
  autoDescribe: false,
  autoDescribeIntervalMs: 10_000,
};

const frame = (): CapturedFrame => ({ blob: new Blob(["x"]), width: 640, height: 480, capturedAt: 0 });
const response = (over: Partial<AnalysisResponse> = {}): AnalysisResponse => ({
  success: true, detections: [], object_counts: {}, inferred_category: null, caption: null,
  caption_status: "not_requested", caption_error: null, caption_generated_at: null, description: "d",
  description_source: "detection_only", detection_summary: "s", caption_mentions: [],
  caption_does_not_mention: [], caption_nlp: null, image_width: 640, image_height: 480,
  inference_ms: 5, detector_ms: 5, caption_ms: null, includes_model_load: false,
  confidence_threshold: 0.3, device: "cpu", warnings: [], ...over,
});

interface Deferred { resolve: (r: AnalysisResponse) => void; reject: (e: unknown) => void; signal: AbortSignal; caption: boolean }

function setup(over: Partial<LiveSettings> = {}) {
  const pending: Deferred[] = [];
  let concurrent = 0;
  let maxConcurrent = 0;
  const send = vi.fn((_f: CapturedFrame, opts: { confidence: number; caption: boolean }, signal: AbortSignal) => {
    concurrent += 1;
    maxConcurrent = Math.max(maxConcurrent, concurrent);
    return new Promise<AnalysisResponse>((resolve, reject) => {
      pending.push({
        resolve: (r) => { concurrent -= 1; resolve(r); },
        reject: (e) => { concurrent -= 1; reject(e); },
        signal, caption: opts.caption,
      });
    });
  });
  const deps = {
    captureFrame: vi.fn(async () => frame()),
    send,
    getSettings: () => ({ ...settings, ...over }),
    onResult: vi.fn(), onCaption: vi.fn(), onProblem: vi.fn(), onBusy: vi.fn(), onInFlight: vi.fn(),
  } satisfies LiveLoopDeps;
  return { loop: new LiveLoop(deps), deps, pending, send, maxConcurrent: () => maxConcurrent };
}

const flush = () => vi.advanceTimersByTimeAsync(0);

describe("LiveLoop", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it("never overlaps requests and never queues frames while the API is slow (Example F)", async () => {
    const t = setup();
    t.loop.start();
    await flush();
    expect(t.send).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(30_000); // 30 intervals pass while the request is still pending
    expect(t.send).toHaveBeenCalledTimes(1);
    expect(t.deps.captureFrame).toHaveBeenCalledTimes(1);
    t.pending[0].resolve(response());
    await vi.advanceTimersByTimeAsync(1000);
    expect(t.send).toHaveBeenCalledTimes(2);
    expect(t.maxConcurrent()).toBe(1);
    t.loop.stop();
  });

  it("passes the current confidence and requests no caption for ordinary frames", async () => {
    const t = setup({ confidence: 0.55 });
    t.loop.start();
    await flush();
    expect(t.send.mock.calls[0][1]).toEqual({ confidence: 0.55, caption: false });
    t.loop.stop();
  });

  it("collapses repeated caption requests into one pending request", async () => {
    const t = setup();
    t.loop.start();
    await flush();
    for (let i = 0; i < 5; i += 1) t.loop.requestCaption(frame(), true);
    t.pending[0].resolve(response());
    await flush();
    expect(t.send).toHaveBeenCalledTimes(2);
    expect(t.pending[1].caption).toBe(true);
    t.pending[1].resolve(response({ caption: "a desk", caption_status: "generated" }));
    await vi.advanceTimersByTimeAsync(1000);
    expect(t.deps.onCaption).toHaveBeenCalledTimes(1);
    expect(t.send.mock.calls.filter((c) => c[1].caption)).toHaveLength(1);
    expect(t.maxConcurrent()).toBe(1);
    t.loop.stop();
  });

  it("ignores a late response after stop() and sends nothing more", async () => {
    const t = setup();
    t.loop.start();
    await flush();
    t.loop.stop();
    expect(t.pending[0].signal.aborted).toBe(true);
    t.pending[0].resolve(response({ detections: [{ label: "cup", confidence: 0.9, class_id: 41, bbox: [0, 0, 1, 1] }] }));
    await vi.advanceTimersByTimeAsync(10_000);
    expect(t.deps.onResult).not.toHaveBeenCalled();
    expect(t.send).toHaveBeenCalledTimes(1);
  });

  it("drops a frame on HTTP 429 and keeps the normal cadence without reporting an error", async () => {
    const t = setup();
    t.loop.start();
    await flush();
    t.pending[0].reject(new ApiRequestError({ kind: "busy", title: "b", message: "busy" }, 429));
    await vi.advanceTimersByTimeAsync(1000);
    expect(t.deps.onBusy).toHaveBeenCalledTimes(1);
    expect(t.deps.onProblem).not.toHaveBeenCalledWith(expect.objectContaining({ kind: "busy" }));
    expect(t.send).toHaveBeenCalledTimes(2);
    t.loop.stop();
  });

  it("halts on a fatal configuration error (missing checkpoint) until retry()", async () => {
    const t = setup();
    t.loop.start();
    await flush();
    t.pending[0].reject(new ApiRequestError({ kind: "detector_missing", title: "t", message: "m", fatal: true }, 503));
    await vi.advanceTimersByTimeAsync(60_000);
    expect(t.send).toHaveBeenCalledTimes(1);
    expect(t.deps.onProblem).toHaveBeenCalledWith(expect.objectContaining({ kind: "detector_missing" }));
    t.loop.retry();
    await flush();
    expect(t.send).toHaveBeenCalledTimes(2);
    t.loop.stop();
  });

  it("backs off after transient errors instead of hammering an unreachable API", async () => {
    const t = setup();
    t.loop.start();
    await flush();
    t.pending[0].reject(new ApiRequestError({ kind: "api_unreachable", title: "t", message: "m" }, null));
    await vi.advanceTimersByTimeAsync(1400);
    expect(t.send).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(200);
    expect(t.send).toHaveBeenCalledTimes(2);
    t.loop.stop();
  });

  it("requests an automatic caption only when the auto-describe interval has elapsed", async () => {
    const t = setup({ autoDescribe: true, autoDescribeIntervalMs: 5000 });
    t.loop.start();
    for (let elapsed = 0; elapsed < 4000; elapsed += 1000) {
      await vi.advanceTimersByTimeAsync(1000);
      t.pending[t.pending.length - 1]?.resolve(response());
    }
    expect(t.send.mock.calls.every((c) => c[1].caption === false)).toBe(true);
    await vi.advanceTimersByTimeAsync(2500);
    t.pending[t.pending.length - 1]?.resolve(response());
    await vi.advanceTimersByTimeAsync(2000);
    expect(t.send.mock.calls.some((c) => c[1].caption === true)).toBe(true);
    expect(t.maxConcurrent()).toBe(1);
    t.loop.stop();
  });
});
