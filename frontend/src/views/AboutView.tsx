import { Activity, CheckCircle2, CircleAlert, CircleSlash, Info, RefreshCw } from "lucide-react";
import type { ReactNode } from "react";
import { PanelHeader } from "../components/PanelHeader";
import type { ComponentStatus, HealthResponse, UiProblem } from "../types";

function Row({ label, ok, text, detail }: { label: string; ok: boolean | null; text: string; detail?: string | null }) {
  const icon: ReactNode =
    ok === null ? <CircleSlash size={18} aria-hidden="true" /> : ok ? <CheckCircle2 size={18} aria-hidden="true" /> : <CircleAlert size={18} aria-hidden="true" />;
  return (
    <li className={`status-row ${ok === null ? "muted" : ok ? "ok" : "bad"}`}>
      {icon}
      <div>
        <strong>{label}</strong> <span className="state">{text}</span>
        {detail && <p className="muted-text small">{detail}</p>}
      </div>
    </li>
  );
}

const cap = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);
const comp = (c: ComponentStatus) => ({ ok: c.available, text: cap(c.state.replace(/_/g, " ")) });

export function AboutView({ health, problem, onRefresh }: { health: HealthResponse | null; problem: UiProblem | null; onRefresh: () => void }) {
  return (
    <div className="about area-wide">
      <section className="panel card" style={{ ["--i" as string]: 1 }}>
        <PanelHeader icon={<Activity size={28} />} title="System status" actions={<button type="button" className="pill-btn ghost" onClick={onRefresh}><RefreshCw size={18} aria-hidden="true" /> Re-check</button>} />
        {!health ? (
          <p className="empty">{problem ? `${problem.message} ${problem.hint ?? ""}` : "Checking…"}</p>
        ) : (
          <ul className="status-list">
            <Row label="Local API" ok text={`Online · v${health.version}`} />
            <Row label="Project config.yaml" ok={health.config.found} text={health.config.found ? "Found" : "Using defaults"} detail={health.config.note} />
            <Row label="YOLO detector" {...comp(health.detector)} detail={health.detector.message} />
            <Row label="BLIP captioner" {...comp(health.captioner)} detail={health.captioner.message} />
            <Row label="Caption NLP" ok text={cap(health.nlp.state)} detail={health.nlp.message} />
            <Row
              label="Device"
              ok
              text={health.device.resolved ?? `${health.device.requested} (resolved on first use)`}
              detail={health.device.note}
            />
            <Row label="Sample images" ok={health.samples_available > 0 ? true : null} text={health.samples_available ? `${health.samples_available} found` : "None"} />
          </ul>
        )}
      </section>
      <section className="panel card" style={{ ["--i" as string]: 2 }}>
        <PanelHeader icon={<Info size={28} />} title="How it works" />
        <ul className="plain">
          <li><strong>YOLO11n</strong> detects objects in each frame you send (about once per interval, one request at a time).</li>
          <li><strong>BLIP</strong> writes a caption only when you press Describe Scene / Take Snapshot, or when auto-describe is on. Captions are model-generated and unverified.</li>
          <li><strong>NLP + scene fusion</strong> compare the caption with the detections and keep their sources separate.</li>
          <li><strong>Privacy:</strong> video is never recorded or stored; single frames go only to the API on this computer. Speech uses your browser&apos;s built-in voices.</li>
          <li><strong>Camera lifecycle:</strong> leaving the Live Camera page stops the camera.</li>
        </ul>
      </section>
    </div>
  );
}
