import { randomBytes } from "node:crypto";
import { clientIp } from "./request-safety.ts";

export function pageNonce() {
  return randomBytes(18).toString("base64");
}

export function pagePolicy(nonce: string) {
  return [
    "default-src 'self'",
    "base-uri 'none'",
    "object-src 'none'",
    "frame-ancestors 'none'",
    "form-action 'self' https://api.razorpay.com https://checkout.razorpay.com",
    "script-src 'self' 'nonce-" +
      nonce +
      "' 'wasm-unsafe-eval' https://accounts.google.com/gsi/ https://checkout.razorpay.com",
    "script-src-attr 'none'",
    "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com https://accounts.google.com/gsi/",
    "font-src 'self' data: https://fonts.gstatic.com",
    "img-src 'self' data: blob: https://*.googleusercontent.com https://*.razorpay.com https://*.blob.vercel-storage.com https://*.backblazeb2.com",
    "media-src 'self' blob: data: https://*.blob.vercel-storage.com https://*.backblazeb2.com",
    "frame-src 'self' https://accounts.google.com/gsi/ https://*.razorpay.com https://www.youtube.com",
    "worker-src 'self' blob:",
    "connect-src 'self' blob: data: https://accounts.google.com/gsi/ https://*.razorpay.com https://*.blob.vercel-storage.com https://vercel.com/api/blob https://vercel.com/api/blob/ https://blob.vercel-storage.com https://*.backblazeb2.com https://storage.googleapis.com/mediapipe-models/",
  ].join("; ");
}

// Cheap bounded burst guard before expensive middleware. Sensitive operations
// also keep their own durable, per-account or destination-specific quotas.
const traffic = new Map<string, { count: number; reset: number }>();
export function earlyResponse(req: Request, now = Date.now()) {
  const url = new URL(req.url);
  if (!url.pathname.toLowerCase().startsWith("/api/")) return;
  const deny = (status: number, error: string) => Response.json({ error }, { status });
  if (req.headers.has("upgrade") || !["GET", "HEAD", "POST"].includes(req.method))
    return deny(405, "Method not allowed.");
  if (url.search.length > 4096) return deny(414, "URL too long.");
  // Webhooks use HMAC over unmodified bytes. They must not share a browser
  // budget, since dropped payment notifications delay reconciliation.
  if (url.pathname === "/api/razorpay") return;
  const site = req.headers.get("sec-fetch-site");
  if (
    (req.headers.has("origin") && req.headers.get("origin") !== url.origin) ||
    (site && site !== "same-origin" && site !== "none")
  )
    return deny(403, "Invalid request origin.");
  const key = (req.method === "POST" ? "write:" : "read:") + clientIp(req);
  let entry = traffic.get(key);
  if (!entry || entry.reset <= now) {
    if (traffic.size >= 4096) {
      for (const [ip, bucket] of traffic) if (bucket.reset <= now) traffic.delete(ip);
      if (traffic.size >= 4096) return deny(429, "Please try again later.");
    }
    entry = { count: 0, reset: now + 60_000 };
    traffic.set(key, entry);
  }
  if (++entry.count > (req.method === "POST" ? 100 : 300))
    return deny(429, "Please try again later.");
}

export function protectResponse(req: Request, res: Response) {
  const headers = new Headers(res.headers);
  const api = new URL(req.url).pathname.toLowerCase().startsWith("/api/");
  const html = headers.get("content-type")?.includes("text/html");
  headers.set("X-Content-Type-Options", "nosniff");
  headers.set("X-Frame-Options", "DENY");
  headers.set("Referrer-Policy", api ? "no-referrer" : "strict-origin-when-cross-origin");
  headers.set("Permissions-Policy", "camera=(), microphone=(), geolocation=(), usb=()");
  if (new URL(req.url).protocol === "https:")
    headers.set("Strict-Transport-Security", "max-age=31536000");
  if (html || api) headers.set("Cache-Control", "private, no-store");
  if (api) {
    headers.delete("Access-Control-Allow-Origin");
    headers.delete("Access-Control-Allow-Credentials");
    headers.set("Cross-Origin-Resource-Policy", "same-origin");
    headers.append("Vary", "Origin, Sec-Fetch-Site");
    headers.set("X-Robots-Tag", "noindex");
    if (!html)
      headers.set(
        "Content-Security-Policy",
        "default-src 'none'; frame-ancestors 'none'; base-uri 'none'",
      );
    if (res.status === 429 && !headers.has("Retry-After")) headers.set("Retry-After", "60");
  }
  return new Response(res.body, { status: res.status, statusText: res.statusText, headers });
}
