import { useId } from "react";

/** Glowing brand orb: gradient ring, dark visor with two cyan eyes (same character as the mascot). */
export function Logo({ size = 64 }: { size?: number }) {
  const id = useId().replace(/:/g, "");
  return (
    <span className="logo" style={{ width: size, height: size }}>
      <svg width={size} height={size} viewBox="0 0 80 80" role="img" aria-label="Smart Visual Assistant logo">
        <defs>
          <linearGradient id={`${id}r`} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor="#25d3ff" />
            <stop offset="0.55" stopColor="#4a6bff" />
            <stop offset="1" stopColor="#9b5cff" />
          </linearGradient>
          <radialGradient id={`${id}d`} cx="0.4" cy="0.3" r="0.9">
            <stop offset="0" stopColor="#2a3aa8" />
            <stop offset="1" stopColor="#090f40" />
          </radialGradient>
          <radialGradient id={`${id}e`}>
            <stop offset="0" stopColor="#fff" />
            <stop offset="0.45" stopColor="#8ff1ff" />
            <stop offset="1" stopColor="#19d3ff" />
          </radialGradient>
        </defs>
        <circle cx="40" cy="40" r="35" fill={`url(#${id}d)`} stroke={`url(#${id}r)`} strokeWidth="6" />
        <path d="M14 28 A30 30 0 0 1 40 10" fill="none" stroke="#fff" strokeOpacity=".55" strokeWidth="2.4" strokeLinecap="round" />
        <rect x="19" y="26" width="42" height="28" rx="14" fill="#050a2c" stroke={`url(#${id}r)`} strokeWidth="1.8" />
        <ellipse className="logo-eye" cx="32" cy="39" rx="5.2" ry="6.2" fill={`url(#${id}e)`} />
        <ellipse className="logo-eye" cx="48" cy="39" rx="5.2" ry="6.2" fill={`url(#${id}e)`} />
        <path d="M34 48 Q40 52 46 48" fill="none" stroke="#35dcff" strokeWidth="1.8" strokeLinecap="round" opacity=".85" />
        <circle cx="9" cy="40" r="3" fill="#35dcff" opacity=".9" />
        <circle cx="71" cy="40" r="3" fill="#9b7bff" opacity=".9" />
      </svg>
    </span>
  );
}

/** Four-point star with cyan to violet gradient (header pill icon). */
export function SparkIcon({ size = 34 }: { size?: number }) {
  const id = useId().replace(/:/g, "");
  return (
    <svg className="spark" width={size} height={size} viewBox="0 0 40 40" aria-hidden="true">
      <defs>
        <linearGradient id={id} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#6ce6ff" />
          <stop offset="1" stopColor="#8b5cf6" />
        </linearGradient>
      </defs>
      <path d="M20 2 C22 14 26 18 38 20 C26 22 22 26 20 38 C18 26 14 22 2 20 C14 18 18 14 20 2 Z" fill={`url(#${id})`} />
      <circle cx="31" cy="9" r="2" fill="#6ce6ff" />
    </svg>
  );
}

const ENVELOPE = Array.from({ length: 46 }, (_, i) => {
  const t = i / 45;
  const shape = Math.sin(t * Math.PI) ** 1.2;
  const jitter = 0.55 + 0.45 * Math.abs(Math.sin(i * 1.7) * Math.cos(i * 0.6));
  return Math.max(0.12, shape * jitter);
});

/** Decorative waveform. It only moves while `active` (a request or speech is genuinely running). */
export function Waveform({ active, className = "" }: { active: boolean; className?: string }) {
  return (
    <span className={`wave-bars ${active ? "on" : ""} ${className}`} aria-hidden="true">
      {ENVELOPE.map((h, i) => (
        <i key={i} style={{ height: `${Math.round(h * 100)}%`, animationDelay: `${(i * 53) % 700}ms` }} />
      ))}
    </span>
  );
}
