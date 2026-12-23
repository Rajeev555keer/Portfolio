import { clamp, SAMPLE_RATE, type Cue } from "./plan.ts";
import type { Clip } from "./media";

export const MAX_CLIPS = 12;
export type Cut = { index: number; from: number; duration: number };
type Span = { duration: number };

export function lengthOf(clips: Span[], end = clips.length) {
  return clips.slice(0, end).reduce((sum, clip) => sum + clip.duration, 0);
}

export const uncut = (clips: Span[]): Cut[] =>
  clips.map(({ duration }, index) => ({ index, duration, from: 0 }));

export function cutClips(clips: Clip[], cuts: Cut[]) {
  return cuts.map(({ index, from, duration }) => {
    const clip = clips[index];
    return { ...clip, start: clip.start + from, duration };
  });
}

// Anchor words to their source intervals. Moving or shortening a shot also moves
// its speech. A word that straddles a cut is displayed until the end of the shot.
export function recutCues(clips: Span[], cuts: Cut[], cues: Cue[]) {
  const result: Cue[] = [];
  let dest = 0;
  for (const { index, duration, from } of cuts) {
    const start = lengthOf(clips, index) + from;
    const end = start + duration;
    const left = Math.max(start, lengthOf(clips, index));
    const right = Math.min(end, lengthOf(clips, index + 1));
    for (const cue of cues) {
      if (cue.start >= right || cue.end <= left) continue;
      const tokens = cue.text.split(/\s+/);
      const keep = cue.words
        .map((at, i) => ({ at, token: tokens[i] }))
        .filter(({ at, token }) => token && at >= left - 1e-6 && at < right - 1e-6);
      if (!keep.length) continue;
      const words = keep.map(({ at }) => dest + clamp(at - start, 0, duration));
      const until = dest + Math.min(cue.end, right) - start;
      if (until > words[0])
        result.push({
          start: words[0],
          end: until,
          words,
          text: keep.map((w) => w.token).join(" "),
        });
    }
    dest += duration;
  }
  return result;
}

export function joinAudio(clips: Clip[]) {
  if (!clips.some((c) => c.audio)) return null;
  const result = new AudioBuffer({
    length: Math.round(lengthOf(clips) * SAMPLE_RATE),
    numberOfChannels: Math.max(...clips.map((c) => c.audio?.numberOfChannels ?? 1)),
    sampleRate: SAMPLE_RATE,
  });
  for (const [i, clip] of clips.entries()) {
    if (!clip.audio) continue;
    const start = Math.round((clip.start - clip.audioBase) * SAMPLE_RATE);
    const offset = Math.round(lengthOf(clips, i) * SAMPLE_RATE);
    const count = Math.min(
      Math.round(lengthOf(clips, i + 1) * SAMPLE_RATE) - offset,
      clip.audio.length - start,
    );
    for (let ch = 0; ch < result.numberOfChannels; ch++) {
      const src = clip.audio.getChannelData(Math.min(ch, clip.audio.numberOfChannels - 1));
      const dst = result.getChannelData(ch);
      dst.set(src.subarray(start, start + count), offset);
      const ramp = Math.min(192, Math.floor(count / 2));
      for (let j = 0; j < ramp; j++) {
        dst[offset + j] *= j / ramp;
        dst[offset + count - 1 - j] *= j / ramp;
      }
    }
  }
  return result;
}

// Keep breaths around speech and only drop sustained silence. Preserve a silent
// B-roll shot, which could be intentionally silent.
export function speechCuts(
  pcm: Float32Array,
  rate: number,
  index: number,
  duration: number,
  right?: Float32Array,
) {
  const block = Math.round(rate * 0.02);
  const cuts: Cut[] = [];
  let first = -1,
    last = -1;
  function finish() {
    if (first < 0 || last - first < 0.08) return;
    const from = Math.max(0, first - 0.14);
    const length = Math.min(duration, last + 0.18) - from;
    if (length >= 0.2) cuts.push({ index, from, duration: length });
  }
  for (let i = 0; i < pcm.length; i += block) {
    let energy = 0;
    for (let j = i; j < Math.min(i + block, pcm.length); j++)
      energy += Math.max(pcm[j] ** 2, (right?.[j] ?? 0) ** 2);
    if (energy / block < 0.006 ** 2) continue;
    if (first < 0 || i / rate - last > 0.68) {
      finish();
      first = i / rate;
    }
    last = (i + block) / rate;
  }
  finish();
  if (!cuts.length || duration - lengthOf(cuts) < 0.35) return [{ index, from: 0, duration }];
  return cuts;
}

export type Sample = { time: number; value: number };
// Windows never overlap, even when cutting one long take into a montage.
// Align boundaries to absolute beat time so a short shot cannot cause drift.
export function highlights(
  shots: Span[],
  samples: Sample[][],
  beat: number,
  offset: number,
  beats: number,
) {
  const out: Cut[] = [];
  const stride = beat * beats;
  let at = 0;
  for (const [index, shot] of shots.entries()) {
    const sections =
      shots.length === 1 ? clamp(Math.floor(shot.duration / (stride * 1.35)), 1, 6) : 1;
    const available = shot.duration / sections;
    for (let i = 0; i < sections; i++) {
      let target = offset + (Math.round((at - offset) / beat) + beats) * beat - at;
      if (target > available) target -= Math.ceil((target - available - 1e-6) / beat) * beat;
      const duration = target < 0.3 ? available : Math.min(available, target);
      const begin = i * available;
      let best = -Infinity;
      let from = begin;
      for (const s of samples[index]) {
        if (s.time < begin || s.time >= begin + available) continue;
        const a = clamp(s.time - duration / 2, begin, begin + available - duration);
        const weight = samples[index].reduce((score, frame) => {
          const distance = Math.abs(frame.time - (a + duration / 2));
          return score + (distance <= duration / 2 ? frame.value * (1 - distance / duration) : 0);
        }, 0);
        if (weight > best) {
          best = weight;
          from = a;
        }
      }
      out.push({ index, from, duration });
      at += duration;
    }
  }
  return out;
}

export function subtitleFile(cues: Cue[]) {
  const stamp = (seconds: number) => {
    const ms = Math.round(seconds * 1000);
    const digits = (n: number) => String(n).padStart(2, "0");
    return (
      "00:" +
      digits(Math.floor(ms / 60000)) +
      ":" +
      digits(Math.floor(ms / 1000) % 60) +
      "," +
      String(ms % 1000).padStart(3, "0")
    );
  };
  return (
    cues
      .map((c, i) => [String(i + 1), stamp(c.start) + " --> " + stamp(c.end), c.text].join("\r\n"))
      .join("\r\n\r\n") + "\r\n"
  );
}
