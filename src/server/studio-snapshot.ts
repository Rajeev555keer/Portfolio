import { BlobPreconditionFailedError, get, head, put } from "@vercel/blob";

export const studioPath = "studio/v1.sqlite";

export async function loadSnapshot(path: string, required: boolean) {
  const options = {
    access: "private",
    useCache: false,
    // Compressed responses may have a weak, representation-specific ETag.
    headers: { "Accept-Encoding": "identity" },
  } as const;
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

// Never replace a precondition with the current version based on HEAD alone.
// For legacy objects where the HTTP representation and storage tags differ,
// re-read the original bytes under the metadata version before retrying.
export async function saveSnapshot(
  path: string,
  bytes: Buffer,
  previous: Awaited<ReturnType<typeof loadSnapshot>>,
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
  if (!previous) return commit();
  const { etag } = previous;
  try {
    return await commit(etag);
  } catch (error) {
    if (!(error instanceof BlobPreconditionFailedError)) throw error;
    const metadata = await head(path);
    if (
      metadata.pathname !== path ||
      !metadata.etag ||
      metadata.etag === etag ||
      metadata.size !== previous.bytes.length
    )
      throw error;
    const current = await loadSnapshot(path, true);
    if (current?.etag !== etag || !current.bytes.equals(previous.bytes))
      throw error;
    // A writer after HEAD still changes the version and fails this exact CAS.
    return commit(metadata.etag);
  }
}
