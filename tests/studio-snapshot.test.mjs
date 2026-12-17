import assert from "node:assert/strict";
import { test } from "node:test";
import { registerHooks } from "node:module";
import { DatabaseSync } from "node:sqlite";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";

const url =
  "data:text/javascript," +
  encodeURIComponent(`
export const store = { bytes: null, version: 'original', attempts: [] };
export class BlobPreconditionFailedError extends Error {}
export const get = async () => store.bytes && {
  statusCode:200, stream:new Response(store.bytes).body, blob:{etag:JSON.stringify(store.version)}
};
export const head = async pathname => ({pathname, etag:store.version, size:store.bytes?.length});
export async function put(path, bytes, options) {
  store.attempts.push(options);
  if (!options.allowOverwrite || !options.ifMatch) throw Error("Unconditional write");
  if (options.ifMatch !== store.version) throw new BlobPreconditionFailedError();
  store.bytes=bytes;
  store.version="updated";
}
`);
const hook = registerHooks({
  resolve(specifier, ctx, next) {
    if (specifier === "@vercel/blob") return { shortCircuit: true, url };
    return next(specifier, ctx);
  },
});
const { database, upgradeStudioSchema } =
  await import("../src/server/studio-db.ts");
const { loadSnapshot } = await import("../src/server/studio-snapshot.ts");
const { store } = await import(url);
hook.deregister();
process.env.BLOB_READ_WRITE_TOKEN = "fixture";
delete process.env.RK_STUDIO_TEST_FILE;
process.env.PRESTORE_DB_PROVIDER = "blob";

test("production reads fail closed, legacy reads do not write, and races never overwrite", async (t) => {
  await assert.rejects(loadSnapshot("studio/v1.sqlite", true), /unavailable/);
  const dir = mkdtempSync(join(tmpdir(), "prestore-old-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const file = join(dir, "legacy.sqlite");
  const legacy = new DatabaseSync(file);
  legacy.exec(
    "CREATE TABLE claims(digest TEXT PRIMARY KEY); INSERT INTO claims VALUES('legacy')",
  );
  legacy.close();
  store.bytes = readFileSync(file);
  assert.equal(
    await database(
      async (db) =>
        db.prepare("SELECT commissionPercent FROM seller_settings").get()
          .commissionPercent,
    ),
    10,
  );
  assert.equal(store.attempts.length, 0);
  assert.equal(await upgradeStudioSchema(), false);
  assert.equal(await upgradeStudioSchema(), false);
  assert.deepEqual(
    store.attempts.map((a) => a.ifMatch),
    ['"original"', "original"],
  );
  assert.ok(
    store.attempts.every((a) => a.access === "private" && !a.addRandomSuffix),
  );
  await database(async (db) =>
    db.prepare("INSERT INTO claims VALUES('new')").run(),
  );
  const committed = store.attempts.length;
  await assert.rejects(
    database(async (db) => {
      db.prepare("DELETE FROM claims").run();
      store.version = "changed-concurrently";
    }),
    (e) => e.status === 409,
  );
  assert.equal(store.attempts.length, committed + 1);
  assert.equal(
    await database(
      async (db) => db.prepare("SELECT count(*) AS n FROM claims").get().n,
    ),
    2,
  );
});
