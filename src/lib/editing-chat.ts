import { editingTip, type Lesson } from "./editing-tips.ts";
import { software, type Pack, type Tool } from "./store.ts";
import { findPresets, readIntent, detectEditor } from "./preset-finder.ts";
import {
  formats,
  detectFormat,
  formatFor,
  compatibleEditor,
  installSteps,
  diagnose,
  troubleshoot,
} from "./install-guide.ts";
import type { Analysis } from "./footage.ts";

export type ChatMemory = {
  lesson?: Lesson;
  followUp?: string;
  editor?: Tool;
  format?: string;
  brief?: string;
  current?: string;
  step?: number;
  free?: boolean;
  blocked?: string[];
  budget?: number;
  installing?: boolean;
  hinglish?: boolean;
  choices?: string[];
};
export type Answer = {
  text: string;
  state: ChatMemory;
  picks: Pack[];
  guide?: boolean;
  localOnly?: boolean;
  broad?: boolean;
};
export function replyTo(
  question: string,
  previous: ChatMemory,
  packs: Pack[],
  analysis?: Analysis,
): Answer {
  const q = question.trim().toLowerCase();
  const input = readIntent(q);
  const detected = detectEditor(q);
  const ext = detectFormat(q);
  const hinglish =
    /\b(karo|kese|kaise|hai|mujhe|chahiye|nahi|nhi|karu|batao|mera|wali|wala|laga|lagau|aur|kya|liye|hinglish|hindi|bhai)\b|[\u0900-\u097F]/.test(
      q,
    ) ||
    (!!previous.hinglish && !/\benglish\b/.test(q));
  const say = (en: string, hi: string) => (hinglish ? hi : en);
  const state: ChatMemory = { ...previous, hinglish, lesson: undefined, followUp: undefined };
  const respond = (text: string, picks: Pack[] = [], guide = false): Answer => ({
    text,
    state,
    picks,
    guide,
  });
  if (/^(reset|start over|new search|clear|dobara)$/.test(q))
    return {
      text: say("Fresh start. What are you editing?", "Nayi shuruaat. Kya edit kar rahe ho?"),
      state: {},
      picks: [],
    };
  const named = packs.find((p) => q.includes(p.name.toLowerCase()));
  const ordinal = /\b(second|2nd|dusra|doosra)\b/.test(q)
    ? 1
    : /\b(third|3rd|teesra)\b/.test(q)
      ? 2
      : /\b(first|1st|pehla)\b/.test(q)
        ? 0
        : -1;
  const referenced = ordinal >= 0 ? previous.choices?.[ordinal] : previous.current;
  const inferred =
    ext && Object.values(formats).filter((list) => list.includes(ext)).length === 1
      ? compatibleEditor(ext)
      : undefined;
  const editor = detected || previous.editor || inferred;
  state.editor = editor;
  const current =
    named ?? packs.find((p) => p.id === referenced && (!editor || p.tools.includes(editor)));
  if (named && editor && !named.tools.includes(editor))
    return respond(
      say("This pack isn’t listed for ", "Ye pack is editor ke liye listed nahi hai — ") +
        software[editor] +
        ". " +
        named.name +
        " · " +
        named.tools.map((t) => software[t]).join(" / "),
    );
  if (current) state.current = current.id;
  if (/^(next|agla|aage|previous|back)[.! ]*$/.test(q) && !previous.installing && !previous.lesson)
    return respond(
      say(
        "Do you want another look or the installation steps?",
        "Dusra look chahiye ya installation ke steps?",
      ),
    );
  if (
    analysis &&
    /analy|exposure|brightness|contrast|lighting|feedback|footage|my (?:photo|clip|shot|video)|highlights|shadows|kaisi|scene (?:kya|type)/.test(
      q,
    ) &&
    !input.wanted.length &&
    !/suggest|recommend|preset|lut|install/.test(q)
  ) {
    const shot = analysis.scene;
    const explanation =
      analysis.tone.name +
      " · " +
      analysis.exposure +
      " · " +
      analysis.contrastName.toLowerCase() +
      " contrast\n" +
      (shot
        ? say("Likely scene · ", "Scene lag raha hai · ") + shot.title + ". " + shot.tip + "\n"
        : "") +
      analysis.tips.join(" ") +
      say(" Try a mix of ", " Mix try karo ") +
      analysis.strength +
      "%.";
    return { ...respond(explanation, current?.grade ? [current] : []), localOnly: true };
  }
  if (
    !analysis &&
    /analy[sz]e|my footage|meri (?:photo|clip|video) kaisi/.test(q) &&
    !input.wanted.length
  )
    return {
      ...respond(
        say(
          "Open Finder and add a photo or video. Then ask me about the shot here.",
          "Finder mein photo ya video lagao. Phir yahin uski lighting ya colour ke baare mein poochho.",
        ),
      ),
      localOnly: true,
    };
  const tip =
    !named &&
    !ext &&
    !previous.installing &&
    editingTip(input.brief.trim(), editor, previous.lesson, hinglish, !!detected);
  if (tip) {
    state.lesson = tip.lesson;
    state.followUp = tip.followUp;
    return respond(tip.text);
  }
  const issue = diagnose(q);
  const setup =
    !!issue ||
    /install|how (?:do i |to )?(?:apply|import|add|use)|setup|kaise (?:lag|use|kar|dal)|kese (?:lag|use|kar|dal)|lagau|import|guide|step|इंस्टॉल|लगाऊ/.test(
      q,
    ) ||
    (!!ext &&
      !/\b(buy|recommend|find|suggest|want|chahiye)\b/.test(q) &&
      ext !== "plugin" &&
      ext !== "cube") ||
    (previous.installing &&
      (/\b(next|previous|back|done|aage|agla|haan|ha|yes)\b/.test(q) || !!detected || !!ext));
  if (setup) {
    state.installing = true;
    const chosen = editor || (current?.tools.length === 1 ? current.tools[0] : undefined);
    if (!chosen) {
      state.format = ext || (current?.grade ? "cube" : previous.format);
      return respond(
        say(
          "Which editor do you use? Tell me the software and file extension, such as DaVinci Resolve and .cube.",
          "Kaunsa editor use karte ho? Software aur file type batao, jaise DaVinci Resolve aur .cube.",
        ),
        [],
        true,
      );
    }
    state.editor = chosen;
    const type =
      ext ||
      (!named && previous.installing ? previous.format : undefined) ||
      (current?.grade ? "cube" : current?.page?.format?.toLowerCase()) ||
      (current?.kind === "Plugin" ? "plugin" : "");
    if (type && !formats[chosen].includes(type) && !["rar", "7z"].includes(type)) {
      const editorForFile = compatibleEditor(type);
      return respond(
        say("That file isn’t listed for ", "Ye format compatible list mein nahi hai — ") +
          software[chosen] +
          ". " +
          (editorForFile ? software[editorForFile] + " · " + type : "Check the pack guide."),
        [],
        true,
      );
    }
    const format = formatFor(chosen, type);
    state.format = type || issue ? format : undefined;
    if (issue)
      return respond(
        (hinglish ? "Ye try karo. " : "") + troubleshoot(chosen, format, issue),
        [],
        true,
      );
    if (!type && formats[chosen].length > 1)
      return respond(
        say("Which file do you have? ", "File ka extension batao. ") + formats[chosen].join(" / "),
        [],
        true,
      );
    const steps = installSteps(chosen, format);
    const move = /\b(next|done|aage|agla)\b/.test(q) ? 1 : /\b(back|previous)\b/.test(q) ? -1 : 0;
    const index = move ? (previous.step ?? 0) + move : 0;
    state.step = Math.min(Math.max(index, 0), steps.length - 1);
    if (index >= steps.length)
      return respond(
        say(
          "Setup complete. Check the result on a test clip. Tell me if you see an error.",
          "Setup complete. Test clip par check karo. Koi error aaye toh batao.",
        ),
        [],
        true,
      );
    return respond(
      software[chosen] +
        " · " +
        (state.step + 1) +
        "/" +
        steps.length +
        "\n" +
        steps[state.step] +
        (state.step < steps.length - 1
          ? say("\nSay “next” when ready.", "\nHo jaye to “next” likho.")
          : ""),
      [],
      true,
    );
  }
  state.installing = false;
  if (/^(hi|hello|hey|namaste|hii|hlo|नमस्ते)\b[ !.]*$/.test(q))
    return respond(
      say(
        "What are you cutting? Tell me your editor, mood and budget, or add a shot in Finder.",
        "Kya edit kar rahe ho? Software, mood aur budget batao, ya Finder mein apni clip lagao.",
      ),
    );
  if (/\b(download|redownload|re-download|library|invoice)\b/.test(q))
    return respond(
      say(
        "Free looks download from their product page. For purchases, sign in on your editing computer and open My Library with the same account.",
        "Free LUT ke product page par Download free dabao. Paid files ke liye PC par usi account se My Library kholo.",
      ),
      current ? [current] : [],
    );
  if (
    /\b(price|cost|kitne|kitna|why|reason|kyu|kyun|details|features|khas)\b/.test(q) &&
    current &&
    !input.wanted.length
  ) {
    const price = current.price ? "₹" + current.price : "Free";
    return respond(
      current.name +
        " · " +
        price +
        " · " +
        current.tools.map((t) => software[t]).join(" / ") +
        "\n" +
        current.description,
      [current],
    );
  }
  if (/\b(compare|difference|farak|fark|versus|vs)\b/.test(q)) {
    const choices = packs.filter(
      (p) => (!editor || p.tools.includes(editor)) && q.includes(p.name.toLowerCase()),
    );
    const compare =
      choices.length > 1
        ? choices
        : packs.filter(
            (p) => previous.choices?.includes(p.id) && (!editor || p.tools.includes(editor)),
          );
    if (compare.length >= 2)
      return respond(
        compare
          .slice(0, 3)
          .map((p) => p.name + " — " + p.description)
          .join("\n"),
        compare.slice(0, 3),
      );
  }
  const free = input.free || (!!previous.free && !/\b(paid|premium|any price)\b/.test(q));
  const budget =
    input.budget ?? (/any price|no budget limit/.test(q) ? undefined : previous.budget);
  const exclude = new Set(previous.blocked);
  for (const label of input.blocked) exclude.add(label);
  for (const label of input.wanted) exclude.delete(label);
  const another =
    /another|different|alternative|kuch aur|aur dikhao|something else/.test(q) ||
    (/(dusra|doosra)/.test(q) && !current);
  const followUp =
    another || /cheaper|sasta|budget|free|under|tak|only|same|instead/.test(q) || !!detected;
  const brief =
    followUp && !input.wanted.length && !input.blocked.size && previous.brief ? previous.brief : q;
  const keywords = readIntent(brief)
    .brief.replace(/\b(?:muft|free)\b|मुफ्त/g, " ")
    .replace(
      /(?:under|below|up to|at most|max(?:imum)?|budget(?: of)?|within|less than|तक)\s*[:=]?\s*(?:₹|rs\.?|inr)?\s*[\d,]+/g,
      " ",
    )
    .replace(
      /(?:₹|rs\.?|inr)?\s*[\d,]+\s*(?:rupees|rs\.?|rupaye|रुपये)?\s*(?:tak|तक|ke andar|se kam|से कम|or less)/g,
      " ",
    );
  const extra = [...exclude].map((k) => "avoid " + k.replace("-", " ")).join(", ");
  const search = [keywords, extra, budget === undefined ? "" : "max " + budget]
    .filter(Boolean)
    .join(", ");
  const available = packs.filter(
    (p) => (!another || p.id !== previous.current) && (budget === undefined || p.price <= budget),
  );
  let hits = findPresets(available, search, editor ?? "", free, analysis?.tone, analysis?.scene);
  if (!hits.length && another && !input.wanted.length)
    hits = findPresets(
      available,
      "suggest alternatives, " + extra + (budget === undefined ? "" : ", max " + budget),
      editor ?? "",
      free,
      analysis?.tone,
      analysis?.scene,
    );
  const picks = hits.map((h) => h.pack);
  if (
    !hinglish &&
    !named &&
    !ext &&
    !input.wanted.length &&
    !input.blocked.size &&
    !free &&
    budget === undefined &&
    !another &&
    !/\b(licen[cs]e|price|cost|payment|download|library|order|buy|refund|cart|key|installation|preset|presets|find|suggest|recommended?|recommend|look|colour|color|pack|packs|plugin|plugins|lut|ai|match|matches)\b/.test(
      q,
    ) &&
    /\b(how|what|where|why|can|should|explain|technique|tips|tutorial|fix|help|more|detail|example|advice|edit|editing)\b/.test(
      q,
    ) &&
    ordinal < 0
  ) {
    return {
      ...respond(
        "Which part of the edit is giving you trouble? I can help with music levels, captions, slow motion, lighting, exposure, stabilization and export.",
      ),
      broad: true,
    };
  }
  if (ordinal >= 0 && current && !input.wanted.length && !another)
    return respond(current.name + " — " + current.description, [current]);
  Object.assign(state, {
    free,
    budget,
    blocked: [...exclude],
    brief,
    choices: picks.map((p) => p.id),
    current: picks[0]?.id,
  });
  if (
    !hits.length &&
    !input.wanted.length &&
    !input.blocked.size &&
    !budget &&
    !free &&
    !detected &&
    !ext &&
    !another
  )
    return respond(
      say(
        "Which editor and effect are you working with? Try asking about a look, installation, music levels, captions or slow motion.",
        "Kaunsa editor aur effect use kar rahe ho? Look, installation, music levels, captions ya slow motion ke baare mein poochh sakte ho.",
      ),
    );
  if (!hits.length)
    return respond(
      say("No close matches", "Matching product nahi mila") +
        (editor ? " · " + software[editor] : "") +
        (free ? " · Free" : "") +
        (budget !== undefined ? " · ≤ ₹" + budget : "") +
        ". " +
        say(
          "Tell me the effect or colour you want, or change your filters.",
          "Effect ya colour batao, ya filters badal kar dekho.",
        ),
    );
  const best = hits[0];
  return respond(
    say("I’d start with ", "Pehle ") +
      best.pack.name +
      say(". ", " try karo. ") +
      best.why +
      "." +
      (analysis && best.pack.grade
        ? say(" Compare it on your shot at ", " Apni clip par mix rakho ") +
          analysis.strength +
          "%."
        : ""),
    picks,
  );
}
