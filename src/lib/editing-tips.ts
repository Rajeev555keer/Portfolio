import { createMatcher } from "./text-match.ts";
import { software, type Tool } from "./store.ts";

const questions = {
  mix: [
    "background music dialogue ducking lower volume speech interview",
    "music bgm awaaz awaz kam dialogue bolte time gaana tez",
    "music too loud voice quiet audio level dB",
    "आवाज म्यूजिक कम डायलॉग",
  ],
  voice: [
    "clean audio noise reduction voice clear sound hiss echo",
    "awaaz saaf awaz background shor hawa mic noise hatao",
    "आवाज शोर हटाना",
  ],
  captions: [
    "auto captions subtitles transcript text sync talking head",
    "caption kaise banaye hindi subtitles timing",
    "कैप्शन सबटाइटल",
  ],
  steady: [
    "stabilize stabilise shaky camera smooth handheld stabilizer",
    "shake hatana camera hil raha stabilize karna",
    "वीडियो हिल रहा",
  ],
  speed: [
    "slow motion slowmo slomo timeline fps speed smooth",
    "slow mo frame rate recording fps",
    "स्लो मोशन",
  ],
  export: [
    "export resolution quality blurry compression settings vertical aspect ratio",
    "instagram export dhundhla quality kharab shorts size",
    "एक्सपोर्ट क्वालिटी",
  ],
  light: [
    "light interview lighting talking head soft key light fill shadows",
    "interview lighting light face roshni",
    "लाइट इंटरव्यू",
  ],
  proxies: [
    "lagging playback proxies proxy render stutter laptop timeline lag",
    "video atak raha slow laptop proxy playback",
    "टाइमलाइन लैग",
  ],
  key: [
    "green screen remove chroma key edges spill",
    "greenscreen background green hatana",
    "ग्रीन स्क्रीन",
  ],
  exposure: [
    "change exposure waveform dark brighten bright highlights fix shadow detail",
    "brightness kam overexposed andhera shadows",
    "अंधेरा ब्राइटनेस",
  ],
  skin: [
    "brighten skin face",
    "face skin tones natural white balance color cast",
    "skin orange chehra white balance",
    "चेहरा सफेद रंग",
  ],
};
type Topic = keyof typeof questions;
const match = createMatcher(questions, 0.155);
export type Lesson = { topic: Topic; source?: number; target?: number };
export function editingTip(
  q: string,
  editor: Tool | undefined,
  previous: Lesson | undefined,
  hi: boolean,
  changedEditor: boolean,
) {
  const say = (en: string, hinglish: string) => (hi ? hinglish : en);
  if (
    /\b(install|preset|presets|plugin|plugins|lut|luts|buy|pack|download|recommend|free|paid|guide|wishlist|price|support|issue|order|activation|budget|compare|cheaper)\b|₹/.test(
      q,
    )
  )
    return;
  const cleaned = q
    .replace(/(\d)\s*fps/g, "$1 fps")
    .replace(
      /\b(kaise|karu|kese|karo|batao|use|help|tips|please|chahie|hai|mera|mujhe|can|should|how|to|for|with)\b/g,
      " ",
    );
  const winner = [...match(cleaned)].sort((a, b) => b[1] - a[1])[0];
  const follow =
    !!previous &&
    ((changedEditor &&
      !cleaned.replace(/\b(aur|and|in|what|about|mein|me|on|pe|par|it|or|ab)\b|\W/g, "")) ||
      /^(aur |and )?(tips|next|more|detail|example|settings|kitna|kitne|how much|what about|same|haan|yes|phir|kya karu)\b/.test(
        q,
      ) ||
      (previous.topic === "speed" && /\d/.test(q) && !/[₹]/.test(q)));
  const topic =
    previous?.topic === "mix" && /\b(db|kitna|kitne|how much)\b/.test(q)
      ? "mix"
      : (winner?.[0] ?? (follow ? previous?.topic : undefined));
  if (!topic) return;
  if (
    !follow &&
    !/\b(how|fix|remove|best way|tips|set|settings|adjust|problem|help|clear|reduce|lower|improve|clean|apply|sync|create|change|brighten|kaise|kese|kaisa|kya|karu|karo|karna|karen|kare|banaye|batao|banao|kam|zyada|hatao|hatana|nahi|raha|fps|why|dB)\b|[\u0900-\u097f]/i.test(
      cleaned + " " + q,
    ) &&
    !/slow.?mo|stabiliz|lagging|proxy|audio|ducking|white balance|overexposed|green screen|lighting|noise|export/.test(
      q,
    )
  )
    return;
  const lesson: Lesson = { topic };
  const title = editor ? software[editor] + " · " : "";
  const done = (text: string, followUp?: string) => ({ text: title + text, lesson, followUp });
  switch (topic) {
    case "speed": {
      const rates = [...q.matchAll(/(\d{1,3}(?:\.\d+)?)\s*(?:fps|frames|p\b)/g)]
        .map((m) => Number(m[1]))
        .filter((n) => n >= 1 && n <= 480);
      if (
        !rates.length &&
        previous?.topic === "speed" &&
        /^\d{1,3}(\.\d+)?$/.test(q) &&
        Number(q) > 0 &&
        Number(q) <= 480
      )
        rates.push(Number(q));
      const same = previous?.topic === "speed" ? previous : undefined;
      const targetFirst =
        /timeline\s*(?:is|at|hai|pe|ki|=)?\s*\d/.test(q) && !/\d.*timeline/.test(q);
      const reverse =
        targetFirst || /^\s*\d+(?:\.\d+)?\s*fps\s*(?:ki\s+)?(?:timeline|sequence)/.test(q);
      if (rates.length >= 2) {
        lesson.source = rates[reverse ? 1 : 0];
        lesson.target = rates[reverse ? 0 : 1];
      } else if (
        rates.length &&
        (targetFirst ||
          /timeline|sequence|output/.test(q) ||
          (same?.source && !/record|shot|shoot|source|camera/.test(q)))
      ) {
        lesson.source = same?.source;
        lesson.target = rates[0];
      } else {
        lesson.source = rates[0] ?? same?.source;
        lesson.target = same?.target;
      }
      const { source, target } = lesson;
      if (!source)
        return done(
          say(
            "What frame rate did you shoot at? For example, 60 fps.",
            "Kis frame rate par shoot kiya tha? Jaise 60 fps.",
          ),
          "60 fps",
        );
      if (!target)
        return done(
          say(
            "You shot at " + source + " fps. What is your timeline frame rate?",
            "Recording " + source + " fps hai. Timeline kitne fps ki hai?",
          ),
          "24 fps",
        );
      if (source <= target)
        return done(
          say(
            "The source has no spare frames at this timeline rate. For a slower result, try frame interpolation on a short section and check movement for artefacts.",
            "Is timeline ke liye extra frames nahi hain. Slow karne ke liye chhote section par frame interpolation try karo aur movement check karo.",
          ),
        );
      const percent = Math.round((10000 * target) / source) / 100;
      return done(
        source +
          " fps → " +
          target +
          " fps · " +
          percent +
          "% speed\n" +
          say(
            "Set clip speed to " +
              percent +
              "% to use each recorded frame once. Check that the clip has not already been conformed to the timeline rate.",
            "Clip speed " +
              percent +
              "% rakho. Har recorded frame ek baar chalega. Pehle check karo ki clip ko timeline fps par pehle hi convert toh nahi kiya.",
          ),
      );
    }
    case "mix": {
      const control =
        editor === "ae"
          ? "Audio Levels"
          : editor === "dr"
            ? "Fairlight"
            : editor === "pr"
              ? "Essential Sound"
              : "Volume";
      const extra =
        previous?.topic === "mix" &&
        !changedEditor &&
        /\b(db|kitna|kitne|how much|example|more|next)\b/.test(q);
      return done(
        extra
          ? say(
              "Try dropping the music by 10 dB during speech. Fade into the change, listen on a phone speaker and adjust until quiet words are clear.",
              "Speech ke waqt music ko 10 dB kam karke suno. Volume change ko fade karo aur phone speaker par dheere bole words check karo.",
            )
          : control +
              "\n" +
              say(
                "Set the dialogue level first. Put two music volume keyframes just before speech and two just after. Lower the middle pair so the music dips under the voice, then returns smoothly.",
                "Pehle dialogue ka level set karo. Baat shuru hone se pehle music volume par do keyframes aur baad mein do lagao. Beech ke dono neeche karo, taaki voice clear ho aur baad mein music smoothly wapas aaye.",
              ),
        extra ? undefined : say("How much lower?", "Kitne dB kam?"),
      );
    }
    case "voice":
      return done(
        say(
          "Solo the voice. Start with light noise reduction, then switch it off and on while listening to the ends of words. If the voice sounds metallic, reduce the effect. Set the music level last.",
          "Voice ko solo karo. Halka noise reduction lagao aur on/off karke words ka end suno. Awaaz metallic lage toh effect kam karo. Music ka level last mein set karo.",
        ),
      );
    case "captions":
      return done(
        say(
          "Transcribe the dialogue in the spoken language. Correct names and numbers before creating captions. Split long lines at natural pauses, then check timing with the sound muted.",
          "Dialogue ki language select karke transcribe karo. Captions banane se pehle naam aur numbers theek karo. Natural pauses par lines todo, phir mute karke timing dekho.",
        ),
      );
    case "steady":
      return done(
        say(
          "Trim the shaky section first. Start with light stabilization and watch the corners. If edges wobble or the crop is too large, lower the strength or split the clip at the camera move.",
          "Pehle shaky part trim karo. Halka stabilization lagao aur corners dekho. Edges hil rahe hain ya crop zyada hai toh strength kam karo ya camera move par clip split karo.",
        ),
      );
    case "export":
      return done(
        say(
          "For a vertical reel try 1080 × 1920 in 9:16. Keep your timeline frame rate, export a short H.264 sample and check text and movement on your phone before exporting the full edit.",
          "Vertical reel ke liye 9:16 mein 1080 × 1920 try karo. Timeline fps same rakho. Chhota H.264 sample export karke phone par text aur movement dekho, phir full edit export karo.",
        ),
      );
    case "light":
      return done(
        say(
          "Place a soft key light just above eye level and to one side. Bounce a little light into the shadow side and leave some distance to the background. Check exposure on the face.",
          "Soft key light ko eye level se thoda upar aur side mein rakho. Shadow side par halka light bounce karo aur background se distance rakho. Face ka exposure check karo.",
        ),
      );
    case "proxies":
      return done(
        say(
          "Try half-resolution playback and disable heavy effects briefly. If the original clip still stutters, make editing proxies. Reconnect the originals before final export.",
          "Playback resolution half karo aur heavy effects temporarily off karo. Lag rahe toh low-resolution proxies bana kar edit karo. Final export se pehle original clips reconnect karo.",
        ),
      );
    case "key":
      return done(
        say(
          "Sample the green backdrop with your editor’s chroma key. Check the matte in black and white, refine the edges and reduce green spill. Keep the replacement layer below the subject.",
          "Chroma key se green background sample karo. Matte ko black and white mein check karo, edges refine karo, phir green spill kam karo. Naya background subject ke neeche rakho.",
        ),
      );
    case "skin":
      return done(
        say(
          "Balance the shot using a neutral grey or white object. Lift the midtones gently while checking the face on the waveform. Apply your look afterwards and compare skin with the original.",
          "Pehle neutral grey ya white object se white balance set karo. Waveform par face dekhte hue midtones thode uthao. Phir look lagakar original se skin compare karo.",
        ),
      );
    case "exposure":
      return done(
        say(
          "Open the luma waveform. Check bright areas for clipping, look for detail in the shadows and adjust the midtones for your subject before grading.",
          "Luma waveform kholo. Highlights mein clipping aur shadows ki detail dekho. Grading se pehle subject ke liye midtones adjust karo.",
        ),
      );
  }
}
