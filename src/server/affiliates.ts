import { affiliateRate } from "../lib/programmes.ts";
import { createHmac, randomBytes } from "node:crypto";
import { z } from "zod";
import { StudioError, type DB } from "./studio-db.ts";
import type { User } from "./studio-auth.ts";
import { signature } from "./gateway.ts";

const ref = z.string().regex(/^[A-Z0-9]{12}$/);
export function affiliateSettings(db: DB) {
  const s = db.prepare("SELECT enabled,percent FROM affiliate_settings WHERE id=1").get();
  // Applications can start once the owner can review them. Approval is always manual.
  const enabled = s
    ? !!s.enabled
    : !!db.prepare("SELECT 1 FROM users WHERE role='admin' AND enabled=1").get();
  return { enabled, percent: Number(s?.percent || affiliateRate) };
}
export function partnerData(db: DB, user: User) {
  const admin = user.role === "admin";
  const params = admin ? [] : [user.id];
  const partners = db
    .prepare(
      "SELECT p.person,p.code,p.status,p.channel,p.joined" +
        (admin ? ",u.name" : "") +
        " FROM partners p JOIN users u ON u.id=p.person" +
        (admin ? "" : " WHERE p.person=?") +
        " ORDER BY p.joined DESC",
    )
    .all(...params);
  const referrals = db
    .prepare(
      "SELECT r.partner,r.checkout,o.updated date,o.amount,r.percent,r.commission,o.state,r.paid" +
        (admin ? ",r.reference" : "") +
        " FROM referrals r JOIN pay_orders o ON o.id=r.checkout WHERE o.state IN ('paid','refunded','review')" +
        (admin ? "" : " AND r.partner=?") +
        " ORDER BY o.updated DESC",
    )
    .all(...params);
  return { partners, referrals };
}
function eligible(db: DB, code: string) {
  return db
    .prepare(
      "SELECT p.person FROM partners p JOIN users u ON p.person=u.id WHERE u.enabled=1 AND p.code=? AND p.status='approved'",
    )
    .get(code);
}
const lifetime = 30 * 86400000;
function legacyKey() {
  const secret = process.env.RK_PAYMENT_ENCRYPTION_KEY;
  if (!secret) throw new StudioError("Referral links are temporarily unavailable.", 503);
  return createHmac("sha256", secret).update("RK/referral/v1").digest("hex");
}
function referralKey() {
  const current = process.env.RK_REFERRAL_SIGNING_KEY;
  if (current === undefined) return legacyKey();
  const bytes = Buffer.from(current, "base64");
  if (
    bytes.length !== 32 ||
    bytes.toString("base64") !== current ||
    [process.env.RK_PAYMENT_ENCRYPTION_KEY, process.env.RK_PAYMENT_ENCRYPTION_KEY_V2].some(
      (key) => key && bytes.equals(Buffer.from(key, "base64")),
    )
  )
    throw new StudioError("Referral links are temporarily unavailable.", 503);
  return current;
}

export function checkReferralStorage() {
  if (process.env.RK_REFERRAL_SIGNING_KEY !== undefined) referralKey();
}

function validReferral(text: string, mac: string, expiry: number, now: number) {
  if (expiry <= now || expiry > now + lifetime) return false;
  if (signature(referralKey(), text, mac)) return true;
  // Only pre-cutover signatures whose original expiry falls inside the grace window.
  const until = process.env.RK_REFERRAL_LEGACY_UNTIL ?? "";
  return (
    !!process.env.RK_REFERRAL_SIGNING_KEY &&
    !!process.env.RK_PAYMENT_ENCRYPTION_KEY &&
    /^\d{13}$/.test(until) &&
    expiry <= Number(until) &&
    signature(legacyKey(), text, mac)
  );
}

export function referralLink(db: DB, value: unknown) {
  const code = ref.parse(value);
  if (!affiliateSettings(db).enabled || !eligible(db, code))
    throw new StudioError("This referral is no longer available.", 404);
  const expires = Date.now() + lifetime;
  const text = code + "." + expires;
  return {
    token: text + "." + createHmac("sha256", referralKey()).update(text).digest("hex"),
    code,
    expires,
  };
}
// Snapshot the rate once, on a newly created product order. Commission is stored in paise.
export function attribute(db: DB, user: User, checkout: string, amount: number, token: unknown) {
  const config = affiliateSettings(db);
  if (!config.enabled || typeof token !== "string" || token.length > 110) return;
  const [code, expires, mac, ...rest] = token.split(".");
  if (rest.length || !ref.safeParse(code).success || !/^\d{13}$/.test(expires)) return;
  if (!validReferral(code + "." + expires, mac, Number(expires), Date.now())) return;
  const partner = eligible(db, code);
  if (!partner || user.id === partner.person) return;
  db.prepare("INSERT INTO referrals(checkout,partner,percent,commission) VALUES(?,?,?,?)").run(
    checkout,
    partner.person,
    config.percent,
    amount * config.percent,
  );
}
export function partnerAction(db: DB, user: User, body: Record<string, unknown>) {
  if (body.action === "applyAffiliate") {
    if (user.role !== "client" || !affiliateSettings(db).enabled)
      throw new StudioError("Applications are closed.", 403);
    const channel = z.string().trim().min(2).max(160).parse(body.channel);
    if (
      !db
        .prepare(
          "INSERT OR IGNORE INTO partners(person,code,status,channel,joined) VALUES(?,?,'pending',?,?)",
        )
        .run(user.id, randomBytes(6).toString("hex").toUpperCase(), channel, Date.now()).changes
    )
      throw new StudioError("You already have an application.", 409);
    return;
  }
  if (user.role !== "admin") throw new StudioError("Owner access required.", 403);
  if (body.action === "affiliateSettings") {
    const enabled = z.boolean().parse(body.enabled);
    const percent = z.number().int().min(1).max(100).parse(body.percent);
    db.prepare("INSERT OR REPLACE INTO affiliate_settings(id,enabled,percent) VALUES(1,?,?)").run(
      +enabled,
      percent,
    );
  } else if (body.action === "affiliateStatus") {
    const { person, status } = z
      .object({ person: z.string().uuid(), status: z.enum(["paused", "approved"]) })
      .parse(body);
    if (!db.prepare("UPDATE partners SET status=? WHERE person=?").run(status, person).changes)
      throw new StudioError("Unknown affiliate.", 404);
  } else if (body.action === "settleReferral") {
    const { reference, checkout } = z
      .object({ reference: z.string().trim().min(3).max(100), checkout: z.string().uuid() })
      .parse(body);
    const row = db
      .prepare(
        "UPDATE referrals SET paid=?,reference=? WHERE checkout=? AND paid=0 AND EXISTS (SELECT 1 FROM pay_orders WHERE id=referrals.checkout AND state='paid')",
      )
      .run(Date.now(), reference, checkout);
    if (!row.changes)
      throw new StudioError("This commission is ineligible or already recorded.", 409);
  } else throw new StudioError("Unknown affiliate action.");
}
