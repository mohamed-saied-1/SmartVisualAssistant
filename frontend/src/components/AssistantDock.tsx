import { useEffect, useMemo, useRef } from "react";
import { useSpeechSnapshot } from "../lib/speechStore";
import type { useSpeech } from "../hooks/useSpeech";
import type { AssistantStatus } from "../context/assistant";
import { HighlightedText } from "./HighlightedText";
import { RobotMascot } from "./RobotMascot";
import type { RobotMood } from "./RobotMascot";

const GREETING = "Hi! I'm your Smart Visual Assistant. Ask me to describe what I see!";

interface Props {
  speech: ReturnType<typeof useSpeech>;
  status: AssistantStatus | null;
  /** Problems that apply to every page (API offline, YOLO checkpoint missing). */
  globalProblem: string | null;
}

/** Robot + speech bubble. Everything the bubble says comes from real state; speech is real browser TTS. */
export function AssistantDock({ speech, status, globalProblem }: Props) {
  const snap = useSpeechSnapshot(speech.store);
  const speaking = speech.speaking;
  const bubbleRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const bubble = bubbleRef.current;
    const word = bubble?.querySelector<HTMLElement>(".hl-word");
    if (bubble && word) bubble.scrollTop = Math.max(0, word.offsetTop - bubble.clientHeight / 2);
  }, [snap.wordStart]);

  const mood: RobotMood = speaking
    ? "speaking"
    : globalProblem || status?.phase === "error"
      ? "alert"
      : status && ["starting", "waiting", "analyzing", "describing"].includes(status.phase)
        ? "thinking"
        : "idle";

  const message = useMemo(() => globalProblem ?? status?.message ?? null, [globalProblem, status?.message]);

  const onClick = () => {
    if (speaking) speech.stop();
    else if (status?.onAsk && !globalProblem) status.onAsk();
    else speech.speak(GREETING);
  };

  const label = speaking
    ? "Assistant is speaking. Activate to stop."
    : "Assistant. Activate and it will describe what it sees.";

  return (
    <div className="dock" data-mood={mood}>
      <div ref={bubbleRef} className="bubble" role="status" aria-live={speaking ? "off" : "polite"}>
        {speaking ? (
          <span aria-hidden="true">
            <HighlightedText
              text={snap.text}
              sentenceStart={snap.sentenceStart}
              sentenceEnd={snap.sentenceEnd}
              wordStart={snap.wordStart}
              wordEnd={snap.wordEnd}
            />
          </span>
        ) : message ? (
          message
        ) : (
          <>
            Hi! I&apos;m your Smart Visual Assistant <span className="wave-emoji" aria-hidden="true">👋</span> Ask me to describe what I see!
          </>
        )}
      </div>
      <RobotMascot mood={mood} pulse={snap.pulse} hasBoundaries={snap.hasBoundaries} onClick={onClick} label={label} />
    </div>
  );
}
