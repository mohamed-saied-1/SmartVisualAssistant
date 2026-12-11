import { useMemo } from "react";
import { AmbientWaves } from "./AmbientWaves";

const SHARDS = [
  { left: "27%", top: "5%", size: 44, delay: "0s", dur: "13s", hue: "cyan" },
  { left: "75%", top: "3%", size: 52, delay: "-4s", dur: "16s", hue: "violet" },
  { left: "19.5%", top: "40%", size: 34, delay: "-2s", dur: "11s", hue: "violet" },
  { left: "21.5%", top: "47%", size: 22, delay: "-7s", dur: "14s", hue: "cyan" },
  { left: "93%", top: "46%", size: 28, delay: "-5s", dur: "15s", hue: "cyan" },
];

function Shard({ hue }: { hue: string }) {
  const stroke = hue === "cyan" ? "#35dcff" : "#9b7bff";
  return (
    <svg viewBox="0 0 60 60" width="100%" height="100%">
      <polygon points="30,3 54,18 54,42 30,57 6,42 6,18" fill="rgba(60,90,255,.12)" stroke={stroke} strokeWidth="1.6" />
      <polyline points="6,18 30,32 54,18" fill="none" stroke={stroke} strokeWidth="1.2" opacity=".8" />
      <line x1="30" y1="32" x2="30" y2="57" stroke={stroke} strokeWidth="1.2" opacity=".8" />
      <polygon points="30,3 54,18 30,32 6,18" fill={stroke} opacity=".16" />
    </svg>
  );
}

/** Layered atmosphere: auroras, light beams, orbits, crystals, waves, particles. Compositor-only motion. */
export function BackgroundFX() {
  const particles = useMemo(
    () =>
      Array.from({ length: 38 }, (_, i) => {
        const r = (n: number) => {
          const x = Math.sin((i + 1) * 12.9898 + n * 78.233) * 43758.5453;
          return x - Math.floor(x);
        };
        const colors = ["#35dcff", "#9b7bff", "#ffffff", "#ff6bd6", "#35dcff"];
        return {
          left: `${(r(1) * 100).toFixed(1)}%`,
          top: `${(r(2) * 100).toFixed(1)}%`,
          size: 2 + Math.round(r(3) * 3.2),
          dur: `${(14 + r(4) * 22).toFixed(1)}s`,
          delay: `${(-r(5) * 30).toFixed(1)}s`,
          dx: `${Math.round((r(6) - 0.5) * 120)}px`,
          dy: `${-Math.round(40 + r(7) * 160)}px`,
          color: colors[i % colors.length],
          twinkle: i % 3 === 0,
        };
      }),
    [],
  );
  return (
    <div className="fx" aria-hidden="true">
      <div className="fx-aurora a1" />
      <div className="fx-aurora a2" />
      <div className="fx-aurora a3" />
      <div className="fx-aurora a4" />
      <div className="fx-beam b1" />
      <div className="fx-beam b2" />
      <div className="fx-beam b3" />
      <svg className="fx-orbits" viewBox="0 0 1000 1000">
        <defs>
          <linearGradient id="orbG" x1="0" x2="1">
            <stop offset="0" stopColor="#35dcff" stopOpacity="0" />
            <stop offset="0.5" stopColor="#35dcff" />
            <stop offset="1" stopColor="#9b7bff" stopOpacity="0" />
          </linearGradient>
        </defs>
        <g className="orbit o1"><ellipse cx="500" cy="500" rx="470" ry="190" fill="none" stroke="url(#orbG)" strokeWidth="1.6" /></g>
        <g className="orbit o2"><ellipse cx="500" cy="500" rx="400" ry="260" fill="none" stroke="url(#orbG)" strokeWidth="1.2" /></g>
        <g className="orbit o3"><circle cx="500" cy="500" r="330" fill="none" stroke="url(#orbG)" strokeWidth="1" strokeDasharray="4 14" /></g>
      </svg>
      <div className="fx-grid" />
      <AmbientWaves />
      {SHARDS.map((s, i) => (
        <div key={i} className="fx-shard" style={{ left: s.left, top: s.top, width: s.size, height: s.size, animationDelay: s.delay, animationDuration: s.dur }}>
          <Shard hue={s.hue} />
        </div>
      ))}
      {particles.map((p, i) => (
        <span
          key={i}
          className={`fx-dot${p.twinkle ? " twinkle" : ""}`}
          style={{
            left: p.left, top: p.top, width: p.size, height: p.size, background: p.color, boxShadow: `0 0 ${p.size * 3}px ${p.color}`,
            animationDuration: p.dur, animationDelay: p.delay, ["--dx" as string]: p.dx, ["--dy" as string]: p.dy,
          }}
        />
      ))}
    </div>
  );
}
