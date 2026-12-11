import { useEffect, useId, useRef, useState } from "react";

export type RobotMood = "idle" | "speaking" | "thinking" | "alert";

interface Props {
  mood: RobotMood;
  /** Word-boundary counter from the speech store (each change = one spoken word). */
  pulse: number;
  hasBoundaries: boolean;
  onClick: () => void;
  label: string;
}

/**
 * Original vector mascot: white helmet, dark visor with glowing cyan eyes, headphone rings,
 * antennae, glowing chest core and two expressive arms. Motion is CSS-only (transform/opacity):
 * idle float + blink + wave, eyes that follow the cursor, thinking scan, and speech-driven
 * mouth / head bob / arm gestures / sound arcs that follow the spoken words.
 */
export function RobotMascot({ mood, pulse, hasBoundaries, onClick, label }: Props) {
  const uid = useId().replace(/:/g, "");
  const root = useRef<HTMLButtonElement>(null);
  const [fallback, setFallback] = useState(false);
  const speaking = mood === "speaking";

  // Some browser voices never emit word boundaries; then loop the mouth instead of syncing it.
  useEffect(() => {
    setFallback(false);
    if (!speaking || hasBoundaries) return;
    const id = window.setTimeout(() => setFallback(true), 700);
    return () => window.clearTimeout(id);
  }, [speaking, hasBoundaries]);

  // Eyes follow the cursor (throttled with rAF; direct style writes, no React renders).
  useEffect(() => {
    const element = root.current;
    if (!element || window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return;
    let frame = 0;
    let x = 0;
    let y = 0;
    const apply = () => {
      frame = 0;
      const rect = element.getBoundingClientRect();
      const dx = (x - (rect.left + rect.width / 2)) / Math.max(240, window.innerWidth / 2);
      const dy = (y - (rect.top + rect.height * 0.3)) / Math.max(240, window.innerHeight / 2);
      element.style.setProperty("--ex", `${Math.max(-1, Math.min(1, dx)) * 5}px`);
      element.style.setProperty("--ey", `${Math.max(-1, Math.min(1, dy)) * 3.5}px`);
    };
    const move = (event: PointerEvent) => {
      x = event.clientX;
      y = event.clientY;
      if (!frame) frame = requestAnimationFrame(apply);
    };
    window.addEventListener("pointermove", move, { passive: true });
    return () => {
      window.removeEventListener("pointermove", move);
      if (frame) cancelAnimationFrame(frame);
    };
  }, []);

  const phase = pulse % 2 === 0 ? "a" : "b";
  const g = (name: string) => `url(#${uid}${name})`;

  return (
    <button
      ref={root}
      type="button"
      className={`robot${fallback ? " loop" : ""}`}
      data-mood={mood}
      data-phase={phase}
      onClick={onClick}
      aria-label={label}
      title={label}
    >
      <svg viewBox="0 0 270 290" role="img" aria-hidden="true" focusable="false">
        <defs>
          <linearGradient id={`${uid}body`} x1="0" y1="0" x2="0.9" y2="1">
            <stop offset="0" stopColor="#ffffff" />
            <stop offset="0.5" stopColor="#e8f0ff" />
            <stop offset="1" stopColor="#9db8ff" />
          </linearGradient>
          <linearGradient id={`${uid}shade`} x1="0" x2="1">
            <stop offset="0" stopColor="#4a63d8" stopOpacity="0" />
            <stop offset="1" stopColor="#3a4fcf" stopOpacity="0.55" />
          </linearGradient>
          <linearGradient id={`${uid}visor`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#101b66" />
            <stop offset="1" stopColor="#040a2b" />
          </linearGradient>
          <linearGradient id={`${uid}edge`} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor="#35e0ff" />
            <stop offset="1" stopColor="#8b5cf6" />
          </linearGradient>
          <radialGradient id={`${uid}eye`}>
            <stop offset="0" stopColor="#ffffff" />
            <stop offset="0.42" stopColor="#97f3ff" />
            <stop offset="1" stopColor="#18d2ff" />
          </radialGradient>
          <radialGradient id={`${uid}eyeAlert`}>
            <stop offset="0" stopColor="#fff6d6" />
            <stop offset="0.45" stopColor="#ffd37a" />
            <stop offset="1" stopColor="#ff9f2e" />
          </radialGradient>
          <radialGradient id={`${uid}glow`}>
            <stop offset="0" stopColor="#22e0ff" stopOpacity="0.6" />
            <stop offset="1" stopColor="#22e0ff" stopOpacity="0" />
          </radialGradient>
          <radialGradient id={`${uid}ground`}>
            <stop offset="0" stopColor="#35b8ff" stopOpacity="0.65" />
            <stop offset="1" stopColor="#35b8ff" stopOpacity="0" />
          </radialGradient>
          <linearGradient id={`${uid}joint`} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor="#a9bcff" />
            <stop offset="1" stopColor="#4a63e6" />
          </linearGradient>
        </defs>

        <ellipse className="rb-ground" cx="125" cy="272" rx="92" ry="13" fill={g("ground")} />

        <g className="rb-float">
          {/* left arm (viewer's left): raised, waves */}
          <g className="rb-armL">
            <path d="M88 188 L52 203 L40 160" fill="none" stroke={g("body")} strokeWidth="15" strokeLinecap="round" strokeLinejoin="round" />
            <path d="M88 188 L52 203 L40 160" fill="none" stroke="#7d93ee" strokeOpacity=".35" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" transform="translate(2 3)" />
            <circle cx="52" cy="203" r="8" fill={g("joint")} />
            <circle cx="39" cy="153" r="12.5" fill={g("body")} stroke="#c7d6ff" strokeWidth="1" />
            <ellipse cx="27" cy="150" rx="5" ry="8" fill={g("body")} transform="rotate(-18 27 150)" />
          </g>

          {/* torso */}
          <path d="M76 160 C70 216 90 255 125 255 C160 255 180 216 174 160 C152 146 98 146 76 160 Z" fill={g("body")} stroke="#fff" strokeOpacity=".8" />
          <path d="M76 160 C70 216 90 255 125 255 C160 255 180 216 174 160 C152 146 98 146 76 160 Z" fill={g("shade")} />
          <path d="M92 166 Q100 156 118 154" fill="none" stroke="#fff" strokeWidth="3" strokeLinecap="round" opacity=".8" />
          <circle className="rb-core-glow" cx="125" cy="214" r="30" fill={g("glow")} />
          <circle cx="125" cy="214" r="18" fill="#0a1450" stroke={g("edge")} strokeWidth="2.6" />
          <circle className="rb-ring" cx="125" cy="214" r="13.5" fill="none" stroke="#35e0ff" strokeWidth="1.4" strokeDasharray="5 6" />
          <circle className="rb-core" cx="125" cy="214" r="8" fill={g("eye")} />
          <rect x="105" y="141" width="40" height="17" rx="8.5" fill="#1d2c8a" stroke="#4b63e6" strokeWidth="1" />

          {/* right arm (viewer's right): extended, points toward the speech bubble */}
          <g className="rb-armR">
            <path d="M162 188 L198 202 L236 186" fill="none" stroke={g("body")} strokeWidth="15" strokeLinecap="round" strokeLinejoin="round" />
            <path d="M162 188 L198 202 L236 186" fill="none" stroke="#7d93ee" strokeOpacity=".35" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" transform="translate(1 3)" />
            <circle cx="198" cy="202" r="8" fill={g("joint")} />
            <circle cx="241" cy="184" r="12.5" fill={g("body")} stroke="#c7d6ff" strokeWidth="1" />
            <rect x="246" y="179" width="20" height="7" rx="3.5" fill={g("body")} stroke="#c7d6ff" strokeWidth=".8" transform="rotate(-8 246 182)" />
          </g>
          <circle cx="86" cy="181" r="11" fill={g("joint")} />
          <circle cx="164" cy="181" r="11" fill={g("joint")} />

          {/* head */}
          <g className="rb-head">
            <path d="M60 80 C60 24 190 24 190 80" fill="none" stroke={g("body")} strokeWidth="8" strokeLinecap="round" />
            <g className="rb-ant rb-antL"><path d="M96 54 L90 30" stroke="#d3e1ff" strokeWidth="4" strokeLinecap="round" /><circle className="rb-bulb" cx="89" cy="25" r="5.5" fill="#35e0ff" /></g>
            <g className="rb-ant rb-antR"><path d="M154 54 L160 30" stroke="#d3e1ff" strokeWidth="4" strokeLinecap="round" /><circle className="rb-bulb b2" cx="161" cy="25" r="5.5" fill="#9b7bff" /></g>

            {/* headphone cups */}
            <ellipse cx="50" cy="102" rx="16" ry="28" fill={g("body")} stroke="#fff" strokeOpacity=".7" />
            <ellipse cx="50" cy="102" rx="9.5" ry="19" fill="#0b1450" stroke="#35e0ff" strokeWidth="3" />
            <ellipse className="rb-ear" cx="50" cy="102" rx="4.5" ry="12" fill="#35e0ff" />
            <ellipse cx="200" cy="102" rx="16" ry="28" fill={g("body")} stroke="#fff" strokeOpacity=".7" />
            <ellipse cx="200" cy="102" rx="9.5" ry="19" fill="#0b1450" stroke="#35e0ff" strokeWidth="3" />
            <ellipse className="rb-ear" cx="200" cy="102" rx="4.5" ry="12" fill="#35e0ff" />

            {/* shell */}
            <rect x="60" y="48" width="130" height="108" rx="52" fill={g("body")} stroke="#fff" strokeOpacity=".85" />
            <rect x="60" y="48" width="130" height="108" rx="52" fill={g("shade")} opacity=".7" />
            <path d="M74 76 Q80 58 104 52" fill="none" stroke="#fff" strokeWidth="3.4" strokeLinecap="round" opacity=".9" />

            {/* visor */}
            <rect x="72" y="64" width="106" height="76" rx="36" fill={g("visor")} stroke={g("edge")} strokeWidth="2.6" />
            <path d="M86 72 Q108 66 140 70 L120 130 Q92 132 82 110 Z" fill="#6f8bff" opacity=".1" />
            <g className="rb-look">
              <g className="rb-eyes">
                <g className="rb-eyeset ok">
                  <ellipse cx="101" cy="99" rx="21" ry="23" fill={g("glow")} />
                  <ellipse cx="149" cy="99" rx="21" ry="23" fill={g("glow")} />
                  <ellipse cx="101" cy="99" rx="12" ry="14.5" fill={g("eye")} />
                  <ellipse cx="149" cy="99" rx="12" ry="14.5" fill={g("eye")} />
                  <ellipse cx="97" cy="93" rx="3.4" ry="4.4" fill="#fff" opacity=".9" />
                  <ellipse cx="145" cy="93" rx="3.4" ry="4.4" fill="#fff" opacity=".9" />
                </g>
                <g className="rb-eyeset warn">
                  <ellipse cx="101" cy="99" rx="12" ry="14.5" fill={g("eyeAlert")} />
                  <ellipse cx="149" cy="99" rx="12" ry="14.5" fill={g("eyeAlert")} />
                </g>
              </g>
              <rect className="rb-mouth" x="111" y="122" width="28" height="7" rx="3.5" fill="#35e0ff" />
            </g>
          </g>

          {/* sound arcs, only visible while speaking */}
          <g className="rb-arcs" fill="none" stroke="#35e0ff" strokeLinecap="round">
            <path className="a1" d="M222 96 Q232 102 222 108" strokeWidth="3" />
            <path className="a2" d="M230 88 Q246 102 230 116" strokeWidth="2.6" />
            <path className="a3" d="M238 80 Q260 102 238 124" strokeWidth="2.2" />
          </g>
        </g>
      </svg>
    </button>
  );
}
