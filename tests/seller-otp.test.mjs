import { exampleZip } from "./archive-fixture.mjs";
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
import { experience } from "../src/server/store-experience.ts";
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
        objects.set(url.pathname, Buffer.from(init.body));
      assert.ok(objects.has(url.pathname));
      assert.equal(init.redirect, "error");
      return new Response(init.method === "GET" ? objects.get(url.pathname) : null, {
        headers: { "Content-Length": String(objects.get(url.pathname).length), "Content-Type": "application/octet-stream" },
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

test("only verified phones receive a durable, distinct public ID and publishing access", async (t) => {
  const fake = fixture(t);
  process.env.PRESTORE_SMS_TRIAL = "1";
  const publicState = await call();
  assert.equal(publicState.smsTrial, true);
  assert.ok(!JSON.stringify(publicState).includes(mobile));
  const { challenge } = await call(requestCode(mobile));
  await call(proof(mobile, challenge, { code: "000000" }), "", 400);
  await database(async (db) =>
    assert.equal(db.prepare("SELECT COUNT(*) n FROM sellers").get().n, 0),
  );
  const { cookie } = await call(proof(mobile, challenge));
  const state = await call(null, cookie);
  const assigned = state.seller.sellerId;
  assert.match(assigned, /^PS-[A-F0-9]{12}$/);
  assert.equal(state.user.canPublish, true);
  assert.equal(state.seller.status, "pending");
  assert.equal(state.user.canUpload, true);
  assert.equal(state.user.role, "client");
  const other = await call(null, await login(address));
  assert.notEqual(other.seller.sellerId, assigned);
  const second = await call(null, await login("+919876543211"));
  assert.notEqual(second.seller.sellerId, assigned);
  assert.equal((await call(null, cookie)).seller.sellerId, assigned);
  fake.denied = true;
  await call(requestCode("+919876543212"), "", 422);
});

test("email verification gives upload and AI access and keeps old review submissions private", async (t) => {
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
  const file = Buffer.from('TITLE "Local Test"\nLUT_3D_SIZE 2\n0 0 0\n1 0 0\n0 1 0\n1 1 0\n0 0 1\n1 0 1\n0 1 1\n1 1 1\n');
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
  assert.equal(submission.published, false);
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
  assert.equal((await call(null, original)).user.canPublish, false);
  await database(async (db) => {
    assert.equal(
      db.prepare("SELECT password FROM users WHERE id=?").get(user.id).password,
      "unchanged",
    );
    db.prepare("UPDATE sellers SET status='suspended'").run();
  });
  assert.equal((await call(null, current)).user.canUpload, false);
  assert.equal((await call(null, current)).user.canPublish, false);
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
    await database(async (db) => db.prepare("DELETE FROM attempts").run());
    const app = await call(appStart(address));
    await call(appProof(address, app.challenge), "", 403);
    await database(async (db) =>
      assert.equal(
        db.prepare("SELECT COUNT(*) n FROM seller_otp_sessions").get().n,
        0,
      ),
    );
  });
}

async function prepareListing(cookie, archive = false) {
  const file = archive ? exampleZip() : Buffer.from('TITLE "Private test file"\nLUT_3D_SIZE 2\n0 0 0\n1 0 0\n0 1 0\n1 1 0\n0 0 1\n1 0 1\n0 1 1\n1 1 1\n');
  const upload = await marketplace(new Request(origin + "/api/marketplace", {
    method: "POST",
    headers: {
      Origin: origin, Cookie: cookie, "X-PreStore-Marketplace": "1",
      "Content-Type": "application/octet-stream", "X-PreStore-Filename": archive ? "pack.zip" : "private.cube",
      "Content-Length": String(file.length),
    },
    body: file,
  }));
  assert.equal(upload.status, 200);
  return {
    action: "sellerProduct", name: "Golden Hour LUT", description: "Warm outdoor footage with balanced skin tones.",
    tool: "dr", kind: "LUTs", price: 99, rights: true, file: (await upload.json()).path, publishNow: true,
  };
}
test("Verified sellers still need owner review for archives", async t => {
  fixture(t);
  const cookie = await login(address, "Test Creator");
  const listing = await prepareListing(cookie, true);
  const result = await call(listing, cookie);
  assert.equal(result.published, false);
  assert.equal(result.products[0].status, "pending");
  assert.equal((await catalog()).products.length, 0);
});
async function catalog() {
  const response = await studio(new Request(origin + "/api/studio?catalog=1"));
  assert.equal(response.status, 200);
  return response.json();
}
async function publicPage(query, status = 200) {
  const response = await experience(new Request(origin + "/api/experience?" + query));
  assert.equal(response.status, status);
  return response.json();
}

for (const contact of [address, mobile]) {
  test((contact === mobile ? "SMS" : "Email") + " OTP publishes the new listing, withholds the file and permits withdrawal", async (t) => {
    fixture(t);
    const cookie = await login(contact, "Golden Creator");
    const { user, seller } = await call(null, cookie);
    assert.equal(user.canPublish, true);
    const shop = "seller=" + seller.sellerId;
    await publicPage(shop, 404);
    const privateItem = await prepareListing(cookie);
    await call({ ...privateItem, publishNow: false }, cookie);
    assert.equal((await catalog()).products.length, 0);
    const listing = await prepareListing(cookie);
    await call({ ...listing, rights: false }, cookie, 400);
    const created = await call(listing, cookie);
    assert.equal(created.published, true);
    assert.equal(created.seller.status, "pending");
    assert.equal(created.products.find(p => p.id === created.product).active, 1);
    assert.equal(created.products.filter(p => p.status === "pending").length, 1);
    await call(listing, cookie, 409);
    const cat = await catalog();
    assert.equal(cat.sellerCheckoutEnabled, false);
    assert.equal(cat.products.length, 1);
    assert.equal(cat.products[0].id, created.product);
    assert.equal(cat.products[0].sellerPaymentReady, 0);
    assert.equal(cat.products[0].sellerName, "Golden Creator");
    const profile = await publicPage(shop);
    assert.equal(profile.seller.reviewStatus, "OTP verified");
    assert.equal(profile.products.length, 1);
    assert.equal(profile.products[0].id, created.product);
    assert.equal((await publicPage("product=" + created.product)).canReview, false);
    for (const body of [cat, profile]) {
      const raw = JSON.stringify(body);
      for (const secret of [contact, listing.file, privateItem.file, "private.cube", "b2:assets/", "providerReference"])
        assert.equal(raw.includes(secret), false);
    }
    assert.equal(await database(async db => sellerCanAcceptPayments(db,user.id)), false);
    await call({ action:"sellerWithdraw", product:created.product }, cookie);
    assert.equal((await catalog()).products.length, 0);
    await publicPage(shop, 404);
    await publicPage("product=" + created.product, 404);
  });
}

test("approved password accounts cannot forge OTP publishing and moderation hides direct listings", async t => {
  fixture(t);
  const password = await seed("client", 1, "approved");
  const input = await prepareListing(password);
  await call({ ...input, canPublish: true }, password, 403);
  const verified = await login(address);
  await call(input, password, 403);
  const created = await call(input, verified);
  assert.equal(created.published, true);
  assert.equal((await catalog()).products.length, 1);
  await database(async db => {
    db.prepare("UPDATE sellers SET status='suspended'").run();
  });
  assert.equal((await catalog()).products.length, 0);
  await publicPage("product=" + created.product, 404);
  await call(input, verified, 403);
  await database(async db => {
    db.prepare("UPDATE sellers SET status='pending'").run();
    db.prepare("UPDATE seller_otp_access SET restricted=1").run();
  });
  assert.equal((await catalog()).products.length, 0);
  assert.equal((await call(null, verified)).user.canPublish, false);
});

const appStart = (contact) => ({ ...requestCode(contact), purpose: "account" });
const appProof = (contact, challenge) => proof(contact, challenge, { purpose: "account" });
const appRequest = (body, cookie = "") => studio(req(body, cookie, {}, "studio"));

test("app login lists configured methods without account data and respects trial settings", async (t) => {
  fixture(t);
  const methods = async () => {
    const response = await marketplace(req(null, "", {}, "marketplace?login=1"));
    assert.equal(response.status, 200);
    assert.match(response.headers.get("cache-control"), /no-store/);
    return response.json();
  };
  assert.deepEqual(await methods(), { otpChannels: ["email", "sms"], smsTrial: false });
  process.env.PRESTORE_OTP_CHANNELS = "sms";
  process.env.PRESTORE_SMS_TRIAL = "1";
  assert.deepEqual(await methods(), { otpChannels: ["sms"], smsTrial: true });
  delete process.env.TWILIO_API_KEY_SECRET;
  assert.deepEqual((await methods()).otpChannels, []);
});

test("app OTP shares a private account with Studio, with one optional step to start selling", async (t) => {
  const provider = fixture(t);
  const { challenge } = await call(appStart(mobile));
  await call(requestCode(mobile), "", 429);
  await call(proof(mobile, challenge), "", 400);
  assert.equal(provider.checked, 0);
  const { cookie } = await call(appProof(mobile, challenge));
  const account = await call(null, cookie);
  assert.equal(account.seller, null);
  assert.equal(account.user.canCreateSeller, true);
  assert.equal(account.user.canPublish, false);
  assert.equal(account.user.canUpload, false);
  const { workspace } = await (await appRequest(null, cookie)).json();
  assert.equal(workspace.user.id, account.user.id);
  assert.equal(workspace.user.email, mobile);
  await call(appProof(mobile, challenge), "", 400);
  const open = { action: "openSeller", brand: "My Studio" };
  await call(open, "", 401);
  const seller = await call(open, cookie);
  assert.equal(seller.user.id, workspace.user.id);
  assert.equal(seller.seller.brand, open.brand);
  assert.match(seller.seller.sellerId, /^PS-[A-F0-9]{12}$/);
  assert.equal(seller.user.canCreateSeller, false);
  assert.equal(seller.user.canPublish, true);
  assert.equal(seller.user.canUpload, true);
  await call(open, cookie, 403);
  assert.equal(provider.sent, 1);
  assert.equal(provider.checked, 1);
  assert.equal((await appRequest({ action: "logout" }, cookie)).status, 200);
  assert.equal((await call(null, cookie)).user, null);
  assert.equal((await appRequest(null, cookie)).status, 401);
});

test("signing into the app with the same number restores the original seller ID and uploads", async (t) => {
  fixture(t);
  const previous = await call(null, await login(mobile, "Original Studio"));
  await database(async (db) => db.prepare("DELETE FROM attempts").run());
  const { challenge } = await call(appStart("98765 43210"));
  const { cookie } = await call(appProof(mobile, challenge));
  const current = await call(null, cookie);
  assert.equal(current.user.id, previous.user.id);
  assert.equal(current.seller.sellerId, previous.seller.sellerId);
  assert.equal(current.seller.brand, "Original Studio");
  assert.equal(current.user.canUpload, true);
  assert.equal(current.user.canPublish, true);
  assert.equal(current.user.canCreateSeller, false);
  const { workspace } = await (await appRequest(null, cookie)).json();
  assert.equal(workspace.user.id, previous.user.id);
  await database(async (db) => {
    assert.equal(db.prepare("SELECT COUNT(*) n FROM sellers").get().n, 1);
    assert.equal(db.prepare("SELECT COUNT(*) n FROM users").get().n, 1);
  });
});

test("password signup works without payments, retains one account and cannot claim OTP privileges", async (t) => {
  const provider = fixture(t);
  const credentials = { email: address, password: randomBytes(16).toString("hex") };
  const signup = { action: "register", name: "New member", programme: "app", ...credentials };
  const response = await appRequest(signup);
  assert.equal(response.status, 200);
  const cookie = response.headers.get("set-cookie").split(";")[0];
  const before = await call(null, cookie);
  assert.equal(before.seller, null);
  assert.equal(before.user.canCreateSeller, false);
  await call({ action: "openSeller" }, cookie, 403);
  await appRequest({ action: "logout" }, cookie);
  assert.equal((await appRequest(signup)).status, 409);
  const login = await appRequest({ action: "login", ...credentials });
  assert.equal(login.status, 200);
  const restored = await call(null, login.headers.get("set-cookie").split(";")[0]);
  assert.equal(restored.user.id, before.user.id);
  assert.equal(restored.user.canPublish, false);
  assert.equal(provider.sent, 0);
});

// A 160x160 solid-colour baseline JPEG, as produced by the photo cropper.
const avatar = "/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAUDBAQEAwUEBAQFBQUGBwwIBwcHBw8LCwkMEQ8SEhEPERETFhwXExQaFRERGCEYGh0dHx8fExciJCIeJBweHx7/2wBDAQUFBQcGBw4ICA4eFBEUHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh7/wAARCACgAKADASIAAhEBAxEB/8QAFQABAQAAAAAAAAAAAAAAAAAAAAb/xAAUEAEAAAAAAAAAAAAAAAAAAAAA/8QAFgEBAQEAAAAAAAAAAAAAAAAAAAMH/8QAFBEBAAAAAAAAAAAAAAAAAAAAAP/aAAwDAQACEQMRAD8AiQG4IgAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAP/9k=";
function profileEdit({ sellerId, updated }, changes = {}) {
  return { action: "sellerProfile", sellerId, updated, brand: "New Studio", bio: "LUTs for creators", avatar, ...changes };
}

test("A seller can save, replace and clear a public profile across app, shop and catalog", async (t) => {
  fixture(t);
  const cookie = await login(mobile, "Original Shop");
  const before = await call(null, cookie);
  const { sellerId } = before.seller;
  const shop = "seller=" + sellerId;
  assert.equal(before.seller.canEdit, true);
  assert.equal(before.seller.isPublic, false);
  const edit = profileEdit(before.seller, { brand: "  रंग Studio  ", bio: "  फ़िल्म लुक\nCinematic LUTs " });
  const saved = await call(edit, cookie);
  assert.equal(saved.seller.brand, "रंग Studio");
  assert.equal(saved.seller.bio, "फ़िल्म लुक\nCinematic LUTs");
  assert.equal(saved.seller.avatar, avatar);
  assert.equal(saved.seller.status, "pending");
  assert.equal(saved.seller.sellerId, sellerId);
  assert.ok(saved.seller.updated > before.seller.updated);
  assert.deepEqual(saved.user, before.user);
  await publicPage(shop, 404);

  const app = await (await studio(req(null, cookie, {}, "studio"))).json();
  assert.equal(app.workspace.sellerProfile.brand, saved.seller.brand);
  assert.equal(app.workspace.sellerProfile.avatar, avatar);
  assert.equal(app.workspace.user.name, before.user.name);
  const published = await call(await prepareListing(cookie), cookie);
  assert.equal(published.seller.isPublic, true);
  const next = await call(profileEdit(published.seller), cookie);
  assert.equal(next.products[0].id, published.product);
  assert.equal((await catalog()).products[0].sellerName, "New Studio");
  const page = await publicPage(shop);
  assert.equal(page.seller.avatar, avatar);
  assert.equal(page.seller.brand, "New Studio");
  assert.equal(page.seller.bio, "LUTs for creators");
  assert.equal(page.seller.reviewStatus, "OTP verified");
  assert.equal(Object.hasOwn(page.seller, "note"), false);
  assert.equal(JSON.stringify(page).includes(mobile), false);
  await call(edit, cookie, 409);
  assert.equal((await call(null, cookie)).seller.bio, "LUTs for creators");
  await call(profileEdit(next.seller, { bio: "", avatar: "" }), cookie);
  const cleared = await publicPage(shop);
  assert.equal(cleared.seller.bio, "");
  assert.equal(cleared.seller.avatar, "");
  await call({ action: "sellerWithdraw", product: published.product }, cookie);
  assert.equal((await call(null, cookie)).seller.isPublic, false);
  await publicPage(shop, 404);
});

test("Seller edits are tied to the signed-in seller and cannot change status or publish privileges", async (t) => {
  fixture(t);
  const first = await login(mobile, "First Shop");
  const second = await login(address, "Second Shop");
  const { seller, user } = await call(null, first);
  const other = (await call(null, second)).seller;
  const edit = profileEdit(seller);
  await call(edit, "", 401);
  await call(edit, first, 403, { Origin: "https://other.example.test" });
  await call(edit, first, 403, { "X-PreStore-Marketplace": "" });
  await call({ ...edit, updated: other.updated }, second, 409);
  for (const invalid of [
    { person: user.id }, { status: "approved" }, { role: "admin" }, { canPublish: true },
    { brand: "  x " }, { brand: "a".repeat(66) }, { brand: "shop\nname" },
    { bio: "a".repeat(501) }, { avatar: "https://example.test/image" },
    { avatar: Buffer.from("<svg/>").toString("base64") }, { avatar: avatar.slice(0, -16) },
    { avatar: "a".repeat(16004) }
  ]) await call({ ...edit, ...invalid }, first, 400);
  const wrongSize = Buffer.from(avatar, "base64");
  wrongSize.writeUInt16BE(4000, wrongSize.indexOf(Buffer.from([0xff, 0xc0])) + 5);
  await call({ ...edit, avatar: wrongSize.toString("base64") }, first, 400);
  assert.deepEqual((await call(null, first)).seller, seller);
  assert.deepEqual((await call(null, second)).seller, other);
  for (const status of ["suspended", "rejected"]) {
    await database(async db => db.prepare("UPDATE sellers SET status=? WHERE person=?").run(status, user.id));
    assert.equal((await call(null, first)).seller.canEdit, false);
    await call(edit, first, 403);
  }
});

test("Public bio stays separate from the private seller application and editing does not approve it", async (t) => {
  fixture(t);
  const cookie = await seed();
  await database(async db => db.prepare("UPDATE sellers SET sellerId='PS-000000000001'").run());
  const { seller } = await call(null, cookie);
  assert.equal(seller.bio, "");
  const edit = profileEdit(seller, { bio: "My public store", avatar: "" });
  const saved = await call(edit, cookie);
  assert.equal(saved.seller.isPublic, false);
  assert.equal(saved.user.canPublish, false);
  assert.equal(saved.user.canUpload, false);
  await publicPage("seller=" + seller.sellerId, 404);
  await database(async db => {
    assert.equal(db.prepare("SELECT bio FROM sellers").get().bio, "My bio");
    db.prepare("UPDATE sellers SET status='approved'").run();
  });
  const page = await publicPage("seller=" + seller.sellerId);
  assert.equal(page.seller.bio, "My public store");
  await call(profileEdit(saved.seller, { bio: "", avatar: "" }), cookie);
  assert.equal((await publicPage("seller=" + seller.sellerId)).seller.bio, "");
});

test("Approved sellers retain their legacy bio until edited, and a suspended account cannot reuse a draft", async (t) => {
  fixture(t);
  const cookie = await seed("client", 1, "approved");
  const { seller } = await call(null, cookie);
  assert.equal(seller.bio, "My bio");
  const saved = await call(profileEdit(seller), cookie);
  assert.equal(saved.user.canPublish, false);
  assert.equal(saved.user.canUpload, true);
  await database(async db => db.prepare("UPDATE sellers SET status='suspended'").run());
  await call(profileEdit(saved.seller), cookie, 403);
});

// The same baseline JPEG format as the editor, cropped to a 3:1 cover.
const coverJPEG = "/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAQDAwQDAwQEAwQFBAQFBgoHBgYGBg0JCggKDw0QEA8NDw4RExgUERIXEg4PFRwVFxkZGxsbEBQdHx0aHxgaGxr/2wBDAQQFBQYFBgwHBwwaEQ8RGhoaGhoaGhoaGhoaGhoaGhoaGhoaGhoaGhoaGhoaGhoaGhoaGhoaGhoaGhoaGhoaGhr/wAARCAEAAwADASIAAhEBAxEB/8QAFQABAQAAAAAAAAAAAAAAAAAAAAb/xAAUEAEAAAAAAAAAAAAAAAAAAAAA/8QAFgEBAQEAAAAAAAAAAAAAAAAAAAYH/8QAFBEBAAAAAAAAAAAAAAAAAAAAAP/aAAwDAQACEQMRAD8AgwGrKAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAB/9k=";

async function shopRequest(path, cookie, body = null, status = 200, headers = {}) {
  const reply = await experience(req(body, cookie, {
    "X-PreStore-Experience": "1", ...headers,
  }, "experience" + path));
  const data = await reply.json();
  assert.equal(reply.status, status, data.error);
  assert.match(reply.headers.get("cache-control"), /no-store/);
  return data;
}

test("Covers, normalized social links and unique handles survive a rename and legacy profile saves", async (t) => {
  fixture(t);
  const owner = await login(mobile, "Creator One");
  const other = await login(address, "Creator Two");
  const {seller} = await call(null, owner);
  const second = (await call(null, other)).seller;
  assert.equal(seller.username, "creator_" + seller.sellerId.slice(3).toLowerCase());
  assert.notEqual(seller.username, second.username);
  const saved = (await call(profileEdit(seller, {
    username: "@Light_Studio", banner: coverJPEG,
    instagram: "https://www.instagram.com/RK.Edits/?igsh=private",
    youtube: "https://m.youtube.com/@KeerEdits?si=private",
  }), owner)).seller;
  assert.equal(saved.username, "light_studio");
  assert.equal(saved.banner, coverJPEG);
  assert.equal(saved.instagram, "https://www.instagram.com/rk.edits/");
  assert.equal(saved.youtube, "https://www.youtube.com/@KeerEdits");
  const handle = "?seller=%40Light_STUDIO";
  const own = await shopRequest(handle, owner);
  assert.ok(own.owner);
  assert.equal(own.seller.isPublic, false);
  assert.equal(own.seller.reviewStatus,"");
  assert.equal(own.seller.productCount, 0);
  await shopRequest(handle, "", null, 404);
  await shopRequest(handle, other, null, 404);
  const duplicate = await call(profileEdit(second, {username:"LIGHT_studio"}), other, 409);
  assert.match(duplicate.error,/taken/);
  assert.deepEqual((await call(null,other)).seller,second);

  const again = (await call(profileEdit(saved,{brand:"Renamed brand"}), owner)).seller;
  assert.equal(again.username, saved.username);
  assert.equal(again.banner, saved.banner);
  assert.equal(again.youtube, saved.youtube);
  await call(await prepareListing(owner), owner);
  const live = await shopRequest(handle,"");
  assert.equal(live.seller.isPublic,true);
  assert.equal(live.seller.productCount,1);
  assert.equal(live.seller.instagram,saved.instagram);
  assert.equal(live.seller.banner, coverJPEG);
  assert.equal(live.seller.avatar, avatar);
  assert.equal(live.seller.sellerId, seller.sellerId);
  assert.equal(live.signedIn,false);
  assert.equal(live.owner,false);
  for (const secret of ["private.cube", "igsh=", "si=private", mobile, "person", "note", "b2:assets/"])
    assert.equal(JSON.stringify(live).includes(secret),false);
  await call(profileEdit(again,{username:"newbrand",banner:"",instagram:"",youtube:""}),owner);
  await shopRequest(handle,"",null,404);
  const stable = await publicPage("seller="+seller.sellerId);
  assert.equal(stable.seller.username,"newbrand");
  assert.equal(stable.seller.banner,"");
  assert.equal(stable.seller.instagram,"");
  assert.equal(stable.seller.youtube,"");
});

test("Invalid links, reserved handles, mis-sized covers and unexpected fields never alter the shop", async t => {
  fixture(t);
  const owner=await login(mobile,"Wave Studio");
  const {seller}=await call(null,owner);
  for (const invalid of [
    {username:"x"}, {username:"admin"}, {username:"@PreStore"}, {username:"creator_aabbcc001122"},
    {username:"name/../name"}, {username:"a".repeat(25)}, {followers:9999}, {productCount:41},
    {instagram:"javascript:alert(1)"},{instagram:"https://instagram.com.evil.test/real"},
    {instagram:"https://example.test@instagram.com/real"}, {instagram:"https://instagram.com/reel/1"},
    {youtube:"https://www.youtube.com/redirect?q=malicious"}, {youtube:"https://evil.test/@creator"},
    {youtube:"https://youtube.com/@creator%2Fevil"}, {youtube:"data:text/html,evil"},
    {banner:avatar},{avatar:coverJPEG},{banner:coverJPEG.slice(0,-32)},{banner:"a".repeat(64001)}
  ]) await call(profileEdit(seller,invalid),owner,400);
  await call(profileEdit(seller,{banner:"a".repeat(88000)}),owner,413);
  await call({action:"openSeller",brand:"a".repeat(24000)},owner,413);
  assert.deepEqual((await call(null,owner)).seller,seller);
  const ok=await call(profileEdit(seller,{instagram:"@shot.by.rk",youtube:"@RK_Studio"}),owner);
  assert.equal(ok.seller.instagram,"https://www.instagram.com/shot.by.rk/");
  assert.equal(ok.seller.youtube,"https://www.youtube.com/@RK_Studio");
});

test("Following is authenticated, private, idempotent and uses live product visibility", async t=>{
  fixture(t);
  const owner=await login(mobile,"Lens Lab");
  const buyer=await login(address,"Creator Two");
  const {seller,user}=await call(null,owner);
  const {sellerId}=seller;
  const path="?seller="+sellerId;
  const follow={action:"follow",sellerId,following:true};
  await shopRequest("",buyer,follow,404);
  await shopRequest("?following=1","",null,401);
  await call({...await prepareListing(owner),publishNow:false},owner);
  const listed=await call(await prepareListing(owner),owner);
  const buyerView=await shopRequest(path,buyer);
  assert.equal(buyerView.following,false);
  assert.equal(buyerView.owner,false);
  assert.equal(buyerView.seller.productCount,1);
  assert.equal(listed.seller.productCount,1);
  assert.equal(buyerView.products[0].id,listed.product);
  await shopRequest("","",follow,401);
  await shopRequest("",owner,follow,403);
  await shopRequest("",buyer,follow,403,{Origin:"https://other.example.test"});
  await shopRequest("",buyer,follow,403,{"X-PreStore-Experience":""});
  await shopRequest("",buyer,{...follow,follower:user.id},400);
  await shopRequest("",buyer,{...follow,following:"true"},400);
  for(let i=0;i<2;i++)
    assert.deepEqual(await shopRequest("",buyer,follow),{followers:1,following:true});
  assert.equal((await shopRequest(path,buyer)).following,true);
  assert.equal((await shopRequest(path,owner)).following,false);
  assert.equal((await publicPage("seller="+sellerId)).following,false);
  assert.equal((await call(null,owner)).seller.followers,1);
  assert.equal((await shopRequest("?following=1",owner)).shops.length,0);
  const renamed=(await call(profileEdit(listed.seller,{username:"lens_lab"}),owner)).seller;
  assert.equal(renamed.followers,1);
  assert.deepEqual((await shopRequest("?following=1",buyer)).shops,[{sellerId,brand:renamed.brand,username:"lens_lab"}]);
  assert.equal((await shopRequest("?seller=@lens_lab",buyer)).following,true);
  for(let i=0;i<2;i++)
    assert.deepEqual(await shopRequest("",buyer,{...follow,following:false}),{followers:0,following:false});
  assert.equal((await shopRequest("?following=1",buyer)).shops.length,0);
  await shopRequest("",buyer,follow);
  await call({action:"sellerWithdraw",product:listed.product},owner);
  await shopRequest(path,buyer,null,404);
  await shopRequest("",buyer,follow,404);
  assert.equal((await shopRequest("?following=1",buyer)).shops.length,0);
  assert.equal((await shopRequest(path,owner)).products.length,0);
  await database(async db=>db.prepare("UPDATE sellers SET status='suspended' WHERE person=?").run(user.id));
  await shopRequest(path,owner,null,404);
});
