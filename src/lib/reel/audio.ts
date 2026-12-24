import { clamp, SAMPLE_RATE as rate, styles, type Options } from "./plan.ts";

export function loopLength(length: number, options: Options) {
  const period = (rate * 60) / (options.bpm ?? styles[options.style].bpm);
  return Math.min(length, Math.round(Math.floor(length / period + 1e-6) * period) || length);
}

// Only mix tracks supplied by the editor. Silent footage is left silent.
// Keep an empty clock buffer for seeking even when no sound was imported.
export function mix(
  original: AudioBuffer | null,
  duration: number,
  options: Options,
  song?: AudioBuffer,
) {
  const length = Math.round(duration * rate);
  const mixed = new AudioBuffer({ length, sampleRate: rate, numberOfChannels: 2 });
  if (!original && !song) return mixed;
  const left = mixed.getChannelData(0),
    right = mixed.getChannelData(1);
  const a = original?.getChannelData(0);
  const b = original?.getChannelData(original.numberOfChannels - 1);
  const source = options.original / 100,
    music = options.music / 100;
  const loop = song && song.length < length ? loopLength(song.length, options) : length;
  const musicL = song?.getChannelData(0),
    musicR = song?.getChannelData(song.numberOfChannels - 1);
  let duck = 1;
  const fade = Math.min(Math.round(0.65 * rate), length / 4);
  for (let i = 0; i < length; i++) {
    const l = (a?.[i] ?? 0) * source,
      r = (b?.[i] ?? 0) * source;
    duck = Math.max(0.32, Math.min(duck + 0.000027, 1 - Math.max(Math.abs(l), Math.abs(r)) * 3.2));
    const j = i % loop;
    const gain = music * duck * Math.min(1, j / 180, (loop - j) / 180, (length - i) / fade);
    left[i] = clamp(l + (musicL?.[j] ?? 0) * gain, -1, 1);
    right[i] = clamp(r + (musicR?.[j] ?? 0) * gain, -1, 1);
  }
  return mixed;
}
