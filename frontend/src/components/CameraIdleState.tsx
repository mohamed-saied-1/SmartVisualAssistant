import type { ReactNode } from "react";

interface Props {
  /** "starting" = waiting for the browser permission prompt; "error" = actionable problem panel. */
  state: "off" | "starting" | "error";
  title: string;
  text: string;
  children?: ReactNode;
}

const BLADES = Array.from({ length: 6 }, (_, i) => i * 60);

/** Designed camera-off / starting state: scanning aperture lens with a small robot face peeking out. */
export function CameraIdleState({ state, title, text, children }: Props) {
  return (
    <div className={`idle ${state}`}>
      <div className="lens" aria-hidden="true">
        <svg viewBox="0 0 300 300">
          <defs>
            <linearGradient id="lensRing" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0" stopColor="#35e0ff" />
              <stop offset="1" stopColor="#8b5cf6" />
            </linearGradient>
            <radialGradient id="lensCore" cx="0.5" cy="0.45" r="0.6">
              <stop offset="0" stopColor="#2a3fc8" />
              <stop offset="1" stopColor="#070d3a" />
            </radialGradient>
            <radialGradient id="lensEye">
              <stop offset="0" stopColor="#fff" />
              <stop offset="0.45" stopColor="#8ff1ff" />
              <stop offset="1" stopColor="#19d3ff" />
            </radialGradient>
            <linearGradient id="blade" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0" stopColor="#35e0ff" stopOpacity=".5" />
              <stop offset="1" stopColor="#8b5cf6" stopOpacity=".12" />
            </linearGradient>
          </defs>
          <g className="lens-ring r1"><circle cx="150" cy="150" r="142" fill="none" stroke="url(#lensRing)" strokeWidth="2" strokeDasharray="2 10" /></g>
          <g className="lens-ring r2"><circle cx="150" cy="150" r="124" fill="none" stroke="url(#lensRing)" strokeWidth="3" strokeDasharray="90 40 30 60" strokeLinecap="round" /></g>
          <circle cx="150" cy="150" r="104" fill="url(#lensCore)" stroke="url(#lensRing)" strokeWidth="2.4" />
          <g className="lens-blades">
            {BLADES.map((a) => (
              <path key={a} d="M150 150 L150 56 L214 82 Z" fill="url(#blade)" stroke="#35e0ff" strokeOpacity=".35" strokeWidth="1" transform={`rotate(${a} 150 150)`} />
            ))}
          </g>
          <circle cx="150" cy="150" r="62" fill="#050a2e" stroke="url(#lensRing)" strokeWidth="2" />
          <g className="lens-bot">
            <rect x="106" y="124" width="88" height="56" rx="26" fill="#070f4a" stroke="url(#lensRing)" strokeWidth="2.4" />
            <g className="lens-eyes">
              <ellipse cx="130" cy="150" rx="9" ry="11" fill="url(#lensEye)" />
              <ellipse cx="170" cy="150" rx="9" ry="11" fill="url(#lensEye)" />
            </g>
            <path d="M138 168 Q150 176 162 168" fill="none" stroke="#35e0ff" strokeWidth="2.4" strokeLinecap="round" opacity=".9" />
            <circle cx="98" cy="152" r="6" fill="#35e0ff" opacity=".9" />
            <circle cx="202" cy="152" r="6" fill="#9b7bff" opacity=".9" />
          </g>
          <path className="lens-arc" d="M150 28 A122 122 0 0 1 272 150" fill="none" stroke="#35e0ff" strokeWidth="4" strokeLinecap="round" />
        </svg>
        <span className="lens-scan" />
      </div>
      <h4>{title}</h4>
      <p>{text}</p>
      {children}
    </div>
  );
}
