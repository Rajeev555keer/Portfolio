import test from "node:test";
import assert from "node:assert/strict";
import { grades, cubePlanes } from "../src/lib/color-presets.ts";
import {
  neutral,
  warmMask,
  fit,
  parseCube,
  serializeCube,
  strengths,
  pixelsForFit,
  sample,
  prepareLook,
  bake,
  render,
  autoFix,
  measure,
  transformPixels,
} from "../src/lib/smart-lut.ts";

const rows = "0 0 0\n1 0 0\n0 1 0\n1 1 0\n0 0 1\n1 0 1\n0 1 1\n1 1 1";
const identity = "LUT_3D_SIZE 2\n" + rows;
const lut = (i) => prepareLook(grades[i]);
const close = (a, b, tolerance = 1e-6) => {
  for (let i = 0; i < a.length; i++)
    assert.ok(Math.abs(a[i] - b[i]) <= tolerance, [a[i], b[i]].join(" vs "));
};

test("3D interpolation respects red-fastest order, corners and per-channel domains", () => {
  const cube = parseCube(
    '\uFEFFTITLE "Test"\r\n# LUT\nDOMAIN_MIN -1 0 .25\nDOMAIN_MAX 1 2 .75\n' +
      identity +
      " # end\n",
  );
  close(sample(cube, 0, 0.5, 0.625), [0.5, 0.25, 0.75]);
  close(sample(cube, -4, 2, 5), [0, 1, 1]);
  const resolve = parseCube("LUT_3D_INPUT_RANGE 0 2\n" + identity.replace("1 0 0", "1e0 0. 0"));
  close(sample(resolve, 0.2, 0.4, 0.8), [0.1, 0.2, 0.4]);
});
test("malformed or oversized tables are rejected before use", () => {
  for (const text of [
    "",
    "LUT_3D_SIZE 1000000000",
    "LUT_3D_SIZE 2.5",
    "LUT_3D_SIZE 66",
    identity.slice(0, -6),
    identity + "\n1 1 1",
    identity + "\nTITLE invalid",
    identity.replace("1 0 0", "0x1 0 0"),
    identity.replace("1 0 0", "1e999 NaN 0"),
    "DOMAIN_MIN 0 1 0\n" + identity,
    "DOMAIN_MIN 0 0 0\nLUT_3D_INPUT_RANGE 0 1\n" + identity,
    "LUT_1D_SIZE 2\n" + identity,
    "LUT_3D_SIZE 2\n" + identity,
    "#".repeat(5000) + "\n" + identity,
    "TITLE private\n" + " ".repeat(16 * 1024 * 1024),
  ])
    assert.throws(() => parseCube(text));
});
test("all four original PreStore LUT downloads match the 100% transform", () => {
  assert.equal(grades.length, 4);
  for (const g of grades) {
    const existing = parseCube(Array.from(cubePlanes(g)).join(""));
    const compiled = bake(prepareLook(g), neutral(100));
    for (const point of [
      [0, 0, 0],
      [0.055, 0.14, 0.7],
      [0.94, 0.81, 0.27],
      [1, 1, 1],
    ])
      close(sample(compiled, ...point), sample(existing, ...point), 0.000002);
  }
});
test("zero strength is identity and alpha survives rendering", () => {
  const pixels = new Uint8ClampedArray([128, 200, 40, 255, 0, 255, 67, 129, 216, 4, 127, 0]);
  assert.deepEqual(render(pixels, bake(lut(1), neutral(0))), pixels);
  assert.equal(render(pixels, bake(lut(2), neutral(92)))[7], 129);
});
test("pixel sampler ignores empty areas and stays bounded on large pictures", () => {
  const pixels = new Uint8ClampedArray(4000000);
  assert.throws(() => pixelsForFit(pixels));
  pixels.set([15, 67, 33, 200], pixels.length - 4);
  assert.deepEqual(pixelsForFit(pixels), [[15 / 255, 67 / 255, 33 / 255]]);
  pixels.fill(255);
  assert.ok(pixelsForFit(pixels).length <= 4096);
});
test("Fit Check compares 19 mixes on the current frame, using the same mix as preview", () => {
  assert.deepEqual(
    strengths,
    Array.from({ length: 19 }, (_, i) => 10 + 5 * i),
  );
  const source = [
    [0.5, 0.45, 0.33],
    [0.7, 0.4, 0.2],
    [0.03, 0.25, 0.6],
    [0.87, 0.7, 0.4],
  ];
  for (const g of grades) {
    const lookup = prepareLook(g),
      best = fit(source, lookup);
    const scores = strengths.map(
      (strength) =>
        measure(source, transformPixels(source, bake(lookup, neutral(strength))), strength).score,
    );
    assert.equal(best.score, Math.max(...scores));
    assert.equal(best.score, scores[strengths.indexOf(best.strength)]);
  }
});
test("individual channel loss and new casts in neutrals reduce fit", () => {
  const src = [
    [0.8, 0.42, 0.3],
    [0.31, 0.57, 0.21],
  ];
  const ideal = measure(src, src, 75);
  for (const result of [
    [
      [1, 0.42, 0.3],
      [0.31, 0.57, 0.21],
    ],
    [
      [0.8, 0.42, 0.3],
      [0.31, 0.57, 0],
    ],
  ]) {
    const next = measure(src, result, 75);
    assert.equal(next.clipping, 0.5);
    assert.ok(next.score < ideal.score);
  }
  const white = [[0.7, 0.7, 0.7]];
  assert.ok(measure(white, [[0.78, 0.69, 0.61]], 75).score < measure(white, white, 75).score);
  assert.equal(measure([[1, 0, 0.5]], [[1, 0, 0.55]], 75).clipping, 0);
});
test("Auto Fix moves dim and bright midtones in opposite directions and reduces heavy saturation", () => {
  const id = prepareLook(parseCube(identity));
  for (const value of [0.12, 0.86]) {
    const source = [[value, value, value]];
    const fix = autoFix(fit(source, id));
    const result = sample(bake(id, fix), ...source[0])[0];
    assert.ok(Math.abs(result - 0.5) < Math.abs(value - 0.5));
  }
  assert.ok(autoFix(fit([[1, 0.1, 0.04]], id)).saturation < 0);
});
test("warm protection attenuates the LUT on skin-like colours and leaves blue pixels alone", () => {
  const warm = [0.75, 0.48, 0.27],
    cool = [0.19, 0.31, 0.8],
    base = lut(1);
  assert.ok(warmMask(...warm) > 0.8);
  const full = bake(base, neutral(95)),
    protectedGrid = bake(base, { ...neutral(95), protect: 90 });
  assert.ok(
    Math.abs(sample(protectedGrid, ...warm)[0] - warm[0]) <
      Math.abs(sample(full, ...warm)[0] - warm[0]),
  );
  close(sample(protectedGrid, ...cool), sample(full, ...cool));
  assert.ok(autoFix(fit([warm], base)).protect > 0);
});
test("a personalised .cube round-trip reproduces preview bytes and excludes private names", () => {
  const input = prepareLook(
    parseCube('TITLE "secret-file"\n' + identity.replace("1 0 0", "0 1 0")),
  );
  const grid = bake(input, { strength: 74, saturation: -23, light: 12, protect: 42 });
  const data = serializeCube(grid);
  assert.equal(data.includes("secret-file"), false);
  assert.match(data, /LUT_3D_SIZE 33/);
  const pixels = Uint8ClampedArray.from({ length: 2048 }, (_, i) => (i * 79 + 17) % 256);
  assert.deepEqual(render(pixels, parseCube(data)), render(pixels, grid));
});
