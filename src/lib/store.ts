// Static samples are kept separate from published listings.
export const software = {
  pr: "Premiere Pro",
  ae: "After Effects",
  dr: "DaVinci Resolve",
  cc: "CapCut",
};
export type Tool = keyof typeof software;
export type Pack = {
  id: string;
  name: string;
  artwork: string;
  tools: Tool[];
  price: number;
  kind: "Plugin" | "Presets" | "LUTs" | "Bundle" | "Templates" | "Transitions" | "Overlays" | "Motion Graphics" | "Sound Effects" | "Fonts" | "Stock Footage";
  description: string;
  includes?: Pack[];
  published?: boolean;
  page?: import("./studio").Listing;
  grade?: import("./color-presets").Grade;
};

// Seller items can be saved and priced even before online payments launch.
export function sellerPaymentBlocked(pack: Pack, enabled: boolean) {
  return !!pack.page?.sellerOwner && (!enabled || pack.page.sellerPaymentReady !== 1);
}

export const bestPicks: Pack[] = [
  {
    id: "type",
    name: "Kinetic Type",
    artwork: "TYPE",
    tools: ["ae"],
    price: 299,
    kind: "Presets",
    description: "Animated titles with elastic entrances, fast word reveals and staggered exits.",
  },
  {
    id: "chroma",
    name: "Cinematic LUTs",
    artwork: "CHROMA",
    tools: ["dr", "pr"],
    price: 149,
    kind: "LUTs",
    description: "Color looks for warm highlights, rich shadows and a soft film finish.",
  },
  {
    id: "flow",
    name: "Flow Transitions",
    artwork: "FLOW",
    tools: ["pr"],
    price: 199,
    kind: "Presets",
    description: "Whip pans, smooth zooms and directional transitions for fast cuts.",
  },
  {
    id: "pop",
    name: "Pop Captions",
    artwork: "POP!",
    tools: ["cc"],
    price: 99,
    kind: "Presets",
    description: "Short-form captions with bold text, word highlights and rhythmic pop-ins.",
  },
];
export const releases: Pack[] = [
  {
    id: "orbit",
    name: "Orbit Motion",
    artwork: "ORBIT",
    tools: ["ae"],
    price: 499,
    kind: "Plugin",
    description: "A motion toolkit for smooth interface reveals, cursor paths and product demos.",
  },
  {
    id: "speed",
    name: "Speed Ramps",
    artwork: "RUSH",
    tools: ["pr"],
    price: 249,
    kind: "Presets",
    description: "Speed changes for action sequences, beat drops and sports edits.",
  },
  {
    id: "glow",
    name: "Neon Glow",
    artwork: "NEON",
    tools: ["dr"],
    price: 249,
    kind: "Presets",
    description: "Soft bloom and luminous edges for night scenes and music videos.",
  },
  {
    id: "cut",
    name: "Beat Cuts",
    artwork: "BEAT",
    tools: ["cc"],
    price: 149,
    kind: "Presets",
    description: "Punchy cuts, quick flashes and camera shakes for beat-synced reels.",
  },
];

function bundle(id: string, name: string, artwork: string, price: number, includes: Pack[]): Pack {
  return {
    id,
    name,
    artwork,
    price,
    includes,
    kind: "Bundle",
    tools: [...new Set(includes.flatMap((p) => p.tools))],
    description: includes.map((p) => p.name).join(" + "),
  };
}
export const bundles = [
  bundle("motion", "Motion Duo", "DUO", 599, [bestPicks[0], releases[0]]),
  bundle("reel", "Reel Essentials", "REELS", 179, [bestPicks[3], releases[3]]),
];
export const featured = [bestPicks[2], releases[0], bestPicks[1]];
export const catalog = [...bestPicks, ...releases, ...bundles];
export const reviews: { name: string; quote: string }[] = [];

// Local bilingual aliases for product discovery (no AI/network call).
// "nahi / नहीं" directly after a colour word excludes that tone instead of recommending it.
const words: Record<string, string> = {
  shaadi: "wedding", shadi: "wedding", शादी: "wedding", विवाह: "wedding",
  dulhan: "wedding", dulha: "wedding", wedding: "wedding",
  rang: "color", colour: "color", रंग: "color", kaler: "color",
  cinematic: "cinematic", sinematik: "cinematic", सिनेमैटिक: "cinematic",
  garam: "warm", वॉर्म: "warm", गरम: "warm", golden: "warm", peela: "warm",
  thanda: "cool", ठंडा: "cool", neela: "blue", नीला: "blue",
  kala: "black", काला: "black", safed: "white", सफेद: "white",
  gulabi: "pink", गुलाबी: "pink", raat: "night", रात: "night",
  lut: "luts", luts: "luts", लट: "luts", preset: "presets", प्रीसेट: "presets",
  plugin: "plugin", प्लगइन: "plugin", transition: "transitions", ट्रांजिशन: "transitions",
  free: "free", muft: "free", मुफ्त: "free", फ्री: "free",
  capcut: "capcut", premiere: "premiere", davinci: "davinci",
};
const filler = new Set(["bilkul","ekdam","tone","tones","rang","color","colour","or","aur","और","mujhe","mere","me","mein","ka","ki","ke","hai","chahiye","dikhao","dikhana","do","for","please","look","लुक","मुझे","का","की","के","चाहिए","को","जैसा","jaisa","wala","wali","वाला","वाली"]);
const negator = new Set(["nahi","nahin","nhi","नहीं","मत","no","not","without","avoid"]);
export function searchTerms(query: string) {
  // Mark characters keep Devanagari syllables intact (e.g. "वॉर्म", "नहीं").
  const parts = query.toLocaleLowerCase().normalize("NFKC").match(/[\p{L}\p{M}\p{N}]+/gu) ?? [];
  const positives: string[] = [];
  const negatives: string[] = [];
  let prefixNegated = false;
  for (let i = 0; i < parts.length; i++) {
    const raw = parts[i];
    if (negator.has(raw)) {
      // "No warm or cool tones" excludes BOTH, while a trailing "nahi" negates the prior tone.
      if (["no","not","without","avoid","मत"].includes(raw)) prefixNegated = true;
      continue;
    }
    if (filler.has(raw)) continue;
    const term = words[raw] ?? raw;
    const next = parts.slice(i + 1, i + 5);
    const trailingNegation = next.some((part, index) =>
      ["nahi","nahin","nhi","नहीं"].includes(part) &&
      next.slice(0, index).every((middle) => filler.has(middle)));
    if (prefixNegated || trailingNegation) negatives.push(term);
    else positives.push(term);
    // A new positive request after a separated clause can reset the excluded list.
    if (!["or","aur","और"].includes(parts[i + 1])) prefixNegated = false;
  }
  return { positives: [...new Set(positives)], negatives: [...new Set(negatives)] };
}
export function searchCatalog(items: Pack[], query: string, tool?: Tool) {
  const { positives, negatives } = searchTerms(query);
  return items.filter((p) => {
    if (tool && !p.tools.includes(tool)) return false;
    const index = [
      p.name, p.description, p.kind,
      p.grade ? "free preset presets luts cube " + p.grade.detail : "",
      ...p.tools.flatMap((t) => [t, software[t]]),
    ].join(" ").toLowerCase();
    return positives.every((term) => index.includes(term)) && negatives.every((term) => !index.includes(term));
  });
}

export function covers(item: Pack, pack: Pack) {
  return item.id === pack.id || !!item.includes?.some((part) => part.id === pack.id);
}
// A bundle replaces any individual copies, never charging twice for a pack.
export function addPack(cart: Pack[], pack: Pack) {
  if (cart.some((item) => covers(item, pack))) return cart;
  return [...cart.filter((item) => !covers(pack, item)), pack];
}
export function restoreCart(raw: string | null, items: Pack[] = catalog): Pack[] {
  try {
    const ids: unknown = JSON.parse(raw || "[]");
    if (!Array.isArray(ids)) return [];
    return items.filter((pack) => ids.includes(pack.id)).reduce(addPack, []);
  } catch {
    return [];
  }
}
export function total(cart: Pack[]) {
  return cart.reduce((sum, p) => sum + p.price, 0);
}
