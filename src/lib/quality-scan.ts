import {
  levels,
  picture,
  pictureIssues,
  soundIssues,
  type Box,
  type Finding,
  type Frame,
  type Sound,
  type Mix,
} from "./quality.ts";
import { captionBand, textIssues } from "./quality-captions.ts";

export type Stage = "opening" | "picture" | "audio" | "mix" | "text";
export type Progress = (stage: Stage, fraction: number) => void;
export type Scan = {
  duration: number;
  frames: number;
  comparisons: number;
  faceAvailable: boolean;
  windows: Sound[];
  mix: Mix[];
  reads: number;
  lines: number;
  issues: Finding[];
};
export const maxSize = 200 * 1024 * 1024;
export type Failure = "size" | "duration" | "decode";
export function validVideo(file: File) {
  return (
    file.size > 0 &&
    file.size <= maxSize &&
    (/^video\/(mp4|webm|quicktime|x-m4v)$/i.test(file.type) ||
      (!file.type && /\.(mp4|mov|m4v|webm)$/i.test(file.name)))
  );
}

// Release optional models that resolve after a cancellation or timeout.
function bounded<T>(
  task: Promise<T>,
  signal: AbortSignal,
  ms: number,
  discard?: (value: T) => void,
) {
  return new Promise<T>((resolve, reject) => {
    let done = false;
    const timer = setTimeout(stop, ms);
    function cleanup() {
      done = true;
      clearTimeout(timer);
      signal.removeEventListener("abort", stop);
    }
    function stop() {
      cleanup();
      reject(Error("Check interrupted"));
    }
    signal.addEventListener("abort", stop, { once: true });
    if (signal.aborted) stop();
    task.then(
      (value) => {
        if (done) {
          discard?.(value);
          return;
        }
        cleanup();
        resolve(value);
      },
      (error) => {
        cleanup();
        reject(error);
      },
    );
  });
}

function waitMedia(
  video: HTMLVideoElement,
  event: "loadedmetadata" | "seeked",
  signal: AbortSignal,
  start: () => void,
) {
  return new Promise<void>((resolve, reject) => {
    const timer = setTimeout(fail, 12000);
    function cleanup() {
      clearTimeout(timer);
      video.removeEventListener(event, ready);
      video.removeEventListener("error", fail);
      signal.removeEventListener("abort", fail);
    }
    function ready() {
      cleanup();
      resolve();
    }
    function fail() {
      cleanup();
      reject(Error("decode"));
    }
    if (signal.aborted) return fail();
    video.addEventListener(event, ready);
    video.addEventListener("error", fail);
    signal.addEventListener("abort", fail, { once: true });
    try {
      start();
    } catch {
      fail();
    }
  });
}

async function readAudio(file: File, duration: number, signal: AbortSignal) {
  // Decode straight to 16 kHz for analysis, independent of audio output and
  // without requesting the microphone or starting playback.
  const decoder = new OfflineAudioContext(1, 1, 16000);
  const input = await file.arrayBuffer();
  signal.throwIfAborted();
  const decoded = await decoder.decodeAudioData(input);
  signal.throwIfAborted();
  if (!decoded.length || !decoded.numberOfChannels || Math.abs(decoded.duration - duration) > 0.55)
    throw Error("Audio timeline unavailable");
  const channels = Array.from({ length: decoded.numberOfChannels }, (_, i) =>
    decoded.getChannelData(i),
  );
  const windows = levels(channels, decoded.sampleRate);
  const mono = new Float32Array(decoded.length);
  for (const channel of channels) {
    for (let i = 0; i < channel.length; i++) mono[i] += channel[i] / channels.length;
  }
  return { mono, windows };
}

async function scanSound(file: File, signal: AbortSignal, out: Scan, report: Progress) {
  report("audio", 0.54);
  try {
    const { mono, windows } = await bounded(readAudio(file, out.duration, signal), signal, 30000);
    out.windows = windows;
    out.issues.push(...soundIssues(windows));
    if (!windows.some((w) => w.db > -45) || out.duration < 1.45) return;
    report("mix", 0.6);
    const { classifyMix } = await import("./quality-models");
    const deadline = AbortSignal.any([signal, AbortSignal.timeout(45000)]);
    out.mix = await bounded(
      classifyMix(mono, deadline, (f) => report("mix", 0.6 + 0.37 * f)),
      deadline,
      45000,
    );
  } catch {
    signal.throwIfAborted();
  }
}

type Sample = { frame: HTMLCanvasElement; at: number; end: number; offset: number; height: number };
async function scanText(samples: Sample[], signal: AbortSignal, out: Scan, report: Progress) {
  if (!samples.length) return;
  report("text", 0.26);
  let reader: Awaited<ReturnType<typeof import("./quality-ocr").textModel>> | undefined;
  try {
    const { textModel } = await import("./quality-ocr");
    signal.throwIfAborted();
    reader = await bounded(textModel(signal), signal, 25000, (late) => late.close());
    for (const { frame, at, end, offset, height } of samples) {
      signal.throwIfAborted();
      const lines = await bounded(reader.read(frame, at, end, offset, height), signal, 5000);
      out.reads++;
      out.lines += lines.length;
      for (const line of lines) out.issues.push(...textIssues(line));
      report("text", 0.26 + (0.27 * out.reads) / samples.length);
    }
  } catch {
    signal.throwIfAborted();
  } finally {
    reader?.close();
  }
}

export async function scanVideo(
  file: File,
  url: string,
  signal: AbortSignal,
  report: Progress,
): Promise<Scan> {
  const video = document.createElement("video");
  video.muted = true;
  video.playsInline = true;
  video.preload = "auto";
  const out: Scan = {
    duration: 0,
    frames: 0,
    comparisons: 0,
    faceAvailable: false,
    windows: [],
    mix: [],
    reads: 0,
    lines: 0,
    issues: [],
  };
  const samples: Sample[] = [];
  const frames: Frame[] = [];
  let face: Awaited<ReturnType<typeof import("./quality-models").faceModel>> | undefined;
  try {
    await waitMedia(video, "loadedmetadata", signal, () => {
      video.src = url;
    });
    const { duration, videoWidth: w, videoHeight: h } = video;
    if (!Number.isFinite(duration) || duration <= 0 || !w || !h) throw Error("decode");
    if (duration > 180.05) throw Error("duration");
    out.duration = duration;
    const scale = Math.min(1, 640 / Math.max(w, h));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(w * scale));
    canvas.height = Math.max(1, Math.round(h * scale));
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    if (!ctx) throw Error("decode");
    const count = Math.max(1, Math.min(120, Math.ceil(duration * 2)));
    const step = duration / count;
    const textCount = Math.min(count, 16);
    // Store only the strongest candidate text band per sampled frame.
    const chosen = new Set(
      Array.from({ length: textCount }, (_, i) => Math.floor(((i + 0.5) * count) / textCount)),
    );
    report("picture", 0.02);
    try {
      const { faceModel } = await import("./quality-models");
      signal.throwIfAborted();
      face = await bounded(faceModel(signal), signal, 25000, (late) => late.close());
      out.faceAvailable = true;
    } catch {
      signal.throwIfAborted();
    }
    for (let i = 0; i < count; i++) {
      signal.throwIfAborted();
      const at = step * (i + 0.5);
      await waitMedia(video, "seeked", signal, () => {
        video.currentTime = at;
      });
      ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
      let box: Box | undefined;
      if (face) {
        try {
          const hits = face.detect(canvas).detections;
          if (hits.length === 1) box = hits[0].boundingBox;
        } catch {
          face.close();
          face = undefined;
          out.faceAvailable = false;
        }
      }
      const pixels = ctx.getImageData(0, 0, canvas.width, canvas.height);
      const f = picture(pixels.data, canvas.width, canvas.height, at, box);
      frames.push(f);
      if (chosen.has(i) && f.black < 0.982 && f.white < 0.982) {
        const { top, bottom } = captionBand(pixels.data, canvas.width, canvas.height);
        const frame = document.createElement("canvas");
        frame.width = canvas.width;
        frame.height = bottom - top;
        const copy = frame.getContext("2d");
        if (copy) {
          copy.putImageData(pixels, 0, -top);
          samples.push({
            at,
            end: Math.min(duration, at + step),
            frame,
            offset: top,
            height: canvas.height,
          });
        }
      }
      report("picture", 0.02 + (0.23 * (i + 1)) / count);
    }
    out.frames = frames.length;
    const { findings, comparisons } = pictureIssues(frames, duration);
    out.issues.push(...findings);
    out.comparisons = comparisons;
  } finally {
    face?.close();
    video.removeAttribute("src");
    video.load();
  }
  try {
    await scanText(samples, signal, out, report);
  } finally {
    for (const { frame } of samples) frame.width = frame.height = 0;
    samples.length = 0;
  }
  signal.throwIfAborted();
  await scanSound(file, signal, out, report);
  signal.throwIfAborted();
  return out;
}
