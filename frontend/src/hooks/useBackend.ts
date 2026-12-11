import { useCallback, useEffect, useRef, useState } from "react";
import { ApiRequestError, getConfig, getHealth } from "../services/api";
import type { ConfigResponse, HealthResponse, UiProblem } from "../types";

/** Polls /api/health (cheap, never loads models) and reads /api/config once the API is up. */
export function useBackend() {
  const [health, setHealth] = useState<HealthResponse | null>(null);
  const [config, setConfig] = useState<ConfigResponse | null>(null);
  const [problem, setProblem] = useState<UiProblem | null>(null);
  const [checking, setChecking] = useState(true);
  const configLoaded = useRef(false);
  const live = useRef(true);

  const refresh = useCallback(async () => {
    try {
      const result = await getHealth();
      if (!live.current) return;
      setHealth(result);
      setProblem(null);
      if (!configLoaded.current) {
        configLoaded.current = true;
        getConfig().then((c) => live.current && setConfig(c)).catch(() => (configLoaded.current = false));
      }
    } catch (error) {
      if (!live.current) return;
      setHealth(null);
      setProblem(error instanceof ApiRequestError ? error.problem : { kind: "unknown", title: "Unexpected error", message: "Could not read API status." });
    } finally {
      if (live.current) setChecking(false);
    }
  }, []);

  useEffect(() => {
    live.current = true;
    void refresh();
    const id = window.setInterval(() => void refresh(), 8000);
    return () => {
      live.current = false;
      window.clearInterval(id);
    };
  }, [refresh]);

  return { health, config, problem, online: health !== null, checking, refresh };
}
