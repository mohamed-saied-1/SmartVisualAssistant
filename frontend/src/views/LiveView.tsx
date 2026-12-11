import { Box, Camera, Image as ImageIcon, Loader2, Play, RefreshCw, Square, Upload, Volume2, Zap } from "lucide-react";
import { useEffect, useRef } from "react";
import { CameraIdleState } from "../components/CameraIdleState";
import { Waveform } from "../components/Brand";
import { ConfidenceSlider } from "../components/ConfidenceSlider";
import { DetectedObjects } from "../components/DetectedObjects";
import { MediaStage } from "../components/MediaStage";
import { ProblemBanner } from "../components/ProblemBanner";
import { QuickStats } from "../components/QuickStats";
import { SceneDescription } from "../components/SceneDescription";
import { SceneOverview } from "../components/SceneOverview";
import type { NavId } from "../components/Sidebar";
import { useReportAssistant } from "../context/assistant";
import { useCamera } from "../hooks/useCamera";
import { useLiveAnalysis } from "../hooks/useLiveAnalysis";
import { useNow } from "../hooks/useNow";
import type { useSpeech } from "../hooks/useSpeech";
import { formatMs, listCounts, meanConfidence, percent, speechTextFor } from "../lib/scene";
import type { HealthResponse, LiveSettings } from "../types";

interface Props {
  settings: LiveSettings;
  onSettings: (patch: Partial<LiveSettings>) => void;
  health: HealthResponse | null;
  speech: ReturnType<typeof useSpeech>;
  onNavigate: (id: NavId) => void;
  /** Incremented when "Live Camera" is chosen in the navigation: scrolls to and focuses the camera control. */
  focusToken: number;
}

export function LiveView({ settings, onSettings, health, speech, onNavigate, focusToken }: Props) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const heroRef = useRef<HTMLElement>(null);
  const primaryRef = useRef<HTMLButtonElement>(null);
  const camera = useCamera(videoRef);
  const live = camera.status === "live";
  const analysis = useLiveAnalysis(videoRef, live, settings);
  const { scene, caption } = analysis;
  const now = useNow(live && scene !== null, 400);
  const staleAfter = Math.max(4000, settings.intervalMs * 3 + (scene?.inferenceMs ?? 0));
  const stale = scene !== null && now - scene.receivedAt > staleAfter;
  const fresh = scene && !stale ? scene : null;
  const captionerAvailable = health?.captioner.available ?? true;
  const text = speechTextFor(fresh, caption);

  useEffect(() => {
    if (focusToken === 0) return;
    heroRef.current?.scrollIntoView({ behavior: window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth", block: "center" });
    primaryRef.current?.focus({ preventScroll: true });
  }, [focusToken]);

  // The robot can be asked to describe the scene: it generates a caption first when none exists.
  const speakWhenCaption = useRef(false);
  useEffect(() => {
    if (speakWhenCaption.current && caption && !analysis.captionPending) {
      speakWhenCaption.current = false;
      speech.speak(speechTextFor(fresh, caption));
    }
  }, [caption, analysis.captionPending, fresh, speech]);
  const ask = () => {
    if (!live) {
      speech.speak("I'm ready. Press Start Camera and allow access, then ask me again.");
    } else if (!caption && captionerAvailable) {
      speakWhenCaption.current = true;
      void analysis.describe(false);
    } else if (text) {
      speech.speak(text);
    } else {
      speech.speak("I haven't received a detection result yet. Give me a moment.");
    }
  };

  const counts = fresh ? listCounts(fresh.counts) : null;
  useReportAssistant(
    camera.status === "starting"
      ? { phase: "starting", message: "Waiting for camera permission…", onAsk: ask }
      : camera.status === "error" && camera.problem
        ? { phase: "error", message: `${camera.problem.title}.`, onAsk: ask }
        : analysis.problem
          ? { phase: "error", message: `${analysis.problem.title}.`, onAsk: ask }
          : analysis.captionPending
            ? { phase: "describing", message: "Looking closely… generating a caption. This can take a few seconds.", onAsk: ask }
            : live && !scene
              ? { phase: "waiting", message: "Camera is live. Waiting for the first detection result…", onAsk: ask }
              : live && fresh
                ? { phase: "result", message: counts ? `I can see ${counts}. Click me and I'll describe it.` : "I don't see any objects at this confidence threshold.", onAsk: ask }
                : { phase: "idle", message: "Press Start Camera and I'll tell you what I see.", onAsk: ask },
  );

  const ageSeconds = fresh ? Math.max(0, (now - fresh.receivedAt) / 1000) : null;
  const topLeft = live ? <span className="live-badge"><i aria-hidden="true" /> LIVE</span> : null;
  const bottomLeft = live ? (
    <span className="stage-chip" role="status">
      {analysis.problem
        ? "Detection unavailable"
        : fresh
          ? `${fresh.detections.length} ${fresh.detections.length === 1 ? "object" : "objects"} · ${formatMs(fresh.inferenceMs)} · updated ${ageSeconds?.toFixed(1)} s ago`
          : stale
            ? "Detections paused — waiting for a fresh result"
            : "Waiting for first result…"}
    </span>
  ) : null;

  const placeholder =
    camera.status === "starting" ? (
      <CameraIdleState state="starting" title="Waiting for camera permission…" text="Allow camera access in your browser's prompt. Nothing is shown as LIVE until a real video stream starts." />
    ) : camera.status === "error" && camera.problem ? (
      <CameraIdleState state="error" title={camera.problem.title} text={`${camera.problem.message}${camera.problem.hint ? " " + camera.problem.hint : ""}`}>
        <div className="idle-actions">
          <button type="button" className="ctl cyan" onClick={() => void camera.start()}><RefreshCw size={18} aria-hidden="true" /> Try again</button>
          <button type="button" className="ctl glass" onClick={() => onNavigate("upload")}><Upload size={18} aria-hidden="true" /> Analyse an image instead</button>
        </div>
      </CameraIdleState>
    ) : (
      <CameraIdleState state="off" title="Camera is off" text="Nothing is accessed until you press Start Camera. Frames stay on this computer.">
        <button type="button" className="ctl cyan big" onClick={() => void camera.start()}><Play size={20} aria-hidden="true" /> Start Camera</button>
        <p className="idle-note">No camera frame or detection has arrived yet.</p>
      </CameraIdleState>
    );

  const tiles = [
    { icon: <Box size={28} />, label: "Objects", value: fresh ? String(fresh.detections.length) : "—", tone: "cyan" as const },
    { icon: <ImageIcon size={28} />, label: "Confidence", value: fresh && fresh.detections.length ? percent(meanConfidence(fresh.detections) ?? 0) : "—", tone: "blue" as const },
    { icon: <Zap size={28} />, label: "Inference Time", value: formatMs(analysis.stats.latestMs), tone: "amber" as const },
  ];
  const footnote = [
    analysis.stats.samples >= 3 ? `Average ${formatMs(analysis.stats.averageMs)} over the last ${analysis.stats.samples} frames` : null,
    (fresh?.device ?? health?.device.resolved) ? `Device: ${fresh?.device ?? health?.device.resolved}` : null,
  ].filter(Boolean).join(" · ");

  return (
    <>
      <section ref={heroRef} className="hero panel" aria-label="Live camera" style={{ ["--i" as string]: 1 }}>
        <MediaStage videoRef={videoRef} showMedia={live} scene={scene} stale={stale} live={live} topLeft={topLeft} bottomLeft={bottomLeft} placeholder={placeholder} />
        {analysis.problem && (
          <ProblemBanner
            problem={analysis.problem}
            tone={analysis.problem.fatal ? "error" : "warn"}
            actions={analysis.problem.fatal ? <button type="button" className="ctl glass" onClick={analysis.retry}><RefreshCw size={16} aria-hidden="true" /> Retry</button> : undefined}
          />
        )}
        <div className="ctl-row">
          {live ? (
            <button ref={primaryRef} type="button" className="ctl red" onClick={camera.stop}><Square size={18} aria-hidden="true" /> Stop Camera</button>
          ) : (
            <button ref={primaryRef} type="button" className="ctl cyan" onClick={() => void camera.start()} disabled={camera.status === "starting"}>
              {camera.status === "starting" ? <Loader2 size={18} className="spin" aria-hidden="true" /> : <Camera size={18} aria-hidden="true" />} Start Camera
            </button>
          )}
          <span className="ctl-sep" aria-hidden="true" />
          <button type="button" className="ctl glass" onClick={() => void analysis.describe(true)} disabled={!live || analysis.captionPending}>
            <Camera size={18} aria-hidden="true" /> Take Snapshot
          </button>
          <span className="ctl-sep" aria-hidden="true" />
          {speech.supported && (
            <button type="button" className="ctl violet" onClick={speech.speaking ? speech.stop : () => speech.speak(text)} disabled={!speech.speaking && !text}>
              {speech.speaking ? <Square size={18} aria-hidden="true" /> : <Volume2 size={20} aria-hidden="true" />} {speech.speaking ? "Stop Speech" : "Speak Description"}
            </button>
          )}
          <span className="ctl-sep" aria-hidden="true" />
          <Waveform active={speech.speaking || analysis.captionPending} className="ctl-wave" />
        </div>
        <div className="ctl-row2">
          <ConfidenceSlider id="live-conf" value={settings.confidence} onChange={(confidence) => onSettings({ confidence })} />
          {camera.devices.length > 1 && (
            <label className="select-wrap">
              <span className="sr-only">Camera device</span>
              <select value={camera.deviceId} onChange={(e) => camera.selectDevice(e.target.value)} aria-label="Camera device">
                {camera.devices.map((d, i) => <option key={d.deviceId || i} value={d.deviceId}>{d.label || `Camera ${i + 1}`}</option>)}
              </select>
            </label>
          )}
          <p className="muted-text small foot">
            Boxes refresh about every {(settings.intervalMs / 1000).toFixed(1)} s, one frame at a time.
            {!captionerAvailable && " BLIP captions are unavailable on this computer."}
          </p>
        </div>
        <div className="sr-only" aria-live="polite">
          {live ? "Camera started" : camera.status === "idle" ? "Camera stopped" : ""}
          {caption?.status === "generated" ? " Caption generated" : ""}
        </div>
      </section>

      <div className="area-right">
        <DetectedObjects scene={scene} stale={stale} waiting={live && !scene && !analysis.problem} emptyHint="Start the camera to see detections from the local YOLO model." visuals={analysis.visuals} />
        <SceneOverview scene={scene} stale={stale} caption={caption} snapshot={analysis.snapshot} visuals={analysis.visuals} />
      </div>

      <div className="area-bottom">
        <SceneDescription
          scene={scene}
          stale={stale}
          caption={caption}
          captionPending={analysis.captionPending}
          speech={speech}
          onDescribe={live ? () => void analysis.describe(false) : undefined}
          liveMode
          captionerAvailable={captionerAvailable}
          emptyHint="Start the camera to get a live, detection-derived description. Use Describe Scene for a BLIP caption."
        />
        <QuickStats tiles={tiles} history={analysis.history} footnote={footnote || undefined} />
      </div>
    </>
  );
}
