import { grades } from "./color-presets.ts";
import type { Pack } from "./store";
const descriptions: Record<string, string> = {
  "amber-film": "Bring out the glow of golden hour with amber highlights and richer reds.",
  "arctic-blue": "Bring out detail in snow and cloud with cool blue shadows and crisp contrast.",
  "silver-mono":
    "Give night scenes a black-and-white film look with bright signs and deep shadows.",
  "rose-dusk": "Add a soft rose tint to sunset skies and lift the shadows in coastal scenes.",
};
export const freePacks: Pack[] = grades.map((grade) => ({
  id: grade.id,
  name: grade.name,
  grade,
  tools: ["pr", "dr"],
  kind: "LUTs",
  artwork: grade.name.split(" ")[0].toUpperCase(),
  price: 0,
  description: descriptions[grade.id],
}));

export const listingPack = (p: import("./studio").Listing): Pack => ({
  id: p.id,
  name: p.name,
  tools: [p.tool],
  price: p.price,
  kind: p.kind,
  artwork: p.name.split(" ")[0].toUpperCase().slice(0, 5),
  description: p.description,
  published: true,
  page: p,
});
