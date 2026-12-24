import test from "node:test";
import assert from "node:assert/strict";
import {
  beatAt,
  beatLength,
  styles,
  framing,
  scriptCues,
  speechCues,
  SAMPLE_RATE,
} from "../src/lib/reel/plan.ts";
import { mix } from "../src/lib/reel/audio.ts";
import { readBrief, parseSubtitles } from "../src/lib/reel/brief.ts";
import { collection } from "../src/lib/reel/collection.ts";
import { hasMotion, motionAt } from "../src/lib/reel/motion.ts";
import {
  captionRows,
  sampleFor,
  templateIds,
  templates,
  withTemplate,
} from "../src/lib/reel/templates.ts";

test("the default cut rhythm and four-beat transitions use the same timeline", () => {
  for (const style of Object.keys(styles)) {
    const bar = beatLength(style) * 4;
    const hit = beatAt(bar, style);
    assert.equal(hit.index, 1);
    assert.equal(hit.local, 0);
    assert.equal(beatAt(bar - 0.1, style).index, 0);
  }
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

import { sizeFor, defaults } from "../src/lib/reel/plan.ts";
import { detectBeat, waveform } from "../src/lib/reel/tempo.ts";
import {
  highlights,
  cutClips,
  uncut,
  recutCues,
  lengthOf,
  speechCuts,
  subtitleFile,
} from "../src/lib/reel/timeline.ts";
import { loopLength } from "../src/lib/reel/audio.ts";

test("portrait, feed and landscape use the same short-edge quality", () => {
  assert.deepEqual(sizeFor("9:16", 1080), { width: 1080, height: 1920 });
  assert.deepEqual(sizeFor("1:1"), { width: 720, height: 720 });
  assert.deepEqual(sizeFor("16:9", 720), { width: 1280, height: 720 });
});

test("recover the tempo and pickup of synthetic drum tracks, decline silence", () => {
  const rate = 16000;
  const pcm = new Float32Array(rate * 12);
  assert.equal(detectBeat(pcm, rate), null);
  for (const bpm of [72, 90, 108, 120, 128, 155]) {
    for (let i = 0; i < pcm.length; i++) {
      const t = (i / rate - 0.17) % (60 / bpm);
      pcm[i] = t >= 0 ? Math.sin(400 * t) * Math.exp(-t * 40) : 0;
    }
    const grid = detectBeat(pcm, rate);
    assert.ok(grid);
    assert.ok(Math.abs(grid.bpm - bpm) < 0.25, "tempo " + bpm);
    assert.ok(Math.abs(grid.offset - 0.17) < 0.025, "phase " + bpm);
  }
});

test("custom music grid drives visuals and uses complete beats for loops", () => {
  const settings = { ...defaults, bpm: 120, offset: 0.16 };
  const beat = beatAt(2.16, "bloom", settings);
  assert.equal(beat.index, 1);
  assert.equal(beat.local, 0);
  assert.equal(loopLength(SAMPLE_RATE * 2.3, settings), SAMPLE_RATE * 2);
  const pcm = new Float32Array(160);
  pcm[8] = 0.5;
  pcm[100] = 0.25;
  assert.deepEqual(waveform(pcm, 4, 320, 160), [1, 0.5, 1, 0.5]);
});

test("montage picks high activity windows and hits the absolute beat grid", () => {
  const shots = [{ duration: 6 }, { duration: 6 }, { duration: 6 }];
  const samples = shots.map(() => [
    { time: 0.4, value: 1 },
    { time: 3.3, value: 30 },
    { time: 5.5, value: 0.05 },
  ]);
  const cuts = highlights(shots, samples, 0.5, 0.16, 4);
  assert.equal(cuts.length, 3);
  assert.equal(lengthOf(cuts), 6.16);
  for (const [i, cut] of cuts.entries()) {
    assert.ok(cut.from <= 3.3 && cut.from + cut.duration >= 3.3);
    assert.ok(cut.from + cut.duration <= 6);
    assert.ok(Math.abs(lengthOf(cuts, i + 1) - 0.16 - 2 * (i + 1)) < 1e-6);
  }
});

test("a long take yields distinct ordered windows, a short insert remains playable", () => {
  const shot = { duration: 38 };
  const cuts = highlights(
    [shot],
    [Array.from({ length: 38 }, (_, time) => ({ time, value: time + 1 }))],
    0.5,
    0,
    4,
  );
  assert.equal(cuts.length, 6);
  assert.ok(cuts.every((c, i) => c.from + c.duration <= (cuts[i + 1]?.from ?? 38)));
  const [short] = highlights([{ duration: 0.23 }], [[]], 0.5, 0, 4);
  assert.equal(short.duration, 0.23);
});

test("split, move, and trim retain source timing and do not duplicate words", () => {
  const shots = [
    { start: 3, duration: 2 },
    { start: 7, duration: 2 },
  ];
  const lines = scriptCues("hello friend\nnamaste dost", [], 4);
  const cuts = uncut(shots).reverse();
  const reordered = recutCues(shots, cuts, lines);
  assert.equal(reordered[0].text, "namaste dost");
  assert.deepEqual(reordered[0].words, [0, 1]);
  assert.deepEqual(reordered[1].words, [2, 3]);
  assert.equal(cutClips(shots, cuts)[0].start, 7);
  const parts = [
    { index: 1, from: 0, duration: 1 },
    { index: 1, from: 1, duration: 1 },
    { index: 0, from: 0.5, duration: 1.4 },
  ];
  const result = recutCues(shots, parts, lines);
  assert.deepEqual(
    result.map((line) => line.text),
    ["namaste", "dost", "friend"],
  );
  assert.deepEqual(
    result.map((line) => line.start),
    [0, 1, 2.5],
  );
  assert.ok(result.at(-1).end <= 3.4);
  assert.equal(cutClips(shots, parts)[2].start, 3.5);
});

test("silence cutting leaves room around speech and protects intentional silent B-roll", () => {
  const pcm = new Float32Array(16000 * 5);
  assert.deepEqual(speechCuts(pcm, 16000, 2, 5), [{ index: 2, from: 0, duration: 5 }]);
  pcm.fill(0.05, 16000, 32000);
  pcm.fill(0.1, 52000, 71000);
  const cuts = speechCuts(pcm, 16000, 2, 5);
  assert.equal(cuts.length, 2);
  assert.ok(cuts[0].from < 1 && cuts[0].from + cuts[0].duration > 2);
  assert.ok(cuts[1].from > 3 && cuts[1].from < 3.25);
  assert.ok(lengthOf(cuts) < 3);
});

test("SRT export rounds the minute boundary and preserves Unicode", () => {
  const output = subtitleFile([
    { start: 59.9999, end: 61.012, text: "नमस्ते दोस्तों", words: [60, 60.25] },
  ]);
  assert.equal(output, "1\r\n00:01:00,000 --> 00:01:01,012\r\nनमस्ते दोस्तों\r\n");
});

test("the original five presets keep their distinct artwork, colours and timing", () => {
  const presets = templateIds.filter((id) => !(id in collection)).map((id) => templates[id]);
  assert.equal(presets.length, 5);
  for (const key of ["name", "poster", "film", "accent"]) {
    assert.equal(new Set(presets.map((preset) => preset[key])).size, presets.length);
  }
  const tracks = presets.map(({ settings }) => styles[settings.style]);
  assert.equal(new Set(tracks.map((track) => track.bpm)).size, presets.length);
});

test("template changes keep titles, custom beats, audio levels, framing and caption visibility", () => {
  const keep = {
    title: "मेरी कहानी",
    outro: "Follow along",
    bpm: 123,
    offset: 0.25,
    original: 89,
    music: 0,
    fit: "fit",
    format: "1:1",
    captions: false,
  };
  const base = Object.freeze({ ...defaults, ...keep, accent: "#010203", motion: false });
  let current = base;
  for (const id of templateIds) {
    current = withTemplate(current, id);
    assert.equal(current.template, id);
    assert.equal(current.captionStyle, "template");
    assert.equal(current.accent, undefined);
    for (const [key, value] of Object.entries({ ...keep, ...templates[id].settings })) {
      assert.equal(current[key], value, key);
    }
    assert.equal(beatAt(0, current.style, current).beat, 60 / keep.bpm);
  }
  const classic = withTemplate(current, undefined);
  assert.equal(classic.template, undefined);
  for (const [key, value] of Object.entries({ ...defaults, ...keep }))
    assert.equal(classic[key], value, key);
  assert.equal(base.accent, "#010203");
});

test("template preview scripts fit the loop and never become titles on imported footage", () => {
  for (const id of templateIds) {
    for (const hi of [false, true]) {
      const { options, cues } = sampleFor(id, hi);
      assert.deepEqual(options, withTemplate(defaults, id));
      assert.equal(options.title, "");
      assert.equal(options.outro, "");
      assert.equal(cues.length, 3);
      assert.equal(cues[0].start, 0);
      assert.equal(cues.at(-1).end, 6);
      for (const cue of cues) {
        assert.equal(cue.words.length, cue.text.split(" ").length);
        assert.ok(cue.words.every((time) => time >= cue.start && time < cue.end));
      }
    }
  }
});

test("caption layouts keep every word intact and in sync across two lines", () => {
  for (const text of [
    "अब शुरू करें",
    "दोस्तों",
    "👩🏽‍💻 aaj ki reel",
    "Every moment matters",
    "Extraordinarily long word",
  ]) {
    const words = text.split(" ");
    for (const hero of [true, false]) {
      const rows = captionRows(words, hero);
      assert.ok(rows.length <= 2 && rows.every((row) => row.length > 0));
      assert.deepEqual(rows.flat(), words);
    }
  }
  assert.deepEqual(captionRows(["Make", "it", "happen"], true), [["Make", "it"], ["happen"]]);
});

test("new templates open with motion, older drafts and Clean keep their original look", () => {
  assert.equal(hasMotion(defaults), false);
  assert.equal(hasMotion({ ...defaults, template: "tech" }), false);
  for (const key of templateIds) {
    const options = withTemplate(defaults, key);
    const bar = beatAt(0, options.style).bar;
    assert.equal(options.motionLevel, "max");
    assert.equal(hasMotion(options), true);
    assert.equal(hasMotion({ ...options, motion: false }), false);
    assert.equal(hasMotion({ ...options, motionLevel: "clean" }), false);
    assert.equal(motionAt(options, 0.42 * bar, bar * 5).scene, 1);
    assert.equal(motionAt(options, 1.42 * bar, bar * 5).scene, 0);
    assert.equal(motionAt(options, 3.42 * bar, bar * 5).scene, 1);
    const studio = withTemplate({ ...options, motionLevel: "studio" }, "golden");
    assert.equal(studio.motionLevel, "studio");
    assert.equal(motionAt({ ...options, motionLevel: "studio" }, 3.42 * bar, bar * 5).scene, 0);
    assert.equal(hasMotion(withTemplate(options, undefined)), false);
  }
});

test("motion follows actual cuts and custom music offsets, without a final-frame wipe", () => {
  const options = { ...withTemplate(defaults, "diary"), bpm: 120, offset: 0.16 };
  assert.equal(motionAt(options, 0, 4.16).impact, 0);
  assert.equal(motionAt(options, 2.16, 4.16).impact, 1);
  assert.equal(motionAt(options, 0.84, 4.16, 0).impact, 1);
  assert.equal(motionAt(options, 4.15, 4.16).impact, 0);
  assert.equal(motionAt({ ...options, transitions: false }, 2.16, 4.16, 0).impact, 0);
  assert.equal(motionAt({ ...options, signature: false }, 2.16, 4.16, 0).impact, 0);
  const a = motionAt(options, 0.85, 4.16, 0.01);
  motionAt(options, 3.16, 4.16);
  assert.deepEqual(a, motionAt(options, 0.85, 4.16, 0.01));
  assert.ok(a.wipe > 0 && a.impact < 1 && a.impact > 0.8);
});

test("the opening uses only a real, eligible first caption and respects the title controls", () => {
  const base = withTemplate(defaults, "mic");
  const cue = Object.freeze({ start: 0.2, end: 1.55, words: [0.2, 0.9], text: "मेरी कहानी" });
  const frame = (edits = {}, t = 0.9, first = cue) =>
    motionAt({ ...base, ...edits }, t, 6, undefined, first);
  assert.equal(frame().spoken, cue);
  assert.equal(frame().label, cue.text);
  assert.equal(frame().wordHit, 1);
  assert.equal(frame({}, 0.12).label, "");
  assert.equal(frame({}, 1.55).label, "");
  assert.equal(frame({ title: "My reel" }).label, "My reel");
  assert.equal(frame({ title: "My reel" }).spoken, undefined);
  for (const edit of [
    { autoTitle: false },
    { captionStyle: "solo" },
    { motionLevel: "clean" },
    { captions: false },
  ]) {
    assert.equal(frame(edit).spoken, undefined);
    assert.equal(frame(edit).label, "");
  }
  assert.equal(frame({}, 0.3, { ...cue, end: 0.46 }).spoken, undefined);
  assert.equal(frame({ outro: "Follow along" }, 5.8).label, "Follow along");
});

test("every gallery style has a playable local demo and a named command", async () => {
  const { statSync } = await import("node:fs");
  assert.equal(Object.keys(collection).length, 11);
  assert.equal(templateIds.length, 16);
  assert.equal(new Set(templateIds.map((id) => templates[id].name)).size, 16);
  for (const id of templateIds) {
    const { name, poster, film } = templates[id];
    assert.equal(readBrief("Use " + name + " in 4:5").template, id);
    for (const path of [poster, film]) {
      assert.match(path, /^\/(looks|videos)\//);
      assert.ok(statSync(new URL("../public" + path, import.meta.url)).size > 0);
    }
  }
});

test("a brief only applies supported commands, not words from the hook", () => {
  assert.deepEqual(readBrief("Please surprise me").options, {});
  const a = readBrief(
    'Study reel, fast cuts, warm, Hinglish captions, title "Gaming in 16:9", outro "Join now"',
  );
  assert.equal(a.template, "strategist");
  assert.equal(a.language, "hindi");
  assert.equal(a.pace, 2);
  assert.deepEqual(a.options, {
    format: "9:16",
    look: "film",
    captions: true,
    title: "Gaming in 16:9",
    outro: "Join now",
  });
  const b = readBrief("Gaming, 16:9, no captions, fit, clean");
  assert.equal(b.template, "tiles");
  assert.deepEqual(b.options, {
    format: "16:9",
    fit: "fit",
    captions: false,
    motionLevel: "clean",
  });
  assert.equal(readBrief("यात्रा रील, तेज़ कट").pace, 2);
  assert.equal(readBrief("podcast Hinglish 4:5").template, "mic");
});

test("auto framing protects opposite orientations, manual modes always win", () => {
  for (const fmt of ["16:9", "4:5", "1:1", "9:16"]) {
    const { width, height } = sizeFor(fmt, 1080);
    assert.equal(framing("auto", width / height, width / height), "fill");
    assert.equal(framing("fill", 0.2, width / height), "fill");
    assert.equal(framing("fit", 1, width / height), "fit");
  }
  assert.equal(framing("auto", 16 / 9, 9 / 16), "fit");
  assert.equal(framing("auto", 9 / 16, 16 / 9), "fit");
  assert.deepEqual(sizeFor("4:5", 1080), { width: 1080, height: 1350 });
  assert.deepEqual(sizeFor("4:5", 720), { width: 720, height: 900 });
});

test("UTF-8 SRT and VTT honor speaker gaps, marks, frame boundaries and text edits", () => {
  const srt =
    "\ufeff1\r\n00:00:00,250 --> 00:00:01,125\r\n<i>मेरी</i> कहानी\r\n\r\n2\r\n00:00:02,000 --> 00:00:06,000\r\nmy last\r\nshot";
  const lines = parseSubtitles(srt, 3);
  assert.deepEqual(
    lines.map((c) => [c.start, c.end, c.text]),
    [
      [0.25, 1.125, "मेरी कहानी"],
      [2, 3, "my last shot"],
    ],
  );
  assert.deepEqual(parseSubtitles(subtitleFile(lines), 3), lines);
  const vtt =
    "WEBVTT\n\nNOTE skip\n\nfirst\n00:00.250 --> 00:01.125 align:left\nमेरी कहानी\n\n00:02.000 --> 00:05.000\nmy last shot";
  assert.deepEqual(parseSubtitles(vtt, 3), lines);
  assert.equal(parseSubtitles("00:00.000 --> 00:02.000\none two three four five", 4).length, 2);
});

test("malformed, overlapping and out-of-timeline cues do not replace existing captions", () => {
  for (const input of [
    "",
    "abc",
    "00:08.000 --> 00:09.000\nNo",
    "00:01.000 --> 00:00.000\nNo",
    "00:00.000 --> 00:01.000\nA\n\n00:00.900 --> 00:02.000\nB",
  ]) {
    assert.throws(() => parseSubtitles(input, 3));
  }
});

test("mixing preserves silence and channels and obeys the original audio fader", () => {
  const prev = globalThis.AudioBuffer;
  globalThis.AudioBuffer = class {
    constructor({ length, numberOfChannels }) {
      this.numberOfChannels = numberOfChannels;
      this.length = length;
      this.data = Array.from({ length: numberOfChannels }, () => new Float32Array(length));
    }
    getChannelData(n) {
      return this.data[n];
    }
  };
  try {
    const source = mix(null, 1, defaults);
    assert.equal(source.length, SAMPLE_RATE);
    assert.ok(source.data.every((channel) => channel.every((x) => x === 0)));
    source.data[0][500] = 0.25;
    source.data[1][500] = -0.5;
    const half = mix(source, 1, { ...defaults, original: 50 });
    assert.equal(half.data[0][500], 0.125);
    assert.equal(half.data[1][500], -0.25);
    const silent = mix(source, 1, { ...defaults, original: 0 });
    assert.ok(silent.data.every((channel) => channel.every((x) => x === 0)));
  } finally {
    if (prev) globalThis.AudioBuffer = prev;
    else delete globalThis.AudioBuffer;
  }
});
