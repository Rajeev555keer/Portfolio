import test from "node:test";
import assert from "node:assert/strict";
import {
  timecode,
  levels,
  soundIssues,
  musicIssues,
  groupFindings,
  picture,
  pictureIssues,
  categories,
} from "../src/lib/quality.ts";
import {
  textIssues,
  parseCaptions,
  captionIssues,
  captionBand,
} from "../src/lib/quality-captions.ts";
import { describe, review, reportText } from "../src/lib/quality-report.ts";
import { validVideo, maxSize } from "../src/lib/quality-scan.ts";

const audio = (seconds, value = 0.08) => new Float32Array(16000 * seconds).fill(value);
const codes = (rows) => rows.map((x) => x.reason);
const en = (e) => e;
const hi = (_, h) => h;
const testCue = (text, at = 0, end = 2) => ({ text, at, end });

test("video picker bounds bytes and types, including extension-only mobile files", () => {
  assert.equal(validVideo({ type: "video/mp4", size: maxSize }), true);
  assert.equal(validVideo({ type: "", name: "Reel.MOV", size: 1024 }), true);
  assert.equal(validVideo({ type: "image/png", name: "test.mp4", size: 1024 }), false);
  for (const size of [0, maxSize + 1])
    assert.equal(validVideo({ type: "video/webm", size }), false);
});

test("reports a quiet gap and end silence but ignores short natural pauses", () => {
  const x = audio(8);
  x.fill(0, 0, 16000 * 0.6);
  x.fill(0, 2 * 16000, 3.5 * 16000);
  x.fill(0, 6.8 * 16000);
  assert.deepEqual(soundIssues(levels([x], 16000)), [
    { at: 2, end: 3.5, reason: "silence" },
    { at: 6.8, end: 8, reason: "silence" },
  ]);
});
test("stereo phase and isolated single samples do not create false warnings", () => {
  const left = audio(3, -0.1);
  const right = audio(3, 0.1);
  right[0] = 1;
  assert.deepEqual(soundIssues(levels([left, right], 16000)), []);
  left.fill(-1, 16000, 24000);
  assert.deepEqual(soundIssues(levels([left, right], 16000)), [
    { at: 1, end: 1.5, reason: "peaks" },
  ]);
});
test("volume warning needs a sustained jump and a loud absolute level", () => {
  const x = audio(6, 0.02);
  x.fill(0.12, 0, 16000);
  x.fill(0.8, 32000, 38400);
  x.fill(0.7, 64000, 80000);
  assert.deepEqual(soundIssues(levels([x], 16000)), [{ at: 4, end: 5, reason: "louder" }]);
});
test("instruments without dialogue context or quiet background music do not trigger warnings", () => {
  const music = [0, 1, 2, 3].map((at) => ({ at, end: at + 1, music: 0.93, voice: 0.03 }));
  const high = levels([audio(4, 0.2)], 16000),
    low = levels([audio(4, 0.01)], 16000);
  assert.deepEqual(musicIssues(music, high, []), []);
  const cues = [testCue("dialogue", 1, 3)];
  assert.deepEqual(musicIssues(music, low, cues), []);
  assert.deepEqual(musicIssues(music, high, cues), [{ at: 1, end: 3, reason: "music" }]);
  music[0] = { ...music[0], music: 0.12, voice: 0.8 };
  music[3] = { ...music[3], music: 0.03, voice: 0.72 };
  assert.deepEqual(musicIssues(music, high, []), [{ at: 1, end: 3, reason: "music" }]);
  music[2].voice = 0.9;
  assert.deepEqual(musicIssues(music, high, []), []);
});
test("near-limit alerts are clustered, sorted and bounded to the video", () => {
  const list = groupFindings(
    [
      { at: 4, end: 5, reason: "peaks" },
      { at: 1, end: 1.5, reason: "silence" },
      { at: 5.4, end: 6, reason: "peaks" },
      { at: 18, end: 20, reason: "outside" },
    ],
    7,
  );
  assert.deepEqual(codes(list), ["silence", "peaks", "outside"]);
  assert.equal(list[1].end, 6);
  assert.ok(list.every((x) => x.at >= 0 && x.at < 7 && x.end <= 7));
  assert.equal(timecode(60.3), "01:00.3");
  assert.equal(timecode(179.99), "02:59.9");
});

const box = { originX: 10, originY: 10, width: 60, height: 60 };
function frame(at, r, g, b, face) {
  const data = new Uint8ClampedArray(80 * 80 * 4);
  for (let i = 0; i < data.length; i += 4) data.set([r, g, b, 255], i);
  return picture(data, 80, 80, at, face);
}
test("skin consistency requires two comparable face boxes and ignores brightness alone", () => {
  const a = frame(0.25, 160, 120, 100, box),
    b = frame(0.75, 80, 60, 50, box),
    c = frame(1.25, 110, 105, 125, box);
  const x = pictureIssues([a, b, c], 1.5);
  assert.equal(x.comparisons, 2);
  assert.deepEqual(x.findings, [{ at: 1.25, end: 1.5, reason: "skin" }]);
  const noFace = frame(1.25, 110, 105, 125);
  assert.equal(pictureIssues([b, noFace, c], 2).comparisons, 0);
  const moved = frame(1.5, 160, 120, 100, { ...box, originX: 35 });
  assert.equal(pictureIssues([c, moved], 2).comparisons, 0);
});
test("separate black and white frames from ordinary exposure jumps", () => {
  const frames = [0, 255, 50, 200].map((n, i) => frame(i + 0.25, n, n, n));
  assert.deepEqual(codes(pictureIssues(frames, 4).findings), ["black", "white", "exposure"]);
});

test("SRT and WebVTT preserve timings and script while stripping markup", () => {
  const srt = parseCaptions(
    "\uFEFF2\r\n00:00:03,500 --> 00:00:05,000\r\n<i>परीक्षा</i>\r\nFoundation\r\n\r\n1\r\n00:00:00,180 --> 00:00:03,000\r\nStudy",
  );
  assert.equal(srt[0].at, 0.18);
  assert.equal(srt[1].text, "परीक्षा Foundation");
  const vtt = parseCaptions(
    "WEBVTT\n\nNOTE track 1\n\nLine-1\n00:03.000 --> 00:04.500 line:91% align:start\nJoin now",
  );
  assert.equal(vtt[0].low, true);
  assert.deepEqual(codes(captionIssues(vtt, 6)), ["low"]);
});
test("invalid, backward and oversized subtitles fail clearly", () => {
  for (const x of [
    "",
    "<script>test</script>",
    "00:00.0 --> 00:00.0\nzero",
    "01:02.0 --> 00:01.3\nbad",
    "00:86.00 --> 00:98.000\nbad",
    "00:02.000 --> 00:03.000\n" + "a".repeat(1600),
    "x".repeat(524289),
  ])
    assert.throws(() => parseCaptions(x));
});
test("conservative spelling and repeats allow Hindi, Hinglish and client names", () => {
  assert.equal(textIssues(testCue("CA Rajeev Sir ka नया lecture")).length, 0);
  assert.equal(textIssues(testCue("SUBCRIBE NOW"))[0].evidence, "SUBCRIBE → subscribe");
  assert.deepEqual(codes(textIssues(testCue("the the test"))), ["repeat"]);
  assert.deepEqual(codes(textIssues(testCue("CA Foundaton 2027"))), ["spelling"]);
});
test("subtitle speed, overlap and overrun checks use actual timings", () => {
  assert.deepEqual(
    codes(
      captionIssues(
        [testCue("Intro"), testCue("Too much text for a moment", 1.3, 1.6), testCue("End", 4, 7)],
        5,
      ),
    ),
    ["overlap", "speed", "outside"],
  );
});
test("crop finds a band of text near the screen bottom", () => {
  const pix = new Uint8ClampedArray(400 * 600 * 4);
  for (let y = 529; y < 561; y++)
    for (let x = 40; x < 360; x += 9) pix.fill(255, (400 * y + x) * 4, (400 * y + x + 4) * 4);
  const { top, bottom } = captionBand(pix, 400, 600);
  assert.ok(top <= 529 && bottom >= 561 && bottom <= 600 && bottom - top < 120);
});
test("report is plain text, records completed checks and supports English and Hindi", () => {
  const scan = {
    duration: 7,
    frames: 14,
    comparisons: 0,
    faceAvailable: false,
    windows: [],
    mix: [],
    reads: 0,
    lines: 0,
    issues: [],
  };
  const cues = [testCue("Subcribe")];
  const items = review(scan, cues);
  const output = reportText(scan, cues, items, new Set([0]), en);
  assert.match(output, /\[x\]  00:00.0/);
  assert.match(output, /Audio missing or unreadable/);
  assert.match(output, /Face model unavailable/);
  assert.match(reportText(scan, [], [], new Set(), hi), /ऑडियो/);
  for (const reason of Object.keys(categories)) {
    for (const t of [en, hi]) assert.ok(describe({ reason }, t).every(Boolean));
  }
});
