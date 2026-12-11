import { useCallback, useEffect, useRef, useState } from "react";
import type { RefObject } from "react";
import type { UiProblem } from "../types";

export type CameraStatus = "idle" | "starting" | "live" | "error";

/** DOMException names are the reliable signal (instanceof Error is not guaranteed across realms). */
function errorName(error: unknown): string {
  return typeof error === "object" && error !== null && "name" in error ? String((error as { name: unknown }).name) : "";
}

export function describeCameraError(error: unknown): UiProblem {
  const name = errorName(error);
  switch (name) {
    case "NotAllowedError":
    case "SecurityError":
    case "PermissionDeniedError":
      return {
        kind: "permission_denied",
        title: "Camera permission was blocked",
        message: "The browser did not allow camera access, so no video can be shown.",
        hint: "Click the camera/lock icon in the address bar, set Camera to Allow, then press Start Camera again. You can also analyse a photo with Image Analysis.",
      };
    case "NotFoundError":
    case "DevicesNotFoundError":
      return {
        kind: "no_camera",
        title: "No camera found",
        message: "No video input device was detected on this computer.",
        hint: "Plug in or enable a webcam, then press Start Camera. Image Analysis works without a camera.",
      };
    case "NotReadableError":
    case "TrackStartError":
      return {
        kind: "camera_in_use",
        title: "Camera is already in use",
        message: "Another application or browser tab is using the camera.",
        hint: "Close apps such as Teams, Zoom or other tabs that use the webcam, then try again.",
      };
    case "NotSupportedError":
      return {
        kind: "camera_unsupported",
        title: "The browser could not open the camera",
        message: "Camera access is blocked or not supported in this browser context.",
        hint: "Open the app at http://localhost:5173 or http://127.0.0.1:5173 in a current Chrome, Edge or Firefox and allow the camera. Image Analysis works without a camera.",
      };
    case "OverconstrainedError":
      return {
        kind: "overconstrained",
        title: "Selected camera is unavailable",
        message: "The chosen camera cannot provide the requested video.",
        hint: "Pick another camera from the list and try again.",
      };
    default:
      return {
        kind: "camera_error",
        title: "Could not start the camera",
        message:
          typeof error === "object" && error !== null && "message" in error && String((error as { message: unknown }).message)
            ? String((error as { message: unknown }).message)
            : "An unknown camera error occurred.",
        hint: "Reload the page and try again.",
      };
  }
}

export interface UseCamera {
  status: CameraStatus;
  problem: UiProblem | null;
  devices: MediaDeviceInfo[];
  deviceId: string;
  supported: boolean;
  start: (deviceId?: string) => Promise<void>;
  stop: () => void;
  selectDevice: (deviceId: string) => void;
}

/**
 * Owns the MediaStream. The camera is only opened by start() (a user action) and
 * every track is stopped by stop(), on unmount, on device loss, and when a start
 * is superseded or cancelled while the permission prompt was open.
 */
export function useCamera(videoRef: RefObject<HTMLVideoElement | null>): UseCamera {
  const [status, setStatus] = useState<CameraStatus>("idle");
  const [problem, setProblem] = useState<UiProblem | null>(null);
  const [devices, setDevices] = useState<MediaDeviceInfo[]>([]);
  const [deviceId, setDeviceId] = useState("");
  const streamRef = useRef<MediaStream | null>(null);
  const tokenRef = useRef(0);
  const supported = typeof navigator !== "undefined" && !!navigator.mediaDevices?.getUserMedia;

  const releaseStream = useCallback(() => {
    const stream = streamRef.current;
    streamRef.current = null;
    stream?.getTracks().forEach((track) => {
      track.onended = null;
      track.stop();
    });
    const video = videoRef.current;
    if (video) {
      video.pause?.();
      video.srcObject = null;
    }
  }, [videoRef]);

  const refreshDevices = useCallback(async () => {
    try {
      const all = await navigator.mediaDevices.enumerateDevices();
      setDevices(all.filter((d) => d.kind === "videoinput"));
    } catch {
      /* device list is optional */
    }
  }, []);

  const stop = useCallback(() => {
    tokenRef.current += 1; // cancels a start() that is still waiting for permission
    releaseStream();
    setStatus("idle");
  }, [releaseStream]);

  const start = useCallback(
    async (requestedDeviceId?: string) => {
      if (!supported) {
        setProblem({
          kind: "unsupported",
          title: "Camera API not available",
          message: "This browser (or this page address) does not provide camera access.",
          hint: "Use a current Chrome, Edge, Firefox or Safari and open the app at http://localhost:5173 or http://127.0.0.1:5173 (not a LAN IP).",
        });
        setStatus("error");
        return;
      }
      releaseStream();
      const token = ++tokenRef.current;
      setStatus("starting");
      setProblem(null);
      const wanted = requestedDeviceId ?? deviceId;
      const constraints = (extra: MediaTrackConstraints): MediaStreamConstraints => ({
        video: { width: { ideal: 1280 }, height: { ideal: 720 }, ...extra },
        audio: false,
      });
      try {
        let stream: MediaStream;
        try {
          stream = await navigator.mediaDevices.getUserMedia(constraints(wanted ? { deviceId: { exact: wanted } } : {}));
        } catch (error) {
          if (wanted && errorName(error) === "OverconstrainedError") {
            stream = await navigator.mediaDevices.getUserMedia(constraints({})); // saved camera vanished
          } else {
            throw error;
          }
        }
        if (token !== tokenRef.current) {
          stream.getTracks().forEach((t) => t.stop()); // stop/restart happened meanwhile
          return;
        }
        streamRef.current = stream;
        stream.getVideoTracks().forEach((track) => {
          track.onended = () => {
            if (token !== tokenRef.current) return;
            releaseStream();
            setProblem({
              kind: "disconnected",
              title: "Camera disconnected",
              message: "The camera stopped sending video (it may have been unplugged or taken by another app).",
              hint: "Reconnect it and press Start Camera.",
            });
            setStatus("error");
          };
        });
        const element = videoRef.current;
        if (element) {
          element.srcObject = stream;
          await element.play?.();
        }
        if (token !== tokenRef.current) return;
        setDeviceId(stream.getVideoTracks()[0]?.getSettings?.().deviceId ?? wanted);
        setStatus("live");
        void refreshDevices(); // labels are only available after permission is granted
      } catch (error) {
        if (token !== tokenRef.current) return;
        releaseStream();
        setProblem(describeCameraError(error));
        setStatus("error");
      }
    },
    [deviceId, refreshDevices, releaseStream, supported, videoRef],
  );

  const selectDevice = useCallback(
    (id: string) => {
      setDeviceId(id);
      if (streamRef.current) void start(id);
    },
    [start],
  );

  useEffect(() => {
    const media = typeof navigator !== "undefined" ? navigator.mediaDevices : undefined;
    media?.addEventListener?.("devicechange", refreshDevices);
    return () => {
      media?.removeEventListener?.("devicechange", refreshDevices);
      tokenRef.current += 1;
      releaseStream(); // never leave the webcam running after unmount
    };
  }, [refreshDevices, releaseStream]);

  return { status, problem, devices, deviceId, supported, start, stop, selectDevice };
}
