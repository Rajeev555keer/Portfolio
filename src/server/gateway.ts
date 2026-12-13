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
const aad = Buffer.from("rk-studio/razorpay/live/v1");
function wrappingKey() {
  const value = Buffer.from(process.env.RK_PAYMENT_ENCRYPTION_KEY || "", "base64");
  if (value.length !== 32) throw new StudioError("Payment key storage is unavailable.", 503);
  return value;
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
  const data = Buffer.from(String(row.sealed), "base64");
  const decoder = createDecipheriv("aes-256-gcm", wrappingKey(), data.subarray(0, 12));
  decoder.setAAD(aad);
  decoder.setAuthTag(data.subarray(12, 28));
  const plain = Buffer.concat([decoder.update(data.subarray(28)), decoder.final()]).toString(
    "utf8",
  );
  return fields.parse(JSON.parse(plain));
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
    if (input.enabled) await validate(credentials(db, true));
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
  const nonce = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", wrappingKey(), nonce);
  cipher.setAAD(aad);
  await validate(keys);
  const encrypted = Buffer.concat([cipher.update(JSON.stringify(keys), "utf8"), cipher.final()]);
  const sealed = Buffer.concat([nonce, cipher.getAuthTag(), encrypted]).toString("base64");
  db.prepare("INSERT OR REPLACE INTO gateway(id,enabled,hint,hooked,sealed) VALUES(1,1,?,?,?)").run(
    keys.key.slice(-4),
    Number(!!keys.webhook),
    sealed,
  );
}

export async function verifyConnection(db: DB) {
  await validate(credentials(db, true));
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
