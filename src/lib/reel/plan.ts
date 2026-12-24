import type { TemplateId } from "./templates.ts";
import type { MotionLevel } from "./motion.ts";
export const styles = {
  bloom: { name: "Bloom", bpm: 108, accent: "#ccb3ff", end: "#83eaff" },
  rush: { name: "Rush", bpm: 128, accent: "#ff998c", end: "#ffda82" },
  tide: { name: "Tide", bpm: 90, accent: "#7cf5d6", end: "#bce7ff" },
  ember: { name: "Ember", bpm: 84, accent: "#ffa063", end: "#ffe1aa" },
  candy: { name: "Candy", bpm: 116, accent: "#ff94c5", end: "#f6ef91" },
} as const;

export type Style = keyof typeof styles;
export type Options = {
  style: Style;
  template?: TemplateId;
  motionLevel?: MotionLevel;
  signature?: boolean;
  autoTitle?: boolean;
  accent?: string;
  title: string;
  outro: string;
  format: "9:16" | "1:1" | "16:9" | "4:5";
  look: "natural" | "film" | "cool" | "mono";
  captionStyle: "pop" | "ink" | "solo" | "template";
  captionY: number;
  transition: "prism" | "push" | "fade";
  bpm?: number;
  offset?: number;
  fit: "fill" | "fit" | "auto";
  cards: boolean;
  motion: boolean;
  transitions: boolean;
  captions: boolean;
  original: number;
  music: number;
};
export const defaults: Options = {
  style: "bloom",
  title: "",
  outro: "",
  format: "9:16",
  look: "natural",
  captionStyle: "pop",
  captionY: 73,
  transition: "prism",
  fit: "fill",
  cards: true,
  motion: true,
  transitions: true,
  captions: true,
  original: 100,
  music: 32,
};

export const MAX_SECONDS = 90;
export const FPS = 30;
export const SAMPLE_RATE = 48000;
export const clamp = (value: number, min = 0, max = 1) => Math.max(min, Math.min(max, value));
export const beatLength = (style: Style) => 60 / styles[style].bpm;
export function clock(seconds: number) {
  const s = Math.max(0, Math.floor(seconds));
  return [Math.floor(s / 60), s % 60].map((n) => String(n).padStart(2, "0")).join(":");
}

export function sizeFor(format: Options["format"], size = 720) {
  if (format === "4:5") return { width: size, height: Math.round(size * 1.25) };
  const long = Math.round((size * 16) / 9);
  return { width: format === "16:9" ? long : size, height: format === "9:16" ? long : size };
}

// Decide separately for each shot, including mixed-orientation timelines.
export function framing(mode: Options["fit"], inputAspect: number, outputAspect: number) {
  if (mode !== "auto") return mode;
  const difference = inputAspect / outputAspect;
  return Math.min(difference, 1 / difference) < 0.84 ? "fit" : "fill";
}

export function beatAt(time: number, style: Style, grid?: Pick<Options, "bpm" | "offset">) {
  const beat = grid?.bpm ? 60 / grid.bpm : beatLength(style);
  time = Math.max(0, time - (grid?.offset ?? 0));
  const bar = beat * 4;
  const index = Math.floor(time / bar + 1e-8);
  const local = time - index * bar;
  return { beat, bar, index, local, pulse: Math.exp(-7 * ((local / beat) % 1)) };
}

export type Cue = { start: number; end: number; text: string; words: number[] };
export type Chunk = { timestamp: [number | null, number | null]; text: string };

function phrases(text: string) {
  const tokens = text.trim().split(/\s+/).filter(Boolean);
  const lines: string[][] = [];
  for (const token of tokens) {
    const last = lines.at(-1);
    if (!last || last.length >= 4 || last.join(" ").length + token.length >= 26)
      lines.push([token]);
    else last.push(token);
  }
  return lines;
}

export function timedPhrase(text: string, start: number, end: number): Cue[] {
  const lines = phrases(text);
  const step = (end - start) / lines.flat().length;
  let offset = 0;
  return lines.map((parts) => {
    const words = parts.map(() => start + offset++ * step);
    return { start: words[0], end: start + offset * step, text: parts.join(" "), words };
  });
}

// Preserve pauses between spoken phrases, including clips that end in mid-sentence.
export function speechCues(chunks: Chunk[], duration: number): Cue[] {
  const cues: Cue[] = [];
  for (const {
    timestamp: [from, to],
    text,
  } of chunks) {
    const last = cues.at(-1);
    const word = text.trim();
    if (!word || from == null || !Number.isFinite(from) || from >= duration) continue;
    const start = Math.max(0, last?.words.at(-1) ?? 0, from);
    const end = clamp(Math.max(to ?? start + 0.5, start + 0.08), start, duration);
    if (
      last &&
      start - last.end < 0.5 &&
      last.words.length < 4 &&
      last.text.length + word.length < 26 &&
      !/[.!?।]$/.test(last.text)
    ) {
      last.text += " " + word;
      last.words.push(start);
      last.end = end;
    } else {
      if (last) last.end = Math.min(start, last.end + 0.15);
      cues.push({ start, end, text: word, words: [start] });
    }
  }
  return cues.filter((cue) => cue.end > cue.start);
}

// Corrections keep speech timing. A new script is spaced across the selected range.
export function scriptCues(script: string, original: Cue[], duration: number) {
  const lines = script
    .trim()
    .split(/\n/)
    .map((line) => line.trim())
    .filter(Boolean);
  if (!lines.length) return [];
  if (original.length === lines.length) {
    return lines.flatMap((line, i) => {
      const cue = original[i];
      return line === cue.text ? [cue] : timedPhrase(line, cue.start, cue.end);
    });
  }
  return lines.flatMap((line, i) =>
    timedPhrase(line, (duration * i) / lines.length, (duration * (i + 1)) / lines.length),
  );
}

// Hinglish models without word timestamps work best in short windows. Cut near
// the quietest 100 ms, then leave long stretches of silence free of captions.
export function speechWindows(pcm: Float32Array) {
  const rate = 16000,
    block = rate / 10;
  const energy: number[] = [];
  for (let i = 0; i < pcm.length; i += block) {
    let sum = 0;
    for (let j = i; j < Math.min(i + block, pcm.length); j++) sum += pcm[j] * pcm[j];
    energy.push(Math.sqrt(sum / block));
  }
  const spans: { start: number; end: number }[] = [];
  let begin = 0;
  while (begin < energy.length) {
    while (begin < energy.length && energy[begin] < 0.003) begin++;
    if (begin === energy.length) break;
    let end = Math.min(energy.length, begin + 120);
    if (end < energy.length) {
      let quietest = end - 1;
      for (let i = end - 2; i >= begin + 80; i--) if (energy[i] < energy[quietest]) quietest = i;
      end = quietest + 1;
    }
    for (let i = begin + 5; i < end; i++) {
      if (energy.slice(i - 5, i + 1).every((n) => n < 0.003)) {
        end = i + 1;
        break;
      }
    }
    let last = end;
    while (last > begin && energy[last - 1] < 0.003) last--;
    if (last - begin >= 2)
      spans.push({
        start: Math.max(0, (begin - 1) * block),
        end: Math.min(pcm.length, (last + 1) * block),
      });
    begin = end;
  }
  return spans;
}
