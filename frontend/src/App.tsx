import { useCallback, useState } from "react";
import { AssistantDock } from "./components/AssistantDock";
import { BackgroundFX } from "./components/BackgroundFX";
import { Header } from "./components/Header";
import { ProblemBanner } from "./components/ProblemBanner";
import { SettingsDrawer } from "./components/SettingsDrawer";
import { NavPanel } from "./components/Sidebar";
import type { NavId } from "./components/Sidebar";
import { AssistantReportProvider } from "./context/assistant";
import type { AssistantStatus } from "./context/assistant";
import { useBackend } from "./hooks/useBackend";
import { useSettings } from "./hooks/useSettings";
import { useSpeech } from "./hooks/useSpeech";
import { AboutView } from "./views/AboutView";
import { GalleryView } from "./views/GalleryView";
import { ImageView } from "./views/ImageView";
import type { IncomingSample } from "./views/ImageView";
import { LiveView } from "./views/LiveView";

export default function App() {
  const [nav, setNav] = useState<NavId>("home");
  const [focusToken, setFocusToken] = useState(0);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [incoming, setIncoming] = useState<IncomingSample | null>(null);
  const [assistant, setAssistant] = useState<AssistantStatus | null>(null);
  const backend = useBackend();
  const { settings, update, reset } = useSettings(backend.config);
  const speech = useSpeech();
  const { health } = backend;
  const detectorMissing = health !== null && !health.detector.available;

  const view = nav === "home" || nav === "camera" ? "live" : nav;
  const changeNav = (id: NavId) => {
    speech.stop();
    setNav(id);
    if (id === "camera") setFocusToken((n) => n + 1);
  };
  const pickSample = useCallback((id: number, name: string) => {
    setIncoming({ id, name });
    setNav("upload");
  }, []);
  const clearIncoming = useCallback(() => setIncoming(null), []);

  const globalProblem = backend.problem && !backend.checking
    ? "I can't reach my local API right now. Start it, then press Check again."
    : detectorMissing
      ? "My YOLO checkpoint isn't in place yet. The banner shows the exact path."
      : null;
  const busy = speech.speaking || assistant?.phase === "describing" || assistant?.phase === "analyzing";

  return (
    <AssistantReportProvider value={setAssistant}>
      <BackgroundFX />
      <div className="shell">
        <Header online={backend.online} checking={backend.checking} degraded={detectorMissing} busy={busy} onOpenSettings={() => setSettingsOpen(true)} />
        {!backend.checking && backend.problem && (
          <ProblemBanner problem={backend.problem} actions={<button type="button" className="pill-btn ghost" onClick={() => void backend.refresh()}>Check again</button>} />
        )}
        {detectorMissing && health && (
          <ProblemBanner
            problem={{
              kind: "detector_missing",
              title: health.detector.state === "missing" ? "YOLO checkpoint not found" : "Object detection is not ready",
              message: health.detector.message,
              hint:
                health.detector.state === "missing"
                  ? "Place yolo11n.pt at that exact path (or update models.detector in config.yaml), then press Re-check. Nothing is downloaded automatically."
                  : "Start the API from the Python environment that has the project requirements installed.",
            }}
            actions={<button type="button" className="pill-btn ghost" onClick={() => void backend.refresh()}>Re-check</button>}
          />
        )}
        <main className="dash">
          <aside className="area-left">
            <NavPanel active={nav} onChange={changeNav} />
            <AssistantDock speech={speech} status={assistant} globalProblem={globalProblem} />
          </aside>
          {view === "live" && <LiveView settings={settings} onSettings={update} health={health} speech={speech} onNavigate={changeNav} focusToken={focusToken} />}
          {view === "upload" && <ImageView settings={settings} onSettings={update} health={health} speech={speech} incoming={incoming} onIncomingConsumed={clearIncoming} />}
          {view === "gallery" && <GalleryView onPick={pickSample} />}
          {view === "about" && <AboutView health={health} problem={backend.problem} onRefresh={() => void backend.refresh()} />}
        </main>
      </div>
      <SettingsDrawer open={settingsOpen} settings={settings} onChange={update} onReset={reset} onClose={() => setSettingsOpen(false)} />
    </AssistantReportProvider>
  );
}
