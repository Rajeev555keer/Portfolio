import { grades } from "./color-presets.ts";
import type { Palette } from "./reference-look.ts";
import { software, type Tool } from "./store.ts";
import type { Adjustments } from "./smart-lut.ts";

export const niches = {
  education: ["Education", "एजुकेशन"],
  wedding: ["Wedding", "शादी"],
  travel: ["Travel", "ट्रैवल"],
  gaming: ["Gaming", "गेमिंग"],
  reels: ["Reels", "रील्स"],
} as const;
export type Niche = keyof typeof niches;
export type Filters = { editor: Tool | ""; niche: Niche | ""; free: boolean };
export type SavedLook = { id: string; settings: Adjustments; palette?: Palette };
export type Profile = { filters?: Filters; look?: SavedLook };
export const defaultFilters: Filters = { editor: "", niche: "", free: false };

function inRange(x: unknown, min: number, max: number): x is number {
  return typeof x === "number" && Number.isFinite(x) && x >= min && x <= max;
}
function readPalette(value: unknown): Palette | undefined {
  if (!value || typeof value !== "object") return;
  const { mid, range, red, blue, chroma } = value as Palette;
  if (
    inRange(mid, 0, 1) &&
    inRange(range, 0, 1) &&
    inRange(red, -1, 1) &&
    inRange(blue, -1, 1) &&
    inRange(chroma, 0, 1)
  )
    return { mid, range, red, blue, chroma };
}

export function readSettings(value: unknown): Adjustments | undefined {
  if (!value || typeof value !== "object") return;
  const { strength, light, saturation, protect, warmth } = value as Adjustments;
  if (
    !inRange(strength, 0, 100) ||
    !inRange(light, -22, 22) ||
    !inRange(saturation, -50, 50) ||
    !inRange(protect, 0, 100) ||
    (warmth !== undefined && !inRange(warmth, -25, 25))
  )
    return;
  return { strength, light, saturation, protect, ...(warmth ? { warmth } : {}) };
}

export function readLook(value: unknown): SavedLook | undefined {
  if (!value || typeof value !== "object") return;
  const { id, settings, palette } = value as SavedLook;
  const clean = readSettings(settings);
  if (!clean) return;
  if (grades.some((g) => g.id === id)) return { id, settings: clean };
  const target = readPalette(palette);
  if (id === "reference" && target) return { id, settings: clean, palette: target };
}

// Whitelist on read AND write. Never persist prompts, names, files or imported LUTs.
export function parseProfile(raw: string | null): Profile {
  const profile: Profile = {};
  if (!raw || raw.length > 2048) return profile;
  try {
    const value = JSON.parse(raw);
    if (value?.filters) {
      const { editor, niche, free } = value.filters;
      if (
        typeof editor === "string" &&
        (!editor || Object.hasOwn(software, editor)) &&
        typeof niche === "string" &&
        (!niche || Object.hasOwn(niches, niche)) &&
        typeof free === "boolean"
      )
        profile.filters = { editor: editor as Tool | "", niche: niche as Niche | "", free };
    }
    const look = readLook(value?.look);
    if (look) profile.look = look;
  } catch {
    /* A damaged browser entry should just disable personalisation. */
  }
  return profile;
}

export function paletteStyle(p: Palette) {
  if (p.chroma < 0.047) return "silver-mono";
  if (p.red > 0.024 && p.blue > 0.012) return "rose-dusk";
  if (p.blue > p.red + 0.016 || p.red < -0.024) return "arctic-blue";
  return "amber-film";
}
