import { BlobPreconditionFailedError, get, head, put } from "@vercel/blob";

export const studioPath = "studio/v1.sqlite";

export async function loadSnapshot(path: string, required: boolean) {
  const options = { access: "private", useCache: false } as const;
  let previous = await get(path, options);
  if (!previous && required) {
    // Never silently create a blank production database on an inconclusive read.
    const metadata = await head(path);
    if (metadata.pathname !== path) throw new Error("Wrong snapshot path");
    previous = await get(metadata.url, options);
    if (!previous) throw new Error("Required snapshot unavailable");
  }
  if (!previous) return null;
  if (previous.statusCode !== 200 || !previous.blob.etag)
    throw new Error("Invalid snapshot response");
  const bytes = Buffer.from(await new Response(previous.stream).arrayBuffer());
  if (!bytes.length) throw new Error("Empty snapshot");
  return { bytes, etag: previous.blob.etag };
}

// Never substitute a newer version in the condition. HTTP reads and the
// Blob API can quote the same opaque tag differently. An actual race must
// discard the local edit, including any session tokens it generated.
export async function saveSnapshot(
  path: string,
  bytes: Buffer,
  etag?: string,
  ttlDays?: number,
) {
  const commit = (version?: string) =>
    put(path, bytes, {
      access: "private",
      addRandomSuffix: false,
      contentType: "application/octet-stream",
      allowOverwrite: !!version,
      ifMatch: version,
      ...(ttlDays ? { ttlDays } : {}),
    });
  if (!etag) return commit();
  try {
    return await commit(etag);
  } catch (error) {
    if (!(error instanceof BlobPreconditionFailedError)) throw error;
    const metadata = await head(path);
    const opaque = (tag: string) => tag.replace(/^"([^"]+)"$/, "$1");
    if (
      metadata.pathname !== path ||
      !metadata.etag ||
      metadata.etag === etag ||
      opaque(metadata.etag) !== opaque(etag)
    )
      throw error;
    return commit(metadata.etag);
  }
}
