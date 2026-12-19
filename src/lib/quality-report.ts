import { captionIssues } from "./quality-captions.ts";
import {
  groupFindings,
  musicIssues,
  timecode,
  type Cue,
  type Finding,
  type Reason,
} from "./quality.ts";
import type { Scan } from "./quality-scan.ts";

export type Label = (en: string, hi: string) => string;

export function review(scan: Scan, cues: Cue[]) {
  return groupFindings(
    [
      ...scan.issues,
      ...musicIssues(scan.mix, scan.windows, cues),
      ...captionIssues(cues, scan.duration),
    ],
    scan.duration,
  );
}

export function describe(issue: Finding, t: Label) {
  const names: Record<Reason, [string, string]> = {
    silence: [
      t("Quiet gap", "आवाज़ में विराम"),
      t(
        "Check for a missing word or trim an unintended pause.",
        "छूटा हुआ शब्द सुनें या गैरज़रूरी विराम छोटा करें।",
      ),
    ],
    peaks: [
      t("Audio near its limit", "आवाज़ बहुत तेज़ है"),
      t(
        "Listen for distortion. Lower the gain if you hear crackling.",
        "आवाज़ फट रही हो तो गेन घटाएँ।",
      ),
    ],
    louder: [
      t("Volume jumps up", "वॉल्यूम अचानक बढ़ा"),
      t(
        "Compare with the previous line and smooth the change.",
        "पिछली लाइन सुनकर वॉल्यूम बराबर करें।",
      ),
    ],
    music: [
      t("Check music against speech", "म्यूज़िक और आवाज़ जाँचें"),
      t(
        "Music stands out near dialogue. Lower it if words are hard to hear.",
        "संवाद के पास म्यूज़िक ज़्यादा सुनाई देता है। शब्द दब रहे हों तो इसे हल्का करें।",
      ),
    ],
    black: [
      t("Nearly black frame", "फ़्रेम लगभग काला है"),
      t(
        "Check the cut for a gap or an intentional fade.",
        "देखें कि कट पर गैप है या फ़ेड जानबूझकर दिया है।",
      ),
    ],
    white: [
      t("Nearly white frame", "फ़्रेम लगभग सफ़ेद है"),
      t("Check for a flash or blown highlights.", "फ़्लैश या बहुत तेज़ रोशनी जाँचें।"),
    ],
    skin: [
      t("Face colour changed", "चेहरे का रंग बदला"),
      t(
        "Compare with the previous shot. Check white balance if the speaker is the same.",
        "पिछला शॉट देखें। वही व्यक्ति हो तो व्हाइट बैलेंस जाँचें।",
      ),
    ],
    exposure: [
      t("Brightness changed", "रोशनी बदली"),
      t("Compare the shots before adjusting exposure.", "एक्सपोज़र बदलने से पहले दोनों शॉट देखें।"),
    ],
    spelling: [
      t("Possible typo", "शायद वर्तनी गलत है"),
      t("Check the spelling against your script.", "अपनी स्क्रिप्ट से शब्द मिलाएँ।"),
    ],
    repeat: [
      t("Repeated word", "शब्द दोहराया गया"),
      t("Remove the extra word if it was unintentional.", "ज़रूरत न हो तो दूसरा शब्द हटाएँ।"),
    ],
    low: [
      t("Text near bottom edge", "टेक्स्ट बहुत नीचे है"),
      t(
        "Text reaches the bottom 15%. Check the guide and move it up if needed.",
        "टेक्स्ट नीचे के 15% में है। गाइड देखकर ज़रूरत हो तो ऊपर करें।",
      ),
    ],
    speed: [
      t("Fast caption", "तेज़ कैप्शन"),
      t(
        "Shorten this line or leave it on screen longer.",
        "लाइन छोटी करें या स्क्रीन पर देर तक रखें।",
      ),
    ],
    overlap: [
      t("Captions overlap", "दो कैप्शन साथ हैं"),
      t("Check the previous caption’s end time.", "पिछले कैप्शन के ख़त्म होने का समय जाँचें।"),
    ],
    outside: [
      t("Caption exceeds video", "कैप्शन वीडियो से लंबा है"),
      t("Check the subtitle file and trim its timing.", "फ़ाइल जाँचें और कैप्शन का समय घटाएँ।"),
    ],
  };
  return names[issue.reason];
}

export function coverage(scan: Scan, cues: Cue[], t: Label) {
  return [
    t(scan.frames + " video frames sampled", scan.frames + " फ़्रेम जाँचे"),
    !scan.faceAvailable
      ? t("Face model unavailable", "चेहरे का मॉडल लोड नहीं हुआ")
      : scan.comparisons
        ? t(
            scan.comparisons + " face colour comparisons",
            scan.comparisons + " बार चेहरे का रंग मिलाया",
          )
        : t("No comparable faces", "तुलना के लिए मिलते-जुलते चेहरे नहीं मिले"),
    scan.windows.length
      ? t("Audio levels checked", "आवाज़ का लेवल जाँचा")
      : t("Audio missing or unreadable", "ऑडियो नहीं मिला या चल नहीं पाया"),
    scan.mix.length
      ? t(
          "Music and speech estimated from the mix",
          "मिले हुए ऑडियो से म्यूज़िक और आवाज़ का अनुमान",
        )
      : t("Music and speech not assessed", "म्यूज़िक और आवाज़ की तुलना नहीं हो सकी"),
    scan.reads
      ? t(
          "Read " + scan.lines + " text lines across " + scan.reads + " frame samples",
          scan.reads + " फ़्रेम में " + scan.lines + " लाइनें पढ़ीं",
        )
      : t("On-screen text not checked", "वीडियो का टेक्स्ट नहीं पढ़ सके"),
    cues.length
      ? t(cues.length + " subtitle timings checked", cues.length + " कैप्शन की टाइमिंग जाँची")
      : t("Add SRT or VTT for timing checks", "टाइमिंग के लिए SRT या VTT जोड़ें"),
  ];
}

export function reportText(
  scan: Scan,
  cues: Cue[],
  issues: Finding[],
  done: Set<number>,
  t: Label,
) {
  return [
    "PreStore · " + t("AI Quality Check", "AI क्वालिटी चेक") + " · " + timecode(scan.duration),
    t(
      "Review suggestions from sampled frames and audio. Check the original before editing.",
      "फ़्रेम और ऑडियो से मिले सुझाव। एडिट से पहले मूल वीडियो जाँचें।",
    ),
    "",
    ...coverage(scan, cues, t),
    "",
    ...(issues.length
      ? issues.map((issue, i) => {
          const [name, tip] = describe(issue, t);
          const stamp =
            timecode(issue.at) + (issue.end - issue.at > 1 ? " – " + timecode(issue.end) : "");
          return [done.has(i) ? "[x]" : "[ ]", stamp, name, issue.evidence, tip]
            .filter(Boolean)
            .join("  ");
        })
      : [t("No flags in the checks completed.", "पूरी हुई जाँच में कोई संकेत नहीं मिला।")]),
  ].join("\n");
}
