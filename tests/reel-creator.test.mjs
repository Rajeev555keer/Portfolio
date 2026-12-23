import test from "node:test";
import assert from "node:assert/strict";
import {
  beatAt,
  beatLength,
  styles,
  scriptCues,
  speechCues,
  SAMPLE_RATE,
} from "../src/lib/reel/plan.ts";
import { score } from "../src/lib/reel/audio.ts";

test("beat, four-beat transitions and synth use the same timeline", () => {
  for (const style of Object.keys(styles)) {
    const bar = beatLength(style) * 4;
    const hit = beatAt(bar, style);
    assert.equal(hit.index, 1);
    assert.equal(hit.local, 0);
    assert.equal(beatAt(bar - 0.1, style).index, 0);
    const { bed, hits } = score(style, 3.123);
    assert.equal(bed.length, Math.round(3.123 * SAMPLE_RATE));
    assert.equal(hits.length, bed.length);
    const start = Math.round(bar * SAMPLE_RATE);
    assert.ok(hits.subarray(start - 2000, start).some((x) => Math.abs(x) > 0.1));
    assert.ok(bed.some((x) => Math.abs(x) > 0.2));
    assert.ok(bed.every(Number.isFinite));
    assert.ok(hits.every(Number.isFinite));
  }
});

test("the same clip always has the same music and effects", () => {
  assert.deepEqual(score("bloom", 0.8), score("bloom", 0.8));
  assert.notDeepEqual(score("tide", 0.8).bed, score("rush", 0.8).bed);
});

test("speech groups preserve pauses, word starts and final trim boundary", () => {
  const cues = speechCues(
    [
      { timestamp: [0, 0.25], text: " नमस्ते" },
      { timestamp: [0.25, 0.48], text: " दोस्तों।" },
      { timestamp: [1.1, 1.3], text: " hello" },
      { timestamp: [1.4, null], text: " world" },
      { timestamp: [3, 5], text: " ignored" },
    ],
    1.7,
  );
  assert.deepEqual(
    cues.map((cue) => cue.words),
    [
      [0, 0.25],
      [1.1, 1.4],
    ],
  );
  assert.equal(cues[0].text, "नमस्ते दोस्तों।");
  assert.ok(cues[0].end < cues[1].start);
  assert.equal(cues[1].end, 1.7);
  assert.deepEqual(scriptCues("नमस्ते दोस्तों।\nhello world", cues, 1.7), cues);
  assert.equal(scriptCues("नमस्ते दोस्तों।\nmy new line", cues, 1.7)[1].start, 1.1);
});

test("manual script supports silent clips, line breaks and short caption groups", () => {
  assert.deepEqual(scriptCues("\n  ", [], 6), []);
  const cues = scriptCues("one two three four five\nsix seven", [], 6);
  assert.equal(cues.length, 3);
  assert.equal(cues[0].start, 0);
  assert.equal(cues.at(-1).start, 3);
  assert.equal(cues.at(-1).end, 6);
  assert.ok(cues.every((cue) => cue.words.length <= 4 && cue.start < cue.end));
});

test("Hinglish windows skip silence and keep highlights inside voiced regions", async () => {
  const { speechWindows, timedPhrase } = await import("../src/lib/reel/plan.ts");
  const pcm = new Float32Array(16000 * 20);
  assert.deepEqual(speechWindows(pcm), []);
  pcm.fill(0.25, 8000, 32000);
  pcm.fill(0.1, 64000);
  const windows = speechWindows(pcm);
  assert.equal(windows.length, 3);
  assert.ok(windows.every(({ start, end }) => start >= 0 && end <= pcm.length && start < end));
  assert.ok(windows[0].end < 40000 && windows[1].start > 56000);
  const cues = timedPhrase("namaskar doston aaj ham ek video banayenge", 0.4, 2.1);
  assert.equal(cues[0].start, 0.4);
  assert.equal(cues.at(-1).end, 2.1);
});
