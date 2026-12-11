import { describe, expect, it, vi } from "vitest";
import { SpeechStore, splitSentences } from "./speechStore";

describe("splitSentences", () => {
  it("keeps exact offsets so word boundaries map back onto the full text", () => {
    const text = "BLIP caption: a laptop. Detected objects: 1 cup, 1 laptop.";
    const parts = splitSentences(text);
    expect(parts).toHaveLength(2);
    for (const part of parts) expect(text.slice(part.offset, part.offset + part.text.length)).toBe(part.text);
    expect(parts[1].offset).toBe(text.indexOf("Detected"));
  });
  it("falls back to one chunk for text without terminal punctuation", () => {
    expect(splitSentences("no punctuation here")).toEqual([{ text: "no punctuation here", offset: 0 }]);
  });
});

describe("SpeechStore", () => {
  it("notifies subscribers and keeps the pulse counter monotonic across resets", () => {
    const store = new SpeechStore();
    const listener = vi.fn();
    const unsubscribe = store.subscribe(listener);
    store.set({ text: "hi", pulse: 3, wordStart: 0, wordEnd: 2 });
    store.reset();
    expect(store.getSnapshot()).toMatchObject({ text: "", wordStart: -1, pulse: 3, hasBoundaries: false });
    expect(listener).toHaveBeenCalledTimes(2);
    unsubscribe();
    store.set({ pulse: 4 });
    expect(listener).toHaveBeenCalledTimes(2);
  });
});
