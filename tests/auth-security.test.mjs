import assert from "node:assert/strict";
import { test } from "node:test";
import { randomUUID } from "node:crypto";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { database, StudioError } from "../src/server/studio-db.ts";
import { authenticate, authorize, cookie, digest, session } from "../src/server/studio-auth.ts";

const dir = mkdtempSync(join(tmpdir(), "prestore-auth-"));
const originalFixture = process.env.RK_STUDIO_TEST_FILE;
process.env.RK_STUDIO_TEST_FILE = join(dir, "studio.sqlite");
const account = "seller-security@example.invalid";
const password = "PreStore-test-only-secure-2026";
const req = (token = "", secure = false) =>
  new Request((secure ? "https" : "http") + "://localhost:5173/api/studio", {
    headers: {
      "x-real-ip": "192.0.2.10",
      ...(token ? { Cookie: (secure ? "__Host-rk_sid=" : "rk_sid=") + token } : {}),
    },
  });

test("registration prevents case-variant duplicates, rotates tokens, and revokes sessions", async () => {
  try {
    const created = await database(db => authenticate(db, req(), {
      name: "Secure Seller", email: "  SELLER-SECURITY@EXAMPLE.invalid  ", password,
    }, true));
    assert.ok(created?.id);
    assert.match(created.token, /^[A-Za-z0-9_-]{43}$/);
    assert.equal((await database(async db =>
      db.prepare("SELECT email FROM users WHERE id=?").get(created.id)?.email)), account);
    await database(async db => {
      assert.equal(authorize(db, req(created.token)).id, created.id);
      assert.ok(db.prepare("SELECT 1 FROM sessions WHERE token=?").get(digest(created.token)));
      assert.equal(db.prepare("SELECT 1 FROM sessions WHERE token=?").get(created.token), undefined);
    });
    await assert.rejects(database(db => authenticate(db, req(), {
      name: "Duplicate", email: "seller-security@EXAMPLE.INVALID", password,
    }, true)), error => error instanceof StudioError && error.status === 409);
    await database(async db => {
      assert.equal(db.prepare("SELECT COUNT(*) AS n FROM users").get().n, 1);
      assert.throws(() => db.prepare("INSERT INTO users(id,email,name,role) VALUES(?,?,?,'client')")
        .run(randomUUID(), "Seller-Security@example.invalid", "Duplicate"), /UNIQUE constraint failed/);
    });
    const rotated = await database(db => authenticate(db, req(created.token), {
      email: account, password,
    }));
    assert.ok(rotated?.token && rotated.token !== created.token);
    await database(async db => {
      assert.throws(() => authorize(db, req(created.token)), error => error instanceof StudioError && error.status === 401);
      assert.equal(authorize(db, req(rotated.token)).id, created.id);
      db.prepare("UPDATE sessions SET expires=? WHERE token=?").run(Date.now() - 1, digest(rotated.token));
      assert.throws(() => authorize(db, req(rotated.token)), error => error instanceof StudioError && error.status === 401);
    });
    const secureCookie = cookie(req("", true), rotated.token);
    for (const flag of ["__Host-rk_sid=", "HttpOnly", "Secure", "SameSite=Lax", "Path=/", "Max-Age=604800"])
      assert.ok(secureCookie.includes(flag), flag);
    assert.equal(secureCookie.includes("Domain="), false);
    assert.match(cookie(req("", true)), /Max-Age=0/);
    assert.equal(session(req("invalid!cookie")), digest(""));
    assert.equal(session(req("a".repeat(129))), digest(""));
  } finally {
    if (originalFixture === undefined) delete process.env.RK_STUDIO_TEST_FILE;
    else process.env.RK_STUDIO_TEST_FILE = originalFixture;
    rmSync(dir, { recursive: true, force: true });
  }
});

test("malformed password records reject login instead of triggering a timing-safe comparison crash", async () => {
  const fixtureDir = mkdtempSync(join(tmpdir(), "prestore-malformed-"));
  const before = process.env.RK_STUDIO_TEST_FILE;
  process.env.RK_STUDIO_TEST_FILE = join(fixtureDir, "db.sqlite");
  try {
    await database(async db => {
      db.prepare("INSERT INTO users(id,email,name,role,password) VALUES(?,?,?,'client',?)")
        .run(randomUUID(), "broken-hash@example.invalid", "Broken", "salt.invalid");
    });
    const response = await database(db => authenticate(db, req(), {
      email: "broken-hash@example.invalid", password,
    }));
    assert.equal(response, null);
    await database(async db => {
      assert.equal(db.prepare("SELECT COUNT(*) AS n FROM sessions").get().n, 0);
    });
  } finally {
    if (before === undefined) delete process.env.RK_STUDIO_TEST_FILE;
    else process.env.RK_STUDIO_TEST_FILE = before;
    rmSync(fixtureDir, { recursive: true, force: true });
  }
});
