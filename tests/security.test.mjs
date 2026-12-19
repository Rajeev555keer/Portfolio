import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { mkdtempSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { studio } from "../src/server/studio.ts";
import { digest, session } from "../src/server/studio-auth.ts";
import { marketplace } from "../src/server/marketplace.ts";
import { experience } from "../src/server/store-experience.ts";
import { sellerAssistant } from "../src/server/seller-assistant.ts";
import { answer } from "../src/server/assistant.ts";
import { receiveWebhook, availableCoupon } from "../src/server/checkout.ts";
import { parseFields, readBytes, clientIp } from "../src/server/request-safety.ts";
import { database } from "../src/server/studio-db.ts";
import { inspectContent } from "../src/server/upload-check.ts";
import {
  protectResponse,
  earlyResponse,
  pageNonce,
  pagePolicy,
} from "../src/server/http-policy.ts";
import { checkPublicData } from "../scripts/check-public-data.mjs";

const origin = "https://store.example.test";
const command = (data, extra = {}, path = "/api/studio") =>
  new Request(origin + path, {
    method: "POST",
    headers: {
      origin,
      "content-type": "application/json",
      "x-rk-studio": "1",
      "x-prestore-marketplace": "1",
      "x-prestore-experience": "1",
      "x-prestore-seller-ai": "1",
      "x-rk-assistant": "1",
      ...extra,
    },
    body: JSON.stringify(data),
  });

function scratch(t) {
  const dir = mkdtempSync(join(tmpdir(), "prestore-test-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  return dir;
}

function fixture(t) {
  assert.ok(!process.env.VERCEL && process.env.NODE_ENV !== "production");
  const directory = scratch(t);
  const prev = { ...process.env };
  process.env.RK_STUDIO_TEST_FILE = join(directory, "test.sqlite");
  process.env.PRESTORE_DB_PROVIDER = "fixture";
  t.after(() => {
    for (const key of [
      "PRESTORE_DB_PROVIDER",
      "RK_STUDIO_TEST_FILE",
      "AI_GATEWAY_API_KEY",
      "VERCEL",
    ]) {
      if (prev[key] === undefined) delete process.env[key];
      else process.env[key] = prev[key];
    }
  });
}

test("Browser mutations require an exact origin, JSON and same-origin Fetch Metadata", async () => {
  for (const handler of [studio, marketplace, experience, answer, sellerAssistant]) {
    for (const headers of [
      { origin: "http://store.example.test" },
      { origin: "null" },
      { "sec-fetch-site": "same-site" },
      { "content-type": "application/json-other" },
    ]) {
      assert.equal((await handler(command({}, headers))).status, 403);
    }
  }
});

test("Bounded reads reject oversized streams before handling or signature verification", async () => {
  const raw = "x".repeat(24000);
  assert.equal((await studio(command({ action: "login", raw }))).status, 413);
  const hook = command(
    { data: raw.repeat(12) },
    { "x-razorpay-signature": "a".repeat(64) },
    "/api/razorpay",
  );
  assert.equal((await receiveWebhook(hook)).status, 413);
  const bytes = await readBytes(command({ name: "नमस्ते" }), 80);
  assert.equal(parseFields(bytes).name, "नमस्ते");
  await assert.rejects(readBytes(command({}, { "content-length": "9" }), 20), { status: 400 });
  await assert.rejects(readBytes(command({}, { "content-encoding": "gzip" }), 20), { status: 415 });
});

test("Only bounded plain JSON data enters action handlers", async () => {
  for (const value of [
    '{"nested":{"constructor":{}}}',
    '{"fields":[{"__proto__":null}]}',
    '{"prototype":[]}',
    "null",
    "[]",
    "[".repeat(15) + "]".repeat(15),
  ]) {
    assert.throws(() => parseFields(Buffer.from(value)), { status: 400 });
  }
  const deep = {};
  let next = deep;
  for (let n = 0; n < 10; n++) next = next.data = {};
  assert.equal((await studio(command(deep))).status, 400);
  assert.throws(() => parseFields(Buffer.from(JSON.stringify({ many: Array(600).fill(1) }))), {
    status: 400,
  });
  assert.equal((await studio(command({ action: "register", role: "admin" }))).status, 400);
  assert.equal((await studio(command({ action: "startPass", quantity: 0 }))).status, 400);
});

test("Only unambiguous session cookies and trusted infrastructure addresses are used", (t) => {
  fixture(t);
  const cookie = "__Host-rk_sid=" + randomUUID();
  assert.equal(session(command({}, { cookie: cookie + "; " + cookie })), digest(""));
  assert.equal(clientIp(command({}, { "x-forwarded-for": "192.0.2.10" })), "local");
  process.env.VERCEL = "1";
  assert.equal(clientIp(command({}, { "x-forwarded-for": "192.0.2.10" })), "unknown");
  assert.equal(
    clientIp(
      command({}, { "x-vercel-forwarded-for": "192.0.2.25", "x-forwarded-for": "192.0.2.1" }),
    ),
    "192.0.2.25",
  );
});

test("Fresh page nonces and private API headers preserve the session cookie and block cross-origin caching", () => {
  const nonce = pageNonce(),
    policy = pagePolicy(nonce);
  assert.notEqual(nonce, pageNonce());
  assert.ok(policy.includes("'nonce-" + nonce + "'"));
  assert.ok(
    !policy
      .split("; ")
      .find((s) => s.startsWith("script-src "))
      .includes("'unsafe-inline'"),
  );
  assert.match(policy, /frame-ancestors 'none'/);
  const req = command({});
  const res = protectResponse(
    req,
    Response.json(
      { ok: true },
      {
        headers: {
          "Set-Cookie": "test=sample; Secure; HttpOnly",
          "Access-Control-Allow-Origin": "*",
          "Cache-Control": "public",
        },
      },
    ),
  );
  assert.match(res.headers.get("cache-control"), /no-store/);
  assert.match(res.headers.get("set-cookie"), /HttpOnly/);
  assert.equal(res.headers.has("access-control-allow-origin"), false);
  assert.equal(res.headers.get("x-frame-options"), "DENY");
  assert.equal(res.headers.get("x-content-type-options"), "nosniff");
  assert.ok(res.headers.has("strict-transport-security"));
});

test("Local burst limits expire, block upgrades and leave signed callbacks independent", () => {
  const request = command({});
  assert.equal(earlyResponse(command({}, { "sec-fetch-site": "cross-site" })).status, 403);
  assert.equal(earlyResponse(command({}, { upgrade: "websocket" })).status, 405);
  for (let i = 0; i < 100; i++) assert.equal(earlyResponse(request, 5000), undefined);
  assert.equal(earlyResponse(request, 5000).status, 429);
  assert.equal(earlyResponse(command({}, {}, "/api/razorpay"), 5000), undefined);
  assert.equal(earlyResponse(request, 65001), undefined);
});

test("Coupon redemption is scoped to one buyer across carts and refunds", async (t) => {
  fixture(t);
  await database(async (db) => {
    const client = randomUUID(),
      code = "ONE";
    db.prepare("INSERT INTO users(id,email,name,role) VALUES(?,?,?,'client')").run(
      client,
      "sample@example.test",
      "Sample",
    );
    db.prepare("INSERT INTO coupons(code,percent,expires) VALUES(?,10,'2099-01-01')").run(code);
    assert.equal(availableCoupon(db, client, code), 10);
    db.prepare(
      "INSERT INTO jobs(id,client,title,stage,fee,original,coupon,created,updated) VALUES(?,?,'Cart',0,90,100,?,1,1)",
    ).run(randomUUID(), client, code);
    assert.throws(() => availableCoupon(db, client, code), { status: 409 });
    assert.throws(() => availableCoupon(db, client, "one"), { status: 409 });
    assert.equal(availableCoupon(db, randomUUID(), code), 10);
  });
});

test("Only complete small 3D LUTs qualify for automatic publication", () => {
  const cube = Buffer.from(
    "LUT_3D_SIZE 2\n0 0 0\n1 0 0\n0 1 0\n1 1 0\n0 0 1\n1 0 1\n0 1 1\n1 1 1\n",
  );
  assert.equal(inspectContent("day.cube", cube, cube.length), true);
  const archive = Buffer.from([80, 75, 3, 4, 0, 0, 0, 0]);
  assert.equal(inspectContent("example.zip", archive, archive.length), false);
  for (const name of [
    "example.zip",
    "cover.mp4",
    "empty.cube",
    "item.pdf",
    "macro.ffx",
    "demo.webm",
    "test.drfx",
  ]) {
    assert.throws(() => inspectContent(name, Buffer.from("plain text"), 10), { status: 400 });
  }
});

test("Shared AI quota is committed before a model call and excludes private or tool output", async (t) => {
  fixture(t);
  process.env.AI_GATEWAY_API_KEY = randomUUID();
  let calls = 0;
  const data = {
    question: "Which preset?",
    editor: "pr",
    products: [],
    history: [],
    consent: true,
  };
  t.mock.method(globalThis, "fetch", async (url, init) => {
    assert.equal(init.redirect, "error");
    assert.equal(new URL(url).origin, "https://ai-gateway.vercel.sh");
    if (url.endsWith("/models"))
      return Response.json({
        data: [{ id: "nvidia/nemotron-3.5-lightning-free", pricing: { input: "0", output: "0" } }],
      });
    const body = JSON.parse(init.body);
    assert.equal(body.tools, undefined);
    calls++;
    const message =
      calls === 1 ? { tool_calls: [], content: "Test" } : { content: "Try a sample." };
    return Response.json({ choices: [{ message }] });
  });
  const ask = () => answer(command(data, {}, "/api/assistant"));
  const invalid = await answer(
    command({
      ...data,
      products: [{ name: "Demo", price: 100, tools: ["pr"], description: "info@example.test" }],
    }),
  );
  assert.equal(invalid.status, 400);
  assert.equal((await ask()).status, 503);
  for (let n = 0; n < 9; n++) assert.equal((await ask()).status, 200);
  assert.equal((await ask()).status, 429);
  assert.equal(calls, 10);
  await database(async (db) => {
    const row = db.prepare("SELECT bucket,hits FROM attempts").get();
    assert.match(row.bucket, /^[0-9a-f]{64}$/);
    assert.equal(row.hits, 10);
  });
});

test("Release guard rejects private configuration without printing secrets", (t) => {
  const dir = scratch(t),
    file = join(dir, "sample.js"),
    secret = randomUUID();
  writeFileSync(file, "safe");
  assert.equal(checkPublicData([dir], {}), 1);
  assert.throws(() => checkPublicData([dir], { VITE_OWNER_SETUP: secret }), /sensitive/);
  writeFileSync(file, secret);
  assert.throws(
    () => checkPublicData([dir], { TEST_API_KEY: secret }),
    (error) => !error.message.includes(secret),
  );
  writeFileSync(join(dir, "test.sqlite"), "dummy");
  assert.throws(() => checkPublicData([dir], {}), /Private file/);
});
