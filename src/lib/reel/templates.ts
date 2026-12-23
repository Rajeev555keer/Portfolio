import { defaults, scriptCues, type Options } from "./plan.ts";

type Recipe = {
  name: string;
  use: string;
  useHi: string;
  poster: string;
  film: string;
  sample: string;
  accent: string;
  end: string;
  settings: Pick<Options, "style" | "transition" | "look" | "captionY" | "cards">;
};

// Examples are confined to the preview and demo. Source words, durations and the
// original mix are not part of a recipe, so switching is a single reversible edit.
export const templates = {
  punch: {
    name: "Viral Punch",
    use: "Hooks & fitness",
    useHi: "हुक और फ़िटनेस",
    poster: "/looks/amber-film.jpg",
    film: "/looks/amber-film.mp4",
    sample: "Make it happen\nStart right now\nOwn your moment",
    accent: "#d5ff35",
    end: "#fff779",
    settings: { style: "rush", transition: "push", look: "natural", captionY: 67, cards: false },
  },
  golden: {
    name: "Golden Hour",
    use: "Travel & stories",
    useHi: "ट्रैवल और कहानियाँ",
    poster: "/looks/rose-dusk.jpg",
    film: "/looks/rose-dusk.mp4",
    sample: "Chase the light\nStay a little longer\nJust breathe",
    accent: "#ffdc99",
    end: "#ffb8ad",
    settings: { style: "tide", transition: "fade", look: "film", captionY: 70, cards: false },
  },
  tech: {
    name: "Tech Flow",
    use: "Apps & tutorials",
    useHi: "ऐप और ट्यूटोरियल",
    poster: "/looks/silver-mono.jpg",
    film: "/looks/silver-mono.mp4",
    sample: "One simple trick\nFind your rhythm\nEdit in seconds",
    accent: "#71f5ff",
    end: "#a899ff",
    settings: { style: "bloom", transition: "prism", look: "cool", captionY: 69, cards: true },
  },
  mic: {
    name: "Mic Drop",
    use: "Podcasts & interviews",
    useHi: "पॉडकास्ट और इंटरव्यू",
    poster: "/looks/arctic-blue.jpg",
    film: "/looks/arctic-blue.mp4",
    sample: "What if you tried\nOne more time\nThat's how you grow",
    accent: "#ff9754",
    end: "#ffd694",
    settings: { style: "ember", transition: "push", look: "mono", captionY: 68, cards: false },
  },
  diary: {
    name: "Pop Diary",
    use: "Vlogs & lifestyle",
    useHi: "व्लॉग और लाइफ़स्टाइल",
    poster: "/videos/rk-poolside.jpg",
    film: "/videos/rk-poolside.webm",
    sample: "A sunny little day\nMy favorite place\nJust good vibes",
    accent: "#ff89c3",
    end: "#fff58e",
    settings: { style: "candy", transition: "prism", look: "natural", captionY: 66, cards: false },
  },
} as const satisfies Record<string, Recipe>;

export type TemplateId = keyof typeof templates;
export const templateIds = Object.keys(templates) as TemplateId[];
export const firstTemplate: TemplateId = "punch";

export function withTemplate(base: Options, id: TemplateId | undefined): Options {
  const recipe = id ? templates[id] : undefined;
  return {
    ...base,
    template: id,
    motionLevel: id ? (base.motionLevel ?? "max") : undefined,
    signature: !!id,
    accent: undefined,
    captionStyle: recipe ? "template" : defaults.captionStyle,
    transitions: true,
    motion: true,
    ...(recipe?.settings ?? {
      style: defaults.style,
      transition: defaults.transition,
      look: defaults.look,
      captionY: defaults.captionY,
      cards: defaults.cards,
    }),
  };
}

export function sampleFor(id: TemplateId, hi: boolean) {
  const template = templates[id];
  const script = hi
    ? {
        punch: "Abhi se shuru karo\nKhud par bharosa\nJeet tumhari hai",
        golden: "Dhalti hui shaam\nEk aur pal\nBas yahin ruk jao",
        tech: "Ek simple trick\nBeat ko pakdo\nReel taiyaar hai",
        mic: "Ek baar phir\nKoshish toh karo\nKahani badal jayegi",
        diary: "Aaj ka din\nDhoop aur masti\nDil khush hai",
      }[id]
    : template.sample;
  return { options: withTemplate(defaults, id), cues: scriptCues(script, [], 6) };
}

// Keep whole words (including Indic conjuncts) together. A short first line
// lets the final word take the lead in the editorial and poster layouts.
export function captionRows(words: string[], lastWord = false) {
  if (words.length < 2) return [words];
  if (lastWord && words.slice(0, -1).join(" ").length <= 15)
    return [words.slice(0, -1), words.slice(-1)];
  if (words.length === 2 && words.join(" ").length <= 13) return [words];
  let split = 1,
    delta = Infinity;
  for (let i = 1; i < words.length; i++) {
    const difference = Math.abs(
      words.slice(0, i).join(" ").length - words.slice(i).join(" ").length,
    );
    if (difference < delta) {
      split = i;
      delta = difference;
    }
  }
  return [words.slice(0, split), words.slice(split)];
}
