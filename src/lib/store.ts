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
  kind: "Plugin" | "Presets" | "LUTs" | "Bundle";
  description: string;
  includes?: Pack[];
  published?: boolean;
  page?: import("./studio").Listing;
  grade?: import("./color-presets").Grade;
};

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

export function searchCatalog(items: Pack[], query: string, tool?: Tool) {
  const terms = query.trim().toLowerCase().split(/\s+/);
  return items.filter((p) => {
    if (tool && !p.tools.includes(tool)) return false;
    const index = [
      p.name,
      p.description,
      p.kind,
      p.grade ? "free preset presets cube " + p.grade.detail : "",
      ...p.tools.flatMap((t) => [t, software[t]]),
    ]
      .join(" ")
      .toLowerCase();
    return terms.every((term) => index.includes(term));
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
