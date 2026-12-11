import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { describeCameraError, useCamera } from "./useCamera";

function fakeStream() {
  const track = { stop: vi.fn(), onended: null as null | (() => void), getSettings: () => ({ deviceId: "cam1" }) };
  const stream = { getTracks: () => [track], getVideoTracks: () => [track] } as unknown as MediaStream;
  return { stream, track };
}
const fakeVideo = () => ({ srcObject: null as unknown, play: vi.fn().mockResolvedValue(undefined), pause: vi.fn() });

describe("useCamera", () => {
  let getUserMedia: ReturnType<typeof vi.fn>;
  beforeEach(() => {
    getUserMedia = vi.fn();
    Object.defineProperty(navigator, "mediaDevices", {
      configurable: true,
      value: { getUserMedia, enumerateDevices: vi.fn().mockResolvedValue([]), addEventListener: vi.fn(), removeEventListener: vi.fn() },
    });
  });
  afterEach(() => vi.restoreAllMocks());

  const mount = () => {
    const video = fakeVideo();
    const ref = { current: video as unknown as HTMLVideoElement };
    return { video, ...renderHook(() => useCamera(ref)) };
  };

  it("does not touch the camera until start() is called", () => {
    mount();
    expect(getUserMedia).not.toHaveBeenCalled();
  });

  it("stops every media track on stop()", async () => {
    const { stream, track } = fakeStream();
    getUserMedia.mockResolvedValue(stream);
    const { result, video } = mount();
    await act(async () => { await result.current.start(); });
    expect(result.current.status).toBe("live");
    expect(video.srcObject).toBe(stream);
    act(() => result.current.stop());
    expect(track.stop).toHaveBeenCalledTimes(1);
    expect(video.srcObject).toBeNull();
    expect(result.current.status).toBe("idle");
  });

  it("stops every media track on unmount", async () => {
    const { stream, track } = fakeStream();
    getUserMedia.mockResolvedValue(stream);
    const { result, unmount } = mount();
    await act(async () => { await result.current.start(); });
    unmount();
    expect(track.stop).toHaveBeenCalledTimes(1);
  });

  it("releases a stream that arrives after the user already pressed Stop", async () => {
    const { stream, track } = fakeStream();
    let grant: (s: MediaStream) => void = () => {};
    getUserMedia.mockReturnValue(new Promise<MediaStream>((r) => { grant = r; }));
    const { result } = mount();
    let started: Promise<void> = Promise.resolve();
    act(() => { started = result.current.start(); });
    act(() => result.current.stop());
    await act(async () => { grant(stream); await started; });
    expect(track.stop).toHaveBeenCalled();
    expect(result.current.status).toBe("idle");
  });

  it("reports permission denial with recovery guidance and does not retry by itself", async () => {
    getUserMedia.mockRejectedValue(new DOMException("denied", "NotAllowedError"));
    const { result } = mount();
    await act(async () => { await result.current.start(); });
    expect(result.current.status).toBe("error");
    expect(result.current.problem?.kind).toBe("permission_denied");
    expect(result.current.problem?.hint).toMatch(/Image Analysis/);
    expect(getUserMedia).toHaveBeenCalledTimes(1);
  });

  it("stops tracks and reports an error when the device disconnects", async () => {
    const { stream, track } = fakeStream();
    getUserMedia.mockResolvedValue(stream);
    const { result } = mount();
    await act(async () => { await result.current.start(); });
    act(() => track.onended?.());
    expect(result.current.status).toBe("error");
    expect(result.current.problem?.kind).toBe("disconnected");
  });

  it("maps the common getUserMedia failures to readable messages", () => {
    const kinds = ["NotFoundError", "NotReadableError", "OverconstrainedError"].map(
      (n) => describeCameraError(new DOMException("x", n)).kind,
    );
    expect(kinds).toEqual(["no_camera", "camera_in_use", "overconstrained"]);
  });
});
