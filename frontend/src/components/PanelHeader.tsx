import type { ReactNode } from "react";

interface Props {
  id?: string;
  icon: ReactNode;
  title: string;
  badge?: ReactNode;
  actions?: ReactNode;
}

export function PanelHeader({ id, icon, title, badge, actions }: Props) {
  return (
    <div className="ph-head">
      <span className="ph-icon" aria-hidden="true">{icon}</span>
      <h3 id={id}>{title}</h3>
      {badge}
      {actions && <div className="ph-actions">{actions}</div>}
    </div>
  );
}
