import assert from "node:assert/strict";
import { randomBytes, randomInt, randomUUID } from "node:crypto";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { digest } from "../src/server/studio-auth.ts";
import { database } from "../src/server/studio-db.ts";
import {
  marketplace,
  sellerCanAcceptPayments,
} from "../src/server/marketplace.ts";
import { sellerAssistant } from "../src/server/seller-assistant.ts";
import { studio } from "../src/server/studio.ts";

const origin = "https://preview.example.test";
const service = "VA" + "a".repeat(32);
const address = "creator@example.test";
const mobile = "+919876543210";
const otp = String(randomInt(100000, 1000000));
const requestCode = (contact) => ({ action: "sellerOtpStart", contact });
const proof = (contact, challenge, extra = {}) => ({
  action: "sellerOtpVerify",
  contact,
  challenge,
  code: otp,
  ...extra,
});

function fixture(t) {
  assert.ok(!process.env.VERCEL && process.env.NODE_ENV !== "production");
  const dir = mkdtempSync(join(tmpdir(), "prestore-otp-"));
  const params = {
    RK_STUDIO_TEST_FILE: join(dir, "db.sqlite"),
    PRESTORE_DB_PROVIDER: "fixture",
    TWILIO_VERIFY_SERVICE_SID: service,
    TWILIO_API_KEY_SID: "SK" + "a".repeat(32),
    TWILIO_API_KEY_SECRET: randomBytes(24).toString("hex"),
    PRESTORE_OTP_CHANNELS: "email,sms",
    PRESTORE_SMS_TRIAL: "",
    PRESTORE_SELLER_ID_RESERVATION: "",
    B2_STORAGE_ENABLED: "1",
    B2_KEY_ID: "fixture",
    B2_APPLICATION_KEY: "fixture-secret",
    B2_BUCKET: "test-prestore",
    B2_ENDPOINT: "https://s3.us-east-005.backblazeb2.com",
  };
  const prev = { ...process.env };
  Object.assign(process.env, params);
  t.after(() => {
    for (const key of Object.keys(params)) {
      if (prev[key] === undefined) delete process.env[key];
      else process.env[key] = prev[key];
    }
    rmSync(dir, { recursive: true, force: true });
  });
  const objects = new Map(),
    entries = new Map();
  const fake = { sent: 0, checked: 0, override: {}, unavailable: false };
  t.mock.method(globalThis, "fetch", async (input, init) => {
    const url = new URL(input);
    if (url.host === "s3.us-east-005.backblazeb2.com") {
      assert.ok(url.searchParams.has("X-Amz-Signature"));
      if (init.method === "PUT")
        objects.set(url.pathname, init.body.byteLength);
      assert.ok(objects.has(url.pathname));
      return new Response(null, {
        headers: { "Content-Length": String(objects.get(url.pathname)) },
      });
    }
    assert.equal(url.origin, "https://verify.twilio.com");
    assert.equal(init.redirect, "error");
    assert.equal(init.method, "POST");
    assert.ok(init.headers.Authorization.startsWith("Basic "));
    if (fake.unavailable) throw Error("Private provider details");
    if (fake.denied) return new Response(null, { status: 403 });
    if (init.body.has("To")) {
      assert.equal(url.pathname, "/v2/Services/" + service + "/Verifications");
      fake.sent++;
      const to = init.body.get("To"),
        channel = init.body.get("Channel");
      assert.equal(channel, to.includes("@") ? "email" : "sms");
      const row = {
        sid: "VE" + randomBytes(16).toString("hex"),
        service_sid: service,
        to,
        channel,
        status: "pending",
      };
      entries.set(row.sid, row);
      return Response.json({ ...row, ...fake.override });
    }
    fake.checked++;
    assert.equal(
      url.pathname,
      "/v2/Services/" + service + "/VerificationCheck",
    );
    const entry = entries.get(init.body.get("VerificationSid"));
    assert.ok(entry);
    return Response.json({
      ...entry,
      status: init.body.get("Code") === otp ? "approved" : "pending",
      ...fake.override,
    });
  });
  return fake;
}

function req(body, cookie = "", overrides = {}, path = "marketplace") {
  const headers = {
    Origin: origin,
    "X-PreStore-Marketplace": "1",
    "X-PreStore-Seller-AI": "1",
    "X-RK-Studio": "1",
    "Content-Type": "application/json",
    Cookie: cookie,
    ...overrides,
  };
  return new Request(origin + "/api/" + path, {
    headers,
    method: body ? "POST" : "GET",
    body: body ? JSON.stringify(body) : undefined,
  });
}
async function call(body, cookie = "", expected = 200, headers = {}) {
  const r = await marketplace(req(body, cookie, headers));
  const data = await r.json();
  assert.equal(r.status, expected, data.error);
  const setCookie = r.headers.get("set-cookie");
  if (expected !== 200) assert.equal(setCookie, null);
  if (setCookie)
    assert.match(setCookie, /HttpOnly; SameSite=Lax; Max-Age=604800; Secure/);
  return { ...data, cookie: setCookie?.split(";")[0] };
}
async function login(contact, brand) {
  const { challenge } = await call(requestCode(contact));
  const { cookie } = await call(proof(contact, challenge, { brand }));
  assert.ok(cookie);
  return cookie;
}
async function seed(
  role = "client",
  enabled = 1,
  status = "pending",
  shopper = true,
  invite = null,
) {
  const id = randomUUID(),
    token = randomBytes(20).toString("hex");
  await database(async (db) => {
    db.prepare(
      "INSERT INTO users(id,email,name,role,enabled,joined,password,invite) VALUES(?,?,'Original',?,?,1,'unchanged',?)",
    ).run(id, address, role, enabled, invite);
    if (shopper) db.prepare("INSERT INTO shoppers VALUES(?)").run(id);
    if (status)
      db.prepare(
        "INSERT INTO sellers(person,sellerId,brand,bio,status,created,updated) VALUES(?,'PS-EXISTING','My Store','My bio',?,1,1)",
      ).run(id, status);
    db.prepare("INSERT INTO sessions VALUES(?,?,?)").run(
      digest(token),
      id,
      Date.now() + 60000,
    );
  });
  return "__Host-rk_sid=" + token;
}

test("unconfigured channels, invalid numbers, untrusted origins and provider errors fail closed", async (t) => {
  const fake = fixture(t);
  await call(requestCode(address), "", 403, {
    Origin: "https://other.example.test",
  });
  await call(requestCode(address), "", 403, { "X-PreStore-Marketplace": "0" });
  await call(requestCode("+12025550191"), "", 400);
  await call(requestCode("not-an-email"), "", 400);
  process.env.PRESTORE_OTP_CHANNELS = "email";
  assert.deepEqual((await call()).otpChannels, ["email"]);
  await call(requestCode(mobile), "", 503);
  delete process.env.TWILIO_API_KEY_SECRET;
  assert.deepEqual((await call()).otpChannels, []);
  await call(requestCode(address), "", 503);
  assert.equal(fake.sent, 0);
  process.env.TWILIO_API_KEY_SECRET = randomBytes(16).toString("hex");
  fake.unavailable = true;
  const { error } = await call(requestCode(address), "", 503);
  assert.doesNotMatch(error, /Private provider/);
  assert.equal((await call()).user, null);
});

test("only a verified matching phone keeps its reserved ID and no approval is imported", async (t) => {
  const fake = fixture(t);
  const reserved = "PS-ABCDEF012345";
  process.env.PRESTORE_SELLER_ID_RESERVATION = mobile + "|" + reserved;
  process.env.PRESTORE_SMS_TRIAL = "1";
  const publicState = await call();
  assert.equal(publicState.smsTrial, true);
  assert.ok(!JSON.stringify(publicState).includes(mobile));
  assert.ok(!JSON.stringify(publicState).includes(reserved));
  const { challenge } = await call(requestCode(mobile));
  await call(proof(mobile, challenge, { code: "000000" }), "", 400);
  await database(async (db) =>
    assert.equal(db.prepare("SELECT COUNT(*) n FROM sellers").get().n, 0),
  );
  const { cookie } = await call(proof(mobile, challenge));
  const state = await call(null, cookie);
  assert.equal(state.seller.sellerId, reserved);
  assert.equal(state.seller.status, "pending");
  assert.equal(state.user.canUpload, true);
  assert.equal(state.user.role, "client");
  const other = await call(null, await login(address));
  assert.notEqual(other.seller.sellerId, reserved);
  process.env.PRESTORE_SELLER_ID_RESERVATION = "+919876543211|" + reserved;
  const collision = await call(null, await login("+919876543211"));
  assert.notEqual(collision.seller.sellerId, reserved);
  assert.equal((await call(null, cookie)).seller.sellerId, reserved);
  fake.denied = true;
  await call(requestCode("+919876543212"), "", 422);
});

test("email verification creates one seller, grants private uploads and AI, never publishes", async (t) => {
  const fake = fixture(t);
  const { challenge } = await call(requestCode("  CREATOR@EXAMPLE.TEST "));
  await call(requestCode(address), "", 429);
  assert.equal(fake.sent, 1);
  await call(proof(mobile, challenge), "", 400);
  assert.equal(fake.checked, 0);
  await call(proof(address, challenge, { code: "000000" }), "", 400);
  await database(async (db) =>
    assert.equal(db.prepare("SELECT COUNT(*) n FROM users").get().n, 0),
  );
  const { cookie } = await call(
    proof(address, challenge, { brand: "My Edits" }),
  );
  await call(proof(address, challenge), "", 400);
  const state = await call(null, cookie);
  assert.equal(state.user.email, address);
  assert.equal(state.user.canUpload, true);
  assert.equal(state.seller.status, "pending");
  assert.match(state.seller.sellerId, /^PS-[A-F0-9]{12}$/);
  assert.equal(state.seller.brand, "My Edits");
  const draft = await sellerAssistant(
    req(
      { fileName: "Cinematic.cube", editor: "dr", brief: "" },
      cookie,
      {},
      "seller-assistant",
    ),
  );
  assert.equal(draft.status, 200);
  const file = Buffer.from('TITLE "Local Test"\n');
  const upload = await marketplace(
    new Request(origin + "/api/marketplace", {
      method: "POST",
      headers: {
        Origin: origin,
        Cookie: cookie,
        "X-PreStore-Marketplace": "1",
        "Content-Type": "application/octet-stream",
        "X-PreStore-Filename": "demo.cube",
        "Content-Length": String(file.length),
      },
      body: file,
    }),
  );
  assert.equal(upload.status, 200);
  const { path } = await upload.json();
  const submission = await call(
    {
      action: "sellerProduct",
      name: "Test LUT",
      description: "An original look for outdoor footage.",
      tool: "dr",
      kind: "LUTs",
      price: 99,
      rights: true,
      file: path,
    },
    cookie,
  );
  assert.equal(submission.products[0].status, "pending");
  const publish = {
    action: "adminProduct",
    product: submission.product,
    status: "approved",
  };
  await call(publish, cookie, 403);
  const admin = randomUUID();
  await database(async (db) => {
    assert.equal(sellerCanAcceptPayments(db, state.user.id), false);
    assert.equal(
      db
        .prepare("SELECT active FROM products WHERE id=?")
        .get(submission.product).active,
      0,
    );
    db.prepare(
      "INSERT INTO users(id,email,name,role) VALUES(?,'owner@example.test','Owner','admin')",
    ).run(admin);
    db.prepare("INSERT INTO sessions VALUES(?,?,?)").run(
      digest("owner-test"),
      admin,
      Date.now() + 60000,
    );
    db.prepare("DELETE FROM attempts").run();
  });
  await call(publish, "__Host-rk_sid=owner-test", 409);
  assert.equal(
    (await studio(req({ action: "logout" }, cookie, {}, "studio"))).status,
    200,
  );
  assert.equal((await call(null, cookie)).user, null);
  const again = await call(null, await login(address, "New name"));
  assert.equal(again.seller.sellerId, state.seller.sellerId);
  assert.equal(again.seller.brand, "My Edits");
  assert.equal(again.products[0].id, submission.product);
});

test("Indian SMS format is canonical, optional brand stays private and the same number reuses its ID", async (t) => {
  fixture(t);
  const cookie = await login("98765 43210");
  const first = await call(null, cookie);
  assert.equal(first.user.email, mobile);
  assert.match(first.seller.brand, /^Creator [A-F0-9]{6}$/);
  await call(requestCode(address), cookie, 403);
  await call(requestCode("+91 98765-43210"), "", 429);
  await database(async (db) => db.prepare("DELETE FROM attempts").run());
  const again = await call(null, await login(mobile));
  assert.equal(first.seller.sellerId, again.seller.sellerId);
  assert.equal(first.user.id, again.user.id);
});

test("wrong codes exhaust attempts, expired and replaced challenges cannot be redeemed", async (t) => {
  const fake = fixture(t);
  const { challenge } = await call(requestCode(address));
  for (let i = 0; i < 5; i++)
    await call(proof(address, challenge, { code: "000000" }), "", 400);
  await call(proof(address, challenge), "", 429);
  assert.equal(fake.checked, 5);
  await database(async (db) => db.prepare("DELETE FROM attempts").run());
  const next = await call(requestCode(address));
  await call(proof(address, challenge), "", 400);
  await database(async (db) =>
    db.prepare("UPDATE seller_otp_challenges SET expires=1").run(),
  );
  await call(proof(address, next.challenge), "", 400);
  assert.equal(fake.checked, 5);
});

test("a provider must confirm the same service, destination, channel and verification", async (t) => {
  const fake = fixture(t);
  const { challenge } = await call(requestCode(address));
  for (const override of [
    { to: mobile },
    { service_sid: "VA" + "b".repeat(32) },
    { channel: "sms" },
    { sid: "VE" + "c".repeat(32) },
  ]) {
    fake.override = override;
    await call(proof(address, challenge), "", 503);
  }
  await database(async (db) =>
    assert.equal(db.prepare("SELECT COUNT(*) n FROM users").get().n, 0),
  );
});

test("verification preserves existing password and brand, grants pending access to that session only", async (t) => {
  fixture(t);
  const original = await seed();
  const current = await login(address, "Different Brand");
  const { seller, user } = await call(null, current);
  assert.equal(seller.sellerId, "PS-EXISTING");
  assert.equal(seller.brand, "My Store");
  assert.equal(user.canUpload, true);
  assert.equal((await call(null, original)).user.canUpload, false);
  await database(async (db) => {
    assert.equal(
      db.prepare("SELECT password FROM users WHERE id=?").get(user.id).password,
      "unchanged",
    );
    db.prepare("UPDATE sellers SET status='suspended'").run();
  });
  assert.equal((await call(null, current)).user.canUpload, false);
  await call(
    { action: "sellerUpload", name: "file.cube", size: 10 },
    current,
    403,
  );
});

for (const [name, args] of [
  ["admin", ["admin", 1, null, false]],
  ["disabled", ["client", 0]],
  ["invite", ["client", 1, null, true, "invite"]],
  ["private project client", ["client", 1, null, false]],
  ["rejected", ["client", 1, "rejected"]],
  ["suspended", ["client", 1, "suspended"]],
]) {
  test("seller OTP cannot unlock this " + name + " account", async (t) => {
    fixture(t);
    await seed(...args);
    const { challenge } = await call(requestCode(address));
    await call(proof(address, challenge), "", 403);
    await database(async (db) =>
      assert.equal(
        db.prepare("SELECT COUNT(*) n FROM seller_otp_sessions").get().n,
        0,
      ),
    );
  });
}
