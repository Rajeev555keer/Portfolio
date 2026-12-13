import test from "node:test";
import assert from "node:assert/strict";
import { freePacks } from "../src/lib/free-packs.ts";
import { findPresets, referenceTone } from "../src/lib/preset-finder.ts";
test("Bilingual preset finder uses actual matches and respects filter boundaries", () => {
  for (const [prompt, id] of [
    ["Shaadi ki reel ke liye warm golden look", "amber-film"],
    ["cool raat ka city shot", "arctic-blue"],
    ["Black & white", "silver-mono"],
    ["gulabi soft portrait", "rose-dusk"],
    ["शादी", "amber-film"],
    ["noir", "silver-mono"],
  ]) {
    assert.equal(findPresets(freePacks, prompt, "pr", true)[0]?.pack.id, id);
  }
  const pack = {
    id: "caption",
    name: "Subtitles",
    description: "Animated text and captions",
    price: 299,
    kind: "Presets",
    tools: ["cc"],
  };
  assert.equal(findPresets([...freePacks, pack], "captions", "", false).length, 0);
  pack.published = true;
  assert.equal(findPresets([...freePacks, pack], "free CapCut captions", "", false).length, 0);
  assert.equal(findPresets(freePacks, "CapCut warm cinematic", "", false).length, 0);
  assert.equal(
    findPresets(freePacks, "DaVinci me raat ka shot", "", false)[0].pack.id,
    "arctic-blue",
  );
  assert.equal(findPresets([...freePacks, pack], "captions", "cc", false)[0].pack.id, pack.id);
  assert.equal(findPresets([...freePacks, pack], "captions", "cc", true).length, 0);
  assert.equal(findPresets(freePacks, "zoom transitions", "", false).length, 0);
  assert.equal(findPresets(freePacks, "golden hour", "ae", false).length, 0);
});
test("Reference colours are sampled locally, ignoring transparent pixels", () => {
  for (const [rgb, expected] of [
    [[223, 162, 45], "amber-film"],
    [[20, 78, 144], "arctic-blue"],
    [[221, 129, 167], "rose-dusk"],
    [[80, 80, 82], "silver-mono"],
  ]) {
    const tone = referenceTone([...rgb, 255, 255, 0, 0, 0]);
    assert.equal(tone.label, expected);
    assert.equal(findPresets(freePacks, "", "", true, tone)[0].pack.id, expected);
  }
  assert.equal(referenceTone([0, 0, 0, 0]), undefined);
});
