import { randomBytes, randomUUID, createHash, scrypt, timingSafeEqual } from "node:crypto";
import { z } from "zod";
import { StudioError, type DB } from "./studio-db.ts";

export const digest = (s: string) => createHash("sha256").update(s).digest("hex");
export const email = z.string().trim().toLowerCase().email().max(180);
export const code = () => randomBytes(20).toString("base64url");
const authSchema = z.object({
  email,
  password: z.string().min(12).max(160),
  code: z.string().trim().max(120).optional(),
});
const ttl = 7 * 86400;
const sessionName = (req: Request) =>
  new URL(req.url).protocol === "https:" || process.env.VERCEL ? "__Host-rk_sid" : "rk_sid";
export function cookie(req: Request, token = "") {
  const key = sessionName(req);
  return (
    key +
    "=" +
    token +
    "; Path=/; HttpOnly; SameSite=Lax; Max-Age=" +
    (token ? ttl : 0) +
    (key.startsWith("__Host-") ? "; Secure" : "")
  );
}
export function session(req: Request) {
  const key = sessionName(req) + "=";
  const token = req.headers
    .get("cookie")
    ?.split(";")
    .map((s) => s.trim())
    .find((s) => s.startsWith(key))
    ?.slice(key.length);
  return digest(token && token.length <= 128 && /^[A-Za-z0-9_-]+$/.test(token) ? token : "");
}
function derive(password: string, salt: string) {
  return new Promise<Buffer>((resolve, reject) =>
    scrypt(password, salt, 64, { N: 32768, r: 8, p: 3, maxmem: 64 * 1024 * 1024 }, (err, out) =>
      err ? reject(err) : resolve(out),
    ),
  );
}
export type User = { id: string; role: "admin" | "client"; name: string; email: string };
export function authorize(db: DB, req: Request) {
  const user = db
    .prepare(
      "SELECT u.id,u.email,u.name,u.role FROM sessions s JOIN users u ON s.person=u.id WHERE s.token=? AND s.expires>? AND u.enabled=1",
    )
    .get(session(req), Date.now()) as User | undefined;
  if (!user) throw new StudioError("Please sign in again.", 401);
  return user;
}

export async function authenticate(db: DB, req: Request, input: unknown, register = false) {
  const data = authSchema.parse(input);
  const ip = (
    req.headers.get("x-vercel-forwarded-for") ||
    req.headers.get("x-real-ip") ||
    "local"
  ).split(",")[0];
  const buckets = [digest("ip-" + ip), digest("mail-" + data.email)];
  const now = Date.now();
  for (const key of buckets) {
    const limited = db
      .prepare("SELECT 1 FROM attempts WHERE bucket=? AND until>? AND hits>=?")
      .get(key, now, key === buckets[0] ? 30 : 10);
    if (limited) throw new StudioError("Too many attempts. Try again in 15 minutes.", 429);
  }
  if (register) {
    const name = z.object({ name: z.string().trim().min(1).max(90) }).parse(input).name;
    const bucket = digest("buyer-" + ip);
    if (
      db.prepare("SELECT 1 FROM attempts WHERE bucket=? AND hits>=6 AND until>?").get(bucket, now)
    )
      throw new StudioError("Try again later.", 429);
    if (db.prepare("SELECT 1 FROM users WHERE lower(email)=?").get(data.email) ||
        db.prepare("SELECT 1 FROM google_accounts WHERE address=?").get(data.email))
      throw new StudioError(
        "Account unavailable. Sign in or use your invitation in Projects.",
        409,
      );
    db.prepare("DELETE FROM attempts WHERE until<=?").run(now);
    db.prepare(
      "INSERT INTO attempts VALUES(?,1,?) ON CONFLICT(bucket) DO UPDATE SET hits=hits+1",
    ).run(bucket, now + 3600000);
    const buyer = randomUUID();
    data.code = code();
    db.prepare(
      "INSERT INTO users(id,email,name,role,invite,inviteUntil) VALUES(?,?,?,'client',?,?)",
    ).run(buyer, data.email, name, digest(data.code), now + 60000);
    db.prepare("INSERT INTO shoppers(person) VALUES(?)").run(buyer);
  }
  const row = db.prepare("SELECT * FROM users WHERE lower(email)=?").get(data.email);
  const [salt = "", stored = ""] = String(row?.password || "").split(".");
  // Corrupt scrypt records must reject login, never crash timingSafeEqual.
  const validPasswordRecord = /^[A-Za-z0-9_-]{12,120}$/.test(salt) && /^[0-9a-f]{128}$/i.test(stored);
  const hash = await derive(data.password, data.code || !validPasswordRecord ? code() : salt);
  let id: string | undefined;
  if (data.code) {
    const proof = digest(data.code);
    const secret = process.env.RK_OWNER_SETUP;
    const admin = db.prepare("SELECT id,email FROM users WHERE role='admin'").get();
    const fresh =
      secret &&
      secret.length >= 24 &&
      timingSafeEqual(Buffer.from(proof), Buffer.from(digest(secret))) &&
      !db.prepare("SELECT 1 FROM claims WHERE digest=?").get(proof);
    const invite =
      row?.enabled &&
      row.role === "client" &&
      row.invite === proof &&
      Number(row.inviteUntil) > now;
    if (fresh && ((!admin && !row) || admin?.email === data.email)) {
      id = admin ? String(admin.id) : randomUUID();
      if (!admin)
        db.prepare("INSERT INTO users(id,email,name,role) VALUES(?,?,'Rajeev Keer','admin')").run(
          id,
          data.email,
        );
      db.prepare("INSERT INTO claims VALUES(?)").run(proof);
    } else if (invite) {
      id = String(row.id);
      if (!register) db.prepare("DELETE FROM shoppers WHERE person=?").run(id);
    }
    if (id) {
      const randomSalt = code();
      const password = randomSalt + "." + (await derive(data.password, randomSalt)).toString("hex");
      db.prepare("UPDATE users SET password=?,invite=NULL,inviteUntil=0,joined=? WHERE id=?").run(
        password,
        now,
        id,
      );
      db.prepare("DELETE FROM sessions WHERE person=?").run(id);
    }
  } else if (row?.enabled && validPasswordRecord && timingSafeEqual(hash, Buffer.from(stored, "hex")))
    id = String(row.id);
  db.prepare("DELETE FROM attempts WHERE until<=?").run(now);
  if (!id) {
    for (const key of buckets)
      db.prepare(
        "INSERT INTO attempts VALUES(?,1,?) ON CONFLICT(bucket) DO UPDATE SET hits=hits+1",
      ).run(key, now + 900000);
    return null;
  }
  db.prepare("DELETE FROM attempts WHERE bucket=?").run(buckets[1]);
  return issueSession(db, req, id);
}

export function issueSession(db: DB, req: Request, id: string) {
  const now = Date.now();
  db.prepare("DELETE FROM sessions WHERE expires<=? OR token=?").run(now, session(req));
  const token = randomBytes(32).toString("base64url");
  db.prepare("INSERT INTO sessions VALUES(?,?,?)").run(digest(token), id, now + ttl * 1000);
  return { id, token };
}
