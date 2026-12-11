import { Settings } from "lucide-react";
import { Logo, SparkIcon, Waveform } from "./Brand";

interface Props {
  online: boolean;
  checking: boolean;
  degraded: boolean;
  /** Speech or a caption/upload analysis is genuinely running. */
  busy: boolean;
  onOpenSettings: () => void;
}

export function Header({ online, checking, degraded, busy, onOpenSettings }: Props) {
  const label = checking ? "Checking…" : !online ? "Offline" : degraded ? "Setup needed" : "Online";
  const tone = checking ? "warn" : !online ? "bad" : degraded ? "warn" : "ok";
  return (
    <header className="top">
      <div className="brand">
        <Logo size={72} />
        <div>
          <h1>Smart Visual Assistant</h1>
          <p>See <i>•</i> Understand <i>•</i> Describe</p>
        </div>
      </div>
      <div className="headline">
        <SparkIcon size={38} />
        <div className="headline-text">
          <h2>Real-Time AI Vision Analysis</h2>
          <p>Powered by YOLO <i>•</i> BLIP <i>•</i> NLP</p>
        </div>
        <Waveform active={busy} className="headline-wave" />
      </div>
      <div className="top-right">
        <div className={`status-pill ${tone}`} role="status" aria-label={`API status: ${label}`}>
          <span className="dot" aria-hidden="true" />
          <span>{label}</span>
        </div>
        <button type="button" className="round-btn" onClick={onOpenSettings} aria-label="Open settings" title="Settings">
          <Settings size={22} />
        </button>
      </div>
    </header>
  );
}
