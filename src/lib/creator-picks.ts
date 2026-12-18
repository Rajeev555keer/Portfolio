import { freePacks } from "./free-packs.ts";
import { findPresets, readIntent } from "./preset-finder.ts";
import { paletteStyle, type Filters, type Niche, type SavedLook } from "./creator-profile.ts";
import type { Preference } from "./style-learning.ts";
import type { Pack } from "./store.ts";

const topics: Record<Niche, RegExp> = {
  education:
    /\b(?:teacher|teaching|educational|education|tutorials?|lessons?|lectures?|classes|classroom|coaching|explainer|course|study|subtitles?|captions?)\b|शिक्षा|पढ़ाई|क्लास/i,
  wedding:
    /\b(?:weddings?|bridal|couple|shaadi|shadi|haldi|mehndi|sangeet|marriage)\b|शादी|दुल्हन/i,
  gaming: /\b(?:gamers?|games?|gaming|esports|gameplay|streamers?|glitch|neon)\b|गेमिंग/i,
  travel:
    /\b(?:travel|vlogs?|landscape|outdoor|sunset|beach|mountains?|cinematic travel)\b|यात्रा|सफ़र/i,
  reels: /\b(?:reels?|shorts?|vertical|instagram|tiktok|social|captions?)\b|रील/i,
};

type Options = {
  prompt: string;
  filters: Filters;
  look?: SavedLook;
  preference?: Preference;
  marketplace?: boolean;
  wishlist: readonly string[];
};

export function lookStyle(look: SavedLook) {
  return look.palette ? paletteStyle(look.palette) : look.id;
}

// The catalogue API supplies approved listings. Samples, withdrawn listings and
// built-ins cannot enter the creator shelf. A wishlist adds no new stored data.
export function creatorPicks(
  items: Pack[],
  { prompt, filters, look, preference, marketplace, wishlist }: Options,
) {
  const unique = new Map<string, Pack>();
  if (!marketplace) for (const pack of freePacks) unique.set(pack.id, pack);
  for (const pack of items) {
    if (
      !pack.published ||
      pack.grade ||
      pack.page?.active !== 1 ||
      pack.page.id !== pack.id ||
      (marketplace && !pack.page.sellerOwner) ||
      !Number.isSafeInteger(pack.price) ||
      pack.price < 0 ||
      unique.has(pack.id)
    )
      continue;
    unique.set(pack.id, pack);
  }
  const eligible = [...unique.values()];
  const saved = new Set(wishlist);
  const creators = new Set(
    eligible
      .filter((p) => saved.has(p.id))
      .map((p) => p.page?.sellerId)
      .filter(Boolean),
  );
  const style = look && look.settings.strength > 0 ? lookStyle(look) : undefined;
  const intent = readIntent(prompt);
  const editor = intent.editor || filters.editor;
  const free = filters.free || intent.free;
  // Apply explicit constraints before ranking. A personal signal can only
  // break ties on a deliberate query and can never undo an exclusion.
  const requested = intent.wanted.filter((label) => freePacks.some((p) => p.id === label));
  const results = prompt.trim()
    ? findPresets(eligible, prompt, editor, free, undefined, undefined, eligible.length)
    : eligible
        .filter((p) => (!editor || p.tools.includes(editor)) && (!free || !p.price))
        .map((pack) => ({ pack, why: "Fits your filters", score: 0 }));
  return results
    .flatMap((result) => {
      const p = result.pack;
      const text = [p.name, p.description, p.kind, p.page?.contents].join(" ");
      // A broad association such as travel -> warm is useful for discovery,
      // but isn't evidence that a seller actually offers a requested colour.
      const labels = p.grade
        ? [p.id]
        : style || preference || requested.length
          ? readIntent(text).wanted
          : [];
      if (requested.length && !requested.some((label) => labels.some((id) => id === label)))
        return [];
      const maker = !!p.page?.sellerId && creators.has(p.page.sellerId) && !saved.has(p.id);
      const topic = filters.niche && topics[filters.niche].test(text) ? filters.niche : undefined;
      const similar = !!style && labels.some((label) => label === style);
      // Only reorder compatible colour products. An explicit saved look
      // takes priority over an inferred preference, and search ranks first.
      const learned =
        !!preference &&
        !similar &&
        p.kind === "LUTs" &&
        labels.some((label) => label === preference.id);
      const affinity =
        (learned ? 3 : 0) +
        (maker ? 4 : 0) +
        (topic ? 3 : 0) +
        (similar ? 5 : 0) +
        (p.page?.sellerOwner ? 1 : 0);
      return [{ ...result, maker, topic, similar, learned, affinity, editor }];
    })
    .sort((a, b) => b.score - a.score || b.affinity - a.affinity || a.pack.price - b.pack.price)
    .slice(0, 3);
}
