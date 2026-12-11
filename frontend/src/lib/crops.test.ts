import { describe, expect, it } from "vitest";
import { makeFrameVisuals } from "./crops";

describe("makeFrameVisuals", () => {
  it("returns no images (never placeholders) when the browser cannot decode the frame", async () => {
    // jsdom has no createImageBitmap: the UI must then fall back to vector icons.
    const visuals = await makeFrameVisuals(new Blob(["x"]), 640, 480, [[0, 0, 10, 10], [5, 5, 50, 50]], 42);
    expect(visuals).toEqual({ forScene: 42, thumb: null, crops: [null, null] });
  });
});
