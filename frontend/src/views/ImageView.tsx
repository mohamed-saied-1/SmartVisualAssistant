import { Box, ImageUp, Image as ImageIcon, Loader2, ScanSearch, Zap } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import type { DragEvent } from "react";
import { Waveform } from "../components/Brand";
import { CameraIdleState } from "../components/CameraIdleState";
import { ConfidenceSlider } from "../components/ConfidenceSlider";
import { DetectedObjects } from "../components/DetectedObjects";
import { MediaStage } from "../components/MediaStage";
import { ProblemBanner } from "../components/ProblemBanner";
import { QuickStats } from "../components/QuickStats";
import { SceneDescription } from "../components/SceneDescription";
import { SceneOverview } from "../components/SceneOverview";
import { useReportAssistant } from "../context/assistant";
import { useImageAnalysis } from "../hooks/useImageAnalysis";
import type { useSpeech } from "../hooks/useSpeech";
import { formatMs, listCounts, meanConfidence, percent, speechTextFor } from "../lib/scene";
import { sampleImageUrl } from "../services/api";
import type { HealthResponse, LiveSettings } from "../types";

export interface IncomingSample {
  id: number;
  name: string;
}

interface Props {
  settings: LiveSettings;
  onSettings: (patch: Partial<LiveSettings>) => void;
  health: HealthResponse | null;
  speech: ReturnType<typeof useSpeech>;
  incoming: IncomingSample | null;
  onIncomingConsumed: () => void;
}

export function ImageView({ settings, onSettings, health, speech, incoming, onIncomingConsumed }: Props) {
  const img = useImageAnalysis();
  const [withCaption, setWithCaption] = useState(true);
  const [dragging, setDragging] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const busy = img.status === "analyzing";
  const opts = { confidence: settings.confidence, caption: withCaption };
  const { scene, caption } = img;
  const text = speechTextFor(scene, caption);

  const choose = (file: File | undefined | null) => {
    if (file) img.select(file, file.name);
  };

  // A sample picked in the gallery: fetch it from the local API, then use the normal analysis path.
  // It is marked consumed only after a successful fetch, so a cancelled effect run (React StrictMode
  // in development) is simply retried by the next run.
  const { select, analyze } = img;
  useEffect(() => {
    if (!incoming) return;
    let cancelled = false;
    const controller = new AbortController();
    (async () => {
      try {
        const response = await fetch(sampleImageUrl(incoming.id), { signal: controller.signal });
        if (!response.ok) throw new Error("sample unavailable");
        const blob = await response.blob();
        if (cancelled) return;
        onIncomingConsumed();
        if (select(blob, incoming.name)) await analyze({ confidence: settings.confidence, caption: true }, { blob, name: incoming.name });
      } catch {
        /* aborted or unavailable; the user can pick another image */
      }
    })();
    return () => {
      cancelled = true;
      controller.abort();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [incoming]);

  const onDrop = (e: DragEvent) => {
    e.preventDefault();
    setDragging(false);
    choose(e.dataTransfer.files?.[0]);
  };

  const counts = scene ? listCounts(scene.counts) : null;
  const ask = () => speech.speak(text || "Choose an image and press Analyze, then ask me again.");
  useReportAssistant(
    busy
      ? { phase: "analyzing", message: "Analysing your image…", onAsk: ask }
      : img.problem
        ? { phase: "error", message: `${img.problem.title}.`, onAsk: ask }
        : scene
          ? { phase: "result", message: counts ? `I found ${counts}. Click me and I'll describe it.` : "I don't see any objects at this confidence threshold.", onAsk: ask }
          : { phase: "idle", message: "Choose an image and I'll tell you what I see.", onAsk: ask },
  );

  const placeholder = (
    <CameraIdleState state="off" title="Choose an image to analyse" text="JPG, PNG or WebP up to 20 MiB. Drag and drop here or browse. The image goes only to the local API on this computer.">
      <button type="button" className="ctl cyan big" onClick={() => inputRef.current?.click()}><ImageUp size={20} aria-hidden="true" /> Choose image</button>
    </CameraIdleState>
  );

  const tiles = [
    { icon: <Box size={28} />, label: "Objects", value: scene ? String(scene.detections.length) : "—", tone: "cyan" as const },
    { icon: <ImageIcon size={28} />, label: "Confidence", value: scene && scene.detections.length ? percent(meanConfidence(scene.detections) ?? 0) : "—", tone: "blue" as const },
    { icon: <Zap size={28} />, label: "Processing Time", value: formatMs(img.durationMs), tone: "amber" as const },
  ];
  const footnote = [scene?.includesModelLoad ? "Includes model loading" : null, (scene?.device ?? health?.device.resolved) ? `Device: ${scene?.device ?? health?.device.resolved}` : null].filter(Boolean).join(" · ");

  return (
    <>
      <section className={`hero panel${dragging ? " dragging" : ""}`} aria-label="Image analysis" style={{ ["--i" as string]: 1 }} onDragOver={(e) => { e.preventDefault(); setDragging(true); }} onDragLeave={() => setDragging(false)} onDrop={onDrop}>
        <MediaStage
          imageUrl={img.previewUrl ?? undefined}
          imageAlt={img.source ? `Uploaded image ${img.source.name}` : undefined}
          showMedia={!!img.source && !!img.previewUrl}
          scene={scene}
          stale={false}
          bottomLeft={img.source ? <span className="stage-chip" role="status">{busy ? "Analysing…" : scene ? `${scene.detections.length} ${scene.detections.length === 1 ? "object" : "objects"}` : "Ready to analyse"}</span> : null}
          placeholder={placeholder}
        />
        {img.problem && <ProblemBanner problem={img.problem} />}
        {img.warnings.length > 0 && img.status === "done" && <ProblemBanner tone="warn" problem={{ kind: "warnings", title: "Heads-up", message: img.warnings.join(" ") }} />}
        <div className="ctl-row">
          <input ref={inputRef} className="sr-only" type="file" accept="image/jpeg,image/png,image/webp" aria-label="Choose an image file" onChange={(e) => { choose(e.target.files?.[0]); e.target.value = ""; }} />
          <button type="button" className="ctl cyan" onClick={() => inputRef.current?.click()}><ImageUp size={18} aria-hidden="true" /> {img.source ? "Change Image" : "Choose Image"}</button>
          <span className="ctl-sep" aria-hidden="true" />
          <button type="button" className="ctl glass" onClick={() => void img.analyze(opts)} disabled={!img.source || busy}>
            {busy ? <Loader2 size={18} className="spin" aria-hidden="true" /> : <ScanSearch size={18} aria-hidden="true" />} {busy ? "Analysing…" : "Analyze"}
          </button>
          <span className="ctl-sep" aria-hidden="true" />
          <label className="check-inline"><input type="checkbox" checked={withCaption} onChange={(e) => setWithCaption(e.target.checked)} /> Generate BLIP caption</label>
          <span className="ctl-sep" aria-hidden="true" />
          <Waveform active={busy || speech.speaking} className="ctl-wave" />
        </div>
        <div className="ctl-row2">
          <ConfidenceSlider id="img-conf" value={settings.confidence} onChange={(confidence) => onSettings({ confidence })} />
          <p className="muted-text small foot">Large first runs take longer while the models load.</p>
        </div>
      </section>

      <div className="area-right">
        <DetectedObjects scene={scene} stale={false} waiting={busy} emptyHint="Analyse an image to see detections." visuals={img.visuals} />
        <SceneOverview scene={scene} stale={false} caption={caption} visuals={img.visuals} />
      </div>

      <div className="area-bottom">
        <SceneDescription scene={scene} stale={false} caption={caption} captionPending={busy && withCaption} speech={speech} liveMode={false} captionerAvailable={health?.captioner.available ?? true} emptyHint="Choose an image and press Analyze to get an evidence-aware description." />
        <QuickStats tiles={tiles} history={[]} footnote={footnote || undefined} />
      </div>
    </>
  );
}
