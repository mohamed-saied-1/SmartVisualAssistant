import { useEffect, useState } from "react";

/** Re-renders every `everyMs` while `enabled` (used to detect stale detections). */
export function useNow(enabled: boolean, everyMs = 500): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!enabled) return;
    setNow(Date.now());
    const id = window.setInterval(() => setNow(Date.now()), everyMs);
    return () => window.clearInterval(id);
  }, [enabled, everyMs]);
  return now;
}
