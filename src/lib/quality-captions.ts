import type { Cue, Finding } from "./quality.ts";

// Search for rows with repeated high-contrast strokes. Pass just one strip
// to the OCR worker so a detailed scene can't trigger full-page layout work.
export function captionBand(rgba: Uint8ClampedArray, width: number, height: number) {
  const ink = new Float32Array(height);
  for (let y = 0; y < height; y++) {
    let previous = 0,
      edges = 0;
    for (let x = 0; x < width; x += 2) {
      const i = (y * width + x) * 4;
      const light = (rgba[i] + 2 * rgba[i + 1] + rgba[i + 2]) / 4;
      if (x && Math.abs(light - previous) > 86 && Math.max(light, previous) > 158) edges++;
      previous = light;
    }
    ink[y] = edges * (y > height * 0.52 ? 1.35 : 1);
  }
  const band = Math.min(height, Math.max(12, Math.round(height * 0.034)));
  let score = 0,
    best = 0,
    center = Math.round(height * 0.8);
  for (let y = 0; y < height; y++) {
    score += ink[y] - (y >= band ? ink[y - band] : 0);
    if (score > best) {
      best = score;
      center = y - Math.floor(band / 2);
    }
  }
  const size = Math.min(height, Math.max(50, Math.round(height * 0.135)));
  const top = Math.max(0, Math.min(height - size, center - Math.floor(size / 2)));
  return { top, bottom: top + size };
}

const clock = /^(?:(\d{1,3}):)?([0-5]\d):([0-5]\d)[,.](\d{1,3})$/;
function seconds(stamp: string) {
  const m = clock.exec(stamp);
  if (!m) throw Error("Invalid subtitle time");
  return Number(m[1] || 0) * 3600 + Number(m[2]) * 60 + Number(m[3]) + Number("0." + m[4]);
}

export function parseCaptions(source: string): Cue[] {
  if (source.length > 524288) throw Error("Large subtitle file");
  const cues: Cue[] = [];
  for (const block of source
    .replace(/^\uFEFF/, "")
    .replace(/\r\n?/g, "\n")
    .trim()
    .split(/\n[ \t]*\n+/)) {
    if (/^(WEBVTT|NOTE|STYLE|REGION)(?:\s|$)/.test(block)) continue;
    const lines = block.split("\n");
    const index = lines.findIndex((line) => line.includes("-->"));
    const row = lines[index]?.trim().split(/\s+/);
    if (!row || row[1] !== "-->" || !row[2] || index > 1) throw Error("Invalid cue");
    const at = seconds(row[0]),
      end = seconds(row[2]);
    const text = lines
      .slice(index + 1)
      .join(" ")
      .replace(/<[^<>\n]{1,128}>/g, "")
      .replace(/\{\\[^{}]{1,64}\}/g, "")
      .replace(/\s+/g, " ")
      .trim();
    const position = row.find((t) => t.startsWith("line:"))?.match(/^line:(\d+(?:\.\d+)?)%/);
    if (!text || text.length > 1500 || end <= at || cues.length >= 1000) throw Error("Invalid cue");
    cues.push({ at, end, text, low: !!position && Number(position[1]) >= 85 });
  }
  if (!cues.length) throw Error("No captions");
  return cues.sort((a, b) => a.at - b.at);
}

// Prefer high-precision suggestions over treating names, Hindi or Hinglish
// as misspellings. No user text is sent to a spelling service.
const corrections = new Map(
  Object.entries({
    teh: "the",
    adn: "and",
    thier: "their",
    becuase: "because",
    beacuse: "because",
    recieve: "receive",
    recieved: "received",
    belive: "believe",
    tommorow: "tomorrow",
    tomorow: "tomorrow",
    seperate: "separate",
    definately: "definitely",
    definatly: "definitely",
    untill: "until",
    writting: "writing",
    langauge: "language",
    enviroment: "environment",
    buisness: "business",
    bussiness: "business",
    calender: "calendar",
    acheive: "achieve",
    acheivement: "achievement",
    sucess: "success",
    sucessful: "successful",
    oppurtunity: "opportunity",
    neccessary: "necessary",
    knowlege: "knowledge",
    begining: "beginning",
    adress: "address",
    wierd: "weird",
    availabe: "available",
    studnet: "student",
    studnets: "students",
    studens: "students",
    syllbus: "syllabus",
    syllabusss: "syllabus",
    examintion: "examination",
    foundaton: "foundation",
    foundtaion: "foundation",
    foundatoin: "foundation",
    intermidiate: "intermediate",
    accouting: "accounting",
    acounting: "accounting",
    finacial: "financial",
    managment: "management",
    starategy: "strategy",
    stratergy: "strategy",
    prepration: "preparation",
    preperation: "preparation",
    importent: "important",
    importnat: "important",
    subcribe: "subscribe",
    suscribe: "subscribe",
    subsribe: "subscribe",
    subscrbe: "subscribe",
    dowload: "download",
    vedio: "video",
    viedo: "video",
    editting: "editing",
    editng: "editing",
    capiton: "caption",
    captoin: "caption",
    speling: "spelling",
    welcom: "welcome",
    helllo: "hello",
    quailty: "quality",
    qualty: "quality",
    mangement: "management",
    acutally: "actually",
    proffesional: "professional",
    profesional: "professional",
    experiance: "experience",
    recieveing: "receiving",
    guarentee: "guarantee",
    differnt: "different",
    seperately: "separately",
  }),
);

export function textIssues(cue: Cue): Finding[] {
  const { at, end, text, low } = cue;
  const findings: Finding[] = [];
  const words = text.match(/[\p{L}\p{M}\p{N}]+/gu) ?? [];
  for (const [i, word] of words.entries()) {
    const correction = corrections.get(word.toLowerCase());
    if (correction) {
      findings.push({ at, end, reason: "spelling", evidence: word + " → " + correction });
      break;
    }
    if (i > 0 && word.length >= 2 && word.toLowerCase() === words[i - 1].toLowerCase()) {
      findings.push({ at, end, reason: "repeat", evidence: word.slice(0, 28) + " × 2" });
      break;
    }
  }
  if (low) findings.push({ at, end, reason: "low" });
  return findings;
}

export function captionIssues(cues: Cue[], duration: number) {
  const issues: Finding[] = [];
  let lastEnd = 0;
  for (const cue of cues) {
    const { at, end, text } = cue;
    if (end > duration + 0.15) issues.push({ at, end, reason: "outside" });
    if (at >= duration) continue;
    issues.push(...textIssues(cue));
    if (at + 0.08 < lastEnd) issues.push({ at, end: Math.min(lastEnd, end), reason: "overlap" });
    const chars = Array.from(text.replace(/\s+/g, " ")).length;
    if (chars >= 12 && chars / (end - at) > 23)
      issues.push({ at, end, reason: "speed", evidence: text.slice(0, 55) });
    lastEnd = Math.max(lastEnd, end);
  }
  return issues;
}
