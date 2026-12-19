import { parseFields, readBytes } from "./request-safety.ts";
import { randomBytes } from "node:crypto";
import { z } from "zod";
import type { LibraryItem, ProductRelease } from "../lib/studio.ts";
import type { User } from "./studio-auth.ts";
import { database, StudioError, type DB } from "./studio-db.ts";

const uuid = z.string().uuid();
const options = z.object({
  guide: z.string().trim().max(4000).default(""),
  licensing: z.enum(["none", "automatic", "provided"]).default("none"),
  version: z
    .string()
    .trim()
    .regex(/^[0-9][0-9a-zA-Z._-]{0,29}$/)
    .default("1.0"),
  notes: z.string().trim().max(1200).default(""),
});

// Existing listings without a release record retain the file sold as their first edition.
export function managedProducts(db: DB) {
  return db
    .prepare(
      `
    SELECT p.id,p.name,p.price,p.tool,p.kind,p.description,p.active,p.created,
      COALESCE(d.compatibility,'') compatibility,COALESCE(d.contents,'') contents,
      COALESCE(d.demo,'')!='' demo,COALESCE(d.bytes,0) bytes,
      COALESCE(s.guide,'') guide,COALESCE(s.licensing,'none') licensing,
      COALESCE(s.revision,0) revision,COALESCE((SELECT version FROM product_releases
        WHERE product=p.id ORDER BY id DESC LIMIT 1),'1.0') version
    FROM products p LEFT JOIN library_settings s ON s.product=p.id LEFT JOIN product_details d ON d.product=p.id ORDER BY p.created DESC
  `,
    )
    .all();
}

export function publishRelease(
  db: DB,
  product: string,
  input: Record<string, unknown>,
  file: string | undefined,
  initial = false,
) {
  const value = options.parse(input);
  const previous = db
    .prepare(
      `
    SELECT p.kind,p.file,p.created,s.revision,s.licensing,
      (SELECT version FROM product_releases WHERE product=p.id ORDER BY id DESC LIMIT 1) AS version
    FROM products p LEFT JOIN library_settings s ON s.product=p.id WHERE p.id=?`,
    )
    .get(uuid.parse(product));
  if (!previous) throw new StudioError("Product unavailable.", 404);
  const revision = Number(previous.revision ?? 0);
  if (!initial && revision !== input.revision)
    throw new StudioError("This product changed. Refresh and try again.", 409);
  if (value.licensing !== "none" && previous.kind !== "Plugin")
    throw new StudioError("Licence keys are only available for plugins.");
  if (
    previous.licensing !== value.licensing &&
    db
      .prepare("SELECT 1 FROM licence_keys k JOIN jobs j ON k.job=j.id WHERE j.product=? LIMIT 1")
      .get(product)
  )
    throw new StudioError("Issued keys still use this licence system.", 409);
  if (
    !initial &&
    value.licensing !== "none" &&
    previous.licensing !== value.licensing &&
    db
      .prepare(
        `SELECT 1 FROM pass_plans a
      WHERE ? IN (SELECT value FROM json_each(a.products)) AND
      (a.active=1 OR EXISTS(SELECT 1 FROM memberships m WHERE m.plan=a.id AND
       (m.status NOT IN ('completed','expired','cancelled') OR EXISTS
       (SELECT 1 FROM member_payments p WHERE p.membership=m.id AND p.refunded=0 AND p.ends>?)))) LIMIT 1`,
      )
      .get(product, Date.now())
  )
    throw new StudioError(
      "Studio Pass includes this file without a licence key. Publish the licensed version as a separate product.",
      409,
    );
  if (!initial && !file && (value.version !== (previous.version ?? "1.0") || value.notes))
    throw new StudioError("Attach a new file to publish a version or release notes.");
  if (file && previous.file === file) throw new StudioError("Choose a new file for this update.");
  const add = db.prepare(
    "INSERT INTO product_releases(product,version,notes,created) VALUES(?,?,?,?)",
  );
  if (!previous.version && !initial) {
    const baseline = add.run(product, "1.0", "", previous.created);
    db.prepare(
      "UPDATE library_downloads SET release=? WHERE release=0 AND job IN (SELECT id FROM jobs WHERE product=?)",
    ).run(baseline.lastInsertRowid, product);
  }
  if (initial || file) {
    if (
      db
        .prepare("SELECT 1 FROM product_releases WHERE product=? AND version=?")
        .get(product, value.version)
    )
      throw new StudioError("Choose an unused version number for this update.", 409);
    add.run(product, value.version, value.notes, Date.now());
    if (file) db.prepare("UPDATE products SET file=? WHERE id=?").run(file, product);
  }
  db.prepare(
    `INSERT INTO library_settings(product,guide,licensing,revision) VALUES(?,?,?,?)
    ON CONFLICT(product) DO UPDATE SET guide=excluded.guide,licensing=excluded.licensing,revision=excluded.revision`,
  ).run(product, value.guide, value.licensing, revision + 1);
}

// The order and net receipts both have to support access, even for hidden listings.
export const entitled = `j.stage=4 AND j.finalFile!='' AND j.product!='' AND j.fee>0 AND
  j.fee <= COALESCE((SELECT SUM(paid.amount) FROM payments paid
    LEFT JOIN pay_lines line ON line.receipt=paid.id
    LEFT JOIN pay_orders purchase ON purchase.id=line.checkout
    WHERE paid.job=j.id AND paid.voided=0 AND
      ((line.receipt IS NULL AND paid.method IN ('UPI','Bank','Cash','Card','Other')) OR
       (purchase.state='paid' AND purchase.client=j.client AND purchase.payment=paid.reference))),0)`;

export function libraryItems(db: DB, user: User): LibraryItem[] {
  if (user.role !== "client") return [];
  const rows = db
    .prepare(
      `
    SELECT j.id job,j.product,p.kind,p.tool,p.created,p.file,p.file!=j.finalFile changed,
      COALESCE(s.guide,'') guide,COALESCE(s.licensing,'none') licensing,
      d.release requested,EXISTS(SELECT 1 FROM licence_keys WHERE job=j.id) assigned
    FROM jobs j JOIN products p ON p.id=j.product LEFT JOIN library_settings s ON p.id=s.product
    LEFT JOIN library_downloads d ON j.id=d.job
    WHERE j.client=? AND ${entitled} ORDER BY j.created DESC`,
    )
    .all(user.id);
  const query = db.prepare(
    "SELECT id,version,notes,created FROM product_releases WHERE product=? ORDER BY id DESC",
  );
  return rows.map((row) => {
    const releases = query.all(row.product) as ProductRelease[];
    if (!releases.length)
      releases.push({ id: 0, version: "1.0", notes: "", created: Number(row.created) });
    return {
      job: String(row.job),
      tool: row.tool as LibraryItem["tool"],
      kind: row.kind as LibraryItem["kind"],
      guide: String(row.guide),
      format: String(row.file).split(".").pop()!.toLowerCase(),
      releases,
      requested: row.requested as number | null,
      hasUpdate: row.requested === null ? !!row.changed : row.requested !== releases[0].id,
      licence:
        row.licensing === "none"
          ? "none"
          : row.licensing === "provided" && !row.assigned
            ? "pending"
            : "ready",
    };
  });
}

function purchase(db: DB, job: unknown, buyer?: string) {
  const row = db
    .prepare(
      `SELECT j.id,p.file,s.licensing,
    COALESCE((SELECT id FROM product_releases WHERE product=p.id ORDER BY id DESC LIMIT 1),0) AS release
    FROM jobs j JOIN products p ON j.product=p.id LEFT JOIN library_settings s ON s.product=p.id
    WHERE j.id=? AND ${entitled}${buyer ? " AND j.client=?" : ""}`,
    )
    .get(uuid.parse(job), ...(buyer ? [buyer] : []));
  if (!row) throw new StudioError("This purchase isn’t available. Refresh My Library.", 404);
  return row;
}

export function productFile(db: DB, job: unknown, buyer?: string) {
  return purchase(db, job, buyer).file;
}

export function requestDownload(db: DB, user: User, input: Record<string, unknown>) {
  if (user.role !== "client") throw new StudioError("Buyer account required.", 403);
  const order = purchase(db, input.job, user.id);
  if (order.release !== input.release)
    throw new StudioError("A new version is available. Refresh My Library.", 409);
  // Track only the last version requested. A signed URL does not prove installation.
  db.prepare(
    `INSERT INTO library_downloads(job,release) VALUES(?,?) ON CONFLICT(job) DO UPDATE
    SET release=excluded.release WHERE library_downloads.release!=excluded.release`,
  ).run(order.id, order.release);
  return order.file;
}

export function assignLicence(db: DB, input: Record<string, unknown>) {
  const order = purchase(db, input.job);
  if (order.licensing !== "provided")
    throw new StudioError("This order does not use a supplied key.");
  const key = z
    .string()
    .trim()
    .min(4)
    .max(240)
    .regex(/^[!-~]+$/)
    .parse(input.key);
  if (
    !db.prepare("INSERT OR IGNORE INTO licence_keys(job,code) VALUES(?,?)").run(order.id, key)
      .changes
  )
    throw new StudioError("This key or order already has an assignment.", 409);
}

export function revealLicence(db: DB, user: User, job: unknown) {
  if (user.role !== "client") throw new StudioError("Buyer account required.", 403);
  const order = purchase(db, job, user.id);
  if (!order.licensing || order.licensing === "none")
    throw new StudioError("No key for this product.", 404);
  const assigned = db.prepare("SELECT code FROM licence_keys WHERE job=?").get(order.id);
  if (assigned) return String(assigned.code);
  if (order.licensing !== "automatic")
    throw new StudioError("The seller hasn’t assigned a key yet.", 409);
  // Older purchases may predate licensing for this product.
  return createKey(db, String(order.id));
}

function createKey(db: DB, job: string) {
  const value = "RK-" + randomBytes(16).toString("hex").toUpperCase().match(/.{8}/g)!.join("-");
  db.prepare("INSERT INTO licence_keys(job,code) VALUES(?,?)").run(job, value);
  return value;
}

// Run within the same snapshot as the receipt, for both online and manual payments.
export function issueAutomaticKey(db: DB, job: string) {
  const needed = db
    .prepare(
      `SELECT 1 FROM jobs j JOIN library_settings s ON j.product=s.product
    WHERE j.id=? AND s.licensing='automatic' AND ${entitled}
      AND NOT EXISTS (SELECT 1 FROM licence_keys WHERE job=j.id)`,
    )
    .get(job);
  if (needed) createKey(db, job);
}

// Plugin-facing endpoint. Never return a buyer identity or distinguish a refund from an unknown key.
export async function validateLicence(request: Request) {
  const reply = (valid: boolean, status = 200) =>
    Response.json({ valid }, { status, headers: { "Cache-Control": "no-store" } });
  if (
    request.method !== "POST" ||
    (request.headers.has("origin") && request.headers.get("origin") !== new URL(request.url).origin) ||
    !/^application\/json(?:;|$)/i.test(request.headers.get("content-type") ?? "") ||
    Number(request.headers.get("content-length") ?? 0) > 1024
  )
    return reply(false, 400);
  const parsed = z
    .object({ product: uuid, key: z.string().regex(/^RK-(?:[A-F0-9]{8}-){3}[A-F0-9]{8}$/) })
    .strict().safeParse(await readBytes(request, 1024).then(parseFields).catch(() => null));
  if (!parsed.success) return reply(false, 400);
  try {
    return await database(async (db) =>
      reply(
        !!db
          .prepare(
            `
      SELECT 1 FROM licence_keys k JOIN jobs j ON j.id=k.job
      JOIN users u ON j.client=u.id JOIN library_settings s ON j.product=s.product
      WHERE k.code=? AND j.product=? AND u.enabled=1 AND s.licensing='automatic' AND ${entitled}
    `,
          )
          .get(parsed.data.key, parsed.data.product),
      ),
    );
  } catch {
    return reply(false, 503);
  }
}
