import { RotateCcw, X } from "lucide-react";
import { useEffect, useRef } from "react";
import { MAX_INTERVAL_MS, MIN_INTERVAL_MS } from "../constants";
import type { LiveSettings } from "../types";

interface Props {
  open: boolean;
  settings: LiveSettings;
  onChange: (patch: Partial<LiveSettings>) => void;
  onReset: () => void;
  onClose: () => void;
}

export function SettingsDrawer({ open, settings, onChange, onReset, onClose }: Props) {
  const closeRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!open) return;
    closeRef.current?.focus();
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);
  if (!open) return null;
  return (
    <div className="drawer-backdrop" onClick={onClose}>
      <aside className="drawer panel" role="dialog" aria-modal="true" aria-labelledby="settings-title" onClick={(e) => e.stopPropagation()}>
        <div className="ph-head">
          <h3 id="settings-title">Live settings</h3>
          <button ref={closeRef} type="button" className="round-btn small" onClick={onClose} aria-label="Close settings">
            <X size={18} />
          </button>
        </div>
        <label className="field">
          <span>Detection interval: <strong>{(settings.intervalMs / 1000).toFixed(1)} s</strong></span>
          <input type="range" min={MIN_INTERVAL_MS} max={MAX_INTERVAL_MS} step={100} value={settings.intervalMs} onChange={(e) => onChange({ intervalMs: Number(e.target.value) })} />
          <small>One frame at a time. If the API is slower than this, frames are skipped, never queued.</small>
        </label>
        <label className="field">
          <span>Frame width sent to the API</span>
          <select value={settings.frameMaxWidth} onChange={(e) => onChange({ frameMaxWidth: Number(e.target.value) })}>
            {[640, 800, 960].map((w) => <option key={w} value={w}>{w} px</option>)}
          </select>
          <small>Smaller is faster. Boxes are scaled back to the video automatically.</small>
        </label>
        <label className="field">
          <span>JPEG quality: <strong>{Math.round(settings.jpegQuality * 100)}%</strong></span>
          <input type="range" min={0.5} max={0.9} step={0.05} value={settings.jpegQuality} onChange={(e) => onChange({ jpegQuality: Number(e.target.value) })} />
        </label>
        <label className="field check">
          <input type="checkbox" checked={settings.autoDescribe} onChange={(e) => onChange({ autoDescribe: e.target.checked })} />
          <span>Auto-describe with BLIP while the camera runs</span>
          <small>Off by default. BLIP is heavy, so it runs at most once per interval below and never overlaps other requests.</small>
        </label>
        <label className="field">
          <span>Auto-describe every: <strong>{Math.round(settings.autoDescribeIntervalMs / 1000)} s</strong></span>
          <input type="range" min={8000} max={30000} step={1000} value={Math.min(settings.autoDescribeIntervalMs, 30000)} disabled={!settings.autoDescribe} onChange={(e) => onChange({ autoDescribeIntervalMs: Number(e.target.value) })} />
        </label>
        <button type="button" className="pill-btn ghost" onClick={onReset}>
          <RotateCcw size={16} aria-hidden="true" /> Reset to defaults
        </button>
        <p className="muted-text small">Settings are remembered in this browser only.</p>
      </aside>
    </div>
  );
}
