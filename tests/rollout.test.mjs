import { mkdtempSync, writeFileSync, rmSync, symlinkSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { inspectArchive, archiveWindow } from "../src/server/archive-check.ts";
import { exampleZip } from "./archive-fixture.mjs";
import { reviewFile } from "../scripts/scan-review.mjs";
import { randomBytes } from "node:crypto";
import { DatabaseSync } from "node:sqlite";
import {
  configure,
  credentials,
  checkGatewayStorage,
  verifyConnection,
} from "../src/server/gateway.ts";
import { referralLink, attribute, checkReferralStorage } from "../src/server/affiliates.ts";
import { checkPublicData } from "../scripts/check-public-data.mjs";
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import test from "node:test";
import rules from "../scripts/prestore-firewall.json" with { type: "json" };

function denied(path, method, site) {
  const input = { path, method, "sec-fetch-site": site };
  return rules.some(
    (rule) =>
      rule.active &&
      rule.action.mitigate.action === "deny" &&
      rule.conditionGroup.some(({ conditions }) =>
        conditions.every(({ type, key, op, value }) => {
          const item = input[key ?? type];
          if (op === "inc") return value.includes(item);
          if (op === "eq") return item === value;
          if (op === "pre") return item.startsWith(value);
          assert.fail("Unsupported operator");
        }),
      ),
  );
}

test("Firewall admits declared API methods, external callbacks, navigation and non-API paths", () => {
  const dir = new URL("../src/routes/", import.meta.url);
  const routes = readdirSync(dir).filter((name) => /^api\..+\.ts$/.test(name));
  assert.ok(routes.length >= 7);
  for (const file of routes) {
    const path = "/api/" + file.split(".")[1];
    for (const [, method] of readFileSync(new URL(file, dir), "utf8").matchAll(
      /\b([A-Z]{3,7}):/g,
    )) {
      for (const site of [undefined, "none", "same-origin"])
        assert.equal(denied(path, method, site), false, path);
    }
    assert.equal(denied(path, "HEAD", "cross-site"), false);
    assert.equal(denied(path, "GET", "cross-site"), false);
    assert.equal(
      denied(path, "POST", "cross-site"),
      !["/api/razorpay", "/api/licence"].includes(path),
    );
    for (const method of ["PUT", "PATCH", "DELETE", "TRACE"])
      assert.equal(denied(path, method, "same-origin"), true);
  }
  for (const path of ["/assets/upload", "/ai-studio", "/", "/apiary"]) {
    for (const method of ["PUT", "POST", "GET"])
      assert.equal(denied(path, method, "cross-site"), false);
  }
});

const key = () => randomBytes(32).toString("base64");
function fixture(t) {
  const db = new DatabaseSync(":memory:");
  const names = [
    "RK_PAYMENT_ENCRYPTION_KEY",
    "RK_PAYMENT_ENCRYPTION_KEY_V2",
    "RK_REFERRAL_SIGNING_KEY",
    "RK_REFERRAL_LEGACY_UNTIL",
  ];
  const original = names.map((name) => process.env[name]);
  for (const name of names) delete process.env[name];
  process.env.RK_PAYMENT_ENCRYPTION_KEY = key();
  t.after(() => {
    db.close();
    names.forEach((name, i) => {
      if (original[i] !== undefined) process.env[name] = original[i];
      else delete process.env[name];
    });
  });
  db.exec(`
    CREATE TABLE gateway(id INTEGER PRIMARY KEY, enabled INTEGER, hint TEXT, hooked INTEGER, sealed TEXT);
    CREATE TABLE users(id TEXT, enabled INTEGER);
    CREATE TABLE partners(person TEXT, code TEXT, status TEXT);
    CREATE TABLE affiliate_settings(id INTEGER, enabled INTEGER, percent INTEGER);
    CREATE TABLE referrals(checkout TEXT, partner TEXT, percent INTEGER, commission INTEGER);
    INSERT INTO affiliate_settings VALUES(1,1,10);
    INSERT INTO users VALUES('partner',1);
    INSERT INTO partners VALUES('partner','REVIEW123456','approved');`);
  return db;
}

test("A successful owner check reseals a legacy gateway exactly once and keeps a paused account paused", async (t) => {
  const db = fixture(t);
  let accept = true;
  t.mock.method(globalThis, "fetch", async (url, init) => {
    assert.equal(url, "https://api.razorpay.com/v1/orders?count=1");
    assert.equal(init.method, "GET");
    return accept
      ? Response.json({ entity: "collection", items: [] })
      : new Response(null, { status: 401 });
  });
  const settings = {
    key: "rzp_live_fixture1234",
    secret: "fixture-signature-value",
    webhook: "fixture-callback-value",
  };
  const record = () => db.prepare("SELECT * FROM gateway").get();
  await configure(db, settings);
  db.exec("UPDATE gateway SET enabled=0");
  const old = record();
  assert.ok(!old.sealed.startsWith("v2."));
  process.env.RK_PAYMENT_ENCRYPTION_KEY_V2 = key();
  checkGatewayStorage(db);
  assert.deepEqual(credentials(db, true), settings);
  accept = false;
  await assert.rejects(verifyConnection(db), { status: 502 });
  assert.deepEqual(record(), old);
  accept = true;
  await verifyConnection(db);
  const updated = record();
  assert.ok(updated.sealed.startsWith("v2."));
  assert.deepEqual({ ...updated, sealed: old.sealed }, { ...old });
  assert.throws(() => credentials(db), { status: 503 });
  delete process.env.RK_PAYMENT_ENCRYPTION_KEY;
  assert.deepEqual(credentials(db, true), settings);
  await verifyConnection(db);
  assert.deepEqual(record(), updated);
  await configure(db, settings);
  assert.ok(record().sealed.startsWith("v2."));
  assert.notEqual(record().sealed, updated.sealed);
  assert.deepEqual(credentials(db), settings);
  process.env.RK_PAYMENT_ENCRYPTION_KEY = process.env.RK_PAYMENT_ENCRYPTION_KEY_V2;
  delete process.env.RK_PAYMENT_ENCRYPTION_KEY_V2;
  assert.throws(() => credentials(db), { status: 503 });
  assert.throws(() => checkGatewayStorage(db), { status: 503 });
});

test("Only independent, valid keys are accepted and signing keys cannot be public", (t) => {
  const db = fixture(t);
  for (const bad of ["", "incorrect", process.env.RK_PAYMENT_ENCRYPTION_KEY]) {
    process.env.RK_PAYMENT_ENCRYPTION_KEY_V2 = bad;
    assert.throws(() => checkGatewayStorage(db), { status: 503 });
    process.env.RK_REFERRAL_SIGNING_KEY = bad;
    assert.throws(() => checkReferralStorage(), { status: 503 });
  }
  process.env.RK_PAYMENT_ENCRYPTION_KEY_V2 = process.env.RK_REFERRAL_SIGNING_KEY = key();
  assert.throws(() => checkReferralStorage(), { status: 503 });
  assert.throws(
    () => checkPublicData([], { VITE_RK_REFERRAL_SIGNING_KEY: key() }),
    /public environment/,
  );
});

test("Referral rotation preserves eligible links only through their original expiry and cutover deadline", (t) => {
  const db = fixture(t);
  const code = "REVIEW123456";
  const old = referralLink(db, code);
  process.env.RK_REFERRAL_SIGNING_KEY = key();
  const current = referralLink(db, code);
  function accepts(link) {
    const before = db.prepare("SELECT count(*) n FROM referrals").get().n;
    attribute(db, { id: "buyer" }, "order-" + before, 100, link.token);
    return db.prepare("SELECT count(*) n FROM referrals").get().n === before + 1;
  }
  assert.equal(accepts(old), false);
  process.env.RK_REFERRAL_LEGACY_UNTIL = String(old.expires);
  assert.equal(accepts(old), true);
  assert.equal(accepts(current), true);
  process.env.RK_REFERRAL_LEGACY_UNTIL = String(old.expires - 1);
  assert.equal(accepts(old), false);
  assert.equal(accepts(current), true);
  delete process.env.RK_PAYMENT_ENCRYPTION_KEY;
  assert.equal(accepts(current), true);
  t.mock.method(Date, "now", () => current.expires);
  assert.equal(accepts(current), false);
});

test("ZIP directory checks accept standard files, nested paths and a bounded large-object tail", async () => {
  for (const size of [200, archiveWindow * 3]) {
    const archive = exampleZip(size, "assets/grade.cube");
    await inspectArchive(archive.subarray(-archiveWindow), size);
  }
});

test("Unsupported directory entries, ambiguous metadata and incomplete archives stay private", async () => {
  const textLink = exampleZip(180, "link.txt", 0o120777);
  const mismatch = exampleZip(180);
  mismatch[30] = 65;
  const encrypted = exampleZip(180);
  encrypted.writeUInt16LE(1, encrypted.length - 22 - 46 - 10 + 8);
  const truncated = exampleZip(180).subarray(0, 112);
  const excess = exampleZip(180);
  excess.writeUInt16LE(2049, excess.length - 12);
  for (const buf of [
    exampleZip(180, "tool.cmd"),
    exampleZip(180, "/grade.cube"),
    exampleZip(180, "folder/../note.txt"),
    exampleZip(180, "folder/file. "),
    textLink,
    mismatch,
    encrypted,
    truncated,
    excess,
  ]) {
    await assert.rejects(inspectArchive(buf, buf.length), { status: 400 });
  }
  await assert.rejects(inspectArchive(Buffer.alloc(8192), 2000000), { status: 400 });
});

test("Large uploads use exact storage ranges and reject an ignored directory range", async (t) => {
  const { inspectStored } = await import("../src/server/upload-check.ts");
  const envNames = ["B2_KEY_ID", "B2_APPLICATION_KEY", "B2_STORAGE_ENABLED"];
  const original = envNames.map((n) => process.env[n]);
  t.after(() =>
    envNames.forEach((n, i) => {
      if (original[i] === undefined) delete process.env[n];
      else process.env[n] = original[i];
    }),
  );
  Object.assign(process.env, {
    B2_STORAGE_ENABLED: "1",
    B2_KEY_ID: "unit-test",
    B2_APPLICATION_KEY: "unit-test-secret",
  });
  const file = exampleZip(archiveWindow * 2);
  const ranges = [];
  let ignore = false;
  t.mock.method(globalThis, "fetch", async (_url, init) => {
    const parts = /^bytes=(\d+)-(\d+)$/.exec(init.headers.Range);
    const start = Number(parts[1]),
      end = Number(parts[2]);
    ranges.push([start, end]);
    if (ignore && start) return new Response(file);
    return new Response(file.subarray(start, end + 1), {
      status: 206,
      headers: { "content-range": "bytes " + start + "-" + end + "/" + file.length },
    });
  });
  const name = "b2:assets/0e492fc9-bef1-4063-816d-09634c8f8776/test.mogrt";
  assert.equal(await inspectStored(name, file.length), false);
  assert.deepEqual(ranges, [
    [0, 8191],
    [archiveWindow, file.length - 1],
  ]);
  ignore = true;
  await assert.rejects(inspectStored(name, file.length), { status: 400 });
});

test("Local scanner only reports no detection for one complete stable file and successful output", async (t) => {
  const dir = mkdtempSync(join(tmpdir(), "review-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const file = join(dir, "sample review.zip");
  writeFileSync(file, exampleZip());
  const ok = { stdout: "Scanned files: 1\nInfected files: 0\n", stderr: "" };
  let checked = false;
  const clean = async (_, args, opts) => {
    assert.equal(opts.shell, false);
    assert.ok(args.includes("--alert-exceeds-max=yes"));
    assert.ok(args.includes("--fail-if-cvd-older-than=3"));
    assert.equal(args.at(-1), file);
    checked = true;
    return ok;
  };
  assert.equal(await reviewFile(file, clean), "no-detection");
  assert.equal(checked, true);
  assert.equal(
    await reviewFile(file, async () => {
      throw Object.assign(Error(), { code: 1 });
    }),
    "alert",
  );
  assert.equal(
    await reviewFile(file, async () => {
      throw Object.assign(Error(), { code: 2 });
    }),
    "hold",
  );
  assert.equal(await reviewFile(file, async () => ({ ...ok, stderr: "warning" })), "hold");
  assert.equal(
    await reviewFile(file, async () => ({
      stdout: "Scanned files: 0\nInfected files: 0\n",
      stderr: "",
    })),
    "hold",
  );
  assert.equal(
    await reviewFile(file, async () => {
      writeFileSync(file, exampleZip(210));
      return ok;
    }),
    "hold",
  );
  if (process.platform !== "win32") {
    const link = join(dir, "link.zip");
    symlinkSync(file, link);
    assert.equal(await reviewFile(link, async () => ok), "hold");
  }
});
