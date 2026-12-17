import { randomBytes, randomUUID } from "node:crypto";
import { createLocalJWKSet, jwtVerify } from "jose";
import { z } from "zod";
import { authorize, cookie, digest, email, issueSession, session } from "./studio-auth.ts";
import { database, StudioError, type DB } from "./studio-db.ts";

const liveOrigin = "https://editor-rajeev-keer.vercel.app";
const duration = 600_000;
const browserKey = "__Host-ps_google";
const replyHeaders = { "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" };
const invalid = () => new StudioError("Google sign-in expired or invalid. Please retry.", 401);
const conflict = () =>
  new StudioError("Sign in with your original account and connect Google in Profile.", 409);
const unavailable = () => new StudioError("Google sign-in is temporarily unavailable.", 503);
const denied = () => new StudioError("Use your original sign-in method.", 403);

function client(req: Request) {
  const id = process.env.PRESTORE_GOOGLE_CLIENT_ID?.trim();
  const origin = new URL(req.url).origin;
  const allowed =
    process.env.VERCEL_ENV === "production"
      ? liveOrigin
      : process.env.PRESTORE_GOOGLE_ORIGIN?.trim();
  if (
    !id ||
    !/^\d{4,32}-[a-zA-Z0-9_-]{8,180}\.apps\.googleusercontent\.com$/.test(id) ||
    !origin.startsWith("https://") ||
    origin !== allowed
  )
    return undefined;
  return id;
}

export function googleOptions(req: Request) {
  return client(req) ? { googleEnabled: true } : {};
}

// Read-only status. Never expose the provider subject or a linked phone user's Gmail address.
export function googleStatus(db: DB, person: string) {
  const member = db
    .prepare(
      `
    SELECT g.subject FROM users u JOIN shoppers sh ON sh.person=u.id
    LEFT JOIN google_accounts g ON g.person=u.id
    LEFT JOIN sellers s ON s.person=u.id
    WHERE u.id=? AND u.role='client' AND u.enabled=1 AND u.joined>0 AND u.invite IS NULL
      AND (s.status IS NULL OR s.status IN ('pending','approved'))
  `,
    )
    .get(person);
  if (!member) return null;
  return { linked: !!member.subject };
}

// Only use Google's fixed JWKS endpoint. Cache according to its max-age, share
// in-flight downloads and never let a client-provided key ID choose a URL.
type Resolver = ReturnType<typeof createLocalJWKSet>;
let cache: { resolve: Resolver; expires: number } | undefined;
let pending: Promise<Resolver> | undefined;
async function loadKeys() {
  try {
    const res = await fetch("https://www.googleapis.com/oauth2/v3/certs", {
      signal: AbortSignal.timeout(5000),
      redirect: "error",
      credentials: "omit",
    });
    if (!res.ok) throw unavailable();
    const keys = await res.json();
    if (!Array.isArray(keys.keys) || !keys.keys.length) throw unavailable();
    const resolve = createLocalJWKSet(keys);
    const max = Number(res.headers.get("cache-control")?.match(/max-age=(\d+)/i)?.[1] ?? 300);
    const age = Number(res.headers.get("age") ?? 0);
    cache = { resolve, expires: Date.now() + Math.max(0, Math.min(max - age, 3600)) * 1000 };
    return resolve;
  } catch {
    throw unavailable();
  }
}
async function googleKeys() {
  if (cache && cache.expires > Date.now()) return cache.resolve;
  pending ??= loadKeys().finally(() => {
    pending = undefined;
  });
  return pending;
}

async function verify(credential: string, id: string, nonce: string) {
  const keys = await googleKeys();
  try {
    const { payload, protectedHeader } = await jwtVerify(credential, keys, {
      algorithms: ["RS256"],
      issuer: ["https://accounts.google.com", "accounts.google.com"],
      audience: id,
      requiredClaims: ["exp", "iat", "sub", "email", "nonce"],
      maxTokenAge: "10m",
    });
    if (
      !protectedHeader.kid ||
      payload.aud !== id ||
      (payload.azp !== undefined && payload.azp !== id) ||
      payload.nonce !== nonce ||
      !payload.sub ||
      typeof payload.sub !== "string" ||
      payload.sub.length > 255 ||
      payload.email_verified !== true
    )
      throw invalid();
    const address = email.parse(payload.email);
    // Third-party addresses without a Workspace domain can change owners.
    if (!address.endsWith("@gmail.com") && !(typeof payload.hd === "string" && payload.hd.trim()))
      throw denied();
    const name = typeof payload.name === "string" ? payload.name.trim().slice(0, 90) : "";
    return { subject: digest("google:" + payload.sub), address, name: name || "PreStore member" };
  } catch (err) {
    if (err instanceof StudioError) throw err;
    throw invalid();
  }
}

function bind(db: DB, req: Request, identity: Awaited<ReturnType<typeof verify>>, link: boolean) {
  const { subject, address, name } = identity;
  const known = db
    .prepare("SELECT person,address FROM google_accounts WHERE subject=?")
    .get(subject);
  const existing = db.prepare("SELECT id FROM users WHERE lower(email)=?").get(address);
  const now = Date.now();
  if (link) {
    const user = authorize(db, req);
    const status = googleStatus(db, user.id);
    if (!status || status.linked || known || (existing && existing.id !== user.id)) throw denied();
    // Phone identities can only opt in from their original verified SMS session.
    if (user.email.startsWith("+")) {
      if (!db.prepare("SELECT 1 FROM seller_otp_sessions WHERE token=?").get(session(req)))
        throw denied();
    } else if (user.email.toLowerCase() !== address) throw denied();
    if (db.prepare("SELECT 1 FROM google_accounts WHERE address=?").get(address)) throw conflict();
    db.prepare("INSERT INTO google_accounts VALUES(?,?,?,?)").run(subject, user.id, address, now);
    return null; // Keep original session and its existing OTP permissions.
  }
  if (db.prepare("SELECT 1 FROM sessions WHERE token=? AND expires>?").get(session(req), now))
    throw denied();
  let person: string;
  if (known) {
    person = String(known.person);
    if (known.address !== address || !googleStatus(db, person)) throw denied();
  } else {
    // An email match alone must not take over an existing account.
    if (existing || db.prepare("SELECT 1 FROM google_accounts WHERE address=?").get(address))
      throw conflict();
    const ip = (
      req.headers.get("x-vercel-forwarded-for") ||
      req.headers.get("x-real-ip") ||
      "local"
    ).split(",")[0];
    const key = digest("buyer-" + ip);
    db.prepare("DELETE FROM attempts WHERE until<=?").run(now);
    if (db.prepare("SELECT 1 FROM attempts WHERE bucket=? AND hits>=6").get(key))
      throw new StudioError("Try again later.", 429);
    db.prepare(
      "INSERT INTO attempts VALUES(?,1,?) ON CONFLICT(bucket) DO UPDATE SET hits=hits+1",
    ).run(key, now + 3600000);
    person = randomUUID();
    db.prepare("INSERT INTO users(id,email,name,role,joined) VALUES(?,?,?,'client',?)").run(
      person,
      address,
      name,
      now,
    );
    db.prepare("INSERT INTO shoppers(person) VALUES(?)").run(person);
    db.prepare("INSERT INTO google_accounts VALUES(?,?,?,?)").run(subject, person, address, now);
  }
  // Google sign-in never manufactures a seller OTP session.
  return issueSession(db, req, person).token;
}

export async function googleAuth(req: Request, body: Record<string, unknown>) {
  const id = client(req);
  const origin = new URL(req.url).origin;
  if (!id) throw unavailable();
  if (
    req.method !== "POST" ||
    req.headers.get("origin") !== origin ||
    req.headers.get("x-rk-studio") !== "1"
  )
    throw denied();
  const link = z.enum(["login", "link"]).parse(body.purpose) === "link";
  const raw = req.headers
    .get("cookie")
    ?.split(";")
    .map((s) => s.trim())
    .find((s) => s.startsWith(browserKey + "="))
    ?.slice(browserKey.length + 1);
  const key = raw && /^[A-Za-z0-9_-]{43}$/.test(raw) ? raw : "";
  const nonceFor = (browser: string, challenge: string) =>
    digest(JSON.stringify([origin, id, browser, challenge, link ? session(req) : "guest"]));
  if (body.action === "googleStart") {
    const browser = key || randomBytes(32).toString("base64url");
    const challenge = Date.now() + "." + randomBytes(24).toString("base64url");
    return Response.json(
      { clientId: id, challenge, nonce: nonceFor(browser, challenge) },
      {
        headers: {
          ...replyHeaders,
          "Set-Cookie":
            browserKey + "=" + browser + "; Path=/; HttpOnly; SameSite=Lax; Max-Age=1800; Secure",
        },
      },
    );
  }
  const challenge = z
    .string()
    .regex(/^\d{13}\.[\w-]{32}$/)
    .parse(body.challenge);
  const issued = Number(challenge.split(".")[0]);
  if (!key || issued > Date.now() + 5000 || issued + duration <= Date.now()) throw invalid();
  const nonce = nonceFor(key, challenge);
  const token = z
    .string()
    .max(12000)
    .regex(/^[\w-]+\.[\w-]+\.[\w-]+$/)
    .parse(body.credential);
  const identity = await verify(token, id, nonce);
  const result = await database(async (db) => {
    const now = Date.now();
    db.prepare("DELETE FROM google_signins WHERE expires<=?").run(now);
    if (
      issued + duration <= now ||
      !db.prepare("INSERT OR IGNORE INTO google_signins VALUES(?,?)").run(nonce, issued + duration)
        .changes
    )
      throw invalid();
    return bind(db, req, identity, link);
  }, 4);
  return Response.json(
    { ok: true },
    { headers: { ...replyHeaders, ...(result ? { "Set-Cookie": cookie(req, result) } : {}) } },
  );
}
