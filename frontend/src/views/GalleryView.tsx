import { Images } from "lucide-react";
import { useEffect, useState } from "react";
import { PanelHeader } from "../components/PanelHeader";
import { getSamples, sampleImageUrl } from "../services/api";
import type { SamplesResponse } from "../types";

export function GalleryView({ onPick }: { onPick: (id: number, name: string) => void }) {
  const [data, setData] = useState<SamplesResponse | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    const controller = new AbortController();
    getSamples(controller.signal).then(setData).catch(() => !controller.signal.aborted && setFailed(true));
    return () => controller.abort();
  }, []);
  return (
    <section className="panel card area-wide" aria-labelledby="gal-title" style={{ ["--i" as string]: 1 }}>
      <PanelHeader id="gal-title" icon={<Images size={28} />} title="Sample Gallery" />
      <p className="muted-text">Images from the local sample bank configured in config.yaml. Pick one to analyse it with the same pipeline as uploads.</p>
      {failed && <p className="empty">The sample list could not be loaded.</p>}
      {data && !data.available && <p className="empty">No local sample images were found in the folder configured in config.yaml (paths.sample_images).</p>}
      {data?.available && (
        <ul className="gallery">
          {data.samples.map((s) => (
            <li key={s.id}>
              <button type="button" onClick={() => onPick(s.id, s.name)} aria-label={`Analyse sample ${s.name}`}>
                <img src={sampleImageUrl(s.id)} alt={s.name} loading="lazy" />
                <span>{s.name}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
