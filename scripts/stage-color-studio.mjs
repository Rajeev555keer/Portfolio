import { crc32, deflateRawSync } from "node:zlib";
import { readFile } from "node:fs/promises";
import { head, put, BlobNotFoundError } from "@vercel/blob";
import { z } from "zod";
import { launchFiles } from "../src/server/launch-files.ts";

// The six unpublished grading profiles are only supplied to production.
// Produce portable, unencrypted ZIP32 entries with no paths or extra fields.
function zip(files) {
  const local = [],
    directory = [];
  let offset = 0;
  for (const [filename, data] of files) {
    const name = Buffer.from(filename, "ascii");
    const compressed = deflateRawSync(data, { level: 9 });
    const header = Buffer.alloc(30);
    header.writeUInt32LE(0x04034b50);
    header.writeUInt16LE(20, 4);
    header.writeUInt16LE(8, 8);
    header.writeUInt16LE(0x5d8d, 12);
    header.writeUInt32LE(crc32(data), 14);
    header.writeUInt32LE(compressed.length, 18);
    header.writeUInt32LE(data.length, 22);
    header.writeUInt16LE(name.length, 26);
    local.push(header, name, compressed);
    const index = Buffer.alloc(46);
    index.writeUInt32LE(0x02014b50);
    index.writeUInt16LE(20, 4);
    header.copy(index, 6, 4);
    index.writeUInt32LE(offset, 42);
    directory.push(index, name);
    offset += header.length + name.length + compressed.length;
  }
  const central = Buffer.concat(directory);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50);
  end.writeUInt16LE(files.length, 8);
  end.writeUInt16LE(files.length, 10);
  end.writeUInt32LE(central.length, 12);
  end.writeUInt32LE(offset, 16);
  return Buffer.concat([...local, central, end]);
}

const labels = ["Honey Light", "Blue Hour", "Mist", "Coast", "Bordeaux", "Ink"];
const scalar = z.number().finite().min(-4).max(4);
const channel = z.array(scalar).length(5);
const profiles = z
  .array(
    z.tuple([
      scalar,
      scalar,
      scalar,
      z.number().positive().max(4),
      scalar,
      scalar,
      channel,
      channel,
      channel,
    ]),
  )
  .length(labels.length);

function cube(label, [lift, gain, contrast, gamma, midtone, saturation, ...tints]) {
  const rows = [
    'TITLE "RK Color Studio - ' + label + '"',
    "LUT_3D_SIZE 33",
    "DOMAIN_MIN 0 0 0",
    "DOMAIN_MAX 1 1 1",
  ];
  for (let b = 0; b <= 32; b++)
    for (let g = 0; g <= 32; g++)
      for (let r = 0; r <= 32; r++) {
        const rgb = [r / 32, g / 32, b / 32];
        const y = 0.2126 * rgb[0] + 0.7152 * rgb[1] + 0.0722 * rgb[2];
        const mid = 4 * y * (1 - y),
          shadows = (1 - y) ** 2,
          highs = y * y;
        const light = lift + gain * (y ** gamma + contrast * (2 * y - 1) * mid) + midtone * mid;
        rows.push(
          rgb
            .map((value, i) => {
              const [m, s, h, w, k] = tints[i];
              const tint = m * mid + s * shadows + h * highs + w * (rgb[0] - rgb[1]) * mid + k;
              return Math.min(1, Math.max(0, light + saturation * (value - y) + tint)).toFixed(6);
            })
            .join(" "),
        );
      }
  return Buffer.from(rows.join("\n") + "\n");
}

export async function archive(settings) {
  const recipe = profiles.parse(JSON.parse(settings));
  const entries = labels.map((name, i) => [
    "0" + (i + 1) + "-" + name.replaceAll(" ", "-") + ".cube",
    cube(name, recipe[i]),
  ]);
  entries.push(["START-HERE.txt", await readFile(new URL("./START-HERE.txt", import.meta.url))]);
  return zip(entries);
}
async function stage(path, contentType, create) {
  try {
    const stored = await head(path);
    if (stored.pathname === path && stored.size > 0 && stored.contentType === contentType) return;
    throw Error("Unexpected asset");
  } catch (e) {
    if (!(e instanceof BlobNotFoundError)) throw e;
  }
  const data = await create();
  await put(path, data, {
    access: "private",
    addRandomSuffix: false,
    allowOverwrite: false,
    contentType,
  });
  const uploaded = await head(path);
  if (
    uploaded.pathname !== path ||
    uploaded.size !== data.length ||
    uploaded.contentType !== contentType
  )
    throw Error("Asset verification failed");
}
if (process.env.VERCEL_ENV === "production" && process.env.RK_COLOR_STUDIO_V1) {
  try {
    await stage(launchFiles.file, "application/octet-stream", () =>
      archive(process.env.RK_COLOR_STUDIO_V1),
    );
    await stage(launchFiles.demo, "video/mp4", () =>
      readFile(new URL("./rk-color-studio.mp4", import.meta.url)),
    );
    console.log("RK Color Studio private ZIP and preview verified");
  } catch (e) {
    // A storage outage must not block unrelated catalog or portfolio updates.
    console.warn("RK Color Studio staging incomplete", e?.name);
  }
}
