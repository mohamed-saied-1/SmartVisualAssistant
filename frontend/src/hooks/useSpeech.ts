import { useCallback, useEffect, useRef, useState } from "react";
import { SpeechStore, splitSentences } from "../lib/speechStore";

/**
 * Browser-native speech (window.speechSynthesis). No cloud or paid TTS.
 * `store` carries live word/sentence progress for the robot and the highlighted text.
 */
export function useSpeech() {
  const supported =
    typeof window !== "undefined" && "speechSynthesis" in window && "SpeechSynthesisUtterance" in window;
  const [speaking, setSpeaking] = useState(false);
  const [store] = useState(() => new SpeechStore());
  const queue = useRef<SpeechSynthesisUtterance[]>([]);
  const run = useRef(0);

  const stop = useCallback(() => {
    if (!supported) return;
    run.current += 1; // late events from the cancelled run are ignored
    queue.current = [];
    window.speechSynthesis.cancel();
    store.reset();
    setSpeaking(false);
  }, [store, supported]);

  const speak = useCallback(
    (text: string) => {
      if (!supported || !text.trim()) return;
      run.current += 1;
      const id = run.current;
      window.speechSynthesis.cancel();
      const parts = splitSentences(text);
      store.reset();
      store.set({ text });
      const finish = () => {
        if (id !== run.current) return;
        queue.current = [];
        store.reset();
        setSpeaking(false);
      };
      const utterances = parts.map((part, index) => {
        const utterance = new SpeechSynthesisUtterance(part.text);
        utterance.lang = document.documentElement.lang || "en-US";
        utterance.onstart = () => {
          if (id === run.current) store.set({ sentenceStart: part.offset, sentenceEnd: part.offset + part.text.length });
        };
        utterance.onboundary = (event) => {
          if (id !== run.current || (event.name && event.name !== "word")) return;
          const start = part.offset + event.charIndex;
          const length = event.charLength || /^\S+/.exec(text.slice(start))?.[0].length || 1;
          store.set({ wordStart: start, wordEnd: start + length, pulse: store.getSnapshot().pulse + 1, hasBoundaries: true });
        };
        utterance.onend = () => {
          if (index === parts.length - 1) finish();
        };
        utterance.onerror = finish;
        return utterance;
      });
      queue.current = utterances; // keep references so they are not garbage-collected mid-speech
      setSpeaking(true);
      utterances.forEach((utterance) => window.speechSynthesis.speak(utterance));
    },
    [store, supported],
  );

  useEffect(
    () => () => {
      if (supported) window.speechSynthesis.cancel();
    },
    [supported],
  );

  return { supported, speaking, speak, stop, store };
}
