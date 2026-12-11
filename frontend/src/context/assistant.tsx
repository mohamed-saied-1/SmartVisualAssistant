import { createContext, useContext, useEffect, useRef } from "react";

/** What the active page tells the robot. Every message is derived from real app state, never invented. */
export interface AssistantStatus {
  phase: "idle" | "starting" | "waiting" | "analyzing" | "describing" | "result" | "error";
  message?: string;
  /** Called when the user clicks the robot ("describe what you see"). */
  onAsk?: () => void;
}

type Report = (status: AssistantStatus | null) => void;
const AssistantContext = createContext<Report>(() => undefined);
export const AssistantReportProvider = AssistantContext.Provider;

export function useReportAssistant(status: AssistantStatus | null) {
  const report = useContext(AssistantContext);
  const askRef = useRef(status?.onAsk);
  askRef.current = status?.onAsk;
  const hasAsk = !!status?.onAsk;
  const key = status ? `${status.phase}|${status.message ?? ""}` : "";
  useEffect(() => {
    if (!key) {
      report(null);
      return;
    }
    const [phase, ...rest] = key.split("|");
    report({
      phase: phase as AssistantStatus["phase"],
      message: rest.join("|") || undefined,
      onAsk: hasAsk ? () => askRef.current?.() : undefined,
    });
    return () => report(null);
  }, [key, hasAsk, report]);
}
