import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { grades, lookAsset } from "../src/lib/color-presets.ts";
import { freePacks } from "../src/lib/free-packs.ts";

test("every free product uses its own poster, WebM and MP4 clip", () => {
  assert.equal(grades.length, 4);
  assert.deepEqual(
    freePacks.map((pack) => pack.id),
    grades.map((grade) => grade.id),
  );
  assert.equal(new Set(grades.map((grade) => grade.scene)).size, grades.length);
  for (const ext of ["jpg", "webm", "mp4"]) {
    const hashes = new Set();
    for (const { grade, id } of freePacks) {
      const path = lookAsset(grade, ext);
      assert.equal(path, "/looks/" + id + "." + ext);
      if (ext === "jpg") assert.equal(lookAsset(grade), path);
      const bytes = readFileSync(new URL("../public" + path, import.meta.url));
      if (ext === "jpg") assert.equal(bytes.readUInt16BE(0), 0xffd8);
      if (ext === "mp4") assert.equal(bytes.toString("ascii", 4, 8), "ftyp");
      if (ext === "webm") assert.equal(bytes.readUInt32BE(0), 0x1a45dfa3);
      hashes.add(createHash("sha256").update(bytes).digest("hex"));
    }
    assert.equal(hashes.size, grades.length, "Duplicate " + ext + " in preset previews");
  }
});
