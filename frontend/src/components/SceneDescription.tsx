import { FileText, Loader2, Sparkles, Square, Volume2 } from "lucide-react";
import { formatClock, speechTextFor } from "../lib/scene";
import type { CaptionInfo, Scene } from "../lib/scene";
import { useSpeechSnapshot } from "../lib/speechStore";
import type { useSpeech } from "../hooks/useSpeech";
import { HighlightedText } from "./HighlightedText";
import { PanelHeader } from "./PanelHeader";

interface Props {
  scene: Scene | null;
  stale: boolean;
  caption: CaptionInfo | null;
  captionPending: boolean;
  speech: ReturnType<typeof useSpeech>;
  /** When set, a "Describe Scene" button is offered (camera live). */
  onDescribe?: () => void;
  liveMode: boolean;
  captionerAvailable: boolean;
  emptyHint: string;
}

const ORIGIN: Record<CaptionInfo["origin"], string> = {
  snapshot: "from snapshot",
  describe: "from Describe Scene",
  auto: "auto-description",
  upload: "from this image",
};

export function SceneDescription({ scene, stale, caption, captionPending, speech, onDescribe, liveMode, captionerAvailable, emptyHint }: Props) {
  const snap = useSpeechSnapshot(speech.store);
  const fresh = scene && !stale ? scene : null;
  const text = speechTextFor(fresh, caption);
  // While speaking, show exactly the string being spoken so the highlighted word stays aligned.
  const shown = speech.speaking && snap.text ? snap.text : text;
  return (
    <section className="panel card description" aria-labelledby="desc-title" style={{ ["--i" as string]: 4 }}>
      <PanelHeader
        id="desc-title"
        icon={<FileText size={28} />}
        title="Scene Description"
        actions={
          onDescribe && (
            <button type="button" className="pill-btn ghost" onClick={onDescribe} disabled={captionPending}>
              {captionPending ? <Loader2 size={18} className="spin" aria-hidden="true" /> : <Sparkles size={18} aria-hidden="true" />}
              {captionPending ? "Describing…" : "Describe Scene"}
            </button>
          )
        }
      />
      <div className="desc-body">
        <div className="desc-main">
          {shown ? (
            <p className="desc-text">
              <HighlightedText text={shown} sentenceStart={speech.speaking ? snap.sentenceStart : -1} sentenceEnd={snap.sentenceEnd} wordStart={speech.speaking ? snap.wordStart : -1} wordEnd={snap.wordEnd} />
            </p>
          ) : scene && stale ? (
            <p className="empty">Waiting for fresh detections…</p>
          ) : (
            <p className="empty">{emptyHint}</p>
          )}
          {shown && fresh && (
            <div className="tags">
              <span className="tag detection">Detection-derived{liveMode ? " · live" : ""}</span>
              {caption?.status === "generated" && <span className="tag caption">BLIP caption · model-generated, unverified</span>}
            </div>
          )}
          {caption?.status === "generated" && (
            <p className="muted-text small">
              {liveMode ? "Last generated caption" : "Caption generated"} at {formatClock(caption.generatedAt)} ({ORIGIN[caption.origin]}).
              {liveMode ? " It is not refreshed for every frame; detections are live." : ""}
            </p>
          )}
          {caption?.status === "unavailable" && (
            <div className="note warn" role="status">
              <strong>BLIP unavailable.</strong> {caption.error ?? "BLIP captioning is unavailable."} Object detection is unaffected and no caption was invented.
            </div>
          )}
          {!caption && liveMode && fresh && (
            <p className="muted-text small">
              {captionerAvailable
                ? "No BLIP caption yet. Press Describe Scene (BLIP is slower, so it never runs on every frame)."
                : "BLIP captioning is not available on this computer; detection-derived descriptions only."}
            </p>
          )}
          {caption?.status === "generated" && (
            <details>
              <summary>Full evidence-aware description</summary>
              <p className="muted-text">{caption.description}</p>
            </details>
          )}
        </div>
        <div className="desc-actions">
          {speech.supported ? (
            speech.speaking ? (
              <button type="button" className="pill-btn violet" onClick={speech.stop}>
                <Square size={20} aria-hidden="true" /> Stop Speech
              </button>
            ) : (
              <button type="button" className="pill-btn violet" onClick={() => speech.speak(text)} disabled={!text} title="Uses your browser's built-in speech synthesis">
                <Volume2 size={22} aria-hidden="true" /> Read Aloud
              </button>
            )
          ) : (
            <span className="muted-text small">Browser speech is not supported here.</span>
          )}
        </div>
      </div>
    </section>
  );
}
