import {
  createCipheriv,
  createDecipheriv,
  createHmac,
  randomBytes,
  timingSafeEqual,
} from "node:crypto";
import { z } from "zod";
import { StudioError, type DB } from "./studio-db.ts";

export type Credentials = { key: string; secret: string; webhook: string };
const fields = z.object({
  key: z
    .string()
    .trim()
    .regex(/^rzp_live_[A-Za-z0-9]{8,50}$/),
  secret: z.string().trim().min(12).max(200).regex(/^\S+$/),
  webhook: z.string().trim().min(16).max(128).or(z.literal("")).default(""),
});
const unavailable = () => new StudioError("Payment key storage is unavailable.", 503);
type Version = 1 | 2;
function wrappingKey(version: Version) {
  const raw =
    version === 2
      ? process.env.RK_PAYMENT_ENCRYPTION_KEY_V2
      : process.env.RK_PAYMENT_ENCRYPTION_KEY;
  const key = Buffer.from(raw ?? "", "base64");
  if (key.length !== 32 || (version === 2 && key.toString("base64") !== raw)) throw unavailable();
  return key;
}
const aad = (version: Version) => Buffer.from("rk-studio/razorpay/live/v" + version);

function unseal(sealed: string): Credentials {
  const version = sealed.startsWith("v2.") ? 2 : 1;
  const text = version === 2 ? sealed.slice(3) : sealed;
  if (text.length > 8192) throw unavailable();
  const data = Buffer.from(text, "base64");
  if (data.length <= 28 || data.toString("base64") !== text) throw unavailable();
  try {
    const decoder = createDecipheriv("aes-256-gcm", wrappingKey(version), data.subarray(0, 12));
    decoder.setAAD(aad(version));
    decoder.setAuthTag(data.subarray(12, 28));
    const plain = Buffer.concat([decoder.update(data.subarray(28)), decoder.final()]).toString(
      "utf8",
    );
    return fields.parse(JSON.parse(plain));
  } catch {
    throw unavailable();
  }
}

function seal(keys: Credentials) {
  const version = process.env.RK_PAYMENT_ENCRYPTION_KEY_V2 === undefined ? 1 : 2;
  const nonce = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", wrappingKey(version), nonce);
  cipher.setAAD(aad(version));
  const plain = JSON.stringify(keys);
  const encrypted = Buffer.concat([cipher.update(plain, "utf8"), cipher.final()]);
  const result =
    (version === 2 ? "v2." : "") +
    Buffer.concat([nonce, cipher.getAuthTag(), encrypted]).toString("base64");
  if (JSON.stringify(unseal(result)) !== plain) throw unavailable();
  return result;
}

// Read-only deployment check. Never migrate credentials while building a release.
export function checkGatewayStorage(db: DB) {
  const row = db.prepare("SELECT sealed FROM gateway WHERE id=1").get();
  if (row) unseal(String(row.sealed));
  if (process.env.RK_PAYMENT_ENCRYPTION_KEY_V2 !== undefined) {
    const next = wrappingKey(2);
    if (process.env.RK_PAYMENT_ENCRYPTION_KEY && next.equals(wrappingKey(1))) throw unavailable();
  }
}

export function gateway(db: DB) {
  const row = db.prepare("SELECT enabled, hint, hooked FROM gateway WHERE id=1").get();
  return {
    enabled: Boolean(row?.enabled),
    hint: String(row?.hint || ""),
    webhook: Boolean(row?.hooked),
    lastCapture:
      db
        .prepare(
          "SELECT MAX(t) time FROM (SELECT MAX(updated) t FROM pay_orders WHERE state='paid' AND payment IS NOT NULL UNION ALL SELECT MAX(paid) t FROM member_payments WHERE refunded=0)",
        )
        .get()?.time ?? null,
  };
}

export function credentials(db: DB, allowPaused = false): Credentials {
  const row = db.prepare("SELECT enabled,sealed FROM gateway WHERE id=1").get();
  if (!row || (!allowPaused && !row.enabled))
    throw new StudioError("Online payments are unavailable right now.", 503);
  return unseal(String(row.sealed));
}

export async function provider(keys: Credentials, path: string, body?: Record<string, unknown>) {
  let res: Response;
  try {
    res = await fetch("https://api.razorpay.com/v1/" + path, {
      method: body ? "POST" : "GET",
      redirect: "error",
      cache: "no-store",
      signal: AbortSignal.timeout(7000),
      headers: {
        Authorization: "Basic " + Buffer.from(keys.key + ":" + keys.secret).toString("base64"),
        "Content-Type": "application/json",
      },
      body: body ? JSON.stringify(body) : undefined,
    });
  } catch {
    throw new StudioError(
      "Razorpay could not be reached. Check payment status before retrying.",
      502,
    );
  }
  if (!res.ok) {
    await res.body?.cancel();
    throw new StudioError(
      res.status === 401 || res.status === 403
        ? "Razorpay could not authenticate the live keys."
        : "Razorpay could not complete the request. Check payment status before retrying.",
      502,
    );
  }
  return res;
}

export async function configure(db: DB, input: Record<string, unknown>) {
  if (typeof input.enabled === "boolean") {
    if (!gateway(db).hint) throw new StudioError("Connect live keys first.");
    if (input.enabled) await verifyConnection(db);
    db.prepare("UPDATE gateway SET enabled=? WHERE id=1").run(+input.enabled);
    return;
  }
  const parsed = fields.safeParse(input);
  if (!parsed.success)
    throw new StudioError(
      "Use a live Razorpay key pair and a separate webhook secret of at least 16 characters if supplied.",
    );
  const keys = parsed.data;
  if (keys.webhook === keys.secret || keys.webhook === keys.key)
    throw new StudioError("Use a separate webhook secret.");
  const sealed = seal(keys);
  await validate(keys);
  db.prepare("INSERT OR REPLACE INTO gateway(id,enabled,hint,hooked,sealed) VALUES(1,1,?,?,?)").run(
    keys.key.slice(-4),
    Number(!!keys.webhook),
    sealed,
  );
}

export async function verifyConnection(db: DB) {
  const keys = credentials(db, true);
  const previous = String(db.prepare("SELECT sealed FROM gateway WHERE id=1").get()?.sealed);
  await validate(keys);
  // Only an owner-initiated successful verification may upgrade the stored payload.
  if (process.env.RK_PAYMENT_ENCRYPTION_KEY_V2 !== undefined && !previous.startsWith("v2.")) {
    const changed = db
      .prepare("UPDATE gateway SET sealed=? WHERE id=1 AND sealed=?")
      .run(seal(keys), previous);
    if (!changed.changes)
      throw new StudioError("Payment settings changed. Refresh and try again.", 409);
  }
}

async function validate(keys: Credentials) {
  const res = await provider(keys, "orders?count=1");
  const summary = await res.json();
  if (summary?.entity !== "collection" || !Array.isArray(summary.items))
    throw new StudioError("Cannot verify this Razorpay account.", 502);
}

export function signature(secret: string, data: Buffer | string, header: unknown) {
  if (!secret || typeof header !== "string" || !/^[a-f\d]{64}$/i.test(header)) return false;
  return timingSafeEqual(
    createHmac("sha256", secret).update(data).digest(),
    Buffer.from(header, "hex"),
  );
}
