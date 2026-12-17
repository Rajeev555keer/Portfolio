import { test } from "node:test";
import assert from "node:assert/strict";
import { generateKeyPairSync, randomUUID, randomBytes } from "node:crypto";
import { mkdtempSync, rmSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { SignJWT } from "jose";
import { studio } from "../src/server/studio.ts";
import { marketplace } from "../src/server/marketplace.ts";
import { database } from "../src/server/studio-db.ts";
import { digest } from "../src/server/studio-auth.ts";

const origin = "https://prestore.example.test";
const clientId = "123456789001-prestorefixture.apps.googleusercontent.com";
const keys = generateKeyPairSync("rsa", { modulusLength: 2048 });
const address = "prestore.test.user@gmail.com";
const subject = "123456789001122334455";
const issuer = "https://accounts.google.com";
const publicKey = {
  ...keys.publicKey.export({ format: "jwk" }),
  kid: "fixture",
  use: "sig",
  alg: "RS256",
};
function fixture(t) {
  assert.ok(!process.env.VERCEL && process.env.NODE_ENV !== "production");
  const dir = mkdtempSync(join(tmpdir(), "ps-google-test-"));
  const options = {
    RK_STUDIO_TEST_FILE: join(dir, "db.sqlite"),
    PRESTORE_DB_PROVIDER: "fixture",
    PRESTORE_GOOGLE_CLIENT_ID: clientId,
    PRESTORE_GOOGLE_ORIGIN: origin,
  };
  const original = { ...process.env };
  Object.assign(process.env, options);
  t.after(() => {
    for (const key of Object.keys(options)) {
      if (original[key] === undefined) delete process.env[key];
      else process.env[key] = original[key];
    }
    rmSync(dir, { recursive: true, force: true });
  });
  t.mock.method(globalThis, "fetch", async (url, init) => {
    assert.equal(url, "https://www.googleapis.com/oauth2/v3/certs");
    assert.equal(init.redirect, "error");
    return Response.json(
      { keys: [publicKey] },
      { headers: { "cache-control": "public, max-age=0" } },
    );
  });
}
function request(body, cookie = "", headers = {}, path = "studio") {
  return new Request(origin + "/api/" + path, {
    method: body ? "POST" : "GET",
    headers: {
      "Content-Type": "application/json",
      "X-RK-Studio": "1",
      Origin: origin,
      Cookie: cookie,
      ...headers,
    },
    body: body ? JSON.stringify(body) : undefined,
  });
}
const call = (body, cookie = "", headers = {}) => studio(request(body, cookie, headers));
const sid = (r) => r.headers.get("set-cookie")?.split(";")[0];
const config = async () => (await marketplace(request(null, "", {}, "marketplace?login=1"))).json();
async function start(purpose = "login", session = "") {
  const r = await call({ action: "googleStart", purpose }, session);
  assert.equal(r.status, 200);
  assert.match(r.headers.get("cache-control"), /no-store/);
  assert.match(
    r.headers.get("set-cookie"),
    /^__Host-ps_google=.*HttpOnly; SameSite=Lax; Max-Age=1800; Secure$/,
  );
  const c = await r.json();
  assert.equal(c.clientId, clientId);
  return { ...c, purpose, cookie: [session, sid(r)].filter(Boolean).join("; ") };
}
async function credential(c, changes = {}, key = keys.privateKey) {
  const now = Math.floor(Date.now() / 1000);
  return new SignJWT({
    aud: clientId,
    sub: subject,
    email: address,
    email_verified: true,
    iss: issuer,
    nonce: c.nonce,
    name: "Original",
    iat: now - 1,
    exp: now + 3600,
    ...changes,
  })
    .setProtectedHeader({ alg: "RS256", kid: "fixture" })
    .sign(key);
}
async function finish(c, changes = {}, options = {}) {
  return call(
    {
      action: "googleLogin",
      purpose: c.purpose,
      challenge: c.challenge,
      credential: await credential(c, changes, options.key),
    },
    c.cookie,
    options.headers,
  );
}
async function member(email, otp = false, role = "client") {
  const token = randomBytes(32).toString("base64url"),
    id = randomUUID();
  await database(async (db) => {
    db.prepare("INSERT INTO users(id,email,name,role,joined) VALUES(?,?,'Owner',?,1)").run(
      id,
      email,
      role,
    );
    db.prepare("INSERT INTO shoppers(person) VALUES(?)").run(id);
    db.prepare("INSERT INTO sessions VALUES(?,?,?)").run(digest(token), id, Date.now() + 600000);
    if (otp) {
      db.prepare("INSERT INTO seller_otp_access(person,channel,verifiedAt) VALUES(?,'sms',1)").run(
        id,
      );
      db.prepare("INSERT INTO seller_otp_sessions VALUES(?)").run(digest(token));
      db.prepare(
        "INSERT INTO sellers(person,sellerId,brand,bio,status,created,updated) VALUES(?,'PS-SAVED','Original shop','','pending',1,1)",
      ).run(id);
    }
  });
  return { id, session: "__Host-rk_sid=" + token };
}

test("Google sign-in stays hidden until its own web client and origin are configured", async (t) => {
  fixture(t);
  assert.equal((await config()).googleEnabled, true);
  assert.equal(
    (
      await call({ action: "googleStart", purpose: "login" }, "", {
        Origin: "https://other.example.test",
      })
    ).status,
    403,
  );
  process.env.PRESTORE_GOOGLE_ORIGIN = "https://other.example.test";
  assert.equal((await config()).googleEnabled, undefined);
  delete process.env.PRESTORE_GOOGLE_CLIENT_ID;
  assert.equal((await call({ action: "googleStart", purpose: "login" })).status, 503);
});
test("Google creates one customer, restores their studio after logout and does not grant seller OTP", async (t) => {
  fixture(t);
  const c = await start(),
    r = await finish(c);
  assert.equal(r.status, 200);
  assert.deepEqual(await r.json(), { ok: true });
  assert.match(
    r.headers.get("set-cookie"),
    /^__Host-rk_sid=.*HttpOnly; SameSite=Lax; Max-Age=604800; Secure$/,
  );
  const session = sid(r);
  const { workspace } = await (await call(null, session)).json();
  assert.equal(workspace.googleLinked, true);
  assert.equal(workspace.user.role, "client");
  assert.equal(workspace.user.email, address);
  const market = await (await marketplace(request(null, session, {}, "marketplace"))).json();
  assert.equal(market.seller, null);
  assert.equal(market.user.canPublish, false);
  assert.equal(market.user.canCreateSeller, false);
  assert.equal((await finish(c)).status, 401);
  await call({ action: "logout" }, session);
  assert.equal((await call(null, session)).status, 401);
  const after = await finish(await start());
  const restored = await (await call(null, sid(after))).json();
  assert.equal(restored.workspace.user.id, workspace.user.id);
  await database(async (db) => {
    assert.equal(db.prepare("SELECT COUNT(*) n FROM users").get().n, 1);
    assert.equal(
      db.prepare("SELECT subject FROM google_accounts").get().subject,
      digest("google:" + subject),
    );
    db.prepare("UPDATE users SET enabled=0").run();
  });
  assert.equal((await finish(await start())).status, 403);
});
test("Google requires a valid signature, issuer, audience, verified address and browser-bound, single-use proof", async (t) => {
  fixture(t);
  const c = await start();
  for (const changed of [
    { aud: "another" },
    { azp: "other" },
    { iss: "other" },
    { nonce: "invalid" },
    { exp: 1 },
    { iat: 1 },
    { email_verified: false },
    { sub: "" },
  ]) {
    assert.equal((await finish(c, changed)).status, 401);
  }
  const other = generateKeyPairSync("rsa", { modulusLength: 2048 });
  assert.equal((await finish(c, {}, { key: other.privateKey })).status, 401);
  assert.equal((await finish({ ...c, cookie: "" })).status, 401);
  assert.equal((await finish({ ...c, cookie: (await start()).cookie })).status, 401);
  assert.equal((await finish({ ...c, purpose: "link" })).status, 401);
  assert.equal((await finish(c, { email: "unowned@example.test" })).status, 403);
  assert.equal((await finish(c, {}, { headers: { "X-RK-Studio": "0" } })).status, 403);
  assert.equal((await finish(c, { email: "work@example.test", hd: "example.test" })).status, 200);
});
test("Google does not silently merge existing email accounts or link to an admin or another session", async (t) => {
  fixture(t);
  const existing = await member(address);
  assert.equal((await finish(await start())).status, 409);
  const link = await start("link", existing.session);
  const owner = await member("owner@gmail.com", false, "admin");
  assert.equal(
    (await finish({ ...link, cookie: link.cookie.replace(existing.session, owner.session) }))
      .status,
    401,
  );
  assert.equal(
    (await finish(await start("link", owner.session), { email: "owner@gmail.com" })).status,
    403,
  );
  assert.equal((await finish(link, { email: "other@gmail.com" })).status, 403);
  assert.equal((await finish(link)).status, 200);
  assert.equal((await finish(await start(), { sub: "new-subject" })).status, 409);
  await call({ action: "logout" }, existing.session);
  const again = await finish(await start());
  assert.equal((await (await call(null, sid(again))).json()).workspace.user.id, existing.id);
});
test("explicit Google linking keeps the phone seller ID, keeps the original OTP session and requires fresh OTP to publish on new sessions", async (t) => {
  fixture(t);
  const seller = await member("+919876543210", true);
  const link = await start("link", seller.session);
  const result = await finish(link);
  assert.equal(result.status, 200);
  assert.equal(sid(result), undefined);
  const state = async (cookie) =>
    (await marketplace(request(null, cookie, {}, "marketplace"))).json();
  assert.equal((await state(seller.session)).user.canPublish, true);
  await call({ action: "logout" }, seller.session);
  const next = await finish(await start());
  assert.equal(next.status, 200);
  const market = await state(sid(next));
  assert.equal(market.user.id, seller.id);
  assert.equal(market.seller.sellerId, "PS-SAVED");
  assert.equal(market.user.canPublish, false);
  assert.equal(
    (
      await call({
        action: "register",
        programme: "app",
        name: "Another",
        email: address,
        password: randomUUID(),
      })
    ).status,
    409,
  );
  await database(async (db) => db.prepare("UPDATE sellers SET status='suspended'").run());
  assert.equal((await finish(await start())).status, 403);
});
