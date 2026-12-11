import { Maximize2, Minimize2 } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import type { ReactNode, RefObject } from "react";
import { DetectionOverlay } from "./DetectionOverlay";
import type { Scene } from "../lib/scene";

interface Props {
  videoRef?: RefObject<HTMLVideoElement>;
  imageUrl?: string;
  imageAlt?: string;
  /** Show the media element (otherwise only the placeholder is visible). */
  showMedia: boolean;
  scene: Scene | null;
  /** Hide boxes that no longer belong to the picture on screen. */
  stale: boolean;
  live?: boolean;
  topLeft?: ReactNode;
  bottomLeft?: ReactNode;
  placeholder?: ReactNode;
}

export function MediaStage({ videoRef, imageUrl, imageAlt, showMedia, scene, stale, live, topLeft, bottomLeft, placeholder }: Props) {
  const stage = useRef<HTMLDivElement>(null);
  const [fullscreen, setFullscreen] = useState(false);
  const canFullscreen = typeof document !== "undefined" && !!document.fullscreenEnabled;

  useEffect(() => {
    const onChange = () => setFullscreen(document.fullscreenElement === stage.current);
    document.addEventListener("fullscreenchange", onChange);
    return () => document.removeEventListener("fullscreenchange", onChange);
  }, []);

  const toggleFullscreen = () => {
    if (document.fullscreenElement) void document.exitFullscreen();
    else void stage.current?.requestFullscreen?.();
  };

  return (
    <div ref={stage} className={`stage${live ? " is-live" : ""}${showMedia ? " has-media" : " no-media"}`}>
      {videoRef && <video ref={videoRef} className="media" muted playsInline style={{ visibility: showMedia ? "visible" : "hidden" }} aria-label="Live camera preview" />}
      {imageUrl && showMedia && <img className="media" src={imageUrl} alt={imageAlt ?? "Selected image"} />}
      {showMedia && scene && !stale && <DetectionOverlay detections={scene.detections} frameW={scene.frameW} frameH={scene.frameH} />}
      <div className="stage-corners" aria-hidden="true"><i /><i /><i /><i /></div>
      {live && <div className="scanline" aria-hidden="true" />}
      {topLeft && <div className="stage-tl">{topLeft}</div>}
      {showMedia && canFullscreen && (
        <button type="button" className="stage-fs" onClick={toggleFullscreen} aria-label={fullscreen ? "Exit fullscreen" : "Enter fullscreen"} title={fullscreen ? "Exit fullscreen" : "Fullscreen"}>
          {fullscreen ? <Minimize2 size={22} /> : <Maximize2 size={22} />}
        </button>
      )}
      {bottomLeft && <div className="stage-bl">{bottomLeft}</div>}
      {!showMedia && placeholder && <div className="stage-placeholder">{placeholder}</div>}
    </div>
  );
}
