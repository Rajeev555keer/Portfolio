import type { Options } from "./plan.ts";

type StyleSettings = Pick<Options, "style" | "transition" | "look" | "captionY" | "cards">;
export type Recipe = {
  name: string;
  use: string;
  useHi: string;
  poster: string;
  film: string;
  sample: string;
  accent: string;
  end: string;
  settings: StyleSettings;
};

const footage = {
  city: "/looks/silver-mono",
  sea: "/looks/rose-dusk",
  sunset: "/looks/amber-film",
  peaks: "/looks/arctic-blue",
  pool: "/videos/rk-poolside",
} as const;

function recipe(
  name: string,
  use: string,
  useHi: string,
  film: keyof typeof footage,
  sample: string,
  hindi: string,
  accent: string,
  end: string,
  style: StyleSettings["style"],
  transition: StyleSettings["transition"],
  look: StyleSettings["look"],
  captionY: number,
) {
  const path = footage[film];
  return {
    name,
    use,
    useHi,
    sample,
    hindi,
    accent,
    end,
    poster: path + ".jpg",
    film: path + (film === "pool" ? ".webm" : ".mp4"),
    settings: { style, transition, look, captionY, cards: false },
  };
}

// Each entry has a matching drawing routine in editorial.ts. Only the muted
// PreStore sample movies are shared. No sample text is added to imported files.
export const collection = {
  tour: recipe(
    "Tour",
    "Tours & tips",
    "टूर और टिप्स",
    "peaks",
    "One more climb\nAbove the clouds\nThe view is yours",
    "Ek aur chadhai\nBaadalon ke upar\nKya nazara hai",
    "#ffe632",
    "#ff9f35",
    "rush",
    "push",
    "natural",
    66,
  ),
  strategist: recipe(
    "Strategist",
    "Business & lessons",
    "बिज़नेस और पढ़ाई",
    "city",
    "Work smarter\nPlan your next move\nStart with one step",
    "Smart kaam karo\nAgla kadam socho\nAaj se shuru",
    "#ff4237",
    "#ffaf74",
    "bloom",
    "push",
    "natural",
    69,
  ),
  cozy: recipe(
    "Cozy",
    "Wellness & routines",
    "दिनचर्या और वेलनेस",
    "sunset",
    "Slow mornings\nA little sunshine\nJust for me",
    "Sukoon ki subah\nThodi si dhoop\nKhud ke liye",
    "#ffc0dd",
    "#fff2bf",
    "tide",
    "fade",
    "film",
    66,
  ),
  vox: recipe(
    "Vox-Style",
    "Documentary & explainers",
    "डॉक्यूमेंट्री और जानकारी",
    "sea",
    "The last light\nWhy skies turn red\nA closer look",
    "Aakhri kiran\nLaal aasman kyun\nKareeb se dekho",
    "#ffd736",
    "#46d2ef",
    "ember",
    "prism",
    "mono",
    67,
  ),
  sequence: recipe(
    "Sequence",
    "Cinema & travel",
    "फ़िल्म और ट्रैवल",
    "sea",
    "After hours\nA coast at dusk\nBefore the dark",
    "Shaam ke baad\nSamandar ka kinara\nRaat se pehle",
    "#ffb485",
    "#ffe2bd",
    "tide",
    "fade",
    "natural",
    72,
  ),
  house: recipe(
    "Open House",
    "Interiors & products",
    "इंटीरियर और प्रोडक्ट",
    "pool",
    "Summer house\nStep inside\nMade for weekends",
    "Garmi ki chhutti\nAndar aao\nWeekend ka plan",
    "#e7f6ed",
    "#99cdff",
    "bloom",
    "fade",
    "natural",
    68,
  ),
  aura: recipe(
    "Aura",
    "Fashion & portraits",
    "फ़ैशन और पोर्ट्रेट",
    "sunset",
    "In motion\nOne bold choice\nMake it yours",
    "Apna andaaz\nThoda alag karo\nApna banao",
    "#ff525f",
    "#df86ff",
    "candy",
    "prism",
    "mono",
    70,
  ),
  bulletin: recipe(
    "Bulletin",
    "News & updates",
    "ख़बरें और अपडेट",
    "peaks",
    "Snow reports\nFrom the summit\nMore to come",
    "Barf ki khabar\nPahadon se seedha\nAage aur bhi",
    "#86e7fc",
    "#fff794",
    "bloom",
    "push",
    "cool",
    72,
  ),
  tiles: recipe(
    "Tiles",
    "Montage & gaming",
    "मोंटाज और गेमिंग",
    "city",
    "City lights\nStreet by street\nOne last round",
    "Shehar ki roshni\nGali gali mein\nEk aur round",
    "#bcff72",
    "#ab90ff",
    "rush",
    "prism",
    "cool",
    66,
  ),
  commentator: recipe(
    "Commentator",
    "Reactions & sports",
    "रिएक्शन और खेल",
    "pool",
    "Replay that\nWatch this part\nWhat a finish",
    "Phir se dekho\nYeh wala hissa\nKya finish hai",
    "#ff935a",
    "#ffed5c",
    "rush",
    "push",
    "natural",
    67,
  ),
  chronicle: recipe(
    "Chronicle",
    "Memories & weddings",
    "यादें और शादी",
    "sea",
    "Days like these\nSalt in the air\nWorth remembering",
    "Aise kuch din\nSamandar ki hawa\nYaad reh jayenge",
    "#fff1c5",
    "#e1a577",
    "ember",
    "fade",
    "film",
    70,
  ),
} satisfies Record<string, Recipe & { hindi: string }>;

export type EditorialId = keyof typeof collection;
export function isEditorial(id: string): id is EditorialId {
  return Object.hasOwn(collection, id);
}
