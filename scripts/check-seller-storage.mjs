import { randomUUID } from "node:crypto";
import { BlobNotFoundError, get, head, put } from "@vercel/blob";
import { database, upgradeStudioSchema } from "../src/server/studio-db.ts";
import {
  loadSnapshot,
  saveSnapshot,
  studioPath,
} from "../src/server/studio-snapshot.ts";

// Production-only rollout check. Only apply additive schema updates after a
// backup has been verified. No account data or credentials in build output.
const backupPath = "backups/prestore-before-seller-otp-v1.sqlite";
async function verify() {
  const original = await loadSnapshot(studioPath, true);
  const meta = await head(studioPath);
  if (meta.pathname !== studioPath || meta.size !== original.bytes.length)
    throw new Error("Snapshot changed during inspection");
  console.log("PreStore private database located", {
    versionConsistent: original.etag === meta.etag,
    httpQuoted: original.etag.startsWith('"'),
    metadataQuoted: meta.etag?.startsWith('"'),
  });
  await database(async (db) => {
    if (db.prepare("PRAGMA quick_check").get().quick_check !== "ok")
      throw new Error("Database check failed");
    for (const table of [
      "users",
      "sellers",
      "products",
      "sessions",
      "seller_otp_challenges",
    ])
      db.prepare("SELECT 1 FROM " + table + " LIMIT 1").get();
  });
  console.log("PreStore schema and SQLite integrity verified");
  try {
    const copy = await head(backupPath);
    if (copy.pathname !== backupPath || !copy.size)
      throw new Error("Invalid backup");
    const initial = await loadSnapshot(backupPath, true);
    if (initial.bytes.length !== copy.size)
      throw new Error("Backup read failed");
    console.log("PreStore initial backup already present", {
      unchangedSinceBackup: initial.bytes.equals(original.bytes),
    });
    return;
  } catch (error) {
    if (!(error instanceof BlobNotFoundError)) throw error;
  }

  // Exercise the same conditional update used for an OTP challenge using a
  // disposable private file. It is never attached to a listing or an account.
  const probe = "checks/" + randomUUID() + ".cube";
  const data = Buffer.from(
    'TITLE "PreStore QA"\nLUT_3D_SIZE 2\n0 0 0\n1 0 0\n0 1 0\n1 1 0\n0 0 1\n1 0 1\n0 1 1\n1 1 1\n',
  );
  const first = await put(probe, data, {
    access: "private",
    contentType: "application/octet-stream",
    addRandomSuffix: false,
    allowOverwrite: false,
    ttlDays: 1,
  });
  const read = await loadSnapshot(probe, true);
  if (!read.bytes.equals(data)) throw new Error("Private read failed");
  console.log("PreStore private preset round trip", {
    bytes: data.length,
    versionConsistent: first.etag === read.etag,
  });
  const changed = Buffer.from(data.toString().replace("QA", "OK"));
  await saveSnapshot(probe, changed, read, 1);
  const result = await loadSnapshot(probe, true);
  if (!result.bytes.equals(changed)) throw new Error("Write not visible");
  console.log("PreStore conditional private write verified");

  const latest = await loadSnapshot(studioPath, true);
  if (latest.etag !== original.etag || !latest.bytes.equals(original.bytes))
    throw new Error("Production changed during backup");
  await put(backupPath, original.bytes, {
    access: "private",
    contentType: "application/octet-stream",
    addRandomSuffix: false,
    allowOverwrite: false,
  });
  const backup = await get(backupPath, { access: "private", useCache: false });
  if (
    backup?.statusCode !== 200 ||
    !Buffer.from(await new Response(backup.stream).arrayBuffer()).equals(
      original.bytes,
    )
  )
    throw new Error("Backup verification failed");
  console.log("PreStore private backup verified byte-for-byte");
}

if (
  process.env.VERCEL_ENV === "production" &&
  process.env.PRESTORE_SMS_TRIAL === "1"
) {
  try {
    await verify();
    const priorChallenge = await upgradeStudioSchema();
    console.log("PreStore schema persisted", { priorChallenge });
    const fresh = await loadSnapshot(studioPath, true);
    const meta = await head(studioPath);
    console.log("PreStore database re-read", {
      versionConsistent: fresh.etag === meta.etag,
      sizeConsistent: fresh.bytes.length === meta.size,
    });
  } catch (error) {
    console.error(
      "PreStore production storage check failed",
      error?.constructor?.name,
      error?.name,
    );
    process.exitCode = 1;
  }
}
