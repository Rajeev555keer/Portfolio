import { cubeSize, type Grade } from "./color-presets.ts";

export type RGB = [number, number, number];
export type Cube = { size: number; min: RGB; max: RGB; data: Float32Array };
export type Adjustments = {
  strength: number;
  light: number;
  saturation: number;
  protect: number;
  warmth?: number;
};
export const maxCubeBytes = 16 * 1024 * 1024;
export const maxFiles = 4;
export const neutral = (strength: number): Adjustments => ({
  strength,
  light: 0,
  saturation: 0,
  protect: 0,
});

const clamp = (x: number) => Math.max(0, Math.min(1, x));
const lerp = (x: number, y: number, a: number) => x + a * (y - x);
const luma = (r: number, g: number, b: number) => 0.2126 * r + 0.7152 * g + 0.0722 * b;
const chroma = (r: number, g: number, b: number) => Math.max(r, g, b) - Math.min(r, g, b);
const number = /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?$/;
function row(tokens: string[], n: number) {
  if (tokens.length !== n || !tokens.every((t) => number.test(t) && Math.abs(Number(t)) <= 65536))
    throw Error("Invalid numeric data in LUT.");
  return tokens.map(Number);
}

// Read one line at a time. Bound the allocation before accepting any samples.
export function parseCube(text: string): Cube {
  if (!text || text.length > maxCubeBytes) throw Error("Choose a .cube file up to 16 MB.");
  let size = 0,
    index = 0;
  let min: RGB = [0, 0, 0],
    max: RGB = [1, 1, 1];
  let data: Float32Array | undefined;
  const seen = new Set<string>();
  function header(key: string) {
    if (index || seen.has(key)) throw Error("Misplaced or repeated LUT header.");
    seen.add(key);
  }
  for (let start = 0; start < text.length;) {
    const end = text.indexOf("\n", start);
    const line = text.slice(start, end < 0 ? text.length : end);
    start += line.length + 1;
    if (line.length > 4096) throw Error("LUT line too long.");
    const raw = line.split("#", 1)[0].trim();
    if (!raw) continue;
    const tokens = raw.split(/\s+/);
    const key = tokens[0];
    if (key === "TITLE") {
      header(key); // The title is untrusted and never used for rendering or export.
    } else if (key === "LUT_3D_SIZE") {
      header(key);
      size = row(tokens.slice(1), 1)[0];
      if (!Number.isInteger(size) || size < 2 || size > 65) throw Error("Use a 2–65 point 3D LUT.");
      data = new Float32Array(3 * size ** 3);
    } else if (key === "DOMAIN_MIN" || key === "DOMAIN_MAX") {
      header(key);
      const values = row(tokens.slice(1), 3) as RGB;
      if (key === "DOMAIN_MIN") min = values;
      else max = values;
    } else if (key === "LUT_3D_INPUT_RANGE") {
      header("DOMAIN_MIN");
      header("DOMAIN_MAX");
      const [lo, hi] = row(tokens.slice(1), 2);
      min.fill(lo);
      max.fill(hi);
    } else {
      if (!data || index >= data.length || key.startsWith("LUT_"))
        throw Error("Expected one 3D LUT without a 1D shaper.");
      data.set(row(tokens, 3), index);
      index += 3;
    }
  }
  if (!data || index !== data.length || min.some((v, c) => v >= max[c]))
    throw Error("Incomplete LUT or invalid input domain.");
  return { size, min, max, data };
}

// Red varies fastest in .cube. Reuse the destination tuple in inner pixel loops.
export function sample(cube: Cube, r: number, g: number, b: number, out: RGB = [0, 0, 0]): RGB {
  const { size, min, max, data } = cube;
  const n = size - 1;
  const x = clamp((r - min[0]) / (max[0] - min[0])) * n;
  const y = clamp((g - min[1]) / (max[1] - min[1])) * n;
  const z = clamp((b - min[2]) / (max[2] - min[2])) * n;
  const i = Math.min(x | 0, n - 1),
    j = Math.min(y | 0, n - 1),
    k = Math.min(z | 0, n - 1);
  const dy = size * 3,
    dz = size * dy;
  const base = 3 * i + dy * j + dz * k;
  const u = x - i,
    v = y - j,
    w = z - k;
  for (let c = 0; c < 3; c++) {
    const a = base + c,
      d = a + dz;
    out[c] = lerp(
      lerp(lerp(data[a], data[a + 3], u), lerp(data[a + dy], data[a + dy + 3], u), v),
      lerp(lerp(data[d], data[d + 3], u), lerp(data[d + dy], data[d + dy + 3], u), v),
      w,
    );
  }
  return out;
}

// A smooth colour mask, not face detection. Also affects similar warm objects.
export function warmMask(r: number, g: number, b: number) {
  const delta = r - b;
  if (delta <= 0 || r <= g || g <= b) return 0;
  const hue = (g - b) / delta;
  return (
    clamp((delta - 0.035) * 10) *
    clamp((0.85 - delta) * 4) *
    clamp(1 - Math.abs(hue - 0.43) / 0.41) *
    clamp((r - 0.08) * 5)
  );
}

export function grid(
  transform: (r: number, g: number, b: number, i: number, rgb: RGB) => void,
): Cube {
  const size = cubeSize,
    n = size - 1;
  const data = new Float32Array(3 * size ** 3);
  const rgb: RGB = [0, 0, 0];
  let i = 0;
  for (let b = 0; b < size; b++)
    for (let g = 0; g < size; g++)
      for (let r = 0; r < size; r++) {
        transform(r / n, g / n, b / n, i, rgb);
        for (let c = 0; c < 3; c++) data[i++] = Math.round(clamp(rgb[c]) * 1e6) / 1e6;
      }
  return { size, min: [0, 0, 0], max: [1, 1, 1], data };
}

// Normalise all transforms onto the actual 33-point SDR delivery grid.
export function prepareLook(source: Grade | Cube): Cube {
  if ("matrix" in source)
    return grid((r, g, b, _, out) => {
      for (let c = 0; c < 3; c++) {
        const m = source.matrix[c];
        out[c] = r * m[0] + g * m[1] + b * m[2] + m[3];
      }
    });
  return grid((r, g, b, _, out) => sample(source, r, g, b, out));
}

export function bake(look: Cube, settings: Adjustments) {
  const mix = clamp(settings.strength / 100),
    light = settings.light / 100,
    sat = 1 + settings.saturation / 100;
  return grid((r, g, b, i, out) => {
    const skin = warmMask(r, g, b);
    const amount = mix * (1 - (skin * settings.protect) / 100);
    const red = lerp(r, look.data[i], amount);
    const green = lerp(g, look.data[i + 1], amount);
    const blue = lerp(b, look.data[i + 2], amount);
    const y = luma(red, green, blue);
    // Shift midtones smoothly, preserving the ends of the SDR range.
    const shift = (1 - sat) * y + light * 4 * y * (1 - y);
    // A client can request a subtle warm/cool bias on skin-like hues.
    // Compensate green to keep luminance stable until gamut clipping.
    const bias = (skin * Math.max(-25, Math.min(25, settings.warmth ?? 0))) / 400;
    out[0] = red * sat + shift + bias;
    out[1] = green * sat + shift - (bias * (0.2126 - 0.0722)) / 0.7152;
    out[2] = blue * sat + shift - bias;
  });
}

export function serializeCube(cube: Cube) {
  const lines = [
    'TITLE "PreStore SmartMatch"',
    "LUT_3D_SIZE " + cube.size,
    "DOMAIN_MIN " + cube.min.join(" "),
    "DOMAIN_MAX " + cube.max.join(" "),
  ];
  const d = cube.data;
  for (let i = 0; i < d.length; i += 3)
    lines.push(d[i].toFixed(6) + " " + d[i + 1].toFixed(6) + " " + d[i + 2].toFixed(6));
  return lines.join("\n") + "\n";
}

export function render(pixels: Uint8ClampedArray, cube: Cube) {
  const result = new Uint8ClampedArray(pixels.length);
  const out: RGB = [0, 0, 0];
  for (let i = 0; i < pixels.length; i += 4) {
    sample(cube, pixels[i] / 255, pixels[i + 1] / 255, pixels[i + 2] / 255, out);
    for (let c = 0; c < 3; c++) result[i + c] = out[c] * 255;
    result[i + 3] = pixels[i + 3];
  }
  return result;
}

export function pixelsForFit(pixels: Uint8ClampedArray) {
  const visible: RGB[] = [];
  let count = 0;
  for (let i = 3; i < pixels.length; i += 4) if (pixels[i] >= 128) count++;
  if (!count) throw Error("No visible pixels in this frame.");
  const stride = Math.max(1, count / 4096);
  let seen = 0,
    next = stride / 2;
  for (let i = 0; i < pixels.length; i += 4) {
    if (pixels[i + 3] < 128 || ++seen < next) continue;
    visible.push([pixels[i] / 255, pixels[i + 1] / 255, pixels[i + 2] / 255]);
    next += stride;
  }
  return visible;
}

export const strengths = Array.from({ length: 19 }, (_, i) => 10 + 5 * i);
export function transformPixels(pixels: RGB[], cube: Cube) {
  return pixels.map(([r, g, b]) => sample(cube, r, g, b));
}

// A photographic heuristic, independent of product popularity or payment.
// Count only *new* channel clipping, even when overall luminance is still safe.
export function measure(source: RGB[], graded: RGB[], strength: number, mix = 1) {
  let clip = 0,
    light = 0,
    colour = 0,
    drift = 0,
    skin = 0,
    skinChange = 0,
    extreme = 0,
    cast = 0,
    lost = 0;
  for (let i = 0; i < source.length; i++) {
    const [r, g, b] = source[i],
      target = graded[i];
    const R = lerp(r, target[0], mix),
      G = lerp(g, target[1], mix),
      B = lerp(b, target[2], mix);
    const y = luma(R, G, B),
      old = luma(r, g, b);
    const saturation = chroma(R, G, B),
      original = chroma(r, g, b);
    light += y;
    extreme += Math.max(0, 0.075 - y, y - 0.94);
    colour += saturation;
    drift += Math.abs(y - old);
    // A new tint is particularly visible on snow, clouds and neutral walls.
    cast += clamp(1 - original / 0.18) * chroma(R - r, G - g, B - b);
    lost += Math.max(0, original - saturation - 0.08);
    const mask = warmMask(r, g, b);
    skin += mask;
    skinChange += mask * (Math.abs(R - G - (r - g)) + Math.abs(G - B - (g - b)));
    if (clipped(r, R) || clipped(g, G) || clipped(b, B)) clip++;
  }
  const n = source.length;
  light /= n;
  colour /= n;
  const clipping = clip / n;
  const skinShift = skinChange / (skin + 0.04 * n);
  const penalty =
    clipping * 75 +
    72 * Math.max(0, 0.34 - light, light - 0.68) +
    52 * Math.max(0, colour - 0.42) +
    skinShift * 50 +
    (drift * 24 + extreme * 90 + lost * 23 + cast * 90) / n;
  // A weak mix would otherwise win by looking virtually identical to the input.
  const preferred = 78 - Math.min(32, Math.max(0, colour - 0.34) * 85);
  const score = Math.round(
    Math.min(99, Math.max(0, 98 - penalty - ((strength - preferred) / 18) ** 2)),
  );
  return { score, clipping, light, colour, skinShift };
}
function clipped(from: number, to: number) {
  return (from > 0.024 && to < 0.009) || (from < 0.976 && to > 0.991);
}

export function fit(source: RGB[], look: Cube) {
  const output = transformPixels(source, look);
  const trials = strengths.map((strength) => ({
    strength,
    ...measure(source, output, strength, strength / 100),
  }));
  return trials.sort(
    (a, b) =>
      b.score - a.score ||
      a.clipping - b.clipping ||
      Math.abs(a.strength - 75) - Math.abs(b.strength - 75),
  )[0];
}

export type Fit = ReturnType<typeof fit>;
export function autoFix(best: Fit): Adjustments {
  const lift =
    best.light < 0.34
      ? Math.min(0.17, (0.36 - best.light) * 0.66)
      : best.light > 0.68
        ? Math.max(-0.17, (0.66 - best.light) * 0.66)
        : 0;
  return {
    strength: best.strength,
    light: Math.round(lift * 100),
    saturation: -Math.round(Math.min(32, Math.max(0, best.colour - 0.4) * 85)),
    protect: Math.round(Math.min(90, Math.max(0, best.skinShift - 0.018) * 950)),
  };
}
