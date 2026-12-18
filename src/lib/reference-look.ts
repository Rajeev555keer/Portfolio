import { grid, pixelsForFit, type RGB } from "./smart-lut.ts";

// A few aggregates suffice to re-target the palette to another frame. No pixels,
// file identifiers or third-party LUT data go into a saved look.
export type Palette = {
  mid: number;
  range: number;
  red: number;
  blue: number;
  chroma: number;
};
const clamp = (x: number, lo: number, hi: number) => Math.max(lo, Math.min(x, hi));
const luma = (r: number, g: number, b: number) => r * 0.2126 + g * 0.7152 + b * 0.0722;

function describe(pixels: RGB[]): Palette {
  if (!pixels.length) throw Error("No visible pixels.");
  const lights: number[] = [];
  let red = 0,
    blue = 0,
    chroma = 0,
    total = 0;
  for (const [r, g, b] of pixels) {
    const y = luma(r, g, b);
    lights.push(y);
    // Downweight near-black borders and blown highlights when measuring colour.
    const w = 4 * y * (1 - y);
    total += w;
    red += (r - g) * w;
    blue += (b - g) * w;
    chroma += (Math.max(r, g, b) - Math.min(r, g, b)) * w;
  }
  lights.sort((a, b) => a - b);
  const quantile = (q: number) => lights[Math.round((lights.length - 1) * q)];
  const weight = Math.max(total, 0.00001);
  return {
    mid: quantile(0.5),
    range: quantile(0.9) - quantile(0.1),
    red: red / weight,
    blue: blue / weight,
    chroma: chroma / weight,
  };
}

export function paletteFromImage(pixels: Uint8ClampedArray): Palette {
  const target = describe(pixelsForFit(pixels));
  if (target.range < 0.01 && (target.mid < 0.015 || target.mid > 0.985))
    throw Error("Choose a reference with visible detail.");
  return target;
}

// A bounded global SDR transform, not a spatial transfer. Matching identical
// palettes is an identity even for grayscale, flat or heavily saturated images.
export function referenceLook(source: RGB[], target: Palette) {
  const from = describe(source);
  const contrast = clamp((target.range - from.range) * 0.65, -0.24, 0.24);
  const lift = clamp(target.mid - from.mid, -0.16, 0.16);
  // A near-monochrome reference can remove colour entirely at full strength.
  const sat =
    target.chroma < 0.025 && from.chroma > target.chroma
      ? target.chroma / from.chroma
      : clamp((target.chroma + 0.04) / (from.chroma + 0.04), 0.6, 1.38);
  const dr = clamp(target.red - from.red * sat, -0.145, 0.145);
  const db = clamp(target.blue - from.blue * sat, -0.145, 0.145);
  const offset = luma(dr, 0, db);
  return grid((r, g, b, _, out) => {
    const y = luma(r, g, b);
    const rolloff = 4 * y * (1 - y);
    const mid = y + (lift + contrast * (y - 0.5) - offset) * rolloff;
    out[0] = mid + (r - y) * sat + dr * rolloff;
    out[1] = mid + (g - y) * sat;
    out[2] = mid + (b - y) * sat + db * rolloff;
  });
}
