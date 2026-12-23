import { clamp } from "./plan.ts";

// A 100 Hz onset envelope from full-band and low-pass energy. Positive flux
// favours drum attacks over sustained notes and vocals.
export function detectBeat(pcm: Float32Array, rate: number) {
  const hop = Math.round(rate / 100);
  const signal = new Float32Array(Math.floor(pcm.length / hop));
  const alpha = 1 - Math.exp((-2 * Math.PI * 160) / rate);
  let low = 0,
    last = 0,
    power = 0;
  for (let i = 0; i < signal.length; i++) {
    let all = 0,
      bass = 0;
    for (let j = i * hop; j < (i + 1) * hop; j++) {
      low += alpha * (pcm[j] - low);
      bass += low * low;
      all += pcm[j] * pcm[j];
    }
    const next = Math.log1p(Math.sqrt((all + 4 * bass) / hop) * 30);
    const flux = Math.max(0, next - last);
    signal[i] = flux;
    power += flux * flux;
    last = next;
  }
  if (signal.length < 180 || power < 0.05) return null;
  function correlation(lag: number) {
    let result = 0;
    const shift = Math.floor(lag);
    const f = lag - shift;
    for (let i = shift + 1; i < signal.length; i++) {
      result += signal[i] * (signal[i - shift] * (1 - f) + signal[i - shift - 1] * f);
    }
    return result / power;
  }
  let best = 0,
    tempo = 0;
  for (let bpm = 70; bpm <= 175; bpm++) {
    const step = 6000 / bpm;
    const strength = correlation(step) + 0.5 * correlation(step * 2) + 0.25 * correlation(step * 3);
    if (strength > best) {
      best = strength;
      tempo = bpm;
    }
  }
  if (best < 0.18) return null;
  // Refine fractional BPM over the whole selection, then locate the beat phase.
  let bpm = tempo,
    offset = 0,
    max = 0;
  for (let n = -15; n <= 15; n++) {
    const candidate = tempo + n / 10;
    const period = 6000 / candidate;
    const bins = new Float32Array(Math.round(period));
    for (let i = 0; i < signal.length; i++)
      bins[Math.round(((i % period) * bins.length) / period) % bins.length] += signal[i];
    for (let i = 0; i < bins.length; i++) {
      const sum =
        bins[i] + 0.65 * (bins[(i + 1) % bins.length] + bins[(i + bins.length - 1) % bins.length]);
      if (sum > max) {
        bpm = candidate;
        offset = i / 100;
        max = sum;
      }
    }
  }
  return { bpm, offset: clamp(offset, 0, 60 / bpm) };
}

export function waveform(pcm: Float32Array, count = 96, length = pcm.length, loop = pcm.length) {
  const peaks = Array.from({ length: count }, (_, i) => {
    let peak = 0;
    for (let j = Math.floor((i * length) / count); j < ((i + 1) * length) / count; j += 4)
      peak = Math.max(peak, Math.abs(pcm[j % loop]));
    return peak;
  });
  const max = Math.max(...peaks, 0.01);
  return peaks.map((p) => Math.max(0.06, p / max));
}
