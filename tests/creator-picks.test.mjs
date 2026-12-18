import test from "node:test";
import assert from "node:assert/strict";
import { creatorPicks } from "../src/lib/creator-picks.ts";
import { defaultFilters, parseProfile, paletteStyle } from "../src/lib/creator-profile.ts";
import { listingPack, freePacks } from "../src/lib/free-packs.ts";
import { paletteFromImage, referenceLook } from "../src/lib/reference-look.ts";
import {
  bake,
  neutral,
  parseCube,
  pixelsForFit,
  render,
  sample,
  serializeCube,
} from "../src/lib/smart-lut.ts";

const image = (...colours) => new Uint8ClampedArray(colours.flatMap((rgb) => [...rgb, 255]));
const source = image([38, 61, 85], [85, 129, 158], [221, 228, 238]);
const reference = image([95, 65, 42], [190, 141, 110], [247, 232, 188]);
const target = paletteFromImage(reference);
const fit = (input, palette) => referenceLook(pixelsForFit(input), palette);
const settings = { ...neutral(81), light: -8, protect: 60, saturation: 5 };
const look = { id: "reference", settings, palette: target };

test("reference colour shifts the middle grey towards the requested warmth and exposure", () => {
  const before = paletteFromImage(source);
  const cube = fit(source, target);
  const result = paletteFromImage(render(source, cube));
  assert.ok(result.red > before.red);
  assert.ok(result.blue < before.blue);
  assert.ok(Math.abs(result.mid - target.mid) < Math.abs(before.mid - target.mid));
  assert.deepEqual(sample(cube, 0, 0, 0), [0, 0, 0]);
  assert.deepEqual(sample(cube, 1, 1, 1), [1, 1, 1]);
  assert.ok(cube.data.every((x) => Number.isFinite(x) && x >= 0 && x <= 1));
  assert.equal(paletteStyle(target), "amber-film");
  assert.equal(paletteStyle(before), "arctic-blue");
});

test("reference self-match is an identity and a mono reference works at full strength", () => {
  for (const input of [source, reference, image([180, 180, 180]), image([255, 80, 0])]) {
    assert.deepEqual(render(input, fit(input, paletteFromImage(input))), input);
  }
  const bw = paletteFromImage(image([39, 39, 39], [110, 110, 110], [250, 250, 250]));
  assert.equal(paletteStyle(bw), "silver-mono");
  assert.ok(paletteFromImage(render(source, fit(source, bw))).chroma < 0.01);
});

test("reference analysis ignores transparent pixels and rejects blank or unreadable frames", () => {
  assert.deepEqual(paletteFromImage(new Uint8ClampedArray([...reference, 0, 0, 255, 0])), target);
  for (const input of [
    new Uint8ClampedArray(),
    new Uint8ClampedArray(4),
    image([0, 0, 0]),
    image([255, 255, 255]),
  ])
    assert.throws(() => paletteFromImage(input));
});

test("look adapts to new footage, and the downloaded 33-point grid renders the same pixels", () => {
  const first = fit(source, target);
  const next = fit(reference, target);
  assert.notDeepEqual(sample(first, 0.5, 0.5, 0.5), sample(next, 0.5, 0.5, 0.5));
  const adjusted = bake(first, settings);
  const parsed = parseCube(serializeCube(adjusted));
  assert.equal(parsed.size, 33);
  assert.deepEqual(render(source, parsed), render(source, adjusted));
  assert.deepEqual(render(source, bake(first, neutral(0))), source);
});

test("device profile only stores allowed settings and anonymous palette numbers", () => {
  const filters = { editor: "dr", niche: "education", free: true };
  const raw = JSON.stringify({
    filters: { ...filters, user: "name" },
    look: { ...look, palette: { ...target, url: "blob:secret" }, filename: "private.png" },
    prompt: "private",
    wishlist: [1, 2],
  });
  assert.deepEqual(parseProfile(raw), { filters, look });
  assert.deepEqual(
    parseProfile(JSON.stringify({ look: { id: "rose-dusk", settings, palette: target } })),
    { look: { id: "rose-dusk", settings } },
  );
  for (const id of ["private", "custom-0", "__proto__", "reference"]) {
    assert.deepEqual(parseProfile(JSON.stringify({ look: { id, settings } })), {});
  }
});

test("bad browser storage cannot become an invalid colour transform or preferred editor", () => {
  const invalid = [
    null,
    "{",
    "x".repeat(9999),
    "null",
    "[]",
    JSON.stringify({ filters: { editor: "constructor", niche: "", free: false } }),
    JSON.stringify({ filters: { editor: "cc", niche: "unknown", free: false } }),
    JSON.stringify({ filters: { editor: "cc", niche: "reels", free: "true" } }),
    JSON.stringify({ look: { ...look, settings: { ...settings, strength: 101 } } }),
    JSON.stringify({ look: { ...look, palette: { ...target, mid: 2 } } }),
    JSON.stringify({ look: { ...look, palette: { ...target, blue: NaN } } }),
  ];
  for (const item of invalid) assert.deepEqual(parseProfile(item), {});
});

function pack(id, name, price, tool = "dr", sellerId = "seller-" + id) {
  return listingPack({
    id,
    name,
    description: name,
    price,
    tool,
    kind: "LUTs",
    active: 1,
    sellerOwner: sellerId,
    sellerId,
    sellerName: "Studio " + sellerId,
  });
}
const products = [
  pack("a", "Neutral portrait", 100),
  pack("b", "Travel film", 250),
  pack("c", "Night city", 110),
  pack("d", "Lecture series", 295),
  pack("e", "Warm wedding pack", 499),
  pack("f", "Cool blue shadows", 650, "pr"),
];
function picks(items = products, changes = {}) {
  return creatorPicks(items, {
    marketplace: true,
    prompt: "",
    filters: defaultFilters,
    wishlist: [],
    ...changes,
  });
}

test("saved grade, reference and creator niche rank the full catalogue before limiting to three", () => {
  assert.equal(picks().length, 3);
  assert.equal(picks(products, { look })[0].pack.id, "e");
  assert.equal(picks(products, { look: { id: "arctic-blue", settings } })[0].pack.id, "f");
  const teaching = picks(products, { filters: { ...defaultFilters, niche: "education" } });
  assert.equal(teaching[0].pack.id, "d");
  assert.equal(teaching[0].topic, "education");
  assert.equal(
    picks(products, { filters: { ...defaultFilters, niche: "travel" } })[0].pack.id,
    "b",
  );
  assert.equal(
    picks(products, { look: { id: "arctic-blue", settings: neutral(0) } })[0].pack.id,
    "a",
  );
});

test("creator preference follows public seller IDs from the current wishlist, never a matching display name", () => {
  const other = pack("g", "Natural shadows", 550, "pr", "seller-b");
  const copy = pack("h", "Colour set", 1);
  copy.page.sellerName = other.page.sellerName;
  const ranked = picks([...products, copy, other], { wishlist: ["b"] });
  assert.equal(ranked[0].pack.id, "g");
  assert.equal(ranked[0].maker, true);
  assert.ok(!picks([...products, copy, other], { wishlist: ["removed"] }).some((row) => row.maker));
});

test("editor, free only, hard price limits, and exclusions survive strong preferences", () => {
  const filters = { ...defaultFilters, editor: "dr", niche: "wedding" };
  assert.equal(picks(products, { look, prompt: "premiere cool blue", filters })[0].pack.id, "f");
  assert.equal(picks(products, { look, prompt: "warm under ₹499", filters }).length, 0);
  assert.equal(picks(products, { look, prompt: "warm ₹499 तक", filters })[0].pack.id, "e");
  assert.ok(
    picks(products, { look, prompt: "warm nahi", filters }).every(
      (row) => row.pack.id !== "e" && row.pack.tools.includes("dr"),
    ),
  );
  assert.equal(picks(products, { look, filters: { ...filters, free: true } }).length, 0);
  assert.equal(picks(products, { look, prompt: "capcut" }).length, 0);
  assert.equal(picks(products, { look, prompt: "फ्री LUT" }).length, 0);
  assert.equal(picks([products[1]], { prompt: "warm" }).length, 0);
  assert.equal(
    picks([pack("w", "Warm highlights", 498)], { prompt: "warm under ₹499" })[0].pack.id,
    "w",
  );
});

test("empty marketplace never invents sellers or includes demos, duplicates or owner listings", () => {
  const owner = pack("x", "Studio", 99, "dr", "");
  const off = pack("y", "Unpublished", 99);
  off.page.active = 0;
  const sample = { ...products[0], published: false };
  const invalid = { ...products[2], price: -1 };
  assert.deepEqual(picks([]), []);
  assert.deepEqual(picks([...freePacks, owner, off, sample, invalid]), []);
  assert.equal(picks([products[0], products[0]]).length, 1);
  const store = picks([], { marketplace: false, look: { id: "rose-dusk", settings } });
  assert.equal(store[0].pack.id, "rose-dusk");
  assert.ok(store.every((row) => row.pack.grade && row.pack.price === 0));
});
