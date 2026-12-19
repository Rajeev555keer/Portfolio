import { createHash, createHmac, randomUUID } from "node:crypto";

// Only seller product archives use B2. Existing Vercel Blob paths remain supported.
// Account details are not secrets. Credentials must ONLY exist on the server.
const defaultBucket = "prestore-products-rk-2026";
const defaultEndpoint = "https://s3.us-east-005.backblazeb2.com";
const allowedAsset = /^b2:assets\/[0-9a-f-]{36}\/[A-Za-z0-9_-]{1,72}\.(zip|rar|7z|cube|prfpset|mogrt|ffx|drfx|pdf|mp4|webm|mov)$/i;
const allowedExtension = /\.(zip|rar|7z|cube|prfpset|mogrt|ffx|drfx|pdf|mp4|webm|mov)$/i;
export const MAX_B2_ASSET_BYTES = 200 * 1024 * 1024;

export function hasB2Storage() {
  return process.env.B2_STORAGE_ENABLED === "1" && Boolean(process.env.B2_KEY_ID && process.env.B2_APPLICATION_KEY);
}

export function isB2Asset(path: unknown): path is string {
  return typeof path === "string" && allowedAsset.test(path);
}

export function newB2Asset(name: string): string {
  if (typeof name !== "string" || name.length > 200 || !allowedExtension.test(name))
    throw new Error("Unsupported editing product format.");
  const suffix = name.match(allowedExtension)?.[1].toLowerCase();
  const stem = name.slice(0, name.lastIndexOf("."))
    .replace(/[^A-Za-z0-9_-]+/g, "-").slice(0, 64) || "file";
  const path = `b2:assets/${randomUUID()}/${stem}.${suffix}`;
  if (!isB2Asset(path)) throw new Error("Invalid cloud asset path.");
  return path;
}

function awsEncode(value: string) {
  return encodeURIComponent(value).replace(/[!'()*]/g, c =>
    "%" + c.charCodeAt(0).toString(16).toUpperCase());
}
function sha256(value: string) {
  return createHash("sha256").update(value).digest("hex");
}
function hmac(key: string | Buffer, value: string) {
  return createHmac("sha256", key).update(value).digest();
}

/** AWS Signature V4 query authentication, also supported by Backblaze B2.
 * contentLength is signed for uploads: the browser supplies this header itself,
 * preventing a presigned PUT from uploading a larger body than the chosen file.
 */
export function signS3Url(
  objectUrl: string,
  method: "GET" | "PUT" | "HEAD",
  region: string,
  accessKeyId: string,
  secretAccessKey: string,
  expiresIn: number,
  now: Date = new Date(),
  contentLength?: number,
): string {
  const url = new URL(objectUrl);
  if (url.protocol !== "https:" || url.search || url.hash ||
      !/^[a-z0-9-]+$/.test(region) ||
      !Number.isInteger(expiresIn) || expiresIn < 1 || expiresIn > 604800)
    throw new Error("Invalid S3 signing parameters.");
  if (contentLength !== undefined &&
      (!Number.isSafeInteger(contentLength) || contentLength < 1 || contentLength > MAX_B2_ASSET_BYTES))
    throw new Error("Invalid upload size.");
  const timestamp = now.toISOString().replace(/[-:]|\.\d{3}/g, "");
  const day = timestamp.slice(0, 8);
  const scope = `${day}/${region}/s3/aws4_request`;
  const signedHeaders = contentLength === undefined ? "host" : "content-length;host";
  const params = [
    ["X-Amz-Algorithm", "AWS4-HMAC-SHA256"],
    ["X-Amz-Credential", `${accessKeyId}/${scope}`],
    ["X-Amz-Date", timestamp],
    ["X-Amz-Expires", String(expiresIn)],
    ["X-Amz-SignedHeaders", signedHeaders],
  ].map(([k, v]) => [awsEncode(k), awsEncode(v)] as const)
    .sort(([a, va], [b, vb]) => a < b ? -1 : a > b ? 1 : va < vb ? -1 : va > vb ? 1 : 0)
    .map(([k, v]) => `${k}=${v}`).join("&");
  const canonicalHeaders = (contentLength === undefined ? "" : `content-length:${contentLength}\n`) +
    `host:${url.host}\n`;
  const canonicalRequest = [method, url.pathname, params, canonicalHeaders, signedHeaders, "UNSIGNED-PAYLOAD"].join("\n");
  const signingKey = hmac(hmac(hmac(hmac("AWS4" + secretAccessKey, day), region), "s3"), "aws4_request");
  const stringToSign = ["AWS4-HMAC-SHA256", timestamp, scope, sha256(canonicalRequest)].join("\n");
  const signature = createHmac("sha256", signingKey).update(stringToSign).digest("hex");
  return `${url.origin}${url.pathname}?${params}&X-Amz-Signature=${signature}`;
}

function configuration() {
  const keyId = process.env.B2_KEY_ID;
  const key = process.env.B2_APPLICATION_KEY;
  if (!keyId || !key) throw new Error("Backblaze B2 credentials are not configured.");
  const bucket = process.env.B2_BUCKET || defaultBucket;
  const endpoint = new URL(process.env.B2_ENDPOINT || defaultEndpoint);
  const host = endpoint.hostname;
  const match = /^s3\.([a-z0-9-]+)\.backblazeb2\.com$/.exec(host);
  if (!match || endpoint.port || endpoint.username || endpoint.password || endpoint.protocol !== "https:" || endpoint.pathname !== "/" ||
      endpoint.search || endpoint.hash || !/^[a-z0-9-]{6,63}$/.test(bucket))
    throw new Error("Invalid Backblaze B2 storage configuration.");
  return { keyId, key, bucket, endpoint: endpoint.origin, region: match[1] };
}
function urlFor(path: string) {
  if (!isB2Asset(path)) throw new Error("Invalid B2 asset reference.");
  const cfg = configuration();
  const key = path.slice(3); // 'b2:assets/...' -> 'assets/...'
  const url = cfg.endpoint + "/" + awsEncode(cfg.bucket) + "/" +
    key.split("/").map(awsEncode).join("/");
  return { cfg, url };
}
export function b2UploadUrl(path: string, size: number) {
  const { cfg, url } = urlFor(path);
  return signS3Url(url, "PUT", cfg.region, cfg.keyId, cfg.key, 600, new Date(), size);
}
export function b2DownloadUrl(path: string, ttl = 300) {
  const { cfg, url } = urlFor(path);
  return signS3Url(url, "GET", cfg.region, cfg.keyId, cfg.key, ttl);
}
export async function inspectB2Asset(path: string) {
  const { cfg, url } = urlFor(path);
  const signed = signS3Url(url, "HEAD", cfg.region, cfg.keyId, cfg.key, 60);
  const response = await fetch(signed, { method: "HEAD", cache: "no-store", redirect: "error", signal: AbortSignal.timeout(7000) });
  if (response.status === 404) return null;
  if (!response.ok) throw new Error("Backblaze B2 file verification failed (" + response.status + ").");
  const size = Number(response.headers.get("content-length"));
  if (!Number.isSafeInteger(size) || size < 1)
    throw new Error("Cloud file has an invalid size.");
  return { path, size, contentType: response.headers.get("content-type") || "" };
}
