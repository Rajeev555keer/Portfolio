import { referenceTone } from "./preset-finder.ts";
import type { Scene } from "./scenes.ts";
import type { Grade } from "./color-presets.ts";

export function analyseFrames(frames: Uint8ClampedArray[]) {
  const histogram = new Uint32Array(256);
  let sum = 0,
    chroma = 0,
    n = 0,
    black = 0,
    white = 0;
  const levels: number[] = [];
  const pixels = new Uint8ClampedArray(frames.reduce((size, f) => size + f.length, 0));
  let offset = 0;
  for (const frame of frames) {
    pixels.set(frame, offset);
    offset += frame.length;
    let frameSum = 0,
      count = 0;
    for (let i = 0; i < frame.length; i += 4) {
      if (frame[i + 3] < 128) continue;
      const r = frame[i],
        g = frame[i + 1],
        b = frame[i + 2];
      const light = Math.round(0.2126 * r + 0.7152 * g + 0.0722 * b);
      histogram[light]++;
      sum += light;
      frameSum += light;
      n++;
      count++;
      if (light < 7) black++;
      if (light > 248) white++;
      chroma += Math.max(r, g, b) - Math.min(r, g, b);
    }
    if (count) levels.push(frameSum / count);
  }
  const tone = referenceTone(pixels);
  if (!n || !tone) throw Error("No visible pixels in this file.");
  function percentile(fraction: number) {
    let seen = 0;
    for (let i = 0; i < 256; i++) {
      seen += histogram[i];
      if (seen >= fraction * n) return i;
    }
    return 255;
  }
  const brightness = Math.round((100 * sum) / (255 * n));
  const saturation = Math.round((100 * chroma) / (255 * n));
  const contrast = Math.round((100 * (percentile(0.95) - percentile(0.05))) / 255);
  const variation = Math.round((100 * (Math.max(...levels) - Math.min(...levels))) / 255);
  const exposure = brightness < 29 ? "Low light" : brightness > 74 ? "Bright" : "Midtones";
  const contrastName = contrast < 30 ? "Low" : contrast > 80 ? "High" : "Balanced";
  const tips: string[] = [];
  if (variation > 19)
    tips.push("Brightness changes across this clip. Balance the shots separately before grading.");
  if (black / n > 0.09 || brightness < 29)
    tips.push("Check the shadows. Lift dark areas gently before adding a strong look.");
  if (white / n > 0.055 || brightness > 74)
    tips.push("Check bright areas on the waveform. Lower highlights before applying a look.");
  if (contrast < 30)
    tips.push(
      "The tones sit close together. Try a shallow S-curve to separate shadows and highlights.",
    );
  if (saturation > 44)
    tips.push("Colours are already strong. Try a lighter mix to keep detail in saturated areas.");
  if (!tips.length)
    tips.push(
      "Start with a light mix and compare skin tones and neutral areas against the original.",
    );
  return {
    tone,
    brightness,
    contrast,
    saturation,
    exposure,
    contrastName,
    variation,
    samples: levels.length,
    tips,
    strength: variation > 19 || black / n > 0.09 || white / n > 0.055 || saturation > 44 ? 45 : 70,
  };
}

export type Analysis = ReturnType<typeof analyseFrames> & { scene?: Scene };
export type Footage = {
  url: string;
  video: boolean;
  width: number;
  height: number;
  duration: number;
  analysis: Analysis;
  stills: HTMLCanvasElement[];
};

// Interpolate with the identity transform. At 100% these are the exported .cube coefficients.
export function previewMatrix(grade: Grade, strength: number) {
  const mix = Math.min(100, Math.max(0, strength)) / 100;
  const matrix = grade.matrix.flatMap((row, y) => {
    const [r, g, b, k] = row.map((v, x) => mix * v + (x === y ? 1 - mix : 0));
    return [r, g, b, 0, k];
  });
  return [...matrix, 0, 0, 0, 1, 0].join(" ");
}

function ready(
  target: HTMLMediaElement | HTMLImageElement,
  event: string,
  signal: AbortSignal,
  start: () => void,
) {
  return new Promise<void>((resolve, reject) => {
    const error = () => finish(new Error("This file could not be decoded."));
    const done = () => finish();
    const timeout = window.setTimeout(error, 12000);
    function finish(reason?: Error) {
      clearTimeout(timeout);
      signal.removeEventListener("abort", error);
      target.removeEventListener("error", error);
      target.removeEventListener(event, done);
      if (reason) reject(reason);
      else resolve();
    }
    if (signal.aborted) return error();
    signal.addEventListener("abort", error);
    target.addEventListener("error", error);
    target.addEventListener(event, done);
    try {
      start();
    } catch {
      error();
    }
  });
}

// Decode a bounded sample in a separate element so seeking never disturbs playback.
export async function inspectFile(file: File, signal: AbortSignal): Promise<Footage> {
  const video = /^video\/(mp4|webm|quicktime|x-m4v)$/.test(file.type);
  if (!video && !/^image\/(jpeg|png|webp)$/.test(file.type))
    throw Error("Choose a JPG, PNG, WebP, MP4, WebM or MOV file.");
  const limit = video ? 512 : 16;
  if (!file.size || file.size > limit * 1024 * 1024)
    throw Error("Choose a non-empty file under " + limit + " MB.");
  const url = URL.createObjectURL(file);
  const canvas = document.createElement("canvas");
  canvas.width = 112;
  canvas.height = 80;
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  const frames: Uint8ClampedArray[] = [];
  const stills: HTMLCanvasElement[] = [];
  const clip = video ? document.createElement("video") : undefined;
  try {
    if (!ctx) throw Error();
    let width: number,
      height: number,
      duration = 0;
    function sample(el: HTMLVideoElement | HTMLImageElement) {
      const still = document.createElement("canvas");
      still.width = 224;
      still.height = 224;
      const size = Math.min(width, height);
      const draw = still.getContext("2d");
      if (draw) {
        draw.drawImage(el, (width - size) / 2, (height - size) / 2, size, size, 0, 0, 224, 224);
        stills.push(still);
      }
      ctx!.clearRect(0, 0, 112, 80);
      ctx!.drawImage(el, 0, 0, 112, 80);
      frames.push(ctx!.getImageData(0, 0, 112, 80).data);
    }
    if (clip) {
      clip.muted = true;
      clip.playsInline = true;
      clip.preload = "auto";
      await ready(clip, "loadedmetadata", signal, () => {
        clip.src = url;
      });
      width = clip.videoWidth;
      height = clip.videoHeight;
      duration = clip.duration;
      if (!Number.isFinite(duration) || duration <= 0) throw Error();
      const count = Math.max(1, Math.min(5, Math.ceil(duration * 2)));
      for (let i = 0; i < count; i++) {
        await ready(clip, "seeked", signal, () => {
          clip.currentTime = duration * ((i + 0.5) / count);
        });
        sample(clip);
      }
    } else {
      const photo = new Image();
      await ready(photo, "load", signal, () => {
        photo.src = url;
      });
      width = photo.naturalWidth;
      height = photo.naturalHeight;
      sample(photo);
    }
    if (!width || !height || signal.aborted) throw Error();
    return { url, video, width, height, duration, stills, analysis: analyseFrames(frames) };
  } catch {
    URL.revokeObjectURL(url);
    throw Error(
      video
        ? "Couldn’t read this clip. Try a shorter MP4 or WebM supported by your browser."
        : "Couldn’t read this photo. Try a visible JPG, PNG or WebP.",
    );
  } finally {
    if (clip) {
      clip.removeAttribute("src");
      clip.load();
    }
  }
}
