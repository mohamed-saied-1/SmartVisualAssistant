import { describe, expect, it } from "vitest";
import { containRect, mapBox } from "./geometry";

describe("overlay geometry", () => {
  it("letterboxes a 4:3 frame inside a wide 16:9 box without distortion", () => {
    const rect = containRect(1600, 900, 640, 480);
    expect(rect).toEqual({ x: 200, y: 0, w: 1200, h: 900 });
  });
  it("pillarboxes vs letterboxes correctly for tall content", () => {
    expect(containRect(800, 800, 400, 800)).toEqual({ x: 200, y: 0, w: 400, h: 800 });
  });
  it("maps a frame-pixel box to stage pixels and clamps to the frame", () => {
    const rect = containRect(1600, 900, 640, 480);
    const box = mapBox([64, 48, 320, 240], 640, 480, rect);
    expect(box).toEqual({ x: 200 + 64 * 1.875, y: 48 * 1.875, w: 256 * 1.875, h: 192 * 1.875 });
    const clamped = mapBox([-10, -10, 900, 900], 640, 480, rect);
    expect(clamped).toEqual({ x: 200, y: 0, w: 1200, h: 900 });
  });
  it("returns an empty rect before media dimensions are known", () => {
    expect(containRect(800, 450, 0, 0)).toEqual({ x: 0, y: 0, w: 0, h: 0 });
  });
});
