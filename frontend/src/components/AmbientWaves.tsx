/** Flowing luminous wave ribbons along the lower edge (SVG paths; animated with transform only). */

const W = 2880; // two seamless periods; translating by -50% loops perfectly
const H = 360;

/** Smooth wave built from quadratic half-periods. `half` must divide 1440 so the pattern tiles. */
function wavePath(y: number, amp: number, half: number, shift = 0): string {
  let d = `M ${-half - shift} ${y}`;
  let x = -half - shift;
  let up = true;
  while (x < W + half) {
    d += ` Q ${x + half / 2} ${y + (up ? -2 : 2) * amp} ${x + half} ${y}`;
    x += half;
    up = !up;
  }
  return d;
}

const RIBBON = Array.from({ length: 7 }, (_, i) => i);

export function AmbientWaves() {
  return (
    <div className="waves" aria-hidden="true">
      <svg className="wave wave-a" viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none">
        <defs>
          <linearGradient id="wfA" x1="0" x2="1">
            <stop offset="0" stopColor="#1fd5ff" />
            <stop offset="0.5" stopColor="#3b6bff" />
            <stop offset="1" stopColor="#8b5cf6" />
          </linearGradient>
          <linearGradient id="wfAfill" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#2a6bff" stopOpacity="0.5" />
            <stop offset="1" stopColor="#2a6bff" stopOpacity="0" />
          </linearGradient>
        </defs>
        <path d={`${wavePath(190, 44, 360)} L ${W + 400} ${H} L -400 ${H} Z`} fill="url(#wfAfill)" />
        <path d={wavePath(190, 44, 360)} fill="none" stroke="#2f9bff" strokeWidth="14" opacity="0.2" />
        {RIBBON.map((i) => (
          <path key={i} d={wavePath(190 + i * 5, 44 - i * 1.4, 360, i * 14)} fill="none" stroke="url(#wfA)" strokeWidth={i === 0 ? 3 : 1.4} opacity={i === 0 ? 0.95 : 0.55 - i * 0.05} />
        ))}
      </svg>
      <svg className="wave wave-b" viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none">
        <defs>
          <linearGradient id="wfB" x1="0" x2="1">
            <stop offset="0" stopColor="#8b5cf6" />
            <stop offset="0.55" stopColor="#4f7bff" />
            <stop offset="1" stopColor="#20bfff" />
          </linearGradient>
          <linearGradient id="wfBfill" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#7047ff" stopOpacity="0.42" />
            <stop offset="1" stopColor="#7047ff" stopOpacity="0" />
          </linearGradient>
        </defs>
        <path d={`${wavePath(215, 30, 240, 60)} L ${W + 400} ${H} L -400 ${H} Z`} fill="url(#wfBfill)" />
        <path d={wavePath(215, 30, 240, 60)} fill="none" stroke="#7a5cff" strokeWidth="12" opacity="0.22" />
        <path d={wavePath(215, 30, 240, 60)} fill="none" stroke="url(#wfB)" strokeWidth="2.8" />
        <path d={wavePath(226, 24, 240, 90)} fill="none" stroke="url(#wfB)" strokeWidth="1.2" opacity="0.6" />
      </svg>
      <svg className="wave wave-c" viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none">
        <path d={wavePath(150, 60, 360, 180)} fill="none" stroke="#5ee7ff" strokeWidth="1.6" opacity="0.55" />
        <path d={wavePath(160, 52, 360, 200)} fill="none" stroke="#7aa2ff" strokeWidth="1" opacity="0.4" />
        <path d={wavePath(245, 16, 180, 30)} fill="none" stroke="#22d3ff" strokeWidth="1.4" opacity="0.5" />
      </svg>
    </div>
  );
}
