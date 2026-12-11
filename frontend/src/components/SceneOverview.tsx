import { Download, Image as ImageIcon, Sparkle } from "lucide-react";
import { formatClock, titleCase } from "../lib/scene";
import type { CaptionInfo, Scene } from "../lib/scene";
import type { FrameVisuals } from "../lib/crops";
import type { Snapshot } from "../hooks/useLiveAnalysis";
import { PanelHeader } from "./PanelHeader";

interface Props {
  scene: Scene | null;
  stale: boolean;
  caption: CaptionInfo | null;
  snapshot?: Snapshot | null;
  visuals: FrameVisuals | null;
}

export function SceneOverview({ scene, stale, caption, snapshot, visuals }: Props) {
  const fresh = scene && !stale ? scene : null;
    const nlp = caption?.nlp;
  const thumb = snapshot?.url ?? (fresh && visuals && visuals.forScene === fresh.receivedAt ? visuals.thumb : null);
  const text = caption?.status === "generated" && caption.caption ? caption.caption : fresh?.summary;
  return (
    <section className="panel card overview" aria-labelledby="ov-title" style={{ ["--i" as string]: 3 }}>
      <PanelHeader
        id="ov-title"
        icon={<Sparkle size={28} />}
        title="Scene Overview"
        badge={fresh && <span className={`badge-pill ${fresh.category ? "violet" : "muted"}`}>{fresh.category ? titleCase(fresh.category) : "No category"}</span>}
      />
      {fresh || caption ? (
        <>
          <div className="ov-row">
            <span className="ov-thumb">
              {thumb ? <img src={thumb} alt={snapshot ? `Snapshot taken at ${formatClock(snapshot.capturedAt)}` : "Most recent analysed frame"} /> : <ImageIcon size={34} aria-hidden="true" />}
            </span>
            <p>{text}</p>
          </div>
          <p className="muted-text small">
            {fresh?.category ? "Category is inferred only from detected objects." : fresh ? "Not enough detector evidence for a scene category." : "Detections are not current."}
          </p>
        </>
      ) : (
        <div className="ov-row">
          <span className="ov-thumb"><ImageIcon size={34} aria-hidden="true" /></span>
          <p className="empty">Scene details appear here once an analysis result arrives.</p>
        </div>
      )}
      {snapshot && (
        <a className="link-btn" href={snapshot.url} download={`snapshot-${snapshot.capturedAt}.jpg`}>
          <Download size={15} aria-hidden="true" /> Save snapshot as JPEG
        </a>
      )}
      {nlp && (
        <details className="nlp">
          <summary>Caption NLP details</summary>
          <dl>
            <dt>Words / sentences</dt>
            <dd>{nlp.word_count} / {nlp.sentence_count}</dd>
            <dt>Keywords</dt>
            <dd>{nlp.keywords.join(", ") || "None"}</dd>
            <dt>Detected classes named in caption</dt>
            <dd>{nlp.mentioned_detected_classes.join(", ") || "None"}</dd>
            <dt>Noun phrases matching detections</dt>
            <dd>{nlp.noun_phrases_matching_detections.join(", ") || "None"}</dd>
            <dt>Other noun phrases</dt>
            <dd>{nlp.noun_phrases_without_detection_match.join(", ") || "None"}</dd>
            {nlp.named_entities.length > 0 && (<><dt>Named entities</dt><dd>{nlp.named_entities.map((e) => `${e[0]} (${e[1]})`).join(", ")}</dd></>)}
          </dl>
          <p className="muted-text small">Method: {nlp.nlp_backend}. Phrase matches show wording overlap only; extra phrases are review cues, not proof of caption errors.</p>
        </details>
      )}
    </section>
  );
}
