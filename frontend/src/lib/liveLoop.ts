import { RETRY_BACKOFF_MS } from "../constants";
import { ApiRequestError } from "../services/api";
import type { AnalysisResponse, LiveSettings, UiProblem } from "../types";

export interface CapturedFrame {
  blob: Blob;
  width: number;
  height: number;
  capturedAt: number;
}

export interface LiveLoopDeps {
  /** Grab a downscaled JPEG of the current video frame (null if not ready). */
  captureFrame: () => Promise<CapturedFrame | null>;
  send: (
    frame: CapturedFrame,
    opts: { confidence: number; caption: boolean },
    signal: AbortSignal,
  ) => Promise<AnalysisResponse>;
  getSettings: () => LiveSettings;
  onResult: (result: AnalysisResponse, meta: { frame: CapturedFrame; receivedAt: number }) => void;
  onCaption: (result: AnalysisResponse, meta: { frame: CapturedFrame; keepSnapshot: boolean }) => void;
  onProblem: (problem: UiProblem | null) => void;
  onBusy: () => void;
  onInFlight: (inFlight: boolean, withCaption: boolean) => void;
  now?: () => number;
}

interface PendingCaption {
  frame: CapturedFrame | null;
  keepSnapshot: boolean;
}

/**
 * Single-lane live inference loop.
 *
 * Guarantees (covered by liveLoop.test.ts):
 *  - at most ONE request is ever in flight (no overlap, no queue);
 *  - the next tick is scheduled only after the previous request finished, so a
 *    slow API simply lowers the frame rate (frames are dropped, not queued);
 *  - at most ONE pending caption request is remembered (extra clicks collapse);
 *  - after stop() nothing is sent and late responses are ignored.
 */
export class LiveLoop {
  private running = false;
  private generation = 0;
  private timer: ReturnType<typeof setTimeout> | null = null;
  private controller: AbortController | null = null;
  private inFlight = false;
  private pendingCaption: PendingCaption | null = null;
  private lastCaptionAt = Number.NEGATIVE_INFINITY;
  private failures = 0;
  private halted = false;

  constructor(private readonly deps: LiveLoopDeps) {}

  private now() {
    return (this.deps.now ?? Date.now)();
  }

  get isInFlight() {
    return this.inFlight;
  }

  start() {
    if (this.running) return;
    this.running = true;
    this.halted = false;
    this.failures = 0;
    this.generation += 1;
    this.lastCaptionAt = this.now();
    this.schedule(0);
  }

  stop() {
    this.running = false;
    this.generation += 1; // invalidates any response still on its way
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
    this.controller?.abort();
    this.controller = null;
    this.pendingCaption = null;
    if (this.inFlight) {
      this.inFlight = false;
      this.deps.onInFlight(false, false);
    }
  }

  /** Resume after a fatal configuration problem (user pressed "Retry"). */
  retry() {
    if (!this.running) return;
    this.halted = false;
    this.failures = 0;
    this.deps.onProblem(null);
    if (!this.inFlight) this.schedule(0);
  }

  /** Ask for a BLIP caption. Collapses repeated calls into one pending request. */
  requestCaption(frame: CapturedFrame | null, keepSnapshot: boolean) {
    if (!this.running) return;
    this.pendingCaption = { frame, keepSnapshot };
    this.halted = false;
    if (!this.inFlight) this.schedule(0);
  }

  private schedule(delayMs: number) {
    if (!this.running || this.halted) return;
    if (this.timer) clearTimeout(this.timer);
    this.timer = setTimeout(() => void this.tick(), Math.max(0, delayMs));
  }

  private async tick() {
    this.timer = null;
    if (!this.running || this.halted || this.inFlight) return;
    const generation = this.generation;
    const settings = this.deps.getSettings();

    let wantCaption = false;
    let keepSnapshot = false;
    let frame: CapturedFrame | null = null;
    const pending = this.pendingCaption;
    if (pending) {
      wantCaption = true;
      keepSnapshot = pending.keepSnapshot;
      frame = pending.frame;
      this.pendingCaption = null;
    } else if (settings.autoDescribe && this.now() - this.lastCaptionAt >= settings.autoDescribeIntervalMs) {
      wantCaption = true;
    }

    const startedAt = this.now();
    this.inFlight = true; // claimed before any await: no second request can start
    this.deps.onInFlight(true, wantCaption);
    this.controller = new AbortController();
    const signal = this.controller.signal;
    let nextDelay = settings.intervalMs;
    try {
      frame = frame ?? (await this.deps.captureFrame());
      if (generation !== this.generation) return;
      if (!frame) {
        nextDelay = 250; // video not ready yet
        return;
      }
      if (wantCaption) this.lastCaptionAt = this.now();
      const result = await this.deps.send(
        frame,
        { confidence: settings.confidence, caption: wantCaption },
        signal,
      );
      if (generation !== this.generation) return; // stale: camera stopped meanwhile
      this.failures = 0;
      this.deps.onProblem(null);
      this.deps.onResult(result, { frame, receivedAt: this.now() });
      if (wantCaption) this.deps.onCaption(result, { frame, keepSnapshot });
      nextDelay = Math.max(0, settings.intervalMs - (this.now() - startedAt));
    } catch (error) {
      if (generation !== this.generation) return;
      const problem = error instanceof ApiRequestError ? error.problem : null;
      if (error instanceof ApiRequestError && error.isBusy) {
        this.deps.onBusy(); // frame dropped, try again on the normal cadence
        if (wantCaption) this.pendingCaption = { frame, keepSnapshot };
      } else if (error instanceof ApiRequestError && error.isAborted) {
        /* cancelled by stop(); nothing to report */
      } else {
        this.deps.onProblem(
          problem ?? { kind: "unknown", title: "Unexpected error", message: "The live analysis loop hit an unexpected error." },
        );
        if (problem?.fatal) {
          this.halted = true;
        } else {
          nextDelay = RETRY_BACKOFF_MS[Math.min(this.failures, RETRY_BACKOFF_MS.length - 1)];
          this.failures += 1;
        }
      }
    } finally {
      if (generation === this.generation) {
        this.controller = null;
        this.inFlight = false;
        this.deps.onInFlight(false, false);
        if (this.pendingCaption) nextDelay = 0;
        this.schedule(nextDelay);
      }
    }
  }
}
