import { DatabaseSync } from "node:sqlite";
import { mkdtempSync, readFileSync, writeFileSync, rmSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { BlobPreconditionFailedError } from "@vercel/blob";
import { loadSnapshot, saveSnapshot, studioPath } from "./studio-snapshot.ts";

const schema = `
PRAGMA foreign_keys=ON;
CREATE TABLE IF NOT EXISTS users(
 id TEXT PRIMARY KEY, email TEXT NOT NULL UNIQUE, name TEXT NOT NULL, role TEXT NOT NULL CHECK(role IN ('admin','client')),
 password TEXT, invite TEXT, inviteUntil INTEGER NOT NULL DEFAULT 0, enabled INTEGER NOT NULL DEFAULT 1,
 joined INTEGER NOT NULL DEFAULT 0
);
CREATE UNIQUE INDEX IF NOT EXISTS users_email_normalized_unique ON users(lower(email));
CREATE UNIQUE INDEX IF NOT EXISTS single_owner ON users(role) WHERE role='admin';
CREATE TABLE IF NOT EXISTS claims(digest TEXT PRIMARY KEY);
CREATE TABLE IF NOT EXISTS sessions(token TEXT PRIMARY KEY, person TEXT NOT NULL REFERENCES users(id), expires INTEGER NOT NULL);
CREATE INDEX IF NOT EXISTS sessions_by_person_expiry ON sessions(person,expires);
CREATE TABLE IF NOT EXISTS attempts(bucket TEXT PRIMARY KEY, hits INTEGER NOT NULL, until INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS google_accounts(
 subject TEXT PRIMARY KEY, person TEXT NOT NULL UNIQUE REFERENCES users(id) ON DELETE CASCADE,
 address TEXT NOT NULL UNIQUE, connected INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS google_signins(nonce TEXT PRIMARY KEY, expires INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS seller_otp_challenges(
 target TEXT PRIMARY KEY, handle TEXT NOT NULL UNIQUE, sid TEXT, expires INTEGER NOT NULL,
 attempts INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS seller_otp_access(
 person TEXT PRIMARY KEY REFERENCES users(id), channel TEXT CHECK(channel IN ('email','sms')),
 verifiedAt INTEGER, restricted INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS seller_otp_sessions(
 token TEXT PRIMARY KEY REFERENCES sessions(token) ON DELETE CASCADE
);
CREATE TABLE IF NOT EXISTS products(
 id TEXT PRIMARY KEY, name TEXT NOT NULL, description TEXT NOT NULL, kind TEXT NOT NULL, tool TEXT NOT NULL,
 price INTEGER NOT NULL, file TEXT NOT NULL, active INTEGER NOT NULL DEFAULT 1, created INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS product_details(
 product TEXT PRIMARY KEY REFERENCES products(id), compatibility TEXT NOT NULL, contents TEXT NOT NULL, demo TEXT NOT NULL, bytes INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS wishlist(
 person TEXT NOT NULL REFERENCES users(id), product TEXT NOT NULL, saved INTEGER NOT NULL, PRIMARY KEY(person,product)
);
CREATE TABLE IF NOT EXISTS coupons(code TEXT PRIMARY KEY, percent INTEGER NOT NULL, expires TEXT NOT NULL, active INTEGER NOT NULL DEFAULT 1);
CREATE TABLE IF NOT EXISTS jobs(
 id TEXT PRIMARY KEY, client TEXT NOT NULL REFERENCES users(id), title TEXT NOT NULL, stage INTEGER NOT NULL,
 fee INTEGER NOT NULL, original INTEGER NOT NULL, due TEXT NOT NULL DEFAULT '', notes TEXT NOT NULL DEFAULT '',
 previewFile TEXT NOT NULL DEFAULT '', finalFile TEXT NOT NULL DEFAULT '', product TEXT NOT NULL DEFAULT '',
 coupon TEXT NOT NULL DEFAULT '', imported TEXT, created INTEGER NOT NULL, updated INTEGER NOT NULL, version INTEGER NOT NULL DEFAULT 1
);
CREATE UNIQUE INDEX IF NOT EXISTS local_source ON jobs(imported) WHERE imported IS NOT NULL;
CREATE TABLE IF NOT EXISTS revisions(
 id TEXT PRIMARY KEY, job TEXT NOT NULL REFERENCES jobs(id), message TEXT NOT NULL, created INTEGER NOT NULL,
 resolved INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS payments(
 id TEXT PRIMARY KEY, job TEXT NOT NULL REFERENCES jobs(id), amount INTEGER NOT NULL CHECK(amount>0),
 day TEXT NOT NULL, method TEXT NOT NULL, reference TEXT NOT NULL, created INTEGER NOT NULL, voided INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS gateway(
 id INTEGER PRIMARY KEY CHECK(id=1), enabled INTEGER NOT NULL, hint TEXT NOT NULL, hooked INTEGER NOT NULL, sealed TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS shoppers(person TEXT PRIMARY KEY REFERENCES users(id));
CREATE TABLE IF NOT EXISTS pay_orders(
 id TEXT PRIMARY KEY, client TEXT NOT NULL REFERENCES users(id), provider TEXT NOT NULL UNIQUE,
 summary TEXT NOT NULL, amount INTEGER NOT NULL CHECK(amount>0), lines TEXT NOT NULL, created INTEGER NOT NULL,
 state TEXT NOT NULL DEFAULT 'pending', payment TEXT UNIQUE, updated INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS pay_client ON pay_orders(client,state,created);
CREATE TABLE IF NOT EXISTS pay_lines(
 receipt TEXT PRIMARY KEY REFERENCES payments(id), checkout TEXT NOT NULL REFERENCES pay_orders(id)
);
CREATE TABLE IF NOT EXISTS library_settings(
 product TEXT PRIMARY KEY REFERENCES products(id), guide TEXT NOT NULL,
 licensing TEXT NOT NULL CHECK(licensing IN ('none','automatic','provided')), revision INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS product_releases(
 id INTEGER PRIMARY KEY, product TEXT NOT NULL REFERENCES products(id), version TEXT NOT NULL COLLATE NOCASE,
 notes TEXT NOT NULL, created INTEGER NOT NULL, UNIQUE(product,version)
);
CREATE INDEX IF NOT EXISTS release_sequence ON product_releases(product,id DESC);
CREATE TABLE IF NOT EXISTS licence_keys(
 job TEXT PRIMARY KEY REFERENCES jobs(id), code TEXT NOT NULL UNIQUE
);
CREATE TABLE IF NOT EXISTS library_downloads(
 job TEXT PRIMARY KEY REFERENCES jobs(id), release INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS pass_plans(
 id TEXT PRIMARY KEY, price INTEGER NOT NULL CHECK(price>0), cycles INTEGER NOT NULL, products TEXT NOT NULL, created INTEGER NOT NULL, active INTEGER NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS offered_plan ON pass_plans(active) WHERE active=1;
CREATE TABLE IF NOT EXISTS memberships(
 id TEXT PRIMARY KEY, person TEXT NOT NULL REFERENCES users(id), plan TEXT NOT NULL REFERENCES pass_plans(id),
 status TEXT NOT NULL, ending INTEGER NOT NULL DEFAULT 0, created INTEGER NOT NULL, checked INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS person_pass ON memberships(person,created);
CREATE TABLE IF NOT EXISTS member_payments(
 payment TEXT PRIMARY KEY, invoice TEXT NOT NULL UNIQUE, membership TEXT NOT NULL REFERENCES memberships(id),
 starts INTEGER NOT NULL, ends INTEGER NOT NULL, amount INTEGER NOT NULL, paid INTEGER NOT NULL, refunded INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS pass_ends ON member_payments(membership,ends);
CREATE TABLE IF NOT EXISTS affiliate_settings(id INTEGER PRIMARY KEY CHECK(id=1), enabled INTEGER NOT NULL, percent INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS partners(person TEXT PRIMARY KEY REFERENCES users(id), code TEXT UNIQUE NOT NULL, status TEXT NOT NULL, channel TEXT NOT NULL, joined INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS referrals(
 checkout TEXT PRIMARY KEY REFERENCES pay_orders(id), partner TEXT NOT NULL REFERENCES partners(person),
 percent INTEGER NOT NULL, commission INTEGER NOT NULL, paid INTEGER NOT NULL DEFAULT 0, reference TEXT NOT NULL DEFAULT ''
);
CREATE TABLE IF NOT EXISTS seller_settings(id INTEGER PRIMARY KEY CHECK(id=1), commissionPercent INTEGER NOT NULL CHECK(commissionPercent BETWEEN 1 AND 50));
INSERT OR IGNORE INTO seller_settings(id,commissionPercent) VALUES(1,10);
CREATE TABLE IF NOT EXISTS sellers(
  person TEXT PRIMARY KEY REFERENCES users(id), sellerId TEXT UNIQUE NOT NULL,
  brand TEXT NOT NULL, bio TEXT NOT NULL, status TEXT NOT NULL CHECK(status IN ('pending','approved','rejected','suspended')),
  created INTEGER NOT NULL, updated INTEGER NOT NULL, note TEXT NOT NULL DEFAULT ''
);
CREATE TABLE IF NOT EXISTS seller_profiles(
 person TEXT PRIMARY KEY REFERENCES sellers(person) ON DELETE CASCADE,
 bio TEXT NOT NULL, avatar TEXT NOT NULL DEFAULT ''
);
CREATE TABLE IF NOT EXISTS seller_pages(
 person TEXT PRIMARY KEY REFERENCES seller_profiles(person) ON DELETE CASCADE,
 username TEXT UNIQUE COLLATE NOCASE, banner TEXT NOT NULL,
 instagram TEXT NOT NULL, youtube TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS seller_follows(
 seller TEXT NOT NULL REFERENCES sellers(person) ON DELETE CASCADE,
 follower TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 created INTEGER NOT NULL, PRIMARY KEY(seller,follower), CHECK(seller!=follower)
);
CREATE INDEX IF NOT EXISTS followed_shops ON seller_follows(follower,created);
CREATE TABLE IF NOT EXISTS seller_uploads(
  path TEXT PRIMARY KEY, seller TEXT NOT NULL REFERENCES users(id), created INTEGER NOT NULL
);
-- A conservative B2 upload allocation ledger; reservations remain counted even if abandoned.
CREATE TABLE IF NOT EXISTS seller_b2_budget(
  path TEXT PRIMARY KEY, bytes INTEGER NOT NULL CHECK(bytes>0), created INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS seller_products(
  product TEXT PRIMARY KEY REFERENCES products(id), seller TEXT NOT NULL REFERENCES users(id),
  status TEXT NOT NULL CHECK(status IN ('pending','approved','rejected','withdrawn')),
  note TEXT NOT NULL DEFAULT '', created INTEGER NOT NULL, updated INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS seller_product_owner ON seller_products(seller,status);
CREATE TABLE IF NOT EXISTS seller_product_tags(
  product TEXT PRIMARY KEY REFERENCES products(id), tags TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS seller_ai_daily(
  seller TEXT NOT NULL REFERENCES users(id), day TEXT NOT NULL, uses INTEGER NOT NULL CHECK(uses >= 0),
  PRIMARY KEY(seller,day)
);
CREATE TABLE IF NOT EXISTS seller_sales(
  receipt TEXT PRIMARY KEY REFERENCES payments(id), seller TEXT NOT NULL REFERENCES users(id),
  product TEXT NOT NULL REFERENCES products(id), gross INTEGER NOT NULL, rate INTEGER NOT NULL,
  commission INTEGER NOT NULL, sellerAmount INTEGER NOT NULL,
  status TEXT NOT NULL CHECK(status IN ('earned','refunded')),
  created INTEGER NOT NULL, payoutReference TEXT NOT NULL DEFAULT '', settled INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS seller_sales_owner ON seller_sales(seller,created);
CREATE TABLE IF NOT EXISTS product_reviews(
  product TEXT NOT NULL REFERENCES products(id), person TEXT NOT NULL REFERENCES users(id),
  rating INTEGER NOT NULL CHECK(rating BETWEEN 1 AND 5),
  title TEXT NOT NULL, body TEXT NOT NULL,
  status TEXT NOT NULL CHECK(status IN ('pending','published','hidden')),
  created INTEGER NOT NULL, updated INTEGER NOT NULL,
  PRIMARY KEY(product,person)
);
CREATE INDEX IF NOT EXISTS product_review_status ON product_reviews(product,status);
CREATE TABLE IF NOT EXISTS product_view_keys(
  product TEXT NOT NULL REFERENCES products(id), day TEXT NOT NULL, digest TEXT NOT NULL,
  PRIMARY KEY(product,day,digest)
);
CREATE TABLE IF NOT EXISTS product_view_totals(
  product TEXT NOT NULL REFERENCES products(id), day TEXT NOT NULL,
  views INTEGER NOT NULL CHECK(views>=0),
  PRIMARY KEY(product,day)
);
CREATE TABLE IF NOT EXISTS seller_verification(
  seller TEXT PRIMARY KEY REFERENCES sellers(person), legalName TEXT NOT NULL,
  businessType TEXT NOT NULL, status TEXT NOT NULL CHECK(status IN ('submitted','verified','needs_changes')),
  note TEXT NOT NULL DEFAULT '', providerReference TEXT NOT NULL DEFAULT '',
  submitted INTEGER NOT NULL, verifiedAt INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS partner_sales ON referrals(partner);
CREATE INDEX IF NOT EXISTS by_client ON jobs(client);
CREATE INDEX IF NOT EXISTS by_job ON payments(job);
`;

export class StudioError extends Error {
  status: number;
  constructor(message: string, status = 400) {
    super(message);
    this.status = status;
  }
}

export type DB = DatabaseSync;
// Each operation has an isolated SQLite snapshot. The conditional write is the
// commit point. A conflicting edit is rejected, never overwritten or replayed.
// Auth requests can be repeated after an optimistic Blob write race: failed snapshots
// never commit. Do not automatically retry payments, uploads or other side effects.
export async function database<T>(fn: (db: DB) => Promise<T>, conflictRetries = 0): Promise<T> {
  // All Preview auth, seller approvals, product and order state can be committed
  // atomically in Neon. No Preview credentials => keep existing Blob backend,
  // never silently switch production or share its database.
  if (process.env.PRESTORE_DB_PROVIDER === "neon") {
    // This rollout is intentionally Preview-only until a reviewed production
    // migration with backup, reconciliation, and rollback has been approved.
    if (process.env.VERCEL_ENV === "production")
      throw new StudioError("Transactional database rollout is not enabled in Production.", 503);
    const { neonDatabase } = await import("./neon-db.ts");
    return neonDatabase(schema, fn);
  }
  for (let attempt = 0; ; attempt++) {
    try {
      return await databaseOnce(fn);
    } catch (error) {
      if (!(error instanceof StudioError &&
            error.status === 409 &&
            error.message === "Another update arrived. Refresh and try again.") ||
          attempt >= Math.min(4, Math.max(0, conflictRetries))) throw error;
      await new Promise(resolve => setTimeout(resolve, 35 * (attempt + 1)));
    }
  }
}

// Used only by the release check after it has verified a private backup.
// Persist additive schema changes once, without generating an account or session.
export async function upgradeStudioSchema() {
  if (process.env.PRESTORE_DB_PROVIDER === "neon") throw new Error("Blob migration disabled");
  return databaseOnce(async (db) => {
    if (db.prepare("PRAGMA quick_check").get()?.quick_check !== "ok")
      throw new Error("Invalid SQLite snapshot");
    return !!db.prepare("SELECT 1 FROM seller_otp_challenges LIMIT 1").get();
  }, true);
}

async function databaseOnce<T>(fn: (db: DB) => Promise<T>, migrate = false): Promise<T> {
  const fixture =
    !process.env.VERCEL && process.env.NODE_ENV !== "production" && process.env.RK_STUDIO_TEST_FILE;
  // Connected Blob stores may use short-lived Vercel OIDC credentials (BLOB_STORE_ID)
  // instead of the legacy read-write token. Keep either mode supported.
  if (!fixture && !process.env.BLOB_READ_WRITE_TOKEN && !process.env.BLOB_STORE_ID)
    throw new StudioError("Cloud storage is unavailable.", 503);
  const dir = mkdtempSync(join(tmpdir(), "rk-"));
  const path = join(dir, "studio.sqlite");
  let db: DB | undefined;
  try {
    let previous: Awaited<ReturnType<typeof loadSnapshot>> = null;
    if (fixture) {
      if (existsSync(fixture)) writeFileSync(path, readFileSync(fixture));
    } else {
      previous = await loadSnapshot(studioPath, migrate || process.env.VERCEL_ENV === "production");
      if (previous) {
        writeFileSync(path, previous.bytes);
      }
    }
    db = new DatabaseSync(path);
    const oldVersion = migrate ? db.prepare("PRAGMA schema_version").get()?.schema_version : null;
    db.exec(schema);
    // Default rows inserted while opening a legacy schema must not turn a
    // public catalogue or login-page read into a competing database write.
    const changes = db.prepare("SELECT total_changes() AS n");
    const before = changes.get()?.n;
    const result = await fn(db);
    const changed = changes.get()?.n !== before ||
      (migrate && (Number(before) > 0 || db.prepare("PRAGMA schema_version").get()?.schema_version !== oldVersion));
    db.close();
    db = undefined;
    if (changed) {
      const contents = readFileSync(path);
      if (fixture) writeFileSync(fixture, contents);
      else
        try {
          await saveSnapshot(studioPath, contents, previous);
        } catch (e) {
          if (
            e instanceof BlobPreconditionFailedError ||
            (!previous && e instanceof Error && /already exists/i.test(e.message))
          )
            throw new StudioError("Another update arrived. Refresh and try again.", 409);
          throw e;
        }
    }
    return result;
  } finally {
    db?.close();
    rmSync(dir, { recursive: true, force: true });
  }
}
