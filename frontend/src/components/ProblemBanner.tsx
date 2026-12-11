import { AlertTriangle, Info } from "lucide-react";
import type { ReactNode } from "react";
import type { UiProblem } from "../types";

interface Props {
  problem: UiProblem;
  tone?: "error" | "warn";
  actions?: ReactNode;
}

export function ProblemBanner({ problem, tone = "error", actions }: Props) {
  return (
    <div className={`banner ${tone}`} role={tone === "error" ? "alert" : "status"}>
      {tone === "error" ? <AlertTriangle size={20} aria-hidden="true" /> : <Info size={20} aria-hidden="true" />}
      <div className="banner-body">
        <strong>{problem.title}</strong>
        <p>{problem.message}</p>
        {problem.hint && <p className="hint">{problem.hint}</p>}
      </div>
      {actions && <div className="banner-actions">{actions}</div>}
    </div>
  );
}
