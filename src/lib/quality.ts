// All times are in seconds on the source timeline. A finding is a review
// suggestion, never a claim that the edit or artistic choice is wrong.
export const categories = {
  silence: "audio",
  peaks: "audio",
  louder: "audio",
  music: "audio",
  black: "picture",
  white: "picture",
  skin: "picture",
  exposure: "picture",
  spelling: "captions",
  repeat: "captions",
  low: "captions",
  speed: "captions",
  overlap: "captions",
  outside: "captions",
} as const;
export type Reason = keyof typeof categories;
export type Finding = { reason: Reason; at: number; end: number; evidence?: string };
export type Cue = { at: number; end: number; text: string; low?: boolean };
export type Sound = { at: number; end: number; db: number; peaks: number };
export type Mix = { at: number; end: number; music: number; voice: number };
export type Face = { x: number; y: number; size: number; red: number; blue: number };
export type Frame = { at: number; brightness: number; black: number; white: number; face?: Face };

export function timecode(seconds: number) {
  const ticks = Math.floor((seconds + 0.00001) * 10);
  const two = (n: number) => String(n).padStart(2, "0");
  return two(Math.floor(ticks / 600)) + ":" + two(Math.floor(ticks / 10) % 60) + "." + (ticks % 10);
}

export function groupFindings(input: Finding[], duration: number) {
  const result: Finding[] = [];
  const recent = new Map<string, Finding>();
  for (const f of [...input].sort((a, b) => a.at - b.at)) {
    const at = Math.max(0, Math.min(f.at, duration - 0.05));
    const key = [f.reason, f.evidence].join("|");
    const last = recent.get(key);
    // Repeated near-limit peaks and a persistent footer need one review,
    // not separate alerts for each syllable or sampled frame.
    const gap =
      f.reason === "peaks" || f.reason === "low"
        ? 2.2
        : f.reason === "spelling" || f.reason === "repeat"
          ? 1.2
          : 0.15;
    if (last && at <= last.end + gap) {
      last.end = Math.min(duration, Math.max(f.end, last.end));
      continue;
    }
    const row = { ...f, at, end: Math.min(duration, Math.max(at, f.end)) };
    result.push(row);
    recent.set(key, row);
  }
  return result;
}

// Measure every channel separately. Averaging samples first could mistake
// opposite-polarity stereo for silence or hide an overloaded left channel.
export function levels(channels: Float32Array[], rate: number): Sound[] {
  const length = channels[0].length;
  const step = Math.round(rate / 10);
  const windows: Sound[] = [];
  for (let from = 0; from < length; from += step) {
    const to = Math.min(from + step, length);
    let power = 0,
      peaks = 0;
    for (const ch of channels) {
      let sum = 0,
        hits = 0;
      for (let i = from; i < to; i++) {
        sum += ch[i] * ch[i];
        if (Math.abs(ch[i]) >= 0.995) hits++;
      }
      power = Math.max(power, sum / (to - from));
      peaks = Math.max(peaks, hits);
    }
    windows.push({
      at: from / rate,
      end: to / rate,
      db: 10 * Math.log10(Math.max(power, 1e-10)),
      peaks,
    });
  }
  return windows;
}

function runs<T extends { at: number; end: number }>(
  input: T[],
  predicate: (row: T) => boolean,
  minimum: number,
  reason: Reason,
) {
  const result: Finding[] = [];
  let range: Finding | undefined;
  for (const w of input) {
    if (!predicate(w)) {
      range = undefined;
      continue;
    }
    if (!range || w.at > range.end + 0.01) {
      range = { at: w.at, end: w.end, reason };
      result.push(range);
    } else range.end = w.end;
  }
  return result.filter((f) => f.end - f.at + 0.0001 >= minimum);
}

export function soundIssues(windows: Sound[]) {
  const active = windows
    .map((w) => w.db)
    .filter((db) => db > -45)
    .sort((a, b) => a - b);
  const median = active[Math.floor(active.length / 2)] ?? 0;
  return [
    ...runs(windows, (w) => w.db < -50, 1.2, "silence"),
    ...runs(windows, (w) => w.peaks >= 16, 0.1, "peaks"),
    ...runs(windows, (w) => w.peaks < 16 && w.db >= median + 8 && w.db > -15, 0.5, "louder"),
  ];
}

// Class probabilities are not stem volumes. Only flag sustained music when
// a line is expected (timed subtitles or speech on both sides of the break).
export function musicIssues(mix: Mix[], windows: Sound[], cues: Cue[]) {
  const speech = mix.filter((m) => m.voice >= 0.48 && m.voice > m.music);
  return runs(
    mix,
    (m) => {
      if (m.music < 0.54 || m.voice > 0.33 || m.music - m.voice < 0.35) return false;
      const inLine = cues.some((c) => Math.min(c.end, m.end) - Math.max(c.at, m.at) > 0.3);
      const nearSpeech =
        speech.some((s) => s.end <= m.at && m.at - s.end < 3) &&
        speech.some((s) => s.at >= m.end && s.at - m.end < 3);
      if (!inLine && !nearSpeech) return false;
      const block = windows.filter((w) => w.at >= m.at && w.at < m.end);
      return block.length > 0 && block.filter((w) => w.db > -25).length >= block.length * 0.5;
    },
    1.45,
    "music",
  );
}

export type Box = { originX: number; originY: number; width: number; height: number };
export function picture(
  data: Uint8ClampedArray,
  width: number,
  height: number,
  at: number,
  box?: Box,
): Frame {
  let sum = 0,
    black = 0,
    white = 0;
  const total = width * height;
  for (let i = 0; i < data.length; i += 4) {
    const light = 0.2126 * data[i] + 0.7152 * data[i + 1] + 0.0722 * data[i + 2];
    sum += light;
    if (light < 12) black++;
    if (light > 247) white++;
  }
  const out: Frame = { at, brightness: sum / total, black: black / total, white: white / total };
  if (!box || box.width < 30 || box.height < 30) return out;
  // Use two cheek patches inside a single detected face. Normalise for
  // brightness and use medians to suppress small highlights and facial hair.
  const { originX: x, originY: y, width: w, height: h } = box;
  const red: number[] = [],
    blue: number[] = [];
  for (let j = Math.max(0, Math.round(y + 0.5 * h)); j < Math.min(height, y + 0.67 * h); j++) {
    for (let i = Math.max(0, Math.round(x + 0.18 * w)); i < Math.min(width, x + 0.82 * w); i++) {
      const u = (i - x) / w;
      if (u > 0.36 && u < 0.64) continue;
      const off = 4 * (j * width + i);
      const r = data[off],
        g = data[off + 1],
        b = data[off + 2],
        s = r + g + b;
      if (s < 85 || s > 700 || Math.max(r, g, b) >= 253) continue;
      red.push(r / s);
      blue.push(b / s);
    }
  }
  if (red.length > w * h * 0.023) {
    const median = (a: number[]) => a.sort((a, b) => a - b)[Math.floor(a.length / 2)];
    out.face = {
      x: (x + w * 0.5) / width,
      y: (y + h * 0.5) / height,
      size: w / width,
      red: median(red),
      blue: median(blue),
    };
  }
  return out;
}

export function pictureIssues(frames: Frame[], duration: number) {
  const result: Finding[] = [];
  let comparisons = 0;
  for (let i = 0; i < frames.length; i++) {
    const f = frames[i],
      previous = frames[i - 1];
    const add = (reason: Reason) =>
      result.push({ at: f.at, end: frames[i + 1]?.at ?? duration, reason });
    if (f.black > 0.982) {
      add("black");
      continue;
    }
    if (f.white > 0.982) {
      add("white");
      continue;
    }
    if (!previous || previous.white > 0.982 || previous.black > 0.982) continue;
    const a = previous.face,
      b = f.face;
    if (
      a &&
      b &&
      Math.abs(a.x - b.x) < 0.18 &&
      Math.abs(a.y - b.y) < 0.18 &&
      Math.abs(Math.log(a.size / b.size)) < 0.38
    ) {
      comparisons++;
      if (Math.hypot(a.red - b.red, a.blue - b.blue) > 0.056) add("skin");
    }
    if (Math.abs(f.brightness - previous.brightness) > 85) add("exposure");
  }
  return { findings: result, comparisons };
}
