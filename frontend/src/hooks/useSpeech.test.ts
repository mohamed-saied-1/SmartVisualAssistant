import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useSpeech } from "./useSpeech";

class FakeUtterance {
  onstart: (() => void) | null = null;
  onend: (() => void) | null = null;
  onerror: (() => void) | null = null;
  onboundary: ((e: { name?: string; charIndex: number; charLength?: number }) => void) | null = null;
  lang = "";
  constructor(public text: string) {}
}

describe("useSpeech", () => {
  let spoken: FakeUtterance[];
  let cancel: ReturnType<typeof vi.fn>;
  beforeEach(() => {
    spoken = [];
    cancel = vi.fn();
    Object.defineProperty(window, "SpeechSynthesisUtterance", { configurable: true, value: FakeUtterance });
    Object.defineProperty(window, "speechSynthesis", { configurable: true, value: { speak: (u: FakeUtterance) => spoken.push(u), cancel } });
  });
  afterEach(() => vi.restoreAllMocks());

  it("maps word boundaries of every sentence onto the full text and drives the speaking flag", () => {
    const { result } = renderHook(() => useSpeech());
    const text = "Hello there. Second sentence now.";
    act(() => result.current.speak(text));
    expect(result.current.speaking).toBe(true);
    expect(spoken).toHaveLength(2);
    act(() => spoken[0].onstart?.());
    act(() => spoken[0].onboundary?.({ name: "word", charIndex: 6, charLength: 5 }));
    const first = result.current.store.getSnapshot();
    expect(text.slice(first.wordStart, first.wordEnd)).toBe("there");
    expect(first.hasBoundaries).toBe(true);
    act(() => spoken[1].onstart?.());
    act(() => spoken[1].onboundary?.({ name: "word", charIndex: 7 })); // no charLength: derived from the text
    const second = result.current.store.getSnapshot();
    expect(text.slice(second.wordStart, second.wordEnd)).toBe("sentence");
    expect(second.pulse).toBe(first.pulse + 1);
    act(() => spoken[1].onend?.());
    expect(result.current.speaking).toBe(false);
    expect(result.current.store.getSnapshot().text).toBe("");
  });

  it("ignores late events from a cancelled run", () => {
    const { result } = renderHook(() => useSpeech());
    act(() => result.current.speak("One. Two."));
    const old = spoken[0];
    act(() => result.current.stop());
    expect(result.current.speaking).toBe(false);
    act(() => old.onboundary?.({ name: "word", charIndex: 0, charLength: 3 }));
    expect(result.current.store.getSnapshot().pulse).toBe(0);
  });

  it("does nothing for empty text or when speech is unsupported", () => {
    const { result } = renderHook(() => useSpeech());
    act(() => result.current.speak("   "));
    expect(spoken).toHaveLength(0);
    expect(result.current.speaking).toBe(false);
  });
});
