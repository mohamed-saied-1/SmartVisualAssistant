import { ChartColumn } from "lucide-react";
import type { ReactNode } from "react";
import { PanelHeader } from "./PanelHeader";

export interface StatTile {
  icon: ReactNode;
  label: string;
  value: string;
  tone: "cyan" | "blue" | "amber";
}

/** Sparkline of REAL inference times (flat and dim until at least two real samples exist). */
function Sparkline({ values }: { values: number[] }) {
  const w = 260;
  const h = 70;
  if (values.length < 2) {
    return (
      <svg className="spark-line empty" viewBox={`0 0 ${w} ${h}`} aria-hidden="true" preserveAspectRatio="none">
        <path d={`M0 ${h * 0.7} L${w} ${h * 0.7}`} stroke="#35dcff" strokeWidth="2" strokeDasharray="3 7" fill="none" opacity=".35" />
      </svg>
    );
  }
  const min = Math.min(...values);
  const max = Math.max(...values);
  const span = Math.max(1, max - min);
  const pts = values.map((v, i) => [(i / (values.length - 1)) * w, h - 8 - ((v - min) / span) * (h - 22)] as const);
  let d = `M${pts[0][0]} ${pts[0][1]}`;
  for (let i = 1; i < pts.length; i += 1) {
    const [x0, y0] = pts[i - 1];
    const [x1, y1] = pts[i];
    d += ` Q ${x0 + (x1 - x0) / 2} ${y0} ${(x0 + x1) / 2} ${(y0 + y1) / 2} T ${x1} ${y1}`;
  }
  return (
    <svg className="spark-line" viewBox={`0 0 ${w} ${h}`} aria-hidden="true" preserveAspectRatio="none">
      <defs>
        <linearGradient id="spk" x1="0" x2="1">
          <stop offset="0" stopColor="#35dcff" stopOpacity=".2" />
          <stop offset=".6" stopColor="#6d8dff" />
          <stop offset="1" stopColor="#c07bff" />
        </linearGradient>
      </defs>
      <path d={d} fill="none" stroke="url(#spk)" strokeWidth="3" strokeLinecap="round" />
    </svg>
  );
}

interface Props {
  tiles: StatTile[];
  /** Real recent inference times in ms (live view). */
  history: number[];
  footnote?: string;
}

export function QuickStats({ tiles, history, footnote }: Props) {
  return (
    <section className="panel card stats-card" aria-labelledby="stats-title" style={{ ["--i" as string]: 5 }}>
      <PanelHeader id="stats-title" icon={<ChartColumn size={28} />} title="Quick Stats" />
      <Sparkline values={history} />
      <dl className="stats">
        {tiles.map((t) => (
          <div key={t.label} className={`stat ${t.tone}`}>
            <span className="stat-icon" aria-hidden="true">{t.icon}</span>
            <dd>{t.value}</dd>
            <dt>{t.label}</dt>
          </div>
        ))}
      </dl>
      {footnote && <p className="muted-text small foot">{footnote}</p>}
    </section>
  );
}
