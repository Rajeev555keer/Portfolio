import { archiveWindow, inspectArchive } from "./archive-check.ts";
import { get } from "@vercel/blob";
import { parseCube } from "../lib/smart-lut.ts";
import { b2DownloadUrl, isB2Asset } from "./b2-storage.ts";
import { StudioError } from "./studio-db.ts";

export const smallUploadLimit = 4 * 1024 * 1024;
const sample = 8192;
const invalid = () => new StudioError("The file contents don’t match a supported editing format.");
const binaryTypes: Record<string, string[]> = {
  zip: ["504b0304"],
  mogrt: ["504b0304"],
  drfx: ["504b0304"],
  rar: ["526172211a0700", "526172211a070100"],
  "7z": ["377abcaf271c"],
  pdf: ["255044462d"],
  webm: ["1a45dfa3"],
  ffx: ["52494658", "52494646"],
};

// Only fully parsed 3D LUTs qualify for immediate publication. Other formats
// are checked without unpacking, executing or interpreting active content.
// They stay in private storage pending an explicit owner review.
export function inspectContent(path: string, bytes: Buffer, size: number) {
  const ext = path.split(".").pop()?.toLowerCase() ?? "";
  if (
    !bytes.length ||
    !Number.isSafeInteger(size) ||
    bytes.length > size ||
    bytes.length < Math.min(size, sample)
  )
    throw invalid();
  if (ext === "cube" || ext === "prfpset") {
    const header = bytes.subarray(0, sample).toString("utf8").trimStart();
    if (header.includes("\0")) throw invalid();
    if (ext === "cube") {
      // Legacy 1D LUTs and larger grids go to the owner for review.
      // The browser preview engine can validate 3D grids through size 65.
      if (/^[ \t]*LUT_1D_SIZE[ \t]+[1-9]\d{0,5}\b/m.test(header)) return false;
      const grid = header.match(/^[ \t]*LUT_3D_SIZE[ \t]+(\d{1,4})\b/m);
      if (grid && Number(grid[1]) > 65) return false;
      if (size <= smallUploadLimit) {
        if (bytes.length !== size) throw invalid();
        try {
          const source = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
          if (source.includes("\0")) throw invalid();
          parseCube(source);
          return true;
        } catch {
          throw invalid();
        }
      }
      if (!/^[ \t]*LUT_(?:1D|3D)_SIZE[ \t]+\d{1,4}\b/m.test(header)) throw invalid();
    } else if (
      !/^(?:<\?xml[^>]{0,300}>\s*)?<PremiereData\b/i.test(header) ||
      /<!DOCTYPE|<!ENTITY/i.test(header)
    )
      throw invalid();
  } else if (ext === "mp4" || ext === "mov") {
    if (
      bytes.length < 12 ||
      !["ftyp", "moov", "mdat", "wide"].includes(bytes.toString("latin1", 4, 8))
    )
      throw invalid();
  } else {
    const magic = bytes.subarray(0, 8).toString("hex");
    if (
      !Object.hasOwn(binaryTypes, ext) ||
      !binaryTypes[ext].some((prefix) => magic.startsWith(prefix))
    )
      throw invalid();
  }
  return false;
}

// The caller has already checked the owner's reservation and metadata. Never
// accept a client URL. Limit both archive reads and LUT validation buffers.
export async function inspectStored(path: string, size: number) {
  if (
    !Number.isSafeInteger(size) ||
    size < 1 ||
    !/^(?:b2:)?(?:assets|demos)\/[0-9a-f-]{36}\/[a-z0-9_-]{1,72}\.[a-z0-9]{2,8}$/i.test(path)
  )
    throw invalid();
  const archive = /\.(?:zip|mogrt|drfx)$/i.test(path);
  const full =
    (size <= smallUploadLimit && /\.cube$/i.test(path)) || (archive && size <= archiveWindow);
  const signal = AbortSignal.timeout(10000);
  const data = await readRange(path, size, 0, full ? size : Math.min(sample, size), signal);
  const canPublish = inspectContent(path, data, size);
  if (archive) {
    const tail = full
      ? data
      : await readRange(path, size, size - archiveWindow, archiveWindow, signal);
    await inspectArchive(tail, size);
  }
  return canPublish;
}

async function readRange(
  path: string,
  size: number,
  start: number,
  needed: number,
  signal: AbortSignal,
) {
  const range = start + "-" + (start + needed - 1);
  const headers = { Range: "bytes=" + range };
  let contentRange: string | null;
  let stream: ReadableStream<Uint8Array> | null;
  if (path.startsWith("b2:")) {
    if (!isB2Asset(path)) throw invalid();
    const result = await fetch(b2DownloadUrl(path, 60), {
      method: "GET",
      redirect: "error",
      cache: "no-store",
      headers,
      signal,
    });
    if (!result.ok) throw invalid();
    stream = result.body;
    contentRange = result.headers.get("content-range");
  } else {
    const result = await get(path, {
      access: "private",
      useCache: false,
      headers,
      abortSignal: signal,
    });
    if (!result || result.statusCode !== 200 || result.blob.pathname !== path) throw invalid();
    stream = result.stream;
    contentRange = result.headers?.get("content-range") ?? null;
  }
  if (!stream) throw invalid();
  if ((start || contentRange) && contentRange !== "bytes " + range + "/" + size) {
    void stream.cancel().catch(() => {});
    throw invalid();
  }
  const reader = stream.getReader();
  const data = Buffer.alloc(needed);
  let offset = 0;
  try {
    while (offset < needed) {
      const { done, value } = await reader.read();
      if (done || !value.length) throw invalid();
      const piece = value.subarray(0, needed - offset);
      data.set(piece, offset);
      offset += piece.byteLength;
    }
  } finally {
    void reader.cancel().catch(() => {});
    reader.releaseLock();
  }
  return data;
}
