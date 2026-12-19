import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { registerHooks } from "node:module";
import test from "node:test";
import { Client } from "@neondatabase/serverless";
import { executeNeonSnapshot } from "../src/server/neon-db.ts";
import { hasB2Storage } from "../src/server/b2-storage.ts";
import { studio } from "../src/server/studio.ts";
import { marketplace } from "../src/server/marketplace.ts";

// Local tests use a temporary SQLite file and an in-memory object store.
// A separately requested preview check uses one Neon session's temporary
// tables and writes one tiny, private B2 object. Never touch live accounts.
const live = process.env.PRESTORE_LIVE_UPLOAD_TEST === "1";
const origin = live
  ? "https://" + process.env.VERCEL_URL
  : "https://preview.example.test";
const cube = Buffer.from(
  'TITLE "PreStore QA"\nLUT_3D_SIZE 2\n0 0 0\n1 0 0\n0 1 0\n1 1 0\n0 0 1\n1 0 1\n0 1 1\n1 1 1\n',
);
let pg;

// Test-only adapter. The real transaction, SQLite and relational projection
// logic runs on the same isolated Postgres connection across sign-ins.
export async function neonDatabase(schema, fn) {
  assert.ok(live && pg);
  return executeNeonSnapshot(
    {
      async query(statement, params) {
        if (statement === "BEGIN") {
          await pg.query("BEGIN");
          await pg.query("SET LOCAL search_path TO pg_temp");
          const { rows } = await pg.query(
            "SELECT current_schema() = (SELECT nspname FROM pg_namespace WHERE oid = pg_my_temp_schema()) AS isolated",
          );
          assert.ok(rows[0].isolated, "Test schema is not isolated");
          return { rows: [] };
        }
        return pg.query(statement, params);
      },
    },
    schema,
    fn,
  );
}

async function request(handler, session, body, expected = 200, extra = {}) {
  const raw = Buffer.isBuffer(body);
  const path = handler === studio ? "/api/studio" : "/api/marketplace";
  const headers = {
    origin,
    cookie: session,
    "x-rk-studio": "1",
    "x-prestore-marketplace": "1",
    "content-type": raw ? "application/octet-stream" : "application/json",
    ...(raw
      ? {
          "x-prestore-filename": "PreStore-QA.cube",
          "content-length": String(body.length),
        }
      : {}),
    ...extra,
  };
  const response = await handler(
    new Request(origin + path, {
      method: body ? "POST" : "GET",
      headers,
      body: raw ? body : JSON.stringify(body),
    }),
  );
  const label = raw ? "private upload" : body?.action || "dashboard";
  assert.equal(response.status, expected, label + " HTTP " + response.status);
  const data = await response.json();
  if (response.headers.has("set-cookie")) {
    const cookie = response.headers.get("set-cookie");
    assert.ok(
      cookie.startsWith("__Host-rk_sid=") &&
        cookie.includes("HttpOnly") &&
        cookie.includes("Secure"),
    );
    data.session = cookie.split(";")[0];
  }
  return data;
}

test("seller login, approval, private upload, pending listing and review", async (t) => {
  const env = process.env;
  assert.notEqual(env.VERCEL_ENV, "production");
  if (live) {
    assert.ok(
      env.VERCEL_ENV === "preview" &&
        env.VERCEL_GIT_COMMIT_REF === "feature/prestore-b2-storage",
    );
    assert.ok(
      env.PRESTORE_DB_PROVIDER === "neon" && hasB2Storage() && env.VERCEL_URL,
    );
    const url =
      env.DATABASE_URL_UNPOOLED || env.DATABASE_URL_POSTGRES_URL_NON_POOLING;
    assert.ok(
      url &&
        new URL(url).hostname.endsWith(".neon.tech") &&
        !new URL(url).hostname.includes("-pooler."),
    );
    // Fail closed if the test adapter isn't loaded. No default connection or import.
    for (const key of [
      "DATABASE_URL",
      "DATABASE_URL_DATABASE_URL",
      "DATABASE_URL_POSTGRES_URL",
      "POSTGRES_URL",
      "NEON_DATABASE_URL",
      "PRESTORE_NEON_IMPORT_PREVIEW_BLOB",
      "BLOB_READ_WRITE_TOKEN",
      "BLOB_STORE_ID",
    ])
      delete env[key];
    const hook = registerHooks({
      resolve(specifier, context, next) {
        if (
          specifier === "./neon-db.ts" &&
          context.parentURL?.endsWith("/studio-db.ts")
        )
          return { url: import.meta.url, shortCircuit: true };
        return next(specifier, context);
      },
    });
    t.after(() => hook.deregister());
    pg = new Client({ connectionString: url, connectionTimeoutMillis: 12000 });
    await pg.connect();
    t.after(() => pg.end());
    await pg.query("CREATE TEMPORARY TABLE prestore_test_marker (id int)");
    t.diagnostic("Neon temporary session ready");
  } else {
    assert.ok(!env.VERCEL && env.NODE_ENV !== "production");
    const dir = mkdtempSync(join(tmpdir(), "prestore-seller-test-"));
    t.after(() => rmSync(dir, { recursive: true, force: true }));
    env.RK_STUDIO_TEST_FILE = join(dir, "test.sqlite");
    env.PRESTORE_DB_PROVIDER = "fixture";
    env.B2_STORAGE_ENABLED = "1";
    env.B2_KEY_ID = "fixture";
    env.B2_APPLICATION_KEY = "fixture-secret";
    env.B2_BUCKET = "test-prestore";
    env.B2_ENDPOINT = "https://s3.us-east-005.backblazeb2.com";
    const objects = new Map();
    t.mock.method(globalThis, "fetch", async (address, init = {}) => {
      const url = new URL(address);
      assert.equal(url.hostname, "s3.us-east-005.backblazeb2.com");
      assert.ok(url.pathname.startsWith("/test-prestore/assets/"));
      if (!url.searchParams.has("X-Amz-Signature"))
        return new Response(null, { status: 403 });
      if (init.method === "PUT") {
        assert.equal(init.redirect, "error");
        assert.deepEqual(Buffer.from(init.body), cube);
        assert.equal(
          url.searchParams.get("X-Amz-SignedHeaders"),
          "content-length;host",
        );
        objects.set(url.pathname, Buffer.from(init.body));
        return new Response(null, { status: 200 });
      }
      const file = objects.get(url.pathname);
      if (!file) return new Response(null, { status: 404 });
      return new Response(init.method === "HEAD" ? null : file, {
        headers: { "content-length": String(file.length), "content-type": "application/octet-stream" },
      });
    });
  }
  env.RK_OWNER_SETUP = randomUUID();
  const admin = await request(studio, "", {
    action: "login",
    email: "reviewer@example.test",
    password: randomUUID(),
    code: env.RK_OWNER_SETUP,
  });
  assert.equal(admin.workspace.user.role, "admin");
  const account = {
    email: "qa-" + randomUUID() + "@example.test",
    password: randomUUID(),
    programme: "seller",
  };
  const created = await request(studio, "", {
    ...account,
    action: "register",
    name: "PreStore QA",
  });
  const person = created.workspace.user.id;
  const application = await request(marketplace, created.session, {
    action: "sellerApply",
    brand: "PreStore QA",
    bio: "An original identity LUT used to test the seller upload flow.",
    rights: true,
  });
  assert.equal(application.seller.status, "pending");
  await request(marketplace, created.session, cube, 403);
  await request(studio, created.session, { action: "logout" });
  await request(marketplace, created.session, cube, 401);
  await request(marketplace, admin.session, {
    action: "adminSeller",
    person,
    status: "approved",
  });
  const login = await request(studio, "", { ...account, action: "login" });
  assert.equal(login.workspace.user.id, person);
  assert.ok(login.session && login.session !== created.session);
  const seller = await request(marketplace, login.session);
  assert.equal(seller.seller.status, "approved");
  assert.equal(seller.smallUploadLimit, 4 * 1024 * 1024);
  t.diagnostic(
    "PASS seller registration, pending restriction, sign-out, approval, fresh login",
  );
  await request(marketplace, login.session, cube, 403, {
    origin: "https://other.example.test",
  });
  await request(marketplace, login.session, cube, 413, {
    "content-length": "4194305",
  });
  await request(marketplace, login.session, cube, 400, {
    "x-prestore-filename": "unsupported.txt",
  });
  const stored = await request(marketplace, login.session, cube);
  assert.ok(
    stored.storage === "b2" &&
      stored.path.startsWith("b2:assets/") &&
      !stored.uploadUrl,
  );
  t.diagnostic("PASS private PUT " + cube.length + " bytes");
  const submission = await request(marketplace, login.session, {
    action: "sellerProduct",
    file: stored.path,
    name: "PreStore QA LUT",
    description:
      "Original identity LUT for checking the private upload process.",
    kind: "LUTs",
    tool: "dr",
    price: 99,
    rights: true,
  });
  assert.equal(submission.products[0].status, "pending");
  const catalog = await studio(new Request(origin + "/api/studio?catalog=1"));
  assert.equal(catalog.status, 200);
  assert.ok(
    !(await catalog.json()).products.some((p) => p.id === submission.product),
  );
  if (live) {
    const result = await pg.query(
      "SELECT status, active FROM pg_temp.prestore_seller_products s JOIN pg_temp.prestore_products p ON s.product=p.id WHERE p.id=$1",
      [submission.product],
    );
    assert.ok(
      result.rows[0]?.status === "pending" && result.rows[0].active === false,
    );
  }
  const review = { action: "adminReviewFile", product: submission.product };
  await request(marketplace, login.session, review, 403);
  const { reviewUrl } = await request(marketplace, admin.session, review);
  const plain = new URL(reviewUrl);
  plain.search = "";
  const unauthed = await fetch(plain, { redirect: "error" });
  assert.ok([401, 403, 404].includes(unauthed.status));
  const data = await fetch(reviewUrl, { redirect: "error" });
  assert.ok(data.ok && Buffer.from(await data.arrayBuffer()).equals(cube));
  t.diagnostic(
    "PASS private HEAD, pending and hidden, anonymous GET denied, admin review matched bytes",
  );
  if (live) {
    const cors = await fetch(plain, {
      method: "OPTIONS",
      headers: {
        Origin: origin,
        "Access-Control-Request-Method": "PUT",
        "Access-Control-Request-Headers": "content-type",
      },
    });
    t.diagnostic(
      "Direct PUT preflight HTTP " +
        cors.status +
        " exact origin " +
        (cors.headers.get("access-control-allow-origin") === origin),
    );
  }
});
