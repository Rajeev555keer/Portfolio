const stop = new Set(
  "i a the to of in on from this it is what can do how tell me chahiye mujhe wala liye ka ke ki se ko mein meri ek par aur hai for and video reel reels my make want please edit footage look style vibe preset presets pack plugin scene frame".split(
    " ",
  ),
);
export function terms(text: string) {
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

export function createMatcher<T extends string>(examples: Record<T, string[]>, threshold = 0.115) {
  const labels = Object.keys(examples) as T[];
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
  return function classify(text: string) {
    const q = normalize(features(text));
    const scores = new Map<T, number>();
    for (const { words, label } of samples) {
      const hit = similarity(q, words);
      if (hit >= threshold) scores.set(label, Math.max(hit, scores.get(label) ?? 0));
    }
    return scores;
  };
}
