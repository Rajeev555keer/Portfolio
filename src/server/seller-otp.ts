import { otpVerified } from "./public-listings.ts";
import { randomBytes, randomUUID } from "node:crypto";
import { z } from "zod";
import { authorize, cookie, digest, email, issueSession, session } from "./studio-auth.ts";
import { database, StudioError, type DB } from "./studio-db.ts";

const minute = 60_000;
const maxAttempts = 5;
type Channel = "email" | "sms";
const channels: Channel[] = ["email", "sms"];

function config() {
  const service = process.env.TWILIO_VERIFY_SERVICE_SID?.trim();
  const key = process.env.TWILIO_API_KEY_SID?.trim();
  const secret = process.env.TWILIO_API_KEY_SECRET?.trim();
  if (
    !service ||
    !/^VA[0-9a-f]{32}$/i.test(service) ||
    !key ||
    !/^SK[0-9a-f]{32}$/i.test(key) ||
    !secret
  )
    return null;
  const enabled = process.env.PRESTORE_OTP_CHANNELS?.split(",").map((c) => c.trim()) ?? [];
  return {
    service,
    key,
    secret,
    enabled: channels.filter((c) => enabled.includes(c)),
  };
}
export function otpChannels() {
  return config()?.enabled ?? [];
}

function destination(raw: unknown): { to: string; channel: Channel } {
  const value = z.string().trim().max(180).parse(raw);
  if (value.includes("@")) return { to: email.parse(value), channel: "email" };
  const match = /^(?:\+?91|0)?([6-9]\d{9})$/.exec(value.replace(/[\s()-]/g, ""));
  if (!match) throw new StudioError("Enter an email ID or a 10-digit Indian mobile number.");
  return { to: "+91" + match[1], channel: "sms" };
}

function checkCurrentUser(db: DB, req: Request, to: string) {
  const current = db
    .prepare(
      "SELECT u.email,u.role FROM users u JOIN sessions s ON s.person=u.id WHERE s.token=? AND s.expires>?",
    )
    .get(session(req), Date.now());
  if (current && (current.role !== "client" || String(current.email).toLowerCase() !== to))
    throw new StudioError("Sign out before switching accounts.", 403);
}

// Charge before sending. Never hold the database transaction across a provider call.
function limit(db: DB, id: string, max: number, window: number, now: number) {
  const key = digest("seller-otp:" + id);
  if (
    db.prepare("SELECT 1 FROM attempts WHERE bucket=? AND hits>=? AND until>?").get(key, max, now)
  )
    throw new StudioError("Too many OTP requests. Please wait and retry.", 429);
  db.prepare(
    "INSERT INTO attempts VALUES(?,1,?) ON CONFLICT(bucket) DO UPDATE SET hits=hits+1",
  ).run(key, now + window);
}

const unavailable = () =>
  new StudioError("OTP delivery is temporarily unavailable. Please try later.", 503);
const invalid = () =>
  new StudioError("Incorrect or expired OTP. Check the code or request another.", 400);

async function provider(
  cfg: NonNullable<ReturnType<typeof config>>,
  to: string,
  channel: Channel,
  proof?: { sid: string; code: string },
) {
  const action = proof ? "VerificationCheck" : "Verifications";
  const body = proof
    ? new URLSearchParams({ VerificationSid: proof.sid, Code: proof.code })
    : new URLSearchParams({ To: to, Channel: channel });
  try {
    const response = await fetch(
      "https://verify.twilio.com/v2/Services/" + cfg.service + "/" + action,
      {
        method: "POST",
        redirect: "error",
        cache: "no-store",
        signal: AbortSignal.timeout(10_000),
        headers: {
          Authorization: "Basic " + Buffer.from(cfg.key + ":" + cfg.secret).toString("base64"),
          "Content-Type": "application/x-www-form-urlencoded",
        },
        body,
      },
    );
    if (response.status === 429) throw new StudioError("Too many OTP requests. Try later.", 429);
    if (proof && [400, 404].includes(response.status)) throw invalid();
    if (
      !proof &&
      channel === "sms" &&
      process.env.PRESTORE_SMS_TRIAL === "1" &&
      [400, 403].includes(response.status)
    )
      throw new StudioError("SMS unavailable for this number. Use email and password.", 422);
    if (!response.ok) throw unavailable();
    const entry = await response.json();
    if (
      !/^VE[0-9a-f]{32}$/i.test(entry.sid) ||
      entry.service_sid !== cfg.service ||
      entry.channel !== channel ||
      entry.to !== to ||
      (proof && proof.sid !== entry.sid)
    )
      throw unavailable();
    if (proof && entry.status !== "approved") throw invalid();
    if (!proof && entry.status !== "pending") throw unavailable();
    return String(entry.sid);
  } catch (error) {
    if (error instanceof StudioError) throw error;
    throw unavailable();
  }
}

function signIn(
  db: DB,
  req: Request,
  to: string,
  channel: Channel,
  brand: string,
  accountOnly: boolean,
) {
  checkCurrentUser(db, req, to);
  const now = Date.now();
  // The unique legacy login column stores a normalized email or an E.164 number.
  // A number cannot collide with a legacy (validated email) password login.
  const account = db
    .prepare(
      `
    SELECT u.id,u.role,u.enabled,u.invite,u.joined,sh.person AS shopper,s.sellerId,s.status
    FROM users u LEFT JOIN shoppers sh ON sh.person=u.id LEFT JOIN sellers s ON s.person=u.id
    WHERE lower(u.email)=?`,
    )
    .get(to);
  if (
    account &&
    (account.role !== "client" ||
      !account.enabled ||
      account.invite ||
      !account.joined ||
      !account.shopper ||
      ["rejected", "suspended"].includes(String(account.status)))
  ) {
    throw new StudioError("This account cannot use OTP. Use your existing sign-in method.", 403);
  }
  const person = account ? String(account.id) : randomUUID();
  const sellerId = account?.sellerId
    ? String(account.sellerId)
    : "PS-" + randomBytes(6).toString("hex").toUpperCase();
  const name = accountOnly ? "PreStore member" : brand || "Creator " + sellerId.slice(-6);
  if (!account) {
    if (db.prepare("SELECT 1 FROM google_accounts WHERE address=?").get(to))
      throw new StudioError("Use your linked Google account or original sign-in method.", 403);
    db.prepare("INSERT INTO users(id,email,name,role,joined) VALUES(?,?,?,'client',?)").run(
      person,
      to,
      name,
      now,
    );
    db.prepare("INSERT INTO shoppers(person) VALUES(?)").run(person);
  }
  // A normal app login never enrolls a buyer as a seller. Existing sellers
  // keep their ID and get the same verified session as on /seller.
  if (!accountOnly && !account?.sellerId) {
    db.prepare(
      "INSERT INTO sellers(person,sellerId,brand,bio,status,created,updated) VALUES(?,?,?,'','pending',?,?)",
    ).run(person, sellerId, name, now, now);
  }
  db.prepare(
    `INSERT INTO seller_otp_access(person,channel,verifiedAt) VALUES(?,?,?)
    ON CONFLICT(person) DO UPDATE SET channel=excluded.channel,verifiedAt=excluded.verifiedAt`,
  ).run(person, channel, now);
  const { token } = issueSession(db, req, person);
  db.prepare("INSERT INTO seller_otp_sessions VALUES(?)").run(digest(token));
  return token;
}

export async function sellerOtp(req: Request, body: Record<string, unknown>) {
  const { to, channel } = destination(body.contact);
  const cfg = config();
  if (!cfg?.enabled.includes(channel)) throw unavailable();
  const accountOnly =
    z.enum(["account", "seller"]).default("seller").parse(body.purpose) === "account";
  // Bind the intent to the challenge, while sharing resend and attempt budgets.
  const handleFor = (value: string) => digest(accountOnly ? "account:" + value : value);
  const target = digest(cfg.service + ":" + channel + ":" + to);
  const headers = {
    "Cache-Control": "private, no-store",
    "X-Content-Type-Options": "nosniff",
  };
  if (body.action === "sellerOtpStart") {
    const challenge = randomBytes(32).toString("base64url");
    const handle = handleFor(challenge);
    const ip = (
      req.headers.get("x-vercel-forwarded-for") ||
      req.headers.get("x-real-ip") ||
      "local"
    )
      .split(",")[0]
      .trim();
    await database(async (db) => {
      checkCurrentUser(db, req, to);
      const now = Date.now();
      db.prepare("DELETE FROM attempts WHERE until<=?").run(now);
      db.prepare("DELETE FROM seller_otp_challenges WHERE expires<=?").run(now);
      limit(db, "cooldown:" + target, 1, minute, now);
      limit(db, "target:" + target, 5, 60 * minute, now);
      limit(db, "ip:" + ip, 12, 15 * minute, now);
      limit(db, "daily:" + channel, 100, 1440 * minute, now);
      db.prepare(
        `INSERT INTO seller_otp_challenges(target,handle,expires) VALUES(?,?,?)
        ON CONFLICT(target) DO UPDATE SET handle=excluded.handle,sid=NULL,expires=excluded.expires,attempts=0`,
      ).run(target, handle, now + 10 * minute);
    }, 4);
    const sid = await provider(cfg, to, channel);
    await database(async (db) => {
      if (
        !db
          .prepare(
            "UPDATE seller_otp_challenges SET sid=? WHERE target=? AND handle=? AND expires>?",
          )
          .run(sid, target, handle, Date.now()).changes
      )
        throw invalid();
    }, 4);
    return Response.json({ challenge, resendAfter: 60 }, { headers });
  }

  const data = z
    .object({
      challenge: z.string().regex(/^[A-Za-z0-9_-]{43}$/),
      code: z
        .string()
        .trim()
        .regex(/^\d{4,10}$/),
      brand: z
        .string()
        .trim()
        .max(65)
        .refine((v) => !v || v.length >= 3)
        .default(""),
    })
    .parse(body);
  const handle = handleFor(data.challenge);
  const sid = await database(async (db) => {
    checkCurrentUser(db, req, to);
    const now = Date.now();
    const row = db
      .prepare(
        "SELECT sid,attempts FROM seller_otp_challenges WHERE target=? AND handle=? AND expires>?",
      )
      .get(target, handle, now);
    if (!row?.sid) throw invalid();
    if (Number(row.attempts) >= maxAttempts) throw new StudioError("Request a new OTP.", 429);
    // Count failures across resends too, even if the provider reuses a code.
    db.prepare("DELETE FROM attempts WHERE until<=?").run(now);
    limit(db, "checks:" + target, 10, 10 * minute, now);
    db.prepare("UPDATE seller_otp_challenges SET attempts=attempts+1 WHERE handle=?").run(handle);
    return String(row.sid);
  }, 4);
  await provider(cfg, to, channel, { sid, code: data.code });
  const token = await database(async (db) => {
    if (
      !db
        .prepare(
          "DELETE FROM seller_otp_challenges WHERE target=? AND handle=? AND sid=? AND expires>?",
        )
        .run(target, handle, sid, Date.now()).changes
    )
      throw invalid();
    return signIn(db, req, to, channel, data.brand, accountOnly);
  }, 4);
  return Response.json({ ok: true }, { headers: { ...headers, "Set-Cookie": cookie(req, token) } });
}

// Approval allows uploads by password. Direct publication requires the
// authenticated OTP session, including for existing password accounts.
export function sellerSession(db: DB, req: Request) {
  const user = authorize(db, req);
  const seller =
    user.role === "client"
      ? db
          .prepare(
            `
        SELECT s.status, (${otpVerified} AND EXISTS (
          SELECT 1 FROM seller_otp_sessions WHERE token=?
        )) AS verified
        FROM sellers s WHERE s.person=? AND s.status IN ('pending','approved')
      `,
          )
          .get(session(req), user.id)
      : undefined;
  const canPublish = !!seller?.verified;
  const canCreateSeller =
    user.role === "client" &&
    !seller &&
    !!db
      .prepare(
        `
    SELECT 1 FROM seller_otp_access a
    JOIN seller_otp_sessions o ON o.token=?
    WHERE a.person=? AND a.verifiedAt IS NOT NULL AND a.restricted=0
      AND NOT EXISTS (SELECT 1 FROM sellers WHERE person=a.person)
  `,
      )
      .get(session(req), user.id);
  return {
    ...user,
    canUpload: canPublish || seller?.status === "approved",
    canPublish,
    canCreateSeller,
  };
}
