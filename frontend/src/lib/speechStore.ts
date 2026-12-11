import { useSyncExternalStore } from "react";

/** High-frequency speech progress, kept outside React state so only subscribers re-render. */
export interface SpeechSnapshot {
  /** Full text being spoken ("" when silent). */
  text: string;
  /** Sentence currently being spoken, as character offsets into `text` (-1 when unknown). */
  sentenceStart: number;
  sentenceEnd: number;
  /** Word currently being spoken (-1 when the browser gives no boundary events). */
  wordStart: number;
  wordEnd: number;
  /** Incremented for every word boundary; drives small motion cues (mouth, head bob). */
  pulse: number;
  /** True once the browser delivered at least one boundary event for this speech. */
  hasBoundaries: boolean;
}

export const SILENT: SpeechSnapshot = {
  text: "",
  sentenceStart: -1,
  sentenceEnd: -1,
  wordStart: -1,
  wordEnd: -1,
  pulse: 0,
  hasBoundaries: false,
};

export class SpeechStore {
  private snapshot: SpeechSnapshot = SILENT;
  private listeners = new Set<() => void>();

  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };

  getSnapshot = () => this.snapshot;

  set(patch: Partial<SpeechSnapshot>) {
    this.snapshot = { ...this.snapshot, ...patch };
    this.listeners.forEach((listener) => listener());
  }

  /** Back to silence; the pulse counter stays monotonic so animations never replay old values. */
  reset() {
    this.snapshot = { ...SILENT, pulse: this.snapshot.pulse };
    this.listeners.forEach((listener) => listener());
  }
}

export function useSpeechSnapshot(store: SpeechStore): SpeechSnapshot {
  return useSyncExternalStore(store.subscribe, store.getSnapshot, store.getSnapshot);
}

/** Split into sentences, keeping exact offsets so boundary events can be mapped back onto the full text. */
export function splitSentences(text: string): { text: string; offset: number }[] {
  const parts: { text: string; offset: number }[] = [];
  const pattern = /[^.!?]+[.!?]*\s*/g;
  let match: RegExpExecArray | null;
  while ((match = pattern.exec(text)) !== null) {
    if (match[0].trim()) parts.push({ text: match[0], offset: match.index });
    if (match[0].length === 0) pattern.lastIndex += 1;
  }
  return parts.length ? parts : [{ text, offset: 0 }];
}
