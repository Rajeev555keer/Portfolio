import { grades } from "./color-presets.ts";
import type { Pack } from "./store";
const descriptions: Record<string, string> = {
  "amber-film":
    "Warm up indoor scenes and late-afternoon portraits with amber highlights and richer reds.",
  "arctic-blue":
    "Cool down city scenes with cyan shadows, soft blues and a crisp contrast between light and dark.",
  "silver-mono":
    "Turn a busy frame into a clean black-and-white portrait with punchy contrast and deep shadows.",
  "rose-dusk":
    "Give portraits and lifestyle reels a soft rose tint with gentle contrast and slightly lifted shadows.",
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
