import test from "node:test";
import assert from "node:assert/strict";
import { grades } from "../src/lib/color-presets.ts";
import {
  brandChoice,
  brief,
  changeBrands,
  emptyBrands,
  newBrand,
  parseBrand,
  parseBrands,
} from "../src/lib/client-memory.ts";
import {
  bake,
  neutral,
  parseCube,
  prepareLook,
  render,
  sample,
  serializeCube,
} from "../src/lib/smart-lut.ts";
import { paletteFromImage, referenceLook } from "../src/lib/reference-look.ts";

const fixed = {
  id: "arctic-blue",
  settings: { strength: 54, light: -2, saturation: 5, protect: 74, warmth: 12 },
};
const lecture = {
  ...newBrand("study", fixed),
  name: "Study edits",
  caption: "boxed",
  position: "top",
  primary: "#301448",
  accent: "#FCCE26",
  text: "#FFFFFF",
  pace: "quick",
  captionNotes: "Inter Bold, three words per line",
  notes: "Keep diagrams clear",
};
const sports = { ...newBrand("sport"), name: "Sports shorts", caption: "off", pace: "slow" };
const save = (book, client, previous) => changeBrands(book, { type: "save", client, previous });
const cycle = (book) => parseBrands(JSON.stringify(book));
const sampleMatch = (id, strength) => ({ id, name: id, best: { strength } });
const options = [
  sampleMatch("custom-0", 95),
  sampleMatch("amber-film", 40),
  sampleMatch("arctic-blue", 25),
];
test("explicit client selection and each set of preferences survive reloads and independent edits", () => {
  const first = save(emptyBrands, lecture);
  const two = cycle(save(first, sports));
  assert.equal(two.selected, "sport");
  assert.equal(first.selected, "study");
  assert.equal(emptyBrands.clients.length, 0);
  const pick = cycle(changeBrands(two, { type: "select", id: "study" }));
  assert.equal(pick.selected, "study");
  assert.deepEqual(pick.clients[0], lecture);
  const prev = pick.clients[0];
  const updated = cycle(save(pick, { ...prev, notes: "Pause after examples" }, prev));
  assert.equal(updated.clients[0].notes, "Pause after examples");
  assert.deepEqual(updated.clients[1], two.clients[1]);
  const noClient = cycle(changeBrands(updated, { type: "select", id: "" }));
  assert.equal(noClient.selected, "");
  assert.equal(noClient.clients.length, 2);
  assert.equal(parseBrands(null).clients.length, 0);
});

test("100 consecutive cuts reuse the approved grade without depending on Fit Check ordering or mutating it", () => {
  let book = save(emptyBrands, lecture);
  for (let i = 0; i < 100; i++) {
    book = cycle(book);
    const matches = [...options.slice(0, 2), sampleMatch(fixed.id, ((i % 19) + 2) * 5)];
    if (i % 2) matches.reverse();
    const candidate = brandChoice(matches, book.clients[0]);
    assert.equal(candidate.match.id, fixed.id);
    assert.deepEqual(candidate.settings, fixed.settings);
    const manual = { ...candidate.settings, strength: 12, warmth: 0 };
    assert.notDeepEqual(manual, book.clients[0].look.settings);
  }
  assert.deepEqual(book.clients[0], lecture);
});

test("auto clients use built-in grade fit and preserve skin controls, a manual reference only overrides the current preview", () => {
  const auto = brandChoice(options, sports);
  assert.equal(auto.match.id, "amber-film");
  assert.equal(auto.settings.strength, 40);
  assert.equal(auto.settings.protect, 65);
  const next = [...options, sampleMatch("reference", 70)];
  const choice = brandChoice(next, lecture, true);
  assert.equal(choice.match.id, "reference");
  assert.equal(choice.settings.warmth, 12);
  assert.equal(choice.settings.protect, 74);
  assert.equal(brandChoice(next, lecture).match.id, "arctic-blue");
});

test("protect and skin warmth survive the LUT round-trip and leave neutral and cool pixels alone", () => {
  const lut = prepareLook(grades[1]);
  const identity = neutral(0);
  const warm = bake(lut, { ...identity, warmth: 20 });
  const cold = bake(lut, { ...identity, warmth: -20 });
  const skin = [0.78, 0.49, 0.26];
  assert.ok(sample(warm, ...skin)[0] > sample(cold, ...skin)[0]);
  assert.ok(sample(warm, ...skin)[2] < sample(cold, ...skin)[2]);
  assert.deepEqual(sample(warm, 0.5, 0.5, 0.5), [0.5, 0.5, 0.5]);
  assert.deepEqual(sample(warm, 0.25, 0.5, 0.75), [0.25, 0.5, 0.75]);
  const baked = bake(lut, fixed.settings);
  const file = serializeCube(baked);
  assert.doesNotMatch(file, /Study edits|FCCE26|diagrams/);
  const px = Uint8ClampedArray.from([203, 122, 68, 255, 180, 200, 240, 255]);
  assert.deepEqual(render(px, baked), render(px, parseCube(file)));
});

test("a saved reference recolours each new shot without persisting the photo, filename or source LUT", () => {
  const palette = paletteFromImage(Uint8ClampedArray.from([210, 135, 115, 255, 100, 90, 87, 255]));
  const profile = {
    ...lecture,
    photo: "blob:private",
    look: {
      id: "reference",
      palette: { ...palette, filename: "private.png" },
      settings: fixed.settings,
      contents: "LUT_3D_SIZE",
    },
  };
  const book = cycle(save(emptyBrands, profile));
  assert.doesNotMatch(JSON.stringify(book), /blob:|private|LUT_3D_SIZE|filename/);
  const client = book.clients[0];
  const choice = brandChoice([...options, sampleMatch("reference", 65)], client);
  assert.equal(choice.match.id, "reference");
  assert.deepEqual(choice.settings, fixed.settings);
  const almostBlack = referenceLook([[0.1, 0.12, 0.11]], client.look.palette);
  const almostWhite = referenceLook([[0.85, 0.9, 0.84]], client.look.palette);
  assert.notDeepEqual(sample(almostBlack, 0.5, 0.5, 0.5), sample(almostWhite, 0.5, 0.5, 0.5));
});

test("missing or malformed settings, injected colour values and private LUTs are rejected", () => {
  for (const value of [
    { ...lecture, name: "  " },
    { ...lecture, id: "not safe" },
    { ...lecture, accent: "url(https://test.invalid)" },
    { ...lecture, pace: "__proto__" },
    { ...lecture, caption: "style" },
    { ...lecture, position: 1 },
    { ...lecture, look: { id: "custom-1", settings: neutral(40) } },
    { ...lecture, look: { id: "reference", settings: neutral(54) } },
    { ...lecture, look: { ...fixed, settings: { ...fixed.settings, warmth: 80 } } },
    { ...lecture, look: { ...fixed, settings: { ...fixed.settings, protect: -12 } } },
  ])
    assert.equal(parseBrand(value), undefined);
  assert.equal(parseBrands("{"), null);
  assert.equal(
    parseBrands(JSON.stringify({ selected: "study", clients: [lecture, lecture] })),
    null,
  );
  assert.equal(cycle({ selected: "removed", clients: [lecture] }).selected, "");
  assert.equal(parseBrand({ ...lecture, notes: "a".repeat(800) }).notes.length, 400);
});

test("stale tabs cannot overwrite or delete a newer revision, duplicate names cannot merge two clients", () => {
  const before = save(emptyBrands, lecture);
  const previous = before.clients[0];
  assert.equal(save(before, { ...sports, name: "  STUDY   edits " }), "duplicate");
  const after = save(before, { ...previous, caption: "clean" }, previous);
  assert.equal(save(after, { ...previous, notes: "out of date" }, previous), "stale");
  assert.equal(changeBrands(after, { type: "delete", previous }), "stale");
  const cleared = changeBrands(after, { type: "delete", previous: after.clients[0] });
  assert.deepEqual(cleared, emptyBrands);
  assert.equal(changeBrands(cleared, { type: "select", id: "study" }), "stale");
  assert.equal(save(cleared, previous, previous), "stale");
});

test("client brief reports settings and omits hidden caption instructions", () => {
  const text = brief(lecture);
  for (const item of [
    "Study edits",
    "Arctic Blue",
    "54%",
    "74%",
    "Warmth 12",
    "Box",
    "Upper third",
    "Inter Bold",
    "#301448",
    "#FCCE26",
    "#FFFFFF",
    "Fast cuts",
    "Keep diagrams clear",
  ])
    assert.ok(text.includes(item));
  assert.doesNotMatch(brief({ ...lecture, caption: "off" }), /Inter Bold/);
});
