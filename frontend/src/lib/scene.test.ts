import { describe, expect, it } from "vitest";
import { colorFor, listCounts, speechTextFor } from "./scene";
import type { CaptionInfo, Scene } from "./scene";

const scene = (over: Partial<Scene> = {}): Scene => ({
  detections: [], counts: { laptop: 1, cup: 2 }, category: null, summary: "Detected objects: 2 cups, 1 laptop.",
  frameW: 640, frameH: 480, receivedAt: 1, inferenceMs: 10, includesModelLoad: false, device: "cpu", threshold: 0.25, ...over,
});
const caption = (over: Partial<CaptionInfo> = {}): CaptionInfo => ({
  status: "generated", caption: "a laptop on a desk.", error: null, description: "full", generatedAt: null, origin: "describe",
  nlp: null, mentions: [], notMentioned: [], warnings: [], ...over,
});

describe("speechTextFor", () => {
  it("labels the BLIP caption as model-generated and keeps detections separate", () => {
    expect(speechTextFor(scene(), caption())).toBe(
      "BLIP caption, model-generated and unverified: a laptop on a desk. Detected objects: 2 cups, 1 laptop.",
    );
  });
  it("is detection-only without a caption and never invents a caption when BLIP is unavailable", () => {
    expect(speechTextFor(scene(), null)).toBe("Detected objects: 2 cups, 1 laptop.");
    expect(speechTextFor(scene(), caption({ status: "unavailable", caption: null }))).toBe("Detected objects: 2 cups, 1 laptop.");
  });
  it("adds the inferred category only when the backend provided one", () => {
    expect(speechTextFor(scene({ category: "office" }), null)).toContain("Scene category, inferred from detected objects: Office.");
  });
  it("is empty when there is nothing real to say", () => {
    expect(speechTextFor(null, null)).toBe("");
  });
});

describe("helpers", () => {
  it("assigns each class one stable colour for the session", () => {
    const first = colorFor("zebra");
    expect(colorFor("zebra")).toBe(first);
    expect(colorFor("giraffe")).not.toBe(first);
  });
  it("lists real counts and returns null when nothing was detected", () => {
    expect(listCounts({ cup: 2, laptop: 1 })).toBe("2 cups, 1 laptop");
    expect(listCounts({})).toBeNull();
  });
});
