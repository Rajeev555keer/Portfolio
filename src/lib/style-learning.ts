import { grades } from "./color-presets.ts";
import { niches, paletteStyle, type Niche, type SavedLook } from "./creator-profile.ts";

type Context = Niche | "general";
// Colour and strength use separate weights. A reference image tells us about
// colour, but its mix has no direct equivalent on a different LUT.
type Estimate = { weight: number; mixWeight: number; mix: number };
type History = { edits: number; styles: Record<string, Estimate> };
export type Learning = {
  active: boolean;
  contexts: Partial<Record<Context, History>>;
};
export type Preference = { id: string; strength?: number };
export const minimumEdits = 3;
const decay = 0.85;
const contexts: Context[] = ["general", ...(Object.keys(niches) as Niche[])];

function validEstimate(input: unknown): Estimate | undefined {
  if (!input || typeof input !== "object") return;
  const { weight, mixWeight, mix } = input as Estimate;
  if (
    [weight, mixWeight, mix].every(Number.isFinite) &&
    weight > 0 &&
    weight <= 7 &&
    mixWeight >= 0 &&
    mixWeight <= weight &&
    mix >= 0 &&
    mix <= 100
  )
    return { weight, mixWeight, mix };
}

// A corrupt or unknown format never counts as consent. Only a fixed set of
// numeric aggregates can cross the storage boundary, even on a shared browser.
export function readLearning(raw: string | null): Learning | null {
  if (!raw || raw.length > 8192) return null;
  try {
    const value = JSON.parse(raw);
    if (
      typeof value?.active !== "boolean" ||
      !value.contexts ||
      typeof value.contexts !== "object" ||
      Array.isArray(value.contexts)
    )
      return null;
    const data: Learning = { active: value.active, contexts: {} };
    for (const key of contexts) {
      const bucket = value.contexts[key];
      if (!bucket) continue;
      if (!Number.isSafeInteger(bucket.edits) || bucket.edits < 1 || bucket.edits > 9999)
        return null;
      const styles: History["styles"] = {};
      for (const grade of grades) {
        const input = bucket.styles?.[grade.id];
        if (input === undefined) continue;
        const estimate = validEstimate(input);
        if (!estimate) return null;
        styles[grade.id] = estimate;
      }
      if (!Object.keys(styles).length) return null;
      data.contexts[key] = { edits: bucket.edits, styles };
    }
    return data;
  } catch {
    return null;
  }
}

export function learnLook(state: Learning, niche: Niche | "", look: SavedLook): Learning {
  const { strength } = look.settings;
  const reference = look.id === "reference" && look.palette;
  const id = reference ? paletteStyle(reference) : look.id;
  if (
    !state.active ||
    !grades.some((g) => g.id === id) ||
    !Number.isFinite(strength) ||
    strength <= 0 ||
    strength > 100
  )
    return state;
  const key = niche || "general";
  const last = state.contexts[key];
  const styles: History["styles"] = {};
  // Exponentially weighted online averages. Older choices fade with *edits*
  // in this category, so time away doesn't erase the user's preferences.
  for (const [style, old] of Object.entries(last?.styles ?? {})) {
    const weight = old.weight * decay;
    if (weight > 0.001) styles[style] = { ...old, weight, mixWeight: old.mixWeight * decay };
  }
  const entry = styles[id] ?? { weight: 0, mixWeight: 0, mix: 0 };
  entry.weight += 1;
  if (!reference) {
    entry.mixWeight += 1;
    entry.mix += (strength - entry.mix) / entry.mixWeight;
  }
  styles[id] = entry;
  const next = { edits: Math.min(9999, (last?.edits ?? 0) + 1), styles };
  return { active: true, contexts: { ...state.contexts, [key]: next } };
}

export function preferredStyle(state: Learning | null, niche: Niche | ""): Preference | undefined {
  const bucket = state?.active && state.contexts[niche || "general"];
  if (!bucket || bucket.edits < minimumEdits) return;
  const styles = Object.entries(bucket.styles);
  const total = styles.reduce((sum, [, row]) => sum + row.weight, 0);
  const top = styles.sort((a, b) => b[1].weight - a[1].weight)[0];
  // Hold back on mixed tastes, and never infer a preferred mix from one use.
  if (!top || top[1].weight < 1.5 || top[1].weight < total * 0.55) return;
  const [id, estimate] = top;
  return estimate.mixWeight >= 1.5
    ? { id, strength: Math.max(1, Math.round(estimate.mix)) }
    : { id };
}

export function suggestedMix(preference: Preference, fitMix: number) {
  return Math.min(preference.strength ?? fitMix, fitMix);
}
