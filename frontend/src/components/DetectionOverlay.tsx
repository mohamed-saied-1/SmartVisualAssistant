import { useEffect, useRef, useState } from "react";
import { containRect, mapBox } from "../lib/geometry";
import { colorFor } from "../lib/scene";
import type { Detection } from "../types";

interface Props {
  detections: Detection[];
  /** Pixel size of the frame the boxes were computed on. */
  frameW: number;
  frameH: number;
}

/** Canvas layer exactly aligned with media drawn using object-fit: contain. */
export function DetectionOverlay({ detections, frameW, frameH }: Props) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [size, setSize] = useState({ w: 0, h: 0 });

  useEffect(() => {
    const element = canvas.current;
    if (!element) return;
    const measure = () => setSize({ w: element.clientWidth, h: element.clientHeight });
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    const element = canvas.current;
    const context = element?.getContext("2d");
    if (!element || !context) return;
    const dpr = window.devicePixelRatio || 1;
    element.width = Math.round(size.w * dpr);
    element.height = Math.round(size.h * dpr);
    context.setTransform(dpr, 0, 0, dpr, 0, 0);
    context.clearRect(0, 0, size.w, size.h);
    if (!detections.length || !frameW || !frameH) return;
    const rect = containRect(size.w, size.h, frameW, frameH);
    const fontPx = Math.max(13, Math.min(18, size.w / 52));
    context.font = `700 ${fontPx}px "Segoe UI Variable Text","Segoe UI",system-ui,sans-serif`;
    context.textBaseline = "middle";
    for (const d of detections) {
      const box = mapBox(d.bbox, frameW, frameH, rect);
      const color = colorFor(d.label);
      context.lineWidth = 2.5;
      context.strokeStyle = color;
      context.shadowColor = color;
      context.shadowBlur = 10;
      context.strokeRect(box.x, box.y, box.w, box.h);
      context.shadowBlur = 0;
      const text = `${d.label} ${(d.confidence * 100).toFixed(1)}%`;
      const padX = 8;
      const width = context.measureText(text).width + padX * 2;
      const height = Math.round(fontPx * 1.75);
      const lx = Math.min(Math.max(box.x - 1, 0), Math.max(0, size.w - width));
      const ly = box.y - height >= 0 ? box.y - height : box.y;
      context.fillStyle = color;
      context.beginPath();
      context.roundRect?.(lx, ly, width, height, 5);
      if (!context.roundRect) context.rect(lx, ly, width, height);
      context.fill();
      context.lineJoin = "round";
      context.lineWidth = 3;
      context.strokeStyle = "rgba(2,8,40,0.35)";
      context.strokeText(text, lx + padX, ly + height / 2 + 0.5);
      context.fillStyle = "#ffffff";
      context.fillText(text, lx + padX, ly + height / 2 + 0.5);
    }
  }, [detections, frameW, frameH, size]);

  return <canvas ref={canvas} className="overlay" aria-hidden="true" />;
}
