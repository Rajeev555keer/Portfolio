// Only aggregate classes useful for grading. Never infer an identity from a frame.
const groups = [
  {
    title: "Mountain landscape",
    pattern:
      /^(alp|mountain tent|ski|snowmobile|snowplow|valley|cliff|volcano|promontory|geyser)$/i,
    look: "arctic-blue",
    tip: "Keep texture in bright skies. Check that light rocks and snow stay neutral.",
  },
  {
    title: "Water or coast",
    pattern:
      /^(seashore|coral reef|lakeside|sandbar|breakwater|pier|dock|schooner|yawl|speedboat|catamaran|canoe|waterfall|boathouse)$/i,
    look: "arctic-blue",
    tip: "Compare the water and sky separately. Keep an eye on blue saturation.",
  },
  {
    title: "Food or drink",
    pattern:
      /^(plate|hot pot|guacamole|ice cream|ice lolly|bagel|pretzel|cheeseburger|hotdog|pizza|carbonara|espresso|cup|red wine|wine bottle|coffee mug|restaurant|bakery|fruit stand|banana|orange|lemon|strawberry|pineapple|fig|pomegranate|dough)$/i,
    look: "amber-film",
    tip: "Try a little warmth. Use white plates or neutral surfaces to check the balance.",
  },
  {
    title: "City or architecture",
    pattern:
      /^(street sign|traffic light|cab|streetcar|skyscraper|palace|monastery|church|mosque|castle|dome|steel arch bridge|viaduct|suspension bridge|fountain|obelisk|cinema|theater curtain|bookshop|grocery store|barbershop|toyshop|shoe shop|confectionery|tobacco shop|library)$/i,
    look: "silver-mono",
    tip: "Try a monochrome cut for strong lines. Keep signs and windows below clipping.",
  },
  {
    title: "Performance",
    pattern:
      /^(stage|electric guitar|acoustic guitar|microphone|drum|drumstick|grand piano|violin|spotlight|sax|cello|flute|accordion)$/i,
    look: "rose-dusk",
    tip: "Check bright stage lights one channel at a time and keep the mix subtle.",
  },
  {
    title: "Flowers or garden",
    pattern: /^(daisy|yellow lady's slipper|rose hip|rapeseed|flowerpot|greenhouse|vase|pot)$/i,
    look: "rose-dusk",
    tip: "Check fine petal texture before boosting saturation. Try a soft rose tint.",
  },
  {
    title: "Travel or vehicles",
    pattern:
      /^(convertible|airliner|airship|balloon|mountain bike|moped|motor scooter|sports car|racer|car wheel|minivan|jeep|tractor|pickup|bullet train|steam locomotive|passenger car|trailer truck|moving van|school bus|fire engine|limousine|jinrikisha|tank)$/i,
    look: "amber-film",
    tip: "Balance changes in daylight between cuts. Protect reflections on metal and glass.",
  },
  {
    title: "Screen or workspace",
    pattern:
      /^(laptop|notebook|desktop computer|screen|monitor|mouse|computer keyboard|desk|studio couch|television|remote control|home theater|projector)$/i,
    look: "arctic-blue",
    tip: "Keep text readable and white interfaces neutral. Try a very light mix.",
  },
] as const;
export type Scene = { title: string; look: (typeof groups)[number]["look"]; tip: string };
type Prediction = { categoryName: string; score: number };
export function sceneFrom(frames: Prediction[][]): Scene | undefined {
  const votes = new Map<(typeof groups)[number], number>();
  for (const predictions of frames) {
    const best = new Map<(typeof groups)[number], number>();
    for (const prediction of predictions) {
      if (prediction.score < 0.09) continue;
      const group = groups.find((g) =>
        g.pattern.test(prediction.categoryName.split(",")[0].trim()),
      );
      if (group) best.set(group, Math.max(prediction.score, best.get(group) ?? 0));
    }
    for (const [group, score] of best) votes.set(group, (votes.get(group) ?? 0) + score);
  }
  const [first, second] = [...votes].sort((a, b) => b[1] - a[1]);
  if (!first || first[1] < frames.length * 0.18 || first[1] < (second?.[1] ?? 0) * 1.35) return;
  const { title, look, tip } = first[0];
  return { title, look, tip };
}
