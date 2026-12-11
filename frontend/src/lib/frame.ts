import type { CapturedFrame } from "./liveLoop";

/** Downscale the current <video> frame to a JPEG blob (never stored or recorded). */
export function captureVideoFrame(
  video: HTMLVideoElement,
  maxWidth: number,
  quality: number,
  canvas: HTMLCanvasElement = document.createElement("canvas"),
): Promise<CapturedFrame | null> {
  const vw = video.videoWidth;
  const vh = video.videoHeight;
  if (!vw || !vh || video.readyState < 2) return Promise.resolve(null);
  const scale = Math.min(1, maxWidth / vw);
  const width = Math.max(1, Math.round(vw * scale));
  const height = Math.max(1, Math.round(vh * scale));
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext("2d");
  if (!context) return Promise.resolve(null);
  context.drawImage(video, 0, 0, width, height);
  return new Promise((resolve) => {
    canvas.toBlob(
      (blob) => resolve(blob ? { blob, width, height, capturedAt: Date.now() } : null),
      "image/jpeg",
      quality,
    );
  });
}
