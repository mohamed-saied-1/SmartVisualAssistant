import { Crosshair } from "lucide-react";
import { colorFor, percent } from "../lib/scene";
import type { Scene } from "../lib/scene";
import type { FrameVisuals } from "../lib/crops";
import { ClassIcon } from "./ClassIcon";
import { PanelHeader } from "./PanelHeader";

interface Props {
  scene: Scene | null;
  stale: boolean;
  waiting: boolean; // an analysis is running but nothing has arrived yet
  emptyHint: string;
  visuals: FrameVisuals | null;
}

export function DetectedObjects({ scene, stale, waiting, emptyHint, visuals }: Props) {
  const fresh = scene && !stale ? scene : null;
  const crops = fresh && visuals && visuals.forScene === fresh.receivedAt ? visuals.crops : null;
  const rows = fresh
    ? fresh.detections.map((d, index) => ({ d, index })).sort((a, b) => b.d.confidence - a.d.confidence)
    : [];
  return (
    <section className="panel card objects" aria-labelledby="det-title" style={{ ["--i" as string]: 2 }}>
      <PanelHeader
        id="det-title"
        icon={<Crosshair size={28} />}
        title="Detected Objects"
        badge={fresh && <span className="badge-pill cyan">{rows.length} {rows.length === 1 ? "Object" : "Objects"}</span>}
      />
      {rows.length > 0 ? (
        <ul className="obj-list">
          {rows.map(({ d, index }, position) => {
            const color = colorFor(d.label);
            const crop = crops?.[index] ?? null;
            return (
              <li key={`${d.label}-${position}`} className="obj" style={{ ["--c" as string]: color }}>
                <span className="obj-thumb">{crop ? <img src={crop} alt="" /> : <ClassIcon label={d.label} />}</span>
                <span className="obj-name">{d.label}</span>
                <span className="obj-pct">{percent(d.confidence)}</span>
                <span className="obj-bar" role="presentation"><i style={{ ["--w" as string]: d.confidence }} /></span>
              </li>
            );
          })}
        </ul>
      ) : waiting || (scene && stale) ? (
        <div className="skeleton-list" aria-busy="true">
          <i /><i /><i />
          <span className="sr-only">Waiting for detections</span>
        </div>
      ) : fresh ? (
        <p className="empty">No objects detected at the current confidence threshold.</p>
      ) : (
        <p className="empty">{emptyHint}</p>
      )}
    </section>
  );
}
