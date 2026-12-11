import { SlidersHorizontal } from "lucide-react";

interface Props {
  value: number;
  onChange: (value: number) => void;
  id: string;
}

/** Applied to the next request only; the model is never reloaded. */
export function ConfidenceSlider({ value, onChange, id }: Props) {
  return (
    <div className="slider">
      <label htmlFor={id}>
        <SlidersHorizontal size={16} aria-hidden="true" /> Confidence threshold <strong>{Math.round(value * 100)}%</strong>
      </label>
      <input id={id} type="range" min={0.05} max={0.95} step={0.05} value={value} onChange={(e) => onChange(Number(e.target.value))} />
    </div>
  );
}
