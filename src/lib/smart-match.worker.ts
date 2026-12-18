import { referenceLook, type Palette } from "./reference-look.ts";
import { grades } from "./color-presets.ts";
import {
  autoFix,
  bake,
  fit,
  maxCubeBytes,
  maxFiles,
  measure,
  parseCube,
  pixelsForFit,
  prepareLook,
  render,
  serializeCube,
  transformPixels,
  type Adjustments,
  type Cube,
  type Fit,
  type RGB,
} from "./smart-lut.ts";

export type Match = { id: string; name: string; best: Fit; fix: Adjustments };
export type Request =
  | { type: "analyse"; pixels: Uint8ClampedArray; files: File[]; reference?: Palette }
  | { type: "preview"; version: number; id: string; settings: Adjustments }
  | { type: "export"; version: number };
export type Reply =
  | { type: "ranked"; matches: Match[]; rejected: string[] }
  | {
      type: "preview";
      version: number;
      pixels: Uint8ClampedArray<ArrayBuffer>;
      stats: ReturnType<typeof measure>;
    }
  | { type: "export"; file: Blob }
  | { type: "error"; message: string };

const looks = new Map<string, Cube>();
let frame: Uint8ClampedArray, subset: RGB[];
let current: { version: number; cube: Cube } | undefined;
function send(message: Reply) {
  self.postMessage(message, {
    transfer: message.type === "preview" ? [message.pixels.buffer] : [],
  });
}

self.onmessage = async ({ data }: MessageEvent<Request>) => {
  try {
    if (data.type === "analyse") {
      frame = data.pixels;
      subset = pixelsForFit(frame);
      const matches: Match[] = [],
        rejected: string[] = [];
      function add(id: string, name: string, cube: Cube) {
        const best = fit(subset, cube);
        looks.set(id, cube);
        matches.push({ id, name, best, fix: autoFix(best) });
      }
      for (const g of grades) add(g.id, g.name, prepareLook(g));
      if (data.reference) add("reference", "Reference", referenceLook(subset, data.reference));
      for (const [i, file] of data.files.slice(0, maxFiles).entries()) {
        const name = file.name.slice(0, 64);
        try {
          if (!/\.cube$/i.test(file.name) || !file.size || file.size > maxCubeBytes)
            throw Error("Choose a .cube file up to 16 MB.");
          const lut = parseCube(await file.text());
          add("custom-" + i, name.replace(/\.cube$/i, ""), prepareLook(lut));
        } catch (err) {
          rejected.push(name + " — " + (err instanceof Error ? err.message : "Unreadable file."));
        }
      }
      matches.sort((a, b) => b.best.score - a.best.score || a.best.clipping - b.best.clipping);
      send({ type: "ranked", matches, rejected });
    } else if (data.type === "preview") {
      const lut = looks.get(data.id);
      if (!lut) throw Error("Choose a look first.");
      const cube = bake(lut, data.settings);
      current = { version: data.version, cube };
      const stats = measure(subset, transformPixels(subset, cube), data.settings.strength);
      send({ type: "preview", pixels: render(frame, cube), version: data.version, stats });
    } else {
      if (!current || current.version !== data.version) throw Error("Wait for the latest preview.");
      send({
        type: "export",
        file: new Blob([serializeCube(current.cube)], { type: "application/octet-stream" }),
      });
    }
  } catch (err) {
    send({
      type: "error",
      message: err instanceof Error ? err.message : "Could not process the shot.",
    });
  }
};
