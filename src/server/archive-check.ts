import { Readable } from "node:stream";
import { RandomAccessReader, fromRandomAccessReaderPromise, type ZipFile } from "yauzl";
import { StudioError } from "./studio-db.ts";

export const archiveWindow = 1024 * 1024;
const maxEntries = 2048;
const maxExpanded = 1024 ** 3;
const unsupported = () =>
  new StudioError(
    "Choose a standard, unencrypted ZIP with editing assets only. Remove scripts, installers, links and unsafe paths.",
  );
const activeFile =
  /\.(?:exe|com|dll|msi|msp|msix|scr|cpl|sys|bat|cmd|ps[1m]1?|vbs|vbe|wsf|wsh|hta|js|jse|jsx|jsxbin|mjs|cjs|jar|lnk|url|scf|reg|sh|command|app|dmg|pkg|deb|rpm|apk|iso|img|desktop|gadget|chm|html?|svg)$/i;

function pathKey(raw: string) {
  const name = raw.normalize("NFKC").toLowerCase().replace(/\/$/, "");
  const parts = name.split("/");
  if (
    name.length > 512 ||
    parts.length > 24 ||
    /[:\\\u202a-\u202e\u2066-\u2069\ufffd]/u.test(name) ||
    [...name].some((c) => c.charCodeAt(0) < 32 || c.charCodeAt(0) === 127) ||
    parts.some(
      (part) =>
        !part ||
        /[. ]$/.test(part) ||
        activeFile.test(part) ||
        /^(?:con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/.test(part),
    )
  )
    throw unsupported();
  return name;
}

// Expose only a bounded tail of the private object. Never extract a file, follow
// an embedded path or allocate memory based on the declared uncompressed size.
class DirectoryReader extends RandomAccessReader {
  data: Buffer;
  first: number;
  constructor(data: Buffer, size: number) {
    super();
    this.data = data;
    this.first = size - data.length;
  }

  _readStreamForRange(start: number, end: number) {
    if (
      !Number.isSafeInteger(start) ||
      !Number.isSafeInteger(end) ||
      start < this.first ||
      end > this.first + this.data.length ||
      start > end
    )
      return Readable.from([]);
    return Readable.from([this.data.subarray(start - this.first, end - this.first)]);
  }
}

export async function inspectArchive(tail: Buffer, size: number) {
  if (!Number.isSafeInteger(size) || size < 22 || tail.length !== Math.min(archiveWindow, size))
    throw unsupported();
  let zip: ZipFile | undefined;
  try {
    zip = await fromRandomAccessReaderPromise(new DirectoryReader(tail, size), size, {
      strictFileNames: true,
      validateEntrySizes: true,
      autoClose: false,
    });
    if (!Number.isSafeInteger(zip.entryCount) || zip.entryCount < 1 || zip.entryCount > maxEntries)
      throw unsupported();
    const names = new Set<string>();
    const segments: [number, number][] = [];
    let expanded = 0;
    let files = 0;
    for await (const entry of zip.eachEntry()) {
      const name = pathKey(entry.fileName);
      // A Unicode name extra field may differ from the legacy name shown by other readers.
      pathKey(entry.fileNameRaw.toString("latin1"));
      const type = (entry.externalFileAttributes >>> 16) & 0xf000;
      const directory = entry.fileName.endsWith("/");
      const offset = entry.relativeOffsetOfLocalHeader;
      const packed = entry.compressedSize;
      const bytes = entry.uncompressedSize;
      if (
        names.has(name) ||
        entry.isEncrypted() ||
        !entry.canDecodeFileData() ||
        entry.generalPurposeBitFlag & 0x2040 ||
        (type && type !== (directory ? 0x4000 : 0x8000)) ||
        (directory && bytes !== 0) ||
        ![offset, packed, bytes].every(
          (n) => Number.isSafeInteger(n) && n >= 0 && n <= maxExpanded,
        ) ||
        bytes > Math.max(1024 * 1024, packed * 200)
      )
        throw unsupported();
      names.add(name);
      if (!directory && bytes) files++;
      expanded += bytes;
      if (expanded > maxExpanded) throw unsupported();
      let start = offset + 30 + entry.fileNameLength;
      if (tail.length === size) {
        const local = await zip.readLocalFileHeaderPromise(entry);
        if (
          !local.fileName.equals(entry.fileNameRaw) ||
          local.compressionMethod !== entry.compressionMethod ||
          local.generalPurposeBitFlag !== entry.generalPurposeBitFlag
        )
          throw unsupported();
        start = local.fileDataStart;
      }
      if (start + packed > size) throw unsupported();
      segments.push([offset, start + packed]);
    }
    segments.sort((a, b) => a[0] - b[0]);
    if (
      !files ||
      names.size !== zip.entryCount ||
      segments[0][0] !== 0 ||
      segments.some(([offset], i) => i > 0 && segments[i - 1][1] > offset)
    )
      throw unsupported();
  } catch {
    throw unsupported();
  } finally {
    zip?.close();
  }
}
