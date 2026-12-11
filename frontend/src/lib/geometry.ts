/** Rectangle where media of `contentW x contentH` is drawn inside a `boxW x boxH` box with object-fit: contain. */
export function containRect(boxW: number, boxH: number, contentW: number, contentH: number) {
  if (boxW <= 0 || boxH <= 0 || contentW <= 0 || contentH <= 0) return { x: 0, y: 0, w: 0, h: 0 };
  const scale = Math.min(boxW / contentW, boxH / contentH);
  const w = contentW * scale;
  const h = contentH * scale;
  return { x: (boxW - w) / 2, y: (boxH - h) / 2, w, h };
}

/** Map a pixel bbox from the analysed frame to CSS pixels inside the stage, clamped to the frame. */
export function mapBox(
  bbox: [number, number, number, number],
  frameW: number,
  frameH: number,
  rect: { x: number; y: number; w: number; h: number },
) {
  const clamp = (v: number, max: number) => Math.min(Math.max(v, 0), max);
  const x1 = clamp(bbox[0], frameW);
  const y1 = clamp(bbox[1], frameH);
  const x2 = clamp(bbox[2], frameW);
  const y2 = clamp(bbox[3], frameH);
  const sx = rect.w / frameW;
  const sy = rect.h / frameH;
  return { x: rect.x + x1 * sx, y: rect.y + y1 * sy, w: (x2 - x1) * sx, h: (y2 - y1) * sy };
}
