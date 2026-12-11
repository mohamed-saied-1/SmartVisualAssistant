import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { RefObject } from "react";
import { STATS_WINDOW } from "../constants";
import { captureVideoFrame } from "../lib/frame";
import { LiveLoop } from "../lib/liveLoop";
import type { CapturedFrame } from "../lib/liveLoop";
import { makeFrameVisuals } from "../lib/crops";
import type { FrameVisuals } from "../lib/crops";
import { toCaption, toScene } from "../lib/scene";
import type { CaptionInfo, Scene } from "../lib/scene";
import { analyzeFrame } from "../services/api";
import type { LiveSettings, UiProblem } from "../types";

export interface Snapshot {
  url: string;
  capturedAt: number;
  width: number;
  height: number;
}

/** React wrapper around LiveLoop: runs only while the camera is live. */
export function useLiveAnalysis(videoRef: RefObject<HTMLVideoElement | null>, active: boolean, settings: LiveSettings) {
  const [scene, setScene] = useState<Scene | null>(null);
  const [caption, setCaption] = useState<CaptionInfo | null>(null);
  const [snapshot, setSnapshot] = useState<Snapshot | null>(null);
  const [problem, setProblem] = useState<UiProblem | null>(null);
  const [requesting, setRequesting] = useState(false);
  const [captionPending, setCaptionPending] = useState(false);
  const [visuals, setVisuals] = useState<FrameVisuals | null>(null);
  const [busyDrops, setBusyDrops] = useState(0);
  const visualSeq = useRef(0);
  const [times, setTimes] = useState<number[]>([]);
  const settingsRef = useRef(settings);
  settingsRef.current = settings;
  const snapshotUrl = useRef<string | null>(null);
  const originRef = useRef<CaptionInfo["origin"]>("auto");
  const loopRef = useRef<LiveLoop | null>(null);

  if (loopRef.current === null) {
    loopRef.current = new LiveLoop({
      captureFrame: async () => {
        const video = videoRef.current;
        const s = settingsRef.current;
        return video ? captureVideoFrame(video, s.frameMaxWidth, s.jpegQuality) : null;
      },
      send: (frame, opts, signal) => analyzeFrame(frame.blob, { ...opts, signal }),
      getSettings: () => settingsRef.current,
      onResult: (result, { receivedAt, frame }) => {
        setScene(toScene(result, receivedAt));
        const seq = ++visualSeq.current;
        void makeFrameVisuals(frame.blob, result.image_width, result.image_height, result.detections.map((d) => d.bbox), receivedAt).then(
          (v) => seq === visualSeq.current && setVisuals(v),
        );
        if (!result.includes_model_load) setTimes((t) => [...t.slice(-(STATS_WINDOW - 1)), result.inference_ms]);
      },
      onCaption: (result) => {
        setCaption(toCaption(result, originRef.current));
        setCaptionPending(false);
      },
      onProblem: (p) => {
        setProblem(p);
        if (p) {
          setScene(null); // never show boxes that no longer match the stream
          setCaptionPending(false);
        }
      },
      onBusy: () => setBusyDrops((n) => n + 1),
      onInFlight: (inFlight) => setRequesting(inFlight),
    });
  }

  useEffect(() => {
    const loop = loopRef.current!;
    if (active) {
      loop.start();
    } else {
      loop.stop();
      visualSeq.current += 1;
      setVisuals(null);
      setScene(null); // clear stale boxes the moment the camera stops
      setProblem(null);
      setCaptionPending(false);
    }
    return () => loop.stop();
  }, [active]);

  useEffect(
    () => () => {
      if (snapshotUrl.current) URL.revokeObjectURL(snapshotUrl.current);
    },
    [],
  );

  const describe = useCallback(
    async (keepSnapshot: boolean) => {
      const video = videoRef.current;
      if (!video || !active) return;
      const s = settingsRef.current;
      const frame: CapturedFrame | null = await captureVideoFrame(video, s.frameMaxWidth, s.jpegQuality);
      if (!frame) return;
      originRef.current = keepSnapshot ? "snapshot" : "describe";
      if (keepSnapshot) {
        if (snapshotUrl.current) URL.revokeObjectURL(snapshotUrl.current);
        snapshotUrl.current = URL.createObjectURL(frame.blob);
        setSnapshot({ url: snapshotUrl.current, capturedAt: frame.capturedAt, width: frame.width, height: frame.height });
      }
      setCaptionPending(true);
      loopRef.current!.requestCaption(frame, keepSnapshot);
    },
    [active, videoRef],
  );

  const retry = useCallback(() => loopRef.current?.retry(), []);

  const stats = useMemo(
    () => ({
      latestMs: times.length ? times[times.length - 1] : null,
      averageMs: times.length ? times.reduce((a, b) => a + b, 0) / times.length : null,
      samples: times.length,
    }),
    [times],
  );

  return { scene, caption, snapshot, visuals, problem, requesting, captionPending, busyDrops, stats, history: times, describe, retry };
}
