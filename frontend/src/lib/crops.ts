/** Tiny, real image crops taken from the frame that was actually analysed (never stock or mock images). */
export interface FrameVisuals {
  /** Scene id the visuals belong to (Scene.receivedAt). */
  forScene: number;
  /** Whole-frame thumbnail, data URL. */
  thumb: string | null;
  /** One crop per detection, same order as Scene.detections (null when unavailable). */
  crops: (string | null)[];
}

const CROP_W = 112;
const CROP_H = 84;
const MAX_CROPS = 8;

function coverDraw(
  context: CanvasRenderingContext2D,
  bitmap: ImageBitmap,
  sx: number,
  sy: number,
  sw: number,
  sh: number,
  dw: number,
  dh: number,
) {
  const scale = Math.max(dw / sw, dh / sh);
  const cw = dw / scale;
  const ch = dh / scale;
  context.drawImage(bitmap, sx + (sw - cw) / 2, sy + (sh - ch) / 2, cw, ch, 0, 0, dw, dh);
}

export async function makeFrameVisuals(
  blob: Blob,
  frameW: number,
  frameH: number,
  boxes: [number, number, number, number][],
  forScene: number,
): Promise<FrameVisuals> {
  const empty: FrameVisuals = { forScene, thumb: null, crops: boxes.map(() => null) };
  if (typeof createImageBitmap !== "function" || typeof document === "undefined" || !frameW || !frameH) return empty;
  let bitmap: ImageBitmap | null = null;
  try {
    const scale = Math.min(1, 1280 / frameW);
    bitmap = await createImageBitmap(blob, {
      resizeWidth: Math.max(1, Math.round(frameW * scale)),
      resizeHeight: Math.max(1, Math.round(frameH * scale)),
      resizeQuality: "medium",
    });
    const canvas = document.createElement("canvas");
    const context = canvas.getContext("2d");
    if (!context) return empty;
    const k = bitmap.width / frameW;

    canvas.width = 192;
    canvas.height = 132;
    coverDraw(context, bitmap, 0, 0, bitmap.width, bitmap.height, canvas.width, canvas.height);
    const thumb = canvas.toDataURL("image/jpeg", 0.74);

    canvas.width = CROP_W;
    canvas.height = CROP_H;
    const crops = boxes.map((box, index) => {
      if (index >= MAX_CROPS) return null;
      const padX = (box[2] - box[0]) * 0.1;
      const padY = (box[3] - box[1]) * 0.1;
      const x1 = Math.max(0, box[0] - padX) * k;
      const y1 = Math.max(0, box[1] - padY) * k;
      const x2 = Math.min(frameW, box[2] + padX) * k;
      const y2 = Math.min(frameH, box[3] + padY) * k;
      if (x2 - x1 < 4 || y2 - y1 < 4) return null;
      context.clearRect(0, 0, CROP_W, CROP_H);
      coverDraw(context, bitmap!, x1, y1, x2 - x1, y2 - y1, CROP_W, CROP_H);
      return canvas.toDataURL("image/jpeg", 0.72);
    });
    return { forScene, thumb, crops };
  } catch {
    return empty;
  } finally {
    bitmap?.close();
  }
}
