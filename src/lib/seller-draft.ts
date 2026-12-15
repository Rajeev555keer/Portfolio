import { z } from "zod";
import { containsPrivateDetail } from "./chat-privacy.ts";

// Estimates are starter ranges, NOT scraped competitor prices or guaranteed sales values.
export const categories = [
  "Plugin", "Presets", "LUTs", "Templates", "Transitions",
  "Overlays", "Motion Graphics", "Sound Effects", "Fonts", "Stock Footage",
] as const;
export type Category = (typeof categories)[number];
export type Editor = "pr" | "ae" | "dr" | "cc";
export type SellerDraftInput = { fileName: string; editor: Editor; brief: string };
export type SellerDraft = {
  title: string; description: string; category: Category; tags: string[];
  priceMin: number; priceMax: number; price: number;
};
export const inputSchema = z.object({
  fileName: z.string().trim().min(4).max(180).regex(/\.(zip|rar|7z|cube|prfpset|mogrt|ffx|drfx|pdf|mp4|webm|mov)$/i),
  editor: z.enum(["pr", "ae", "dr", "cc"]),
  brief: z.string().trim().max(450),
}).strict();

export const basePrices: Record<Category, [number, number]> = {
  Plugin: [399, 1999], Presets: [149, 699], LUTs: [99, 499],
  Templates: [249, 999], Transitions: [199, 899],
  Overlays: [149, 699], "Motion Graphics": [299, 1299],
  "Sound Effects": [99, 499], Fonts: [99, 399], "Stock Footage": [199, 999],
};
const editorNames: Record<Editor, string> = {
  pr: "Premiere Pro", ae: "After Effects", dr: "DaVinci Resolve", cc: "CapCut",
};

export function guessCategory(fileName: string, brief: string): Category {
  const ext = fileName.split(".").pop()?.toLowerCase() ?? "";
  if (ext === "cube") return "LUTs";
  if (ext === "prfpset" || ext === "ffx") return "Presets";
  if (ext === "mogrt") return "Motion Graphics";
  if (ext === "drfx") return "Transitions";
  if (["mp4", "webm", "mov"].includes(ext)) return "Stock Footage";
  const name = (fileName + " " + brief).toLowerCase();
  for (const [category, match] of [
    ["LUTs", /\bluts?\b|colou?r grad|colour grading|\bcube\b|color look/],
    ["Transitions", /transition|zoom|whip|glitch/],
    ["Plugin", /plugin|extension|script/],
    ["Motion Graphics", /motion graphic|\bmogrt\b|animated title/],
    ["Sound Effects", /sound effect|\bsfx\b|whoosh|audio/],
    ["Fonts", /font|typeface/],
    ["Overlays", /overlay|grain|light leak/],
    ["Presets", /preset|filter|color grade/],
    ["Templates", /template|project file/],
  ] as const) if (match.test(name)) return category;
  return "Templates"; // ZIP/archives do not reveal their actual contents.
}
function titleFromName(fileName: string) {
  const name = fileName.replace(/\.[^.]+$/, "").replace(/[_-]+/g, " ")
    .replace(/\b(?:final|v\d+|latest|download)\b/gi, "")
    .replace(/\s+/g, " ").trim().slice(0, 86);
  const value = name.replace(/\b\p{L}/gu, (c) => c.toUpperCase());
  return value.length >= 4 ? value : "Digital Editing Pack";
}
export function cleanTags(raw: readonly string[]) {
  const out: string[] = [];
  for (const item of raw) {
    const value = item.toLowerCase().replace(/[^\p{L}\p{N} +#-]/gu, " ").replace(/\s+/g," ").trim().slice(0,24);
    if (value.length >= 2 && !out.includes(value) && out.length < 8) out.push(value);
  }
  return out;
}
export function suggestedRange(category: Category) {
  const [priceMin,priceMax] = basePrices[category];
  const center = Math.round(((priceMin + priceMax) / 2) / 10) * 10;
  return { priceMin, priceMax, price: Math.min(50000, Math.max(29,center)) };
}
export function smartDraft(input: SellerDraftInput): SellerDraft {
  const category = guessCategory(input.fileName, input.brief);
  const sensitiveFileName = containsPrivateDetail(input.fileName);
  const title = sensitiveFileName ? "Digital Editing Pack" : titleFromName(input.fileName);
  const note = containsPrivateDetail(input.brief) ? "" : input.brief.trim();
  const description = [
    "Creator-submitted " + category.toLowerCase() + " editing asset: " + title + ".",
    note ? "Creator notes: " + note.slice(0, 300) + "." :
      "File contents and creative effects have not been inspected.",
    "Confirm compatibility with " + editorNames[input.editor] + " and review the product demo before buying.",
  ].join(" ").slice(0, 800);
  const tags = cleanTags([
    category, editorNames[input.editor],
    ...(sensitiveFileName ? [] : input.fileName.replace(/\.[^.]+$/, "").split(/[-_\s]+/).filter((x) => x.length >= 3).slice(0, 5)),
  ]);
  return { title, description, category, tags, ...suggestedRange(category) };
}
export const aiTextSchema = z.object({
  title: z.string().trim().min(4).max(100),
  description: z.string().trim().min(30).max(700),
  category: z.enum(categories),
  tags: z.array(z.string().max(30)).max(12),
}).strict();
export function sanitizeAIDraft(value: unknown, input: SellerDraftInput): SellerDraft {
  const parsed = aiTextSchema.parse(value);
  // Never accept model-generated URLs, contacts, prices, or unverifiable guarantees.
  const unsafe = /https?:\/\/|www\.|@(?:gmail|yahoo|outlook)|guarantee(?:d)?|100%\s*(?:compatible|work)/i;
  if (unsafe.test(parsed.title + " " + parsed.description)) throw new Error("Unverifiable suggestion");
  const category = parsed.category;
  return {
    title: parsed.title, description: parsed.description, category,
    tags: cleanTags([category, editorNames[input.editor], ...parsed.tags]),
    ...suggestedRange(category),
  };
}
