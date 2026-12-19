import { isIP } from "node:net";
import { StudioError } from "./studio-db.ts";

const forbiddenKeys = new Set(["__proto__", "constructor", "prototype"]);
const jsonType = /^application\/json(?:\s*;\s*charset\s*=\s*"?utf-8"?)?$/i;

// Browser writes require an exact origin, a route-specific header and a
// non-form content type. Provider callbacks have their own signature check.
export function sameOrigin(req: Request, marker: string, binary = false) {
  const url = new URL(req.url);
  const site = req.headers.get("sec-fetch-site");
  if (
    req.method !== "POST" ||
    req.headers.get("origin") !== url.origin ||
    (process.env.VERCEL && url.protocol !== "https:") ||
    (site !== null && site !== "same-origin") ||
    req.headers.get(marker) !== "1" ||
    !(binary
      ? req.headers.get("content-type") === "application/octet-stream"
      : jsonType.test(req.headers.get("content-type") ?? ""))
  ) {
    throw new StudioError("Please use the app to submit this form.", 403);
  }
}

export function clientIp(req: Request) {
  // Never key limits off an arbitrary forwarding chain supplied by a client.
  if (!process.env.VERCEL) return "local";
  const ip = (req.headers.get("x-vercel-forwarded-for") || req.headers.get("x-real-ip") || "")
    .split(",", 1)[0]
    .trim();
  if (isIP(ip) === 6) return new URL("http://[" + ip + "]/").hostname;
  return isIP(ip) === 4 ? ip : "unknown";
}

export async function readBytes(req: Request, max: number) {
  const length = req.headers.get("content-length");
  const encoding = req.headers.get("content-encoding");
  if (encoding && encoding !== "identity") throw new StudioError("Invalid encoding.", 415);
  if (length !== null && (!/^\d{1,10}$/.test(length) || Number(length) > max))
    throw new StudioError("Request too large.", 413);
  const reader = req.body?.getReader();
  if (!reader) throw new StudioError("Missing request body.");
  const parts: Buffer[] = [];
  let size = 0;
  try {
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > max || parts.length >= 4096) {
        void reader.cancel().catch(() => {});
        throw new StudioError("Request too large.", 413);
      }
      if (value.byteLength) parts.push(Buffer.from(value));
    }
  } finally {
    reader.releaseLock();
  }
  if (length !== null && size !== Number(length)) throw new StudioError("Incomplete request.");
  return Buffer.concat(parts, size);
}

export function parseFields(bytes: Uint8Array): Record<string, unknown> {
  let data: unknown;
  try {
    data = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes));
  } catch {
    throw new StudioError("Invalid JSON.");
  }
  if (!data || typeof data !== "object" || Array.isArray(data))
    throw new StudioError("Invalid input.");
  // Validate before passing values to a schema, spreading or copying keys.
  let fields = 0;
  function visit(item: object, depth: number) {
    if (depth > 8) throw new StudioError("Invalid input.");
    for (const [key, value] of Object.entries(item)) {
      if (++fields > 512 || key.length > 100 || forbiddenKeys.has(key))
        throw new StudioError("Invalid field.");
      if (value && typeof value === "object") visit(value, depth + 1);
    }
  }
  visit(data, 0);
  return data as Record<string, unknown>;
}

export function allowFields(data: Record<string, unknown>, keys: string[]) {
  if (Object.keys(data).some((key) => key !== "action" && !keys.includes(key)))
    throw new StudioError("Unexpected form field.");
}
