import { DatabaseSync } from "node:sqlite";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { get } from "@vercel/blob";
import { Pool } from "@neondatabase/serverless";

// Compatibility transaction adapter: native PostgreSQL holds the durable
// account/catalogue snapshot AND relational projections of critical tables.
// Existing synchronous SQLite business rules can be migrated incrementally.
// Never share or cache an open connection across serverless invocations.
type SqlClient = {
  query: (statement: string, params?: unknown[]) => Promise<{ rows: Record<string, unknown>[] }>;
};

const sqlSchema = `
CREATE TABLE IF NOT EXISTS prestore_state (
  id smallint PRIMARY KEY CHECK (id = 1),
  image bytea,
  generation bigint NOT NULL DEFAULT 0,
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS prestore_users (
  id text PRIMARY KEY, email text UNIQUE NOT NULL,
  name text NOT NULL, role text NOT NULL CHECK (role IN ('client','admin')),
  record jsonb NOT NULL
);
CREATE TABLE IF NOT EXISTS prestore_sessions (
  token text PRIMARY KEY,
  person text NOT NULL REFERENCES prestore_users(id) ON DELETE CASCADE,
  expires bigint NOT NULL,
  record jsonb NOT NULL
);
CREATE INDEX IF NOT EXISTS prestore_sessions_expires_idx ON prestore_sessions(expires);
CREATE TABLE IF NOT EXISTS prestore_sellers (
  person text PRIMARY KEY REFERENCES prestore_users(id) ON DELETE CASCADE,
  seller_id text UNIQUE NOT NULL,
  status text NOT NULL CHECK (status IN ('pending','approved','rejected','suspended')),
  record jsonb NOT NULL
);
CREATE TABLE IF NOT EXISTS prestore_products (
  id text PRIMARY KEY,
  active boolean NOT NULL,
  file_path text NOT NULL,
  record jsonb NOT NULL
);
CREATE TABLE IF NOT EXISTS prestore_seller_products (
  product text PRIMARY KEY REFERENCES prestore_products(id) ON DELETE CASCADE,
  seller text NOT NULL REFERENCES prestore_sellers(person) ON DELETE CASCADE,
  status text NOT NULL CHECK (status IN ('pending','approved','rejected','withdrawn')),
  record jsonb NOT NULL
);
-- Preview only. Server-owned tables have no public or browser policies.
-- The adapter must connect as their owner. Never grant a browser role
-- access to the shared snapshot even if it has schema privileges.
ALTER TABLE prestore_state ENABLE ROW LEVEL SECURITY;
ALTER TABLE prestore_users ENABLE ROW LEVEL SECURITY;
ALTER TABLE prestore_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE prestore_sellers ENABLE ROW LEVEL SECURITY;
ALTER TABLE prestore_products ENABLE ROW LEVEL SECURITY;
ALTER TABLE prestore_seller_products ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON prestore_state, prestore_users, prestore_sessions, prestore_sellers,
  prestore_products, prestore_seller_products FROM PUBLIC;
`;

// Rebuild the queryable PostgreSQL account, session, product and moderation
// tables in the SAME transaction that commits the SQLite compatibility image.
// This prevents half-published listings and stale seller approval metadata.
async function projectRelationalTables(sql: SqlClient, db: DatabaseSync) {
  await sql.query(`
    DELETE FROM prestore_seller_products;
    DELETE FROM prestore_sessions;
    DELETE FROM prestore_sellers;
    DELETE FROM prestore_products;
    DELETE FROM prestore_users;
  `);

  const tables = [
    {
      source: "users",
      statement: `INSERT INTO prestore_users(id,email,name,role,record)
        SELECT j->>'id', lower(j->>'email'), j->>'name', j->>'role', j - 'password' - 'invite'
        FROM jsonb_array_elements($1::jsonb) AS j`,
    },
    {
      source: "sessions",
      statement: `INSERT INTO prestore_sessions(token,person,expires,record)
        SELECT j->>'token', j->>'person', (j->>'expires')::bigint, j
        FROM jsonb_array_elements($1::jsonb) AS j`,
    },
    {
      source: "sellers",
      statement: `INSERT INTO prestore_sellers(person,seller_id,status,record)
        SELECT j->>'person', j->>'sellerId', j->>'status', j
        FROM jsonb_array_elements($1::jsonb) AS j`,
    },
    {
      source: "products",
      statement: `INSERT INTO prestore_products(id,active,file_path,record)
        SELECT j->>'id', (j->>'active')::int <> 0, j->>'file', j
        FROM jsonb_array_elements($1::jsonb) AS j`,
    },
    {
      source: "seller_products",
      statement: `INSERT INTO prestore_seller_products(product,seller,status,record)
        SELECT j->>'product', j->>'seller', j->>'status', j
        FROM jsonb_array_elements($1::jsonb) AS j`,
    },
  ];
  for (const table of tables) {
    const records = db.prepare(`SELECT * FROM "${table.source}"`).all();
    await sql.query(table.statement, [JSON.stringify(records)]);
  }
}

/** One atomic transaction for all account, product and approval changes.
 * The same advisory lock serializes PreStore writers across serverless instances.
 * On any failure SQL rolls back, without a partial snapshot.
 * This is a transitional SQLite-to-PostgreSQL bridge, not a fully normalized DB.
 */
export async function executeNeonSnapshot<T>(
  sql: SqlClient,
  schema: string,
  fn: (db: DatabaseSync) => Promise<T>,
  legacyImage?: Uint8Array | (() => Promise<Uint8Array | undefined>),
): Promise<T> {
  const dir = mkdtempSync(join(tmpdir(), "prestore-pg-"));
  const localPath = join(dir, "snapshot.sqlite");
  let database: DatabaseSync | undefined;
  let started = false;
  try {
    await sql.query("BEGIN");
    started = true;
    // Same advisory lock on every instance: never race to initialize schema.
    await sql.query("SELECT pg_advisory_xact_lock(732034556197::bigint)");
    await sql.query(sqlSchema);
    await sql.query("INSERT INTO prestore_state(id) VALUES(1) ON CONFLICT(id) DO NOTHING");
    const result = await sql.query("SELECT image FROM prestore_state WHERE id=1 FOR UPDATE");
    if (result.rows.length !== 1) throw new Error("Transactional state is missing.");
    const image = result.rows[0].image;
    let seeded = false;
    if (image) {
      const data = image as Uint8Array;
      writeFileSync(localPath, Buffer.from(data));
    } else if (legacyImage) {
      const source = typeof legacyImage === "function" ? await legacyImage() : legacyImage;
      if (source?.length) {
        writeFileSync(localPath, source);
        seeded = true;
      }
    }
    database = new DatabaseSync(localPath);
    const integrity = database.prepare("PRAGMA quick_check").get();
    if (integrity?.quick_check !== "ok")
      throw new Error("Database snapshot failed integrity verification.");
    database.exec(schema);
    if (database.prepare("PRAGMA foreign_key_check").all().length !== 0)
      throw new Error("Database snapshot contains invalid foreign-key references.");
    const response = await fn(database);
    const changed = Number(database.prepare("SELECT total_changes() AS n").get()?.n) > 0;
    if (changed || seeded) {
      database.close();
      database = undefined;
      const data = readFileSync(localPath);
      const projectionDb = new DatabaseSync(localPath);
      try {
        await projectRelationalTables(sql, projectionDb);
      } finally {
        projectionDb.close();
      }
      // The relational projections and canonical snapshot commit atomically.
      await sql.query(
        "UPDATE prestore_state SET image=$1, generation=generation+1, updated_at=now() WHERE id=1",
        [data],
      );
    }
    await sql.query("COMMIT");
    started = false;
    return response;
  } catch (error) {
    if (started) {
      try { await sql.query("ROLLBACK"); } catch { /* preserve original failure */ }
    }
    throw error;
  } finally {
    database?.close();
    rmSync(dir, { recursive: true, force: true });
  }
}

export async function neonDatabase<T>(
  schema: string,
  fn: (db: DatabaseSync) => Promise<T>,
): Promise<T> {
  const url = process.env.DATABASE_URL || process.env.DATABASE_URL_DATABASE_URL || process.env.DATABASE_URL_POSTGRES_URL || process.env.POSTGRES_URL || process.env.NEON_DATABASE_URL;
  if (!url) throw new Error("Transactional database connection is missing. Set DATABASE_URL for the Preview branch.");
  const pool = new Pool({ connectionString: url, max: 1, connectionTimeoutMillis: 10000 });
  let release: (() => void) | undefined;
  try {
    const client = await pool.connect();
    release = () => client.release();
    const query: SqlClient = {
      query: async (statement, params) => {
        const result = await client.query(statement, params);
        return { rows: result.rows as Record<string, unknown>[] };
      },
    };
    const importPreviewBlob = process.env.PRESTORE_NEON_IMPORT_PREVIEW_BLOB === "1" &&
      process.env.VERCEL_ENV === "preview"
      ? async () => {
          // Only import when Postgres is empty; never read Production Blob.
          const old = await get("studio/v1.sqlite", { access: "private", useCache: false });
          return old?.statusCode === 200
            ? new Uint8Array(await new Response(old.stream).arrayBuffer())
            : undefined;
        }
      : undefined;
    return await executeNeonSnapshot(query, schema, fn, importPreviewBlob);
  } finally {
    release?.();
    await pool.end();
  }
}
