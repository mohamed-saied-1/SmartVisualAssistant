import type { AnalysisResponse, CaptionNLP, Detection } from "../types";

/** What the dashboard shows about the most recent detection pass. */
export interface Scene {
  detections: Detection[];
  counts: Record<string, number>;
  category: string | null;
  summary: string;
  frameW: number;
  frameH: number;
  receivedAt: number;
  inferenceMs: number;
  includesModelLoad: boolean;
  device: string;
  threshold: number;
}

/** Caption + evidence-aware description, kept with the time it was generated. */
export interface CaptionInfo {
  status: "generated" | "unavailable";
  caption: string | null;
  error: string | null;
  description: string;
  generatedAt: string | null;
  origin: "snapshot" | "describe" | "auto" | "upload";
  nlp: CaptionNLP | null;
  mentions: string[];
  notMentioned: string[];
  warnings: string[];
}

export const toScene = (r: AnalysisResponse, receivedAt = Date.now()): Scene => ({
  detections: r.detections,
  counts: r.object_counts,
  category: r.inferred_category,
  summary: r.detection_summary,
  frameW: r.image_width,
  frameH: r.image_height,
  receivedAt,
  inferenceMs: r.inference_ms,
  includesModelLoad: r.includes_model_load,
  device: r.device,
  threshold: r.confidence_threshold,
});

export const toCaption = (r: AnalysisResponse, origin: CaptionInfo["origin"]): CaptionInfo | null =>
  r.caption_status === "not_requested"
    ? null
    : {
        status: r.caption_status === "generated" ? "generated" : "unavailable",
        caption: r.caption,
        error: r.caption_error,
        description: r.description,
        generatedAt: r.caption_generated_at,
        origin,
        nlp: r.caption_nlp,
        mentions: r.caption_mentions,
        notMentioned: r.caption_does_not_mention,
        warnings: r.warnings,
      };

/** Class colours match the reference design: green, blue, orange first, then violet, pink, cyan, yellow, lime. */
const PALETTE = ["#22d3a0", "#2f8bff", "#ff9b32", "#b36bff", "#ff5fb0", "#16d9ff", "#ffd84d", "#8cff6b"];
const assigned = new Map<string, number>();
/** Stable for the whole session: a class keeps its colour, and classes in one frame rarely share one. */
export function colorFor(label: string): string {
  let index = assigned.get(label);
  if (index === undefined) {
    index = assigned.size;
    assigned.set(label, index);
  }
  return PALETTE[index % PALETTE.length];
}

export const percent = (value: number) => `${(value * 100).toFixed(1)}%`;
export const formatMs = (value: number | null | undefined) =>
  value == null || !Number.isFinite(value) ? "—" : value >= 1000 ? `${(value / 1000).toFixed(2)} s` : `${Math.round(value)} ms`;
export const titleCase = (text: string) => text.replace(/_/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());
export const formatClock = (iso: string | number | null | undefined) =>
  iso == null ? "—" : new Date(iso).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" });

export function meanConfidence(detections: Detection[]): number | null {
  return detections.length ? detections.reduce((s, d) => s + d.confidence, 0) / detections.length : null;
}

const stripDot = (text: string) => text.trim().replace(/[.!?\s]+$/, "");

/** Text shown in the description card and spoken by Read Aloud: exactly the same string. */
export function speechTextFor(scene: Scene | null, caption: CaptionInfo | null): string {
  const parts: string[] = [];
  if (caption?.status === "generated" && caption.caption) {
    parts.push(`BLIP caption, model-generated and unverified: ${stripDot(caption.caption)}.`);
  }
  if (scene) {
    parts.push(scene.summary);
    if (scene.category) parts.push(`Scene category, inferred from detected objects: ${titleCase(scene.category)}.`);
  }
  return parts.join(" ");
}

/** "1 laptop, 2 cups" from real counts, or null when nothing was detected. */
export function listCounts(counts: Record<string, number>): string | null {
  const entries = Object.entries(counts);
  if (!entries.length) return null;
  return entries.map(([label, n]) => `${n} ${label}${n === 1 || label.endsWith("s") ? "" : "s"}`).join(", ");
}
