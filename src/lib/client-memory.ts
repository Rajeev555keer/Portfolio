import { grades } from "./color-presets.ts";
import { readLook, readSettings, type SavedLook } from "./creator-profile.ts";
import type { Match } from "./smart-match.worker.ts";

export const captionStyles = {
  bold: ["Bold", "बोल्ड"],
  clean: ["Clean", "सादा"],
  boxed: ["Box", "बॉक्स"],
  off: ["No captions", "बिना कैप्शन"],
} as const;
export const positions = {
  bottom: ["Lower third", "नीचे"],
  middle: ["Centre", "बीच में"],
  top: ["Upper third", "ऊपर"],
} as const;
export const paces = {
  balanced: ["Balanced", "संतुलित"],
  quick: ["Fast cuts", "तेज़ कट"],
  slow: ["Slow cuts", "धीमे कट"],
} as const;
export type Brand = {
  id: string;
  name: string;
  look: SavedLook;
  caption: keyof typeof captionStyles;
  position: keyof typeof positions;
  captionNotes: string;
  primary: string;
  accent: string;
  text: string;
  pace: keyof typeof paces;
  notes: string;
};
export type Brands = { selected: string; clients: Brand[] };

export function newBrand(id: string, look?: SavedLook): Brand {
  return {
    id,
    name: "",
    look: look ?? { id: "auto", settings: { strength: 70, light: 0, saturation: 0, protect: 65 } },
    caption: "bold",
    position: "bottom",
    captionNotes: "",
    primary: "#192239",
    accent: "#FFD66B",
    text: "#FFFFFF",
    pace: "balanced",
    notes: "",
  };
}
export const emptyBrands: Brands = { selected: "", clients: [] };

export function brandGradeName(look: SavedLook) {
  return (
    grades.find((g) => g.id === look.id)?.name ??
    (look.id === "reference" ? "Reference" : "Fit Check")
  );
}
function clean(value: unknown, max: number) {
  return typeof value === "string"
    ? value
        .replace(/\p{Cc}/gu, (ch) => (ch === "\n" ? ch : " "))
        .trim()
        .slice(0, max)
    : "";
}
export function parseBrand(input: unknown): Brand | undefined {
  if (!input || typeof input !== "object") return;
  const {
    id,
    caption,
    position,
    pace,
    primary,
    accent,
    text,
    look: original,
    ...extra
  } = input as Brand;
  const name = clean(extra.name, 60).replace(/\s+/g, " ");
  if (
    !name ||
    typeof id !== "string" ||
    !/^[a-zA-Z0-9_-]{1,64}$/.test(id) ||
    typeof caption !== "string" ||
    !Object.hasOwn(captionStyles, caption) ||
    typeof position !== "string" ||
    !Object.hasOwn(positions, position) ||
    typeof pace !== "string" ||
    !Object.hasOwn(paces, pace) ||
    ![primary, accent, text].every((c) => typeof c === "string" && /^#[\da-f]{6}$/i.test(c))
  )
    return;
  const settings = readSettings(original?.settings);
  const look = original?.id === "auto" && settings ? { id: "auto", settings } : readLook(original);
  if (!look) return;
  return {
    id,
    name,
    look,
    caption,
    position,
    captionNotes: clean(extra.captionNotes, 140),
    primary,
    accent,
    text,
    pace,
    notes: clean(extra.notes, 400),
  };
}

export function parseBrands(raw: string | null): Brands | null {
  if (raw === null) return emptyBrands;
  try {
    const value = JSON.parse(raw);
    if (!Array.isArray(value?.clients) || typeof value.selected !== "string") return null;
    const clients: Brand[] = [];
    const seen = new Set<string>();
    for (const item of value.clients) {
      const profile = parseBrand(item);
      if (!profile || seen.has(profile.id)) return null;
      clients.push(profile);
      seen.add(profile.id);
    }
    return { selected: seen.has(value.selected) ? value.selected : "", clients };
  } catch {
    return null;
  }
}

export type ClientAction =
  | { type: "select"; id: string }
  | { type: "save"; client: Brand; previous?: Brand }
  | { type: "delete"; previous: Brand };

export function changeBrands(
  book: Brands,
  action: ClientAction,
): Brands | "invalid" | "duplicate" | "stale" {
  if (action.type === "select") {
    if (action.id && !book.clients.some((b) => b.id === action.id)) return "stale";
    return { ...book, selected: action.id };
  }
  const id = action.type === "save" ? action.client.id : action.previous.id;
  const current = book.clients.find((b) => b.id === id);
  if (JSON.stringify(current) !== JSON.stringify(action.previous)) return "stale";
  if (action.type === "delete")
    return {
      selected: book.selected === id ? "" : book.selected,
      clients: book.clients.filter((b) => b.id !== id),
    };
  const client = parseBrand(action.client);
  if (!client) return "invalid";
  if (book.clients.some((b) => b.id !== id && b.name.toLowerCase() === client.name.toLowerCase()))
    return "duplicate";
  return {
    selected: id,
    clients: current
      ? book.clients.map((b) => (b.id === id ? client : b))
      : [...book.clients, client],
  };
}

// A client grade is always a suggestion on a fresh preview. A deliberate
// reference overrides that suggestion for this shot only.
export function brandChoice(matches: Match[], client: Brand, manualReference = false) {
  const { id, settings } = client.look;
  const chosen = manualReference ? undefined : matches.find((m) => m.id === id);
  const match =
    chosen ??
    (manualReference ? matches.find((m) => m.id === "reference") : undefined) ??
    matches.find((m) => grades.some((g) => g.id === m.id)) ??
    matches[0];
  return {
    match,
    settings: chosen
      ? settings
      : {
          strength: manualReference ? 75 : match.best.strength,
          light: 0,
          saturation: 0,
          protect: settings.protect,
          warmth: settings.warmth ?? 0,
        },
  };
}

export function brief(client: Brand) {
  const { name, look, caption, position, captionNotes, pace, notes, primary, accent, text } =
    client;
  const s = look.settings;
  return [
    name,
    "Grade · " +
      brandGradeName(look) +
      (look.id === "auto"
        ? ""
        : " · " + s.strength + "% · Midtones " + s.light + " · Saturation " + s.saturation),
    "Skin protection " + s.protect + "% · Warmth " + (s.warmth ?? 0),
    "Captions · " +
      captionStyles[caption][0] +
      (caption === "off" ? "" : " · " + positions[position][0]) +
      (caption !== "off" && captionNotes ? " · " + captionNotes : ""),
    "Primary " + primary + " · Accent " + accent + " · Text " + text,
    "Editing · " + paces[pace][0] + (notes ? " · " + notes : ""),
  ].join("\n");
}
