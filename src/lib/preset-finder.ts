import type { Pack, Tool } from "./store";

// Labelled examples for a small bilingual nearest-neighbour text classifier.
// Keep colour looks separate from requests for editing effects.
const examples = {
  "amber-film": [
    "warm golden hour orange sunset",
    "amber film vintage cinematic travel",
    "warm wedding shaadi shadi haldi mehndi",
    "garam peela dhoop sunlit earthy",
    "golden glow beach sunrise warm skin tones",
    "शादी सुनहरा धूप गर्म",
  ],
  "arctic-blue": [
    "blue cold cyan cool shadows",
    "dark moody cinematic night city neon",
    "raat ka thanda neela nila sheher",
    "arctic teal blue winter water",
    "gaming sci fi futuristic rainy street",
    "नीला रात ठंडा",
  ],
  "silver-mono": [
    "black white monochrome bw",
    "noir dramatic high contrast black and white",
    "silver mono grayscale greyscale desaturated",
    "kala safed kaala bina rang",
    "काला सफेद",
  ],
  "rose-dusk": [
    "soft pastel pink rose blush",
    "romantic dreamy couple beauty portraits",
    "gulabi pyar pyaar halka soft",
    "magenta pink lavender purple dusk",
    "lifestyle fashion aesthetic",
    "गुलाबी प्यार",
  ],
  captions: [
    "subtitles captions animated text titles typography lyrics",
    "words pop mogrt title lower thirds",
  ],
  transitions: [
    "zoom shake smooth transition speed ramp",
    "whip pan transitions match cut glitch",
    "motion graphics animation effects",
  ],
};
type Label = keyof typeof examples;
const labels = Object.keys(examples) as Label[];
const looks = labels.slice(0, 4);
const stop = new Set(
  "i a the me chahiye mujhe wala liye ka ke ki se ko mein meri ek par aur hai for and video reel reels my make want please edit footage look style vibe preset presets pack plugin scene frame".split(
    " ",
  ),
);
function terms(text: string) {
  return [
    ...new Set(
      (
        text
          .toLowerCase()
          .normalize("NFC")
          .replace(/b\s*&\s*w/g, "bw")
          .match(/[\p{L}\p{M}0-9]+/gu) ?? []
      ).filter((word) => !stop.has(word)),
    ),
  ];
}
function features(text: string) {
  const vector = new Map<string, number>();
  for (const word of terms(text)) {
    vector.set(word, 2);
    if (word.length < 4) continue;
    for (let j = 0; j <= word.length - 3; j++) vector.set("#" + word.slice(j, j + 3), 0.6);
  }
  return vector;
}
const samples = labels.flatMap((label) =>
  examples[label].map((text) => ({ label, words: features(text) })),
);
const frequency = new Map<string, number>();
for (const { words } of samples)
  for (const key of words.keys()) frequency.set(key, (frequency.get(key) ?? 0) + 1);
function normalize(v: Map<string, number>) {
  let size = 0;
  for (const [key, value] of v) {
    const weight = value * (1 + Math.log((samples.length + 1) / (1 + (frequency.get(key) || 0))));
    v.set(key, weight);
    size += weight * weight;
  }
  for (const [key, value] of v) v.set(key, value / Math.sqrt(size));
  return v;
}
for (const s of samples) normalize(s.words);
function similarity(a: Map<string, number>, b: Map<string, number>) {
  let sum = 0;
  for (const [k, n] of a) sum += n * (b.get(k) ?? 0);
  return sum;
}
function classify(text: string) {
  const q = normalize(features(text));
  const scores = new Map<Label, number>();
  for (const { words, label } of samples) {
    const hit = similarity(q, words);
    if (hit >= 0.115) scores.set(label, Math.max(hit, scores.get(label) ?? 0));
  }
  return scores;
}

export type Tone = { label: Label; name: string; color: string };
export function referenceTone(rgba: ArrayLike<number>): Tone | undefined {
  let r = 0,
    g = 0,
    b = 0,
    n = 0,
    chroma = 0;
  for (let i = 0; i < rgba.length; i += 4) {
    if (rgba[i + 3] < 128) continue;
    const x = rgba[i],
      y = rgba[i + 1],
      z = rgba[i + 2];
    r += x;
    g += y;
    b += z;
    chroma += Math.max(x, y, z) - Math.min(x, y, z);
    n++;
  }
  if (!n) return;
  r /= n;
  g /= n;
  b /= n;
  const color = "rgb(" + [r, g, b].map(Math.round).join(",") + ")";
  if (chroma / n < 12) return { label: "silver-mono", name: "Neutral monochrome", color };
  if (r > g + 6 && b > g + 3) return { label: "rose-dusk", name: "Rose and violet", color };
  if (b > r + 4 || g > r + 6) return { label: "arctic-blue", name: "Cool tones", color };
  return { label: "amber-film", name: "Warm tones", color };
}

export function findPresets(
  items: Pack[],
  prompt: string,
  tool: Tool | "",
  free: boolean,
  tone?: Tone,
) {
  // Explicit editor selection wins over software mentioned in the brief.
  const editors: [Tool, RegExp][] = [
    ["cc", /\bcap\s?cut\b/i],
    ["ae", /\b(?:after\s?effects|ae)\b/i],
    ["pr", /\b(?:premier(?:e)?(?: pro)?|pr)\b/i],
    ["dr", /\b(?:davinci(?: resolve)?|resolve)\b/i],
  ];
  const editor = tool || editors.find(([, pattern]) => pattern.test(prompt))?.[0];
  const brief = editors.reduce((q, [, pattern]) => q.replace(pattern, " "), prompt);
  const freeOnly = free || /\bfree\b/i.test(prompt);
  const scores = classify(brief);
  if (tone) scores.set(tone.label, (scores.get(tone.label) ?? 0) + 0.46);
  const query = terms(brief);
  const effect = [...scores]
    .filter(([k]) => !looks.includes(k))
    .sort((a, b) => b[1] - a[1])[0]?.[0];
  const generic = query.some((q) =>
    ["lut", "luts", "colour", "color", "grading", "cinematic"].includes(q),
  );
  return items
    .filter(
      (p) =>
        !!(p.grade || p.published) &&
        (!editor || p.tools.includes(editor)) &&
        (!freeOnly || !p.price),
    )
    .map((pack) => {
      const text = [pack.name, pack.description, pack.page?.contents, pack.kind].join(" ");
      const words = new Set(terms(text));
      const overlap = query.filter((q) => words.has(q));
      const matches = pack.grade ? new Map([[pack.id as Label, 1]]) : classify(text);
      let score = 0;
      if (effect && !matches.has(effect)) return { pack, score };
      for (const [label, value] of matches) {
        const strength = scores.get(label) ?? 0;
        score += strength * Math.min(1, value * 2);
      }
      score += overlap.length * 0.16;
      if (!effect && generic && pack.kind === "LUTs") score += 0.025;
      return { pack, score };
    })
    .filter((result) => result.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, 3);
}
