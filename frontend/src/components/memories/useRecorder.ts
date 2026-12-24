import { useCallback, useEffect, useRef, useState } from "react";

export type RecorderState = "idle" | "asking" | "recording" | "stopped";
export type RecorderProblem = "denied" | "noMicrophone" | "failed";

/** Longest single recording. At VOICE_BITS an hour is about 21 MB, well under the upload limit. */
export const MAX_SECONDS = 60 * 60;
const VOICE_BITS = 48_000;
// Chrome, Edge, Firefox and Android write WebM; Safari on iPhone and Mac writes MP4.
const TYPES = ["audio/webm;codecs=opus", "audio/mp4", "audio/ogg;codecs=opus"];

export function canRecord(): boolean {
  return typeof MediaRecorder !== "undefined" && !!navigator.mediaDevices?.getUserMedia;
}

export function extensionFor(mime: string): string {
  if (mime.includes("mp4")) return "m4a";
  return mime.includes("ogg") ? "ogg" : "webm";
}

export function clock(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds));
  const pad = (n: number) => String(n).padStart(2, "0");
  const h = Math.floor(s / 3600);
  return h ? `${h}:${pad(Math.floor(s / 60) % 60)}:${pad(s % 60)}` : `${pad(Math.floor(s / 60))}:${pad(s % 60)}`;
}

/** Records the microphone in this browser. Nothing leaves the device until the caller uploads it. */
export function useRecorder() {
  const [state, setState] = useState<RecorderState>("idle");
  const [problem, setProblem] = useState<RecorderProblem | null>(null);
  const [seconds, setSeconds] = useState(0);
  const [recording, setRecording] = useState<Blob | null>(null);
  const recorder = useRef<MediaRecorder | null>(null);
  const stream = useRef<MediaStream | null>(null);
  const wakeLock = useRef<WakeLockSentinel | null>(null);
  const timer = useRef<number | undefined>(undefined);
  const gone = useRef(false);

  /** Always switch the microphone off, so the browser's "recording" light goes out. */
  const release = useCallback(() => {
    window.clearInterval(timer.current);
    stream.current?.getTracks().forEach((t) => t.stop());
    stream.current = null;
    void wakeLock.current?.release().catch(() => undefined);
    wakeLock.current = null;
  }, []);

  useEffect(() => {
    gone.current = false;
    return () => {
      gone.current = true;
      release();
    };
  }, [release]);

  const stop = useCallback(() => {
    if (recorder.current && recorder.current.state !== "inactive") recorder.current.stop();
  }, []);

  const start = useCallback(async () => {
    setProblem(null);
    setRecording(null);
    setSeconds(0);
    setState("asking");
    let media: MediaStream;
    try {
      media = await navigator.mediaDevices.getUserMedia({ audio: true });
    } catch (e) {
      const name = e instanceof DOMException ? e.name : "";
      setProblem(name === "NotAllowedError" || name === "SecurityError" ? "denied" : name === "NotFoundError" ? "noMicrophone" : "failed");
      setState("idle");
      return;
    }
    if (gone.current) {
      media.getTracks().forEach((t) => t.stop());
      return;
    }
    stream.current = media;
    try {
      const mimeType = TYPES.find((m) => MediaRecorder.isTypeSupported(m));
      const rec = new MediaRecorder(media, { ...(mimeType ? { mimeType } : {}), audioBitsPerSecond: VOICE_BITS });
      const parts: Blob[] = [];
      rec.ondataavailable = (e) => {
        if (e.data.size) parts.push(e.data);
      };
      // also runs when the system takes the microphone away (a phone call): what was said is kept
      rec.onstop = () => {
        release();
        if (gone.current) return;
        const blob = new Blob(parts, { type: rec.mimeType || mimeType || "audio/webm" });
        if (blob.size) {
          setRecording(blob);
          setState("stopped");
        } else {
          setProblem("failed");
          setState("idle");
        }
      };
      rec.start(1000);
      recorder.current = rec;
    } catch {
      release();
      setProblem("failed");
      setState("idle");
      return;
    }
    const began = performance.now();
    timer.current = window.setInterval(() => {
      const s = (performance.now() - began) / 1000;
      setSeconds(s);
      if (s >= MAX_SECONDS) stop();
    }, 250);
    setState("recording");
    // a phone that goes to sleep stops recording; not every browser can prevent it
    try {
      const lock = (await navigator.wakeLock?.request("screen")) ?? null;
      if (stream.current === media) wakeLock.current = lock;
      else void lock?.release();
    } catch {
      /* recording goes on */
    }
  }, [release, stop]);

  const reset = useCallback(() => {
    setRecording(null);
    setSeconds(0);
    setProblem(null);
    setState("idle");
  }, []);

  return { state, problem, seconds, recording, start, stop, reset };
}
