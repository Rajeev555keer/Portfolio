import { timedPhrase, type Options, type Cue } from "./plan.ts";
import { templates, templateIds, type TemplateId } from "./templates.ts";
import type { Language } from "./transcribe";

// Keep the command palette deterministic and local. Only matched commands are
// shown and applied. Quoted hook text is excluded from style detection.
export function readBrief(raw: string) {
  const options: Partial<Options> = {};
  let template: TemplateId | undefined, language: Language | undefined, pace: number | undefined;
  const tags: string[] = [];
  const text = raw
    .replace(
      /(?:^|[\s,])(title|hook|intro|outro|cta|टाइटल)\s*[:=]?\s*["“]([^"”]{1,40})["”]/gi,
      (_, key: string, value: string) => {
        if (/outro|cta/i.test(key)) options.outro = value;
        else options.title = value;
        tags.push(value);
        return " ";
      },
    )
    .toLowerCase();
  const preset = templateIds.find((id) =>
    (" " + text + " ")
      .replace(/[^a-z0-9]+/g, " ")
      .includes(" " + templates[id].name.toLowerCase().replace(/-/g, " ") + " "),
  );
  if (preset) template = preset;
  else if (/gaming|गेमिंग/.test(text)) template = "tiles";
  else if (/podcast|interview|पॉडकास्ट/.test(text)) template = "mic";
  else if (/tutorial|tech |saas|ट्यूटोरियल/.test(text)) template = "tech";
  else if (/travel|trip|yatra|यात्रा/.test(text)) template = "tour";
  else if (/study|education|पढ़ाई|exam/.test(text)) template = "strategist";
  else if (/vlog|daily|व्लॉग/.test(text)) template = "diary";
  else if (/cinematic|cinema|सिनेमैटिक/.test(text)) template = "sequence";
  if (template) tags.push(templates[template].name);
  if (/16:9|landscape|horizontal|लैंडस्केप/.test(text)) options.format = "16:9";
  else if (/1:1|square|स्क्वायर/.test(text)) options.format = "1:1";
  else if (/4:5/.test(text)) options.format = "4:5";
  else if (/9:16|reels?|vertical|shorts?|रील/.test(text)) options.format = "9:16";
  if (options.format) tags.push(options.format);
  if (/warm|golden light|गर्म/.test(text)) options.look = "film";
  else if (/cool|blue|ठंडा/.test(text)) options.look = "cool";
  else if (/mono|b&w|black (and|&) white|noir/.test(text)) options.look = "mono";
  else if (/natural|नेचुरल/.test(text)) options.look = "natural";
  if (options.look) tags.push(options.look === "film" ? "Warm" : options.look);
  if (/fit|no crop|pura video|पूरा वीडियो/.test(text)) options.fit = "fit";
  else if (/fill|full screen|फुल स्क्रीन/.test(text)) options.fit = "fill";
  if (options.fit) tags.push(options.fit);
  if (/slow cuts?|धीमे कट/.test(text)) pace = 8;
  else if (/fast cuts?|quick cuts?|tez cut|तेज़ कट/.test(text)) pace = 2;
  else if (/(smart|auto) cuts?|highlights|स्मार्ट कट/.test(text)) pace = 4;
  if (pace) tags.push(pace + " beats");
  if (/clean|minimal|simple|सिंपल/.test(text)) options.motionLevel = "clean";
  else if (/max|energetic|dynamic/.test(text)) options.motionLevel = "max";
  if (options.motionLevel) tags.push(options.motionLevel);
  if (/no captions?|no subtitles?|bina caption|caption[s]? (off|nahi)|बिना कैप्शन/.test(text))
    options.captions = false;
  else if (/captions?|subtitles?|कैप्शन/.test(text)) options.captions = true;
  if (options.captions !== undefined) tags.push(options.captions ? "CC on" : "CC off");
  if (/hindi|hinglish|हिंदी|हिन्दी/.test(text)) language = "hindi";
  else if (/english|अंग्रेज़ी/.test(text)) language = "english";
  if (language) tags.push(language === "hindi" ? "Hinglish" : "English");
  return { options, template, language, pace, tags };
}

// Parse plain UTF-8 SRT and WebVTT. Reject malformed timing instead of
// replacing the current transcript with partially imported captions.
export function parseSubtitles(source: string, duration: number): Cue[] {
  const time = (value: string) => {
    const match = /^(?:(\d+):)?([0-5]?\d):([0-5]\d)[,.](\d{3})$/.exec(value);
    if (!match) throw Error("Invalid timestamp");
    return (
      Number(match[1] || 0) * 3600 +
      Number(match[2]) * 60 +
      Number(match[3]) +
      Number(match[4]) / 1000
    );
  };
  const cues: Cue[] = [];
  for (const block of source
    .replace(/^\uFEFF/, "")
    .trim()
    .split(/\r?\n[ \t]*\r?\n/)) {
    if (/^(WEBVTT|NOTE|STYLE|REGION)(?:\s|$)/.test(block)) continue;
    const rows = block.trim().split(/\r?\n/);
    const at = rows.findIndex((line) => line.includes("-->"));
    if (at < 0 || at > 1) throw Error("Missing timing");
    const match = /^(\S+)\s*-->\s*(\S+)/.exec(rows[at].trim());
    if (!match) throw Error("Missing range");
    const start = time(match[1]),
      end = time(match[2]);
    if (end <= start) throw Error("Reversed range");
    const text = rows
      .slice(at + 1)
      .join(" ")
      .replace(/<[^>]*>/g, "")
      .replace(/\{\\[^}]*\}/g, "")
      .trim();
    if (!text || start >= duration) continue;
    if (start < (cues.at(-1)?.end ?? 0) - 1e-6) throw Error("Overlapping lines");
    cues.push(...timedPhrase(text, start, Math.min(duration, end)));
    if (cues.length > 1000) throw Error("Too many lines");
  }
  if (!cues.length) throw Error("No subtitles in this range");
  return cues;
}
