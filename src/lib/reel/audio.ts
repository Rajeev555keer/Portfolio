import {
  beatLength,
  clamp,
  SAMPLE_RATE as rate,
  styles,
  type Options,
  type Style,
} from "./plan.ts";
import { hasMotion } from "./motion.ts";

const tau = 2 * Math.PI;
const hz = (midi: number) => 440 * 2 ** ((midi - 69) / 12);
const frame = (time: number) => Math.round(time * rate);
type Tracks = { bed: Float32Array; hits: Float32Array };

// Compose the loops in samples so playback and export have identical downbeats.
// The drums, plucks, pads and sweeps are synthesized, without third-party audio.
type Animation = Pick<Options, "template" | "motionLevel" | "motion" | "signature" | "transitions">;
export function score(
  style: Style,
  duration: number,
  bpm?: number,
  offset = 0,
  animation?: Animation,
  cuts: number[] = [],
): Tracks {
  const length = frame(duration);
  const beat = bpm ? 60 / bpm : beatLength(style);
  const bed = new Float32Array(length),
    hits = new Float32Array(length);
  const { root } = styles[style];
  const soft = style === "ember";
  const bright = style === "candy";
  const notes = new Map<string, Float32Array>();
  let seed = 773;
  const noise = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 2 ** 31 - 1;

  function make(seconds: number, sample: (t: number) => number) {
    const out = new Float32Array(frame(seconds));
    for (let i = 0; i < out.length; i++) out[i] = sample(i / rate);
    return out;
  }
  function put(track: Float32Array, time: number, sample: Float32Array, gain: number) {
    const start = frame(time);
    const end = Math.min(length - start, sample.length);
    for (let i = Math.max(0, -start); i < end; i++) track[start + i] += sample[i] * gain;
  }
  function tone(midi: number, long = false) {
    const key = midi + (long ? "pad" : "key");
    if (!notes.has(key)) {
      const f = hz(midi) * tau;
      const seconds = beat * (long ? 4.2 : 1.8);
      notes.set(
        key,
        make(seconds, (t) => {
          if (!long && bright)
            return (
              Math.min(1, t * 180) *
              Math.exp(-9 * t) *
              (Math.sin(f * t) + 0.28 * Math.sin(f * 3.01 * t))
            );
          if (soft)
            return (
              Math.min(1, t * (long ? 6 : 55)) *
              Math.exp(-(long ? 1 : 3.1) * t) *
              clamp((seconds - t) * 10) *
              (Math.sin(f * t + 0.8 * Math.sin(2 * f * t) * Math.exp(-7 * t)) +
                0.12 * Math.sin(f * t * 1.007))
            );
          const attack = Math.min(1, t / (long ? 0.09 : 0.008));
          const env = attack * Math.exp(-(long ? 0.8 : 5.2) * t) * clamp((seconds - t) * 9);
          return (
            env *
            (0.76 * Math.sin(f * t) +
              0.24 * Math.sin(f * t * 1.004) +
              0.16 * Math.sin(2 * f * t) +
              0.07 * Math.sin(3 * f * t))
          );
        }),
      );
    }
    return notes.get(key)!;
  }

  const kick = make(
    0.38,
    (t) => Math.sin(tau * (49 * t + 2.5 * (1 - Math.exp(-42 * t)))) * Math.exp(-11 * t),
  );
  let last = 0;
  const hat = make(0.086, (t) => {
    const n = noise(),
      high = n - last;
    last = n;
    return high * Math.exp(-62 * t);
  });
  const clap = make(
    0.19,
    (t) => (noise() * 0.8 + Math.sin(tau * 188 * t) * 0.24) * Math.exp(-24 * t),
  );
  const bell = make(
    0.45,
    (t) => Math.sin(tau * hz(root + 29) * t) * Math.exp(-12 * t) * clamp(t * 300),
  );
  let slow = 0,
    fast = 0;
  const sweep = make(0.48, (t) => {
    const x = t / 0.48;
    const n = noise();
    slow += (n - slow) * 0.025;
    fast += (n - fast) * (0.06 + 0.56 * x * x);
    return (fast - slow) * Math.sin(Math.PI * x) ** 2;
  });

  const chords = [
    [0, 3, 7, 10],
    [-4, 0, 3, 7],
    [3, 7, 10, 14],
    [-2, 2, 5, 9],
  ];
  const pattern = soft
    ? [0, -1, -1, 2, -1, 1, -1, -1]
    : bright
      ? [2, 1, -1, 3, 2, -1, 0, 1]
      : style === "rush"
        ? [0, 2, 1, 2, 0, 2, 3, 1]
        : style === "tide"
          ? [2, -1, -1, 0, -1, 1, -1, -1]
          : [1, -1, 2, 3, -1, 2, 0, -1];
  for (let bar = 0; bar * 4 * beat < duration; bar++) {
    const time = offset + bar * 4 * beat;
    const chord = bright
      ? [
          [0, 4, 7, 11],
          [5, 9, 12, 16],
          [-3, 0, 4, 7],
          [-5, -1, 2, 7],
        ][bar % 4]
      : chords[bar % 4];

    put(hits, time + 0.03, bell, soft ? 0.06 : bar ? 0.15 : 0.25);
    if (bar) put(hits, time - 0.29, sweep, soft ? 0.26 : 0.54);
    else put(hits, time + 0.06, sweep, 0.3);
    if (bpm) continue;
    for (const key of chord) put(bed, time, tone(root + key + 12, true), 0.105);
    put(bed, time, tone(root + chord[0] - 12, true), 0.31);
    for (let i = 0; i < 8; i++) {
      const t = time + (i * beat) / 2 + (soft && i % 2 ? 0.06 * beat : 0);
      if (soft) {
        if (i === 0 || i === 5) put(bed, t, kick, 0.43);
        if (i === 4) put(bed, t, clap, 0.14);
        if (i % 2) put(bed, t, hat, 0.048);
      } else {
        if (i === 0 || i === 4 || (style === "rush" && i % 2 === 0) || (i === 7 && bar % 2))
          put(bed, t, kick, 0.56);
        if (i === 2 || i === 6) put(bed, t, clap, 0.24);
        if (i % 2 || style === "rush") put(bed, t, hat, i % 2 ? 0.09 : 0.04);
      }
      if (pattern[i] < 0) continue;
      const key = tone(root + chord[pattern[i]] + 24);
      put(bed, t, key, 0.185);
      put(bed, t + beat * 0.75, key, 0.048);
    }
  }
  if (animation && hasMotion(animation)) {
    // Generate short, original Foley at the exact frame events. This stays on
    // the effects bus, so importing a song never disables motion sync.
    const kind = animation.template;
    const amount = animation.motionLevel === "max" ? 1 : 0.62;
    const knock = make(0.37, (t) => {
      const envelope = clamp(t * 600) * Math.exp(-13 * t);
      const phase = tau * (49 * t + 1.61 * (1 - Math.exp(-69 * t)));
      return envelope * (Math.sin(phase) + 0.2 * Math.sin(phase * 2));
    });
    const snap = make(0.16, (t) => {
      const click = Math.exp(-87 * t) + 0.7 * Math.exp(-114 * Math.abs(t - 0.069));
      return (noise() * 0.58 + 0.36 * Math.sin(tau * 1030 * t)) * click;
    });
    const pop = make(
      0.26,
      (t) =>
        Math.sin(tau * (260 * t + 20 * (1 - Math.exp(-31 * t)))) *
        Math.exp(-22 * t) *
        clamp(t * 420),
    );
    const ping = make(
      0.51,
      (t) => Math.sin(tau * hz(root + 39) * t) * Math.exp(-11 * t) * clamp(t * 340),
    );
    function land(time: number) {
      const putFx = (sample: Float32Array, delay: number, volume: number) =>
        put(hits, time + delay, sample, amount * volume);
      switch (kind) {
        case "golden":
          putFx(snap, 0, 0.33);
          putFx(ping, 0.06, 0.09);
          break;
        case "tech":
          putFx(snap, 0, 0.22);
          putFx(ping, 0.017, 0.19);
          putFx(bell, 0.083, 0.12);
          break;
        case "mic":
          putFx(knock, 0, 0.28);
          putFx(snap, 0.021, 0.15);
          break;
        case "diary":
          putFx(pop, 0, 0.29);
          putFx(snap, 0.085, 0.16);
          break;
        case "punch":
          putFx(knock, 0, 0.53);
          putFx(clap, 0.015, 0.17);
          break;
      }
    }
    land(Math.min(0.22, beat * 0.39));
    if (kind === "tech") put(hits, (offset + beat * 4) * 0.35, snap, 0.43 * amount);
    if (kind === "diary") put(hits, beat * 0.78, pop, 0.18 * amount);
    if (animation.transitions && animation.signature) {
      for (let n = offset + beat * 4; n < duration - 0.065; n += beat * 4) land(n);
      for (const point of cuts) {
        const bar = Math.round((point - offset) / (beat * 4));
        if (bar > 0 && Math.abs(point - (bar * beat * 4 + offset)) < 0.18) continue;
        put(hits, point - 0.29, sweep, 0.33 * amount);
        land(point);
      }
    }
  }
  return { bed, hits };
}

export function loopLength(length: number, options: Options) {
  const period = (rate * 60) / (options.bpm ?? styles[options.style].bpm);
  return Math.min(length, Math.round(Math.floor(length / period + 1e-6) * period) || length);
}

export function mix(
  original: AudioBuffer | null,
  { bed, hits }: Tracks,
  options: Options,
  song?: AudioBuffer,
) {
  const mixed = new AudioBuffer({ length: bed.length, sampleRate: rate, numberOfChannels: 2 });
  const left = mixed.getChannelData(0),
    right = mixed.getChannelData(1);
  const a = original?.getChannelData(0);
  const b = original?.getChannelData(original.numberOfChannels - 1);
  const source = options.original / 100,
    fx = options.effects / 100,
    music = options.music / 100;
  const loop = song ? loopLength(song.length, options) : bed.length;
  const musicL = song?.getChannelData(0) ?? bed;
  const musicR = song?.getChannelData(song.numberOfChannels - 1) ?? bed;
  let duck = 1;
  const fade = Math.min(frame(0.65), bed.length / 4);
  for (let i = 0; i < bed.length; i++) {
    const l = (a?.[i] ?? 0) * source,
      r = (b?.[i] ?? 0) * source;
    // Quick attack and slow recovery keep the beat behind dialogue.
    duck = Math.max(0.32, Math.min(duck + 0.000027, 1 - Math.max(Math.abs(l), Math.abs(r)) * 3.2));
    const j = i % loop;
    const gain = music * (song ? Math.min(1, j / 180, (loop - j) / 180) : 1);
    const backing = duck * Math.min(1, (bed.length - i) / fade);
    const envelope = Math.min(1, i / 180, (bed.length - i) / 450);
    left[i] = clamp(l + (musicL[j] * gain + hits[i] * fx) * backing, -0.99, 0.99) * envelope;
    right[i] = clamp(r + (musicR[j] * gain + hits[i] * fx) * backing, -0.99, 0.99) * envelope;
  }
  return mixed;
}
