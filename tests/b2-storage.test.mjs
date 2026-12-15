import assert from "node:assert/strict";
import { test } from "node:test";
import {
  MAX_B2_ASSET_BYTES, hasB2Storage, isB2Asset,
  newB2Asset, signS3Url, b2UploadUrl, b2DownloadUrl
} from "../src/server/b2-storage.ts";

const sample = "b2:assets/123e4567-e89b-42d3-a456-426614174000/Pack.zip";
const date = new Date("2026-12-15T12:34:56.000Z");
const base = "https://s3.us-east-005.backblazeb2.com/prestore-products-rk-2026/assets/123e4567-e89b-42d3-a456-426614174000/Pack.zip";

test("strictly validates private B2 asset references and filenames", () => {
  assert.equal(isB2Asset(sample), true);
  assert.equal(isB2Asset("assets/123e4567-e89b-42d3-a456-426614174000/Pack.zip"), false);
  for (const invalid of ["b2:../example.zip", "b2:assets/x/private.key", "b2:assets/123e4567-e89b-42d3-a456-426614174000/P.exe", "b2:assets/123e4567-e89b-42d3-a456-426614174000/../../../test.zip"])
    assert.equal(isB2Asset(invalid), false);
  const asset = newB2Asset("Cinematic Grade+.cube");
  assert.ok(isB2Asset(asset));
  assert.match(asset, /Cinematic-Grade-\.cube$/);
  assert.throws(() => newB2Asset("../secret.exe"));
});

test("short-lived S3 URL signs exact path, upload size, method and date", () => {
  const args = [base, "PUT", "us-east-005", "local-access-id", "local-secret-for-tests", 600, date];
  const put = signS3Url(...args, 1048576);
  const get = signS3Url(base, "GET", "us-east-005", "local-access-id", "local-secret-for-tests", 300, date);
  const parsed = new URL(put);
  assert.equal(parsed.protocol, "https:");
  assert.equal(parsed.searchParams.get("X-Amz-Algorithm"), "AWS4-HMAC-SHA256");
  assert.equal(parsed.searchParams.get("X-Amz-SignedHeaders"), "content-length;host");
  assert.equal(parsed.searchParams.get("X-Amz-Expires"), "600");
  assert.equal(parsed.searchParams.get("X-Amz-Date"), "20261215T123456Z");
  assert.ok(/^[0-9a-f]{64}$/.test(parsed.searchParams.get("X-Amz-Signature")));
  assert.notEqual(put, signS3Url(...args, 1048577));
  assert.notEqual(put, get);
  assert.equal(new URL(get).searchParams.get("X-Amz-SignedHeaders"), "host");
  assert.equal(new URL(get).searchParams.get("X-Amz-Expires"), "300");
  assert.ok(!put.includes("local-secret-for-tests"));
  assert.throws(() => signS3Url(...args, MAX_B2_ASSET_BYTES + 1));
  assert.throws(() => signS3Url(...args, 0));
  assert.throws(() => signS3Url(base.replace("https:", "http:"), "GET", "us-east-005", "id", "key", 60));
});

test("storage stays on existing provider until explicit credentials are configured", () => {
  assert.equal(hasB2Storage(), false);
  assert.throws(() => b2UploadUrl(sample, 10), /not configured/i);
  assert.throws(() => b2DownloadUrl(sample), /not configured/i);
});
