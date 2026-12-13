import type { Scene } from "./scenes.ts";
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
  "i a the to of in on from this it is what can do how tell me chahiye mujhe wala liye ka ke ki se ko mein meri ek par aur hai for and video reel reels my make want please edit footage look style vibe preset presets pack plugin scene frame".split(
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

const editors: [Tool, RegExp][] = [
  ["cc", /\bcap\s?cut\b|कैपकट/i],
  ["ae", /\b(?:after\s?effects|ae)\b/i],
  ["pr", /\b(?:premier(?:e)?(?: pro)?|pr)\b|प्रीमियर/i],
  ["dr", /\b(?:da\s?vinci(?: resolve)?|resolve)\b|रिज़ॉल्व/i],
];
export function detectEditor(prompt: string) {
  return editors.find(([, pattern]) => pattern.test(prompt))?.[0];
}

const concepts: Record<Label, string> = {
  "amber-film":
    "warm|warmer|orange|yellow|golden(?: hour)?|amber(?: film)?|garam|peela|sunset|गर्म|सुनहरा",
  "arctic-blue":
    "cool|cooler|blue|teal|cyan|arctic(?: blue)?|cold|moody|neela|nila|thanda|नीला|ठंडा",
  "silver-mono":
    "black(?: (?:and |& )?white)?|mono(?:chrome)?|silver mono|bw|b&w|noir|grayscale|kala safed|काला सफेद",
  "rose-dusk": "pink|rose(?: dusk)?|pastel|purple|gulabi|गुलाबी",
  captions: "captions?|titles?|subtitles?|text|mogrt",
  transitions: "transitions?|zoom|shake|glitch|whip pan",
};
const intentPatterns = labels.map((label) => {
  const keyword = "(?<![\\p{L}\\p{M}])(?:" + concepts[label] + ")(?![\\p{L}\\p{M}])";
  const prefix =
    "(?:\\b(?:no|avoid|without|not|remove|except|skip|less|nahi|bina|don't want|do not want)\\b|बिना)\\s+(?:(?:a|any|the|too|zyada)\\s+){0,2}";
  const suffix =
    "(?:\\s+(?:colour|color|tone|look|effect|vibe|wala|filter|लुक)){0,2}\\s+(?:nahi|nhi|nahin|mat|hatao|नहीं|नही)";
  return {
    label,
    positive: new RegExp(keyword, "iu"),
    negative: new RegExp(prefix + keyword, "giu"),
    suffix: new RegExp(keyword + suffix, "giu"),
  };
});
export function readIntent(prompt: string) {
  let brief = editors
    .reduce((q, [, pattern]) => q.replace(pattern, " "), prompt)
    .toLowerCase()
    .replace(/’/g, "'");
  const blocked = new Set<Label>();
  for (const part of ["suffix", "negative"] as const)
    for (const rule of intentPatterns) {
      const { label } = rule;
      brief = brief.replace(rule[part], () => {
        blocked.add(label);
        return " ";
      });
    }
  const wanted = intentPatterns
    .filter((p) => p.positive.test(brief) && !blocked.has(p.label))
    .map((p) => p.label);
  const numbers = brief.replace(/(\d),(?=\d{3}\b)/g, "$1");
  const cap =
    numbers.match(
      /(?:under|below|up to|at most|max(?:imum)?|budget(?: of)?|within|less than|तक)\s*[:=]?\s*(?:₹|rs\.?|inr)?\s*(\d{1,7})\b/,
    ) ||
    numbers.match(
      /(?:₹|rs\.?|inr)?\s*(\d{1,7})\s*(?:rupees|rs\.?|rupaye|रुपये)?\s*(?:tak|तक|ke andar|se kam|से कम|or less)/,
    );
  const budget = cap
    ? Number(cap[1]) - (/\b(under|below|less than|se kam)\b|से कम/.test(cap[0]) ? 1 : 0)
    : undefined;
  return {
    brief,
    blocked,
    wanted,
    budget,
    free: /\b(?:free|muft)\b|मुफ्त/.test(brief),
    editor: detectEditor(prompt),
  };
}
const reason: Record<Label, string> = {
  "amber-film": "Warm highlights for golden light",
  "arctic-blue": "Cool blues and deeper shadows",
  "rose-dusk": "A soft pink finish",
  "silver-mono": "Black and white with deep contrast",
  captions: "Matches your text or caption request",
  transitions: "Matches your movement or transition request",
};
export function findPresets(
  items: Pack[],
  prompt: string,
  tool: Tool | "",
  free: boolean,
  tone?: Tone,
  scene?: Scene,
) {
  const intent = readIntent(prompt);
  const { brief, blocked, wanted, budget } = intent;
  const editor = tool || intent.editor;
  const freeOnly = free || intent.free;
  const scores = classify(brief);
  const explicit = wanted.filter((l) => looks.includes(l));
  for (const label of wanted) scores.set(label, (scores.get(label) ?? 0) + 1.05);
  if (tone && !blocked.has(tone.label))
    scores.set(tone.label, (scores.get(tone.label) ?? 0) + (explicit.length ? 0.22 : 0.76));
  if (scene && !explicit.length && !blocked.has(scene.look))
    scores.set(scene.look, (scores.get(scene.look) ?? 0) + 0.52);
  for (const label of blocked) scores.delete(label);
  const query = terms(brief);
  const effect =
    wanted.find((l) => !looks.includes(l)) ??
    [...scores]
      .filter(([k, v]) => !looks.includes(k) && v > 0.22)
      .sort((a, b) => b[1] - a[1])[0]?.[0];
  const plugin = /\bplug[ -]?ins?\b/i.test(brief);
  const lut = /\bluts?\b|\.cube/i.test(brief);
  const generic = query.some((q) => ["colour", "color", "grading", "cinematic"].includes(q));
  const explore =
    !explicit.length &&
    !effect &&
    !plugin &&
    !lut &&
    ((!tone && !query.length) ||
      /\b(?:best|top|suggest|recommend|options|show|ideas|dikhao|batao)\b/i.test(brief) ||
      !!blocked.size ||
      freeOnly ||
      budget !== undefined);
  return items
    .filter(
      (p) =>
        !!(p.grade || p.published) &&
        (!editor || p.tools.includes(editor)) &&
        (!freeOnly || !p.price) &&
        (budget === undefined || p.price <= budget) &&
        (!plugin || p.kind === "Plugin") &&
        (!lut || p.kind === "LUTs"),
    )
    .flatMap((pack) => {
      const text = [pack.name, pack.description, pack.page?.contents, pack.kind].join(" ");
      const words = new Set(terms(text));
      const overlap = query.filter(
        (q) => words.has(q) && !["free", "under", "for", "use", "pro"].includes(q),
      );
      const matches = pack.grade ? new Map<Label, number>([[pack.id as Label, 1]]) : classify(text);
      if (!pack.grade)
        for (const { label, positive } of intentPatterns)
          if (positive.test(text)) matches.set(label, 1);
      if ([...blocked].some((l) => (matches.get(l) ?? 0) > 0.24)) return [];
      if (effect && (matches.get(effect) ?? 0) < 0.19) return [];
      if (!effect && explicit.length && !explicit.some((l) => (matches.get(l) ?? 0) > 0.22))
        return [];
      let score = 0,
        top = 0,
        best: Label | undefined;
      for (const [label, value] of matches) {
        const bonus = (scores.get(label) ?? 0) * Math.min(1, value * 1.65);
        score += bonus;
        if (bonus > top) {
          best = label;
          top = bonus;
        }
      }
      score += overlap.length * 0.16;
      if (brief.includes(pack.name.toLowerCase())) score += 3;
      if (!effect && ((generic && pack.kind === "LUTs") || explore || plugin || lut))
        score += 0.025;
      if (!score) return [];
      const why =
        best && tone?.label === best && !explicit.length && !effect
          ? "Matches your footage · " + tone.name.toLowerCase()
          : best && scene?.look === best && !explicit.length && !effect
            ? "Suggested for " + scene.title.toLowerCase()
            : best
              ? reason[best]
              : overlap.length
                ? "Matches “" + overlap.slice(0, 2).join(" ") + "”"
                : blocked.size
                  ? "An alternative without the excluded look"
                  : "Fits your filters";
      return [{ pack, score, why }];
    })
    .sort((a, b) => b.score - a.score || a.pack.price - b.pack.price)
    .slice(0, 3);
}
