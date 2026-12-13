import { software, type Tool } from "./store.ts";

export const formats = {
  pr: ["cube", "prfpset", "mogrt", "plugin", "zip"],
  dr: ["cube", "drfx", "plugin", "zip"],
  ae: ["ffx", "plugin", "zip"],
  cc: ["pack", "zip"],
} satisfies Record<Tool, string[]>;
export const formatName: Record<string, string> = {
  cube: "LUT · .cube",
  prfpset: "Preset · .prfpset",
  mogrt: "Template · .mogrt",
  drfx: "Effect · .drfx",
  ffx: "Animation · .ffx",
  plugin: "Plugin",
  pack: "CapCut pack",
  zip: "Archive · .zip / .rar / .7z",
};
export function formatFor(tool: Tool, input = "") {
  const format = input.toLowerCase().replace(/^\./, "");
  const kind = ["rar", "7z"].includes(format) ? "zip" : format;
  return formats[tool].includes(kind) ? kind : formats[tool][0];
}
export function detectFormat(q: string) {
  const format = q
    .toLowerCase()
    .match(/\b(cube|prfpset|mogrt|drfx|ffx|plugin|zip|rar|7z|lut)\b/)?.[1];
  return format === "lut" ? "cube" : ["rar", "7z"].includes(format ?? "") ? "zip" : format;
}
export function compatibleEditor(format: string) {
  return (Object.keys(formats) as Tool[]).find((t) => formats[t].includes(format));
}
export function installSteps(tool: Tool, format: string) {
  const app = software[tool];
  const download =
    "Download the file to the computer running " +
    app +
    ". Extract any ZIP, RAR or 7z archive first.";
  const test =
    "Apply it to a test clip and compare with the original before using it on a project.";
  if (!formats[tool].includes(format))
    return [
      "Check the pack’s supported software. This file does not match a listed " + app + " format.",
    ];
  switch (format) {
    case "zip":
      return [
        "Download the whole archive from My Library on your computer.",
        "Extract the archive into a separate folder. For a multi-part archive, keep all parts together.",
        "Open the pack’s README first. Check the file extension inside and select that format here for the next steps.",
      ];
    case "cube":
      return tool === "dr"
        ? [
            download,
            "In DaVinci Resolve open Project Settings → Color Management → Lookup Tables → Open LUT Folder.",
            "Copy the .cube file there. Return to Resolve, click Update Lists and save the settings.",
            "On the Color page, balance your clip first. Add a serial node, right-click it and choose the LUT from the LUT menu.",
            "To soften the effect, reduce Key Output Gain on the LUT node. Check highlights and skin tones.",
          ]
        : [
            download,
            "Select the clip in Premiere Pro. Open Window → Lumetri Color and correct exposure and white balance.",
            "Under Creative → Look, choose Browse and select the .cube file.",
            "Start with Intensity at 50 and adjust to taste. Avoid applying the same LUT again under Basic Correction.",
          ];
    case "prfpset":
      return [
        download,
        "In Premiere Pro open Window → Effects. Right-click the Presets folder and choose Import Presets.",
        "Open the .prfpset file. Find the preset in that folder and drag it onto the intended clip.",
        test,
      ];
    case "mogrt":
      return [
        download,
        "Open Graphics Templates in Premiere Pro. Use Install Motion Graphics Template to select the .mogrt file.",
        "Look under My Templates. Drag the new template onto a video track and edit it in Properties.",
        "If the template reports missing fonts, check the creator’s font list before export.",
      ];
    case "ffx":
      return [
        download,
        "In After Effects, select the target layer and move the playhead to the desired start time.",
        "Choose Animation → Apply Animation Preset and open the .ffx file.",
        "Press U to check keyframes. Verify that the preset supports the selected layer type.",
      ];
    case "drfx":
      return [
        download,
        "Open DaVinci Resolve. Double-click the .drfx file in your file manager and confirm the template installation.",
        "Reopen Resolve and look in the Effects library under the category named by the creator.",
        test,
      ];
    case "plugin":
      return [
        download,
        "Read the supplied instructions. Confirm the operating system and editor version match before running the creator’s installer.",
        "Close " +
          app +
          " during installation, then relaunch it. If activation is required, enter the licence only in the plugin’s activation window.",
        test,
      ];
    default:
      return [
        download,
        "Check whether your pack targets CapCut Desktop or mobile. Open its included guide and use the template or project link supplied by the creator.",
        "Import media or templates as described in that guide. Premiere and After Effects preset files are not interchangeable with CapCut projects.",
        test,
      ];
  }
}
export const issues = [
  "Can’t find it",
  "File won’t open",
  "Look too strong",
  "Licence help",
] as const;
export type Issue = (typeof issues)[number];
export function diagnose(q: string): Issue | undefined {
  if (/licen[cs]|activat|(?<!chroma )(?<!green )\bkey\b(?! light|frame)|serial number/i.test(q))
    return issues[3];
  if (/strong|intense|too much|intensity|kam kar|zyada|over.?saturat|harsh/i.test(q))
    return issues[2];
  if (
    /missing|not (?:there|show|appear|visible)|can.?t find|nahi (?:dikh|mil|aa)|nhi (?:dikh|mil|aa)|दिख|गायब/i.test(
      q,
    )
  )
    return issues[0];
  if (
    /corrupt|won.?t open|unsupported|failed|error|not working|not open|nahi (?:chal|khul)|open nahi|काम नहीं/i.test(
      q,
    )
  )
    return issues[1];
}
export function troubleshoot(tool: Tool, format: string, issue: Issue) {
  if (issue === issues[3])
    return "Open My Library with the purchase account. Expand Plugin licence key on the order. If it says pending, contact support with the order number. Never share the key in chat.";
  if (issue === issues[1])
    return "Download a fresh copy, extract the archive locally and check the extension and editor version. Don’t rename files to change their format. If it still fails, contact support with the exact error.";
  if (issue === issues[2])
    return format === "cube"
      ? tool === "dr"
        ? "Lower Key Output Gain on the node containing only the LUT. Start at 0.5 and check the scopes."
        : "In Lumetri Color → Creative, reduce Intensity. Check if the same LUT is also active under Basic Correction."
      : "Reduce the effect’s mix or opacity if available. Disable duplicate instances and check its keyframes.";
  if (format === "cube")
    return tool === "dr"
      ? "Open LUT Folder from Color Management, check the extracted .cube is inside, then Update Lists. Try the LUT menu on a new node."
      : "Use Creative → Look → Browse to select the extracted .cube directly, even if it isn’t in the list.";
  if (format === "ffx")
    return "Select a compatible layer and choose Animation → Apply Animation Preset. Browse to the extracted .ffx file directly.";
  if (format === "prfpset")
    return "Look under Effects → Presets, not Effect Controls. Clear the search box and import the .prfpset again.";
  if (format === "mogrt")
    return "Check My Templates in Graphics Templates. Clear the search filters and check that the template supports your Premiere version.";
  return (
    "Extract the pack completely. Check the editor and version in the supplied guide, reopen " +
    software[tool] +
    " and clear any search filters."
  );
}
