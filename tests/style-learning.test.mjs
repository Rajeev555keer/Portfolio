import test from "node:test";
import assert from "node:assert/strict";
import {
  learnLook,
  readLearning,
  preferredStyle,
  suggestedMix,
} from "../src/lib/style-learning.ts";
import { creatorPicks } from "../src/lib/creator-picks.ts";
import { defaultFilters } from "../src/lib/creator-profile.ts";
import { listingPack } from "../src/lib/free-packs.ts";
import { neutral } from "../src/lib/smart-lut.ts";

const warm = "amber-film",
  pink = "rose-dusk",
  cool = "arctic-blue",
  mono = "silver-mono";
const enabled = () => ({ active: true, contexts: {} });
const sample = (id, strength = 60) => ({ id, settings: neutral(strength) });
const teach = (ids, key = "", state = enabled()) =>
  ids.reduce((data, id) => learnLook(data, key, sample(id)), state);

test("no implicit consent, no model for custom LUTs, invalid or zero mixes or paused edits", () => {
  for (const raw of [
    null,
    "",
    "null",
    "{",
    "false",
    "x".repeat(9000),
    '{"active":1,"contexts":{}}',
    '{"active":true,"contexts":null}',
  ])
    assert.equal(readLearning(raw), null);
  const state = enabled();
  for (const look of [
    sample("custom-0"),
    sample("reference"),
    sample("__proto__"),
    sample(warm, 0),
    sample(cool, 101),
    sample(cool, NaN),
  ])
    assert.equal(learnLook(state, "", look), state);
  const paused = { ...teach([warm, warm, warm]), active: false };
  assert.equal(learnLook(paused, "", sample(mono)), paused);
  assert.equal(preferredStyle(paused, ""), undefined);
  assert.equal(preferredStyle(null, ""), undefined);
});

test("at least three choices and a clear recent majority are required", () => {
  for (const ids of [[warm], [warm, warm], [warm, cool, pink], [warm, cool, cool, warm]]) {
    assert.equal(preferredStyle(teach(ids), ""), undefined);
  }
  assert.deepEqual(preferredStyle(teach([pink, pink, warm]), ""), { id: pink, strength: 60 });
});

test("strength follows recent choices but never goes above the measured mix for a shot", () => {
  let state = enabled();
  for (const strength of [25, 55, 85]) state = learnLook(state, "", sample(cool, strength));
  const chosen = preferredStyle(state, "");
  assert.equal(chosen.strength, 58);
  assert.equal(suggestedMix(chosen, 45), 45);
  assert.equal(suggestedMix(chosen, 90), 58);
  assert.equal(suggestedMix({ id: cool }, 65), 65);
});

test("content histories stay separate and new preferences can replace long-standing ones", () => {
  const old = teach(Array(80).fill(warm), "education");
  const state = teach([cool, cool, cool], "gaming", old);
  assert.equal(preferredStyle(state, "education").id, warm);
  assert.equal(preferredStyle(state, "gaming").id, cool);
  assert.equal(preferredStyle(state, ""), undefined);
  assert.equal(preferredStyle(state, "reels"), undefined);
  const newer = teach(Array(8).fill(mono), "education", state);
  assert.equal(preferredStyle(newer, "education").id, mono);
  assert.equal(preferredStyle(newer, "gaming").id, cool);
  assert.equal(preferredStyle(old, "education").id, warm);
});

test("references contribute only a colour family, no pixels, exact palette or mix", () => {
  const look = {
    ...sample("reference", 37),
    palette: { mid: 0.581, range: 0.375, red: 0.1, blue: 0.035, chroma: 0.21 },
    filename: "secret.jpg",
  };
  const state = [1, 2, 3].reduce((data) => learnLook(data, "", look), enabled());
  assert.deepEqual(preferredStyle(state, ""), { id: pink });
  assert.deepEqual(state.contexts.general.styles[pink], {
    weight: 0.85 * 0.85 + 0.85 + 1,
    mixWeight: 0,
    mix: 0,
  });
  assert.doesNotMatch(JSON.stringify(state), /secret|reference|mid|palette|\.581|\.375|filename/);
});

test("storage is bounded, round trips across sessions, strips unknown data and rejects invalid weights", () => {
  let state = enabled();
  for (const niche of ["", "travel", "wedding", "gaming", "education", "reels"]) {
    for (let i = 0; i < 1000; i++)
      state = learnLook(state, niche, sample([warm, cool, pink, mono][i % 4], (i % 100) + 1));
  }
  const raw = JSON.stringify(state);
  assert.ok(raw.length < 8192);
  assert.deepEqual(readLearning(raw), state);
  assert.deepEqual(
    readLearning(
      JSON.stringify({
        ...state,
        media: "private",
        contexts: { ...state.contexts, secret: "file" },
      }),
    ),
    state,
  );
  for (const value of [null, -1, "1", Infinity, 8]) {
    const corrupt = structuredClone(state);
    corrupt.contexts.general.styles[warm].weight = value;
    assert.equal(readLearning(JSON.stringify(corrupt)), null);
  }
});

function listing(id, name, price, tool = "dr", kind = "LUTs") {
  return listingPack({
    id,
    name,
    description: name,
    kind,
    tool,
    active: 1,
    price,
    sellerOwner: "studio",
    sellerId: "maker",
  });
}
const candidates = [
  listing("a", "Travel", 100),
  listing("b", "Captions", 199),
  listing("c", "Warm light", 150),
  listing("d", "Pink skies", 499),
  listing("e", "Pink transitions", 60, "dr", "Transitions"),
  listing("f", "Rose highlights", 249, "pr"),
];
const preference = preferredStyle(teach([pink, pink, pink]), "");
const picks = (items, extra = {}) =>
  creatorPicks(items, {
    marketplace: true,
    filters: { ...defaultFilters, editor: "dr" },
    prompt: "",
    wishlist: [],
    preference,
    ...extra,
  });

test("learned style reaches the creator marketplace and store without promoting unrelated assets", () => {
  const first = picks(candidates)[0];
  assert.equal(first.pack.id, "d");
  assert.equal(first.learned, true);
  assert.ok(!picks(candidates).find((row) => row.pack.id === "e")?.learned);
  assert.deepEqual(picks([]), []);
  assert.equal(picks([], { marketplace: false })[0].pack.id, pink);
  assert.equal(picks([], { marketplace: false, look: sample(warm) })[0].pack.id, warm);
  assert.ok(picks(candidates, { preference: undefined }).every((row) => !row.learned));
});

test("a learned preference cannot bypass editor, availability, price, free or prompt exclusions", () => {
  assert.ok(picks(candidates).every((row) => row.pack.tools.includes("dr")));
  assert.equal(picks(candidates, { prompt: "pink LUT under ₹499" }).length, 0);
  assert.equal(picks(candidates, { prompt: "pink LUT ₹499 तक" })[0].pack.id, "d");
  assert.equal(picks(candidates, { prompt: "free" }).length, 0);
  assert.ok(picks(candidates, { prompt: "pink nahi" }).every((row) => !row.learned));
  assert.equal(picks(candidates, { prompt: "warm" })[0].pack.id, "c");
  assert.deepEqual(picks([{ ...candidates[3], published: false }]), []);
});
