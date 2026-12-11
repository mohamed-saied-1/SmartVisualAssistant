import { Camera, House, Images, Info, Upload } from "lucide-react";
import type { ReactNode } from "react";

export type NavId = "home" | "camera" | "upload" | "gallery" | "about";

const ITEMS: { id: NavId; label: string; icon: ReactNode }[] = [
  { id: "home", label: "Home", icon: <House size={24} /> },
  { id: "camera", label: "Live Camera", icon: <Camera size={24} /> },
  { id: "upload", label: "Upload Image", icon: <Upload size={24} /> },
  { id: "gallery", label: "Sample Gallery", icon: <Images size={24} /> },
  { id: "about", label: "About", icon: <Info size={24} /> },
];

interface Props {
  active: NavId;
  onChange: (id: NavId) => void;
}

/** Glass navigation panel with a glowing active pill. */
export function NavPanel({ active, onChange }: Props) {
  return (
    <nav className="nav panel" aria-label="Main">
      {ITEMS.map((item) => (
        <button
          key={item.id}
          type="button"
          className={`nav-item${active === item.id ? " active" : ""}`}
          aria-current={active === item.id ? "page" : undefined}
          onClick={() => onChange(item.id)}
        >
          <span className="nav-icon">{item.icon}</span>
          <span>{item.label}</span>
        </button>
      ))}
    </nav>
  );
}
