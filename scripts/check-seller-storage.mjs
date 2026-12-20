import { checkGatewayStorage } from "../src/server/gateway.ts";
import { checkReferralStorage } from "../src/server/affiliates.ts";
import { BlobNotFoundError, get, head, put } from "@vercel/blob";
import { database, upgradeStudioSchema } from "../src/server/studio-db.ts";
import {
  loadSnapshot,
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
  await database(async (db) => {
    if (db.prepare("PRAGMA quick_check").get().quick_check !== "ok")
      throw new Error("Database check failed");
    checkGatewayStorage(db);
    checkReferralStorage();
    for (const table of [
      "users",
      "sellers",
      "products",
      "sessions",
      "seller_otp_challenges",
    ])
      db.prepare("SELECT 1 FROM " + table + " LIMIT 1").get();
  });
  if (process.env.RK_PAYMENT_ENCRYPTION_KEY_V2 && process.env.RK_REFERRAL_SIGNING_KEY)
    console.log("PreStore payment storage and referral key checks passed");
  console.log("PreStore schema and SQLite integrity verified");
  try {
    const copy = await head(backupPath);
    if (copy.pathname !== backupPath || !copy.size)
      throw new Error("Invalid backup");
    const initial = await loadSnapshot(backupPath, true);
    if (initial.bytes.length !== copy.size)
      throw new Error("Backup read failed");
    console.log("PreStore private backup verified");
    return;
  } catch (error) {
    if (!(error instanceof BlobNotFoundError)) throw error;
  }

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
    await upgradeStudioSchema();
    console.log("PreStore seller schema verified");
  } catch (error) {
    console.error(
      "PreStore production storage check failed",
      error?.constructor?.name,
      error?.name,
    );
    process.exitCode = 1;
  }
}
