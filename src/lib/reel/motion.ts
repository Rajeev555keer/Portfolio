import { beatAt, clamp, type Cue, type Options } from "./plan.ts";

export const motionLevels = ["clean", "studio", "max"] as const;
export type MotionLevel = (typeof motionLevels)[number];

export function hasMotion(o: Pick<Options, "template" | "motion" | "motionLevel">) {
  return Boolean(o.template && o.motion && (o.motionLevel === "studio" || o.motionLevel === "max"));
}

export const out = (x: number) => 1 - (1 - clamp(x)) ** 4;
export const smooth = (x: number) => {
  const t = clamp(x);
  return t * t * (3 - 2 * t);
};
export const bounce = (x: number) => 1 - Math.exp(-6.2 * clamp(x)) * Math.cos(9 * clamp(x));

// Every layer is a pure function of the project clock. Seeking to a frame or
// dropping preview frames must produce exactly the same pose as offline export.
export function motionAt(o: Options, t: number, duration: number, cut?: number, firstCue?: Cue) {
  const { beat, bar, index, local } = beatAt(t, o.style, o);
  const max = o.motionLevel === "max";
  const first = Math.min(duration * (o.outro.trim() ? 0.53 : 1), bar + (o.offset ?? 0));
  const close = Math.max(o.title.trim() ? first : 0, duration - bar, duration * 0.5);
  const closing = Boolean(o.outro.trim()) && t >= close;
  const repeat =
    max && !closing && index > 0 && index % 3 === 0 && duration - t + local > bar * 0.88;
  const intro = t < first;
  const u = intro ? t / first : repeat ? local / bar : 1;
  const rise = intro ? 1 : smooth(u / 0.21);
  const scene = rise * (1 - smooth((u - 0.67) / 0.32));
  // Promote a real opening phrase without editing the transcript, moving
  // timestamps, or printing the same sentence twice. Leave short cues intact.
  const phraseLength = firstCue ? Math.min(firstCue.end, first) - firstCue.start : 0;
  const spoken =
    hasMotion(o) &&
    o.captions &&
    o.captionStyle === "template" &&
    o.autoTitle !== false &&
    !o.title.trim() &&
    !closing &&
    intro &&
    firstCue &&
    t >= firstCue.start &&
    t < firstCue.end &&
    phraseLength >= 0.55 &&
    firstCue.text.trim().length > 0 &&
    firstCue.text.length <= 36
      ? firstCue
      : undefined;
  const label = closing
    ? o.outro.trim()
    : spoken
      ? spoken.text.trim()
      : intro
        ? o.title.trim()
        : "";
  const labelTime = closing
    ? (t - close) / Math.max(duration - close, 0.001)
    : spoken
      ? Math.min(0.71, 0.075 + (t - spoken.start) / Math.min(phraseLength, 1.38))
      : u;

  // Actual edit points take priority. For an uncut shot use the downbeat,
  // excluding the first frame and the end of a shot with no following beat.
  const next = (index + 1) * bar + (o.offset ?? 0);
  let delta = index && local < bar / 2 ? local : next < duration - 0.065 ? t - next : Infinity;
  if (cut !== undefined && Math.abs(cut) <= Math.abs(delta)) delta = cut;
  const span = Math.min(0.29, beat * 0.54);
  const wipe = o.transitions && o.signature ? clamp(delta / span, -1, 1) : 1;
  const impact = 1 - Math.abs(wipe);
  const phase = (local / beat) % 1;
  const kick = Math.exp(-7 * phase) * (1 - smooth((phase - 0.72) / 0.28));
  const wordHit = spoken
    ? spoken.words.reduce(
        (v, start) => (t < start ? v : Math.max(v, Math.exp(-19 * (t - start)))),
        0,
      )
    : 0;
  return {
    t,
    duration,
    max,
    beat,
    bar,
    index,
    phase,
    kick,
    u,
    scene,
    label,
    labelTime,
    spoken,
    wordHit,
    closing,
    wipe,
    impact,
  };
}
export type MotionTime = ReturnType<typeof motionAt>;
