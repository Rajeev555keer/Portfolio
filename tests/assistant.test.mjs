import { browserReply } from "../src/lib/browser-chat.ts";
import test from "node:test";
import assert from "node:assert/strict";
import { freePacks } from "../src/lib/free-packs.ts";
import { grades, colorMatrix } from "../src/lib/color-presets.ts";
import { findPresets, readIntent } from "../src/lib/preset-finder.ts";
import { replyTo } from "../src/lib/editing-chat.ts";
import { analyseFrames, previewMatrix } from "../src/lib/footage.ts";
import { sceneFrom } from "../src/lib/scenes.ts";
import { answer, generate } from "../src/server/assistant.ts";
import { containsPrivateDetail } from "../src/lib/chat-privacy.ts";

const zoom = {
  id: "zoom",
  name: "Smooth Zoom",
  price: 300,
  tools: ["cc"],
  kind: "Plugin",
  published: true,
  description: "Smooth zoom transitions",
};
const catalog = [
  ...freePacks,
  zoom,
  { ...zoom, id: "draft", price: 1, published: false },
  { ...zoom, id: "other", tools: ["pr"], price: 95 },
];

test("Explicit colours and exclusions override footage, independent of word order", () => {
  const warm = { label: "amber-film", name: "Warm tones" };
  for (const [prompt, id] of [
    ["warm nahi cool blue", "arctic-blue"],
    ["blue nahi warm", "amber-film"],
    ["no pink, black and white", "silver-mono"],
    ["without orange, गुलाबी", "rose-dusk"],
  ]) {
    const matches = findPresets(freePacks, prompt, "", false, warm);
    assert.deepEqual(
      matches.map((m) => m.pack.id),
      [id],
      prompt,
    );
  }
  assert.ok(
    findPresets(freePacks, "shaadi reel warm nahi", "dr", true, warm).every(
      (m) => m.pack.id !== "amber-film",
    ),
  );
  assert.equal(readIntent("₹1,200 tak").budget, 1200);
});
test("Software, publication status and budget survive a chat follow-up", () => {
  const first = replyTo("CapCut zoom plugin under ₹300", {}, catalog);
  assert.deepEqual(first.picks, []);
  const again = replyTo("₹300 tak", first.state, catalog);
  assert.deepEqual(again.picks, [zoom]);
  assert.deepEqual(replyTo("free only", again.state, catalog).picks, []);
  assert.deepEqual(findPresets(catalog, "After Effects zoom", "", false), []);
});
test("Chat tracks ordinal references and asks which editor to use for a shared LUT", () => {
  const start = replyTo("shaadi reel warm nahi", {}, freePacks);
  const second = replyTo("second wala", start.state, freePacks);
  assert.equal(second.state.current, start.picks[1].id);
  const setup = replyTo("install kaise karu?", second.state, freePacks);
  assert.match(setup.text, /Kaunsa editor/);
  const resolve = replyTo("DaVinci", setup.state, freePacks);
  assert.match(resolve.text, /1\/5/);
  const next = replyTo("Next step", resolve.state, freePacks);
  assert.match(next.text, /Open LUT Folder/);
  assert.match(replyTo("look too strong", next.state, freePacks).text, /Key Output Gain/);
  assert.match(replyTo("Premiere Pro .ffx install", {}, freePacks).text, /After Effects/);
  assert.match(replyTo("How to adjust exposure?", {}, freePacks).text, /waveform/i);
});
test("Analysis ignores transparency and measures changes across frames, on device", () => {
  const dark = Uint8ClampedArray.of(0, 0, 0, 255, 255, 255, 255, 0),
    light = Uint8ClampedArray.of(255, 255, 255, 255);
  const shot = analyseFrames([dark, light]);
  assert.equal(shot.samples, 2);
  assert.equal(shot.brightness, 50);
  assert.equal(shot.contrast, 100);
  assert.equal(shot.variation, 100);
  assert.equal(shot.saturation, 0);
  assert.equal(shot.tone.label, "silver-mono");
  assert.throws(() => analyseFrames([new Uint8ClampedArray(4)]), /visible/);
  const result = replyTo("Analyse my footage", {}, freePacks, shot);
  assert.equal(result.localOnly, true);
  assert.match(result.text, /Brightness changes/);
});
test("Live preview scales smoothly between the original and each downloaded LUT", () => {
  const identity = "1 0 0 0 0 0 1 0 0 0 0 0 1 0 0 0 0 0 1 0";
  for (const g of grades) {
    assert.equal(previewMatrix(g, -5), identity);
    assert.equal(previewMatrix(g, 100), colorMatrix(g));
    const half = previewMatrix(g, 50).split(" ").map(Number);
    assert.equal(half[0], (g.matrix[0][0] + 1) / 2);
    assert.equal(half[4], g.matrix[0][3] / 2);
  }
});
test("Scene predictions favour repeat evidence and abstain on mixed or weak shots", () => {
  const mountain = [{ categoryName: "alp", score: 0.8 }],
    coast = [{ categoryName: "pier", score: 0.79 }];
  const scene = sceneFrom([mountain, mountain, coast]);
  assert.equal(scene.title, "Mountain landscape");
  assert.equal(sceneFrom([mountain, coast]), undefined);
  assert.equal(sceneFrom([[{ categoryName: "alp", score: 0.1 }]]), undefined);
  assert.equal(findPresets(freePacks, "", "dr", true, undefined, scene)[0].pack.id, "arctic-blue");
  assert.equal(
    findPresets(freePacks, "pink", "dr", true, undefined, scene)[0].pack.id,
    "rose-dusk",
  );
});
const base = {
  editor: "dr",
  question: "Help grade a wedding film",
  consent: true,
  history: [],
  products: [],
};
test("Only small same-origin opted-in text requests can reach online generation", async () => {
  const origin = "https://shop.example";
  const call = async (data, override = {}) =>
    answer(
      new Request(origin + "/api/assistant", {
        method: "POST",
        headers: { "content-type": "application/json", origin, "x-rk-assistant": "1", ...override },
        body: JSON.stringify(data),
      }),
    );
  assert.equal((await call(base, { origin: "https://other.example" })).status, 403);
  assert.equal((await call(base, { "x-rk-assistant": "" })).status, 403);
  for (const patch of [
    { consent: false },
    { file: "data:image/jpeg;base64,abcd" },
    { question: "a".repeat(21000) },
    { question: "contact user@example.org" },
    { history: [{ question: "AB12-1234-AB12-1234", answer: "" }] },
  ]) {
    const response = await call({ ...base, ...patch });
    assert.equal(response.status, 400);
    assert.match(response.headers.get("cache-control"), /no-store/);
  }
  assert.equal(containsPrivateDetail("How do I find my licence key?"), false);
});
test("The gateway cannot switch models or bill for a removed or repriced model", async () => {
  const id = "nvidia/nemotron-3.5-lightning-free";
  for (const data of [
    [],
    [{ id, pricing: { input: "0", output: "0.001" } }],
    [{ id: "paid", pricing: { input: "0", output: "0" } }],
  ]) {
    let calls = 0;
    await assert.rejects(
      generate(base, "mock", async () => {
        calls++;
        return Response.json({ data });
      }),
      /model/,
    );
    assert.equal(calls, 1);
  }
  const reply = await generate(base, "mock", async (url, init) => {
    if (url.endsWith("/models"))
      return Response.json({ data: [{ id, pricing: { input: "0", output: "0" } }] });
    assert.equal(JSON.parse(init.body).model, id);
    assert.equal(JSON.parse(init.body).messages.at(-1).role, "user");
    return Response.json({ choices: [{ message: { content: "Check the highlights." } }] });
  });
  assert.equal(reply, "Check the highlights.");
});
test("Gateway feedback is restricted to a safe status and category", async (t) => {
  const id = "nvidia/nemotron-3.5-lightning-free";
  const warn = t.mock.method(console, "warn", () => {});
  await assert.rejects(
    generate(base, "unused", async (url) =>
      url.endsWith("/models")
        ? Response.json({ data: [{ id, pricing: { input: "0", output: "0" } }] })
        : Response.json(
            {
              error: { type: "customer_verification_required", message: "private gateway detail" },
            },
            { status: 403 },
          ),
    ),
    { message: "gateway-403" },
  );
  assert.deepEqual(warn.mock.calls[0].arguments, ["Assistant gateway access", "verification"]);
});
test("Offline editing chat remembers shot rate, timeline and the topic across applications", () => {
  const shoot = replyTo("60 fps slow motion kaise karu?", {}, freePacks);
  assert.match(shoot.text, /Timeline kitne/);
  assert.match(replyTo("24 fps", shoot.state, freePacks).text, /40%/);
  assert.match(replyTo("24 fps timeline with 120 fps source", {}, freePacks).text, /20%/);
  assert.match(replyTo("Slow motion from 24 fps to 30 fps", {}, freePacks).text, /interpolation/);
  const music = replyTo(
    "Premiere Pro me interview ka background music dialogue ke time kaise kam karu?",
    {},
    freePacks,
  );
  assert.match(music.text, /keyframes/);
  const level = replyTo("Kitne dB kam?", music.state, freePacks);
  assert.match(level.text, /10 dB/);
  assert.match(replyTo("Aur CapCut mein?", level.state, freePacks).text, /CapCut · Volume/);
  assert.match(replyTo("How do I create auto captions?", {}, freePacks).text, /Transcribe/);
  assert.match(replyTo("How do I light an interview?", {}, freePacks).text, /key light/);
  assert.equal(replyTo("free captions preset", {}, freePacks).state.lesson, undefined);
  assert.equal(
    replyTo("Explain the difference between J cuts and L cuts", {}, freePacks).broad,
    true,
  );
});
test("Browser generation only uses existing models and closes each private session", async () => {
  const signal = new AbortController().signal;
  let closed = false;
  let started = false;
  const model = {
    availability: async () => "downloadable",
    create: async (options) => {
      started = true;
      assert.equal(options.initialPrompts.length, 3);
      return {
        prompt: async () => "Use a J cut.",
        destroy: () => {
          closed = true;
        },
      };
    },
  };
  assert.equal(await browserReply(model, "Help", "", [], signal), undefined);
  assert.equal(started, false);
  model.availability = async () => "available";
  const reply = await browserReply(
    model,
    "One example?",
    "Premiere Pro",
    [{ question: "How to cut?", answer: "Try a J cut." }],
    signal,
  );
  assert.equal(reply, "Use a J cut.");
  assert.equal(closed, true);
});
