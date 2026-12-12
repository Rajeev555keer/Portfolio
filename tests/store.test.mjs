import test from "node:test";
import assert from "node:assert/strict";
import { addPack, bundles, catalog, restoreCart, searchCatalog, total } from "../src/lib/store.ts";
import { colorMatrix, cubePlanes, cubeSize, grades } from "../src/lib/color-presets.ts";

test("software and text filters can be combined, with a fallback for empty queries", () => {
  assert.deepEqual(searchCatalog(catalog, "   "), catalog);
  assert.ok(searchCatalog(catalog, "luts", "pr").length);
  assert.equal(searchCatalog(catalog, "luts", "cc").length, 0);
  assert.ok(searchCatalog(catalog, "  after effects  plugin ").length);
  assert.equal(searchCatalog(catalog, "missing pack").length, 0);
});
test("bundles and their components are never counted twice, including after reload", () => {
  for (const bundle of bundles) {
    assert.ok(bundle.price < total(bundle.includes));
    const cart = addPack(bundle.includes, bundle);
    assert.deepEqual(cart, [bundle]);
    assert.deepEqual(addPack(cart, bundle), cart);
    assert.deepEqual(addPack(cart, bundle.includes[0]), cart);
    assert.deepEqual(
      restoreCart(JSON.stringify([bundle.id, ...bundle.includes.map((p) => p.id)])),
      cart,
    );
  }
  for (const raw of ["{", "null", '["unknown"]', "42", null])
    assert.deepEqual(restoreCart(raw), []);
});
test("downloads contain a full 33³ LUT in red-first order matching the preview", () => {
  for (const grade of grades) {
    const planes = [...cubePlanes(grade)];
    assert.equal(planes.length, cubeSize);
    planes.forEach((plane, i) =>
      assert.equal(plane.trim().split("\n").length, cubeSize ** 2 + (i === 0 ? 4 : 0)),
    );
    const data = planes.join("").trim().split("\n");
    assert.equal(data[1], "LUT_3D_SIZE 33");
    const rows = data.slice(4);
    assert.equal(rows.length, 33 ** 3);
    const matrix = colorMatrix(grade).split(" ").map(Number);
    assert.equal(matrix.length, 20);
    for (const [r, g, b] of [
      [0, 0, 0],
      [32, 0, 0],
      [0, 32, 0],
      [0, 0, 32],
      [11, 14, 21],
      [32, 32, 32],
    ]) {
      const color = rows[r + 33 * g + 33 * 33 * b].split(" ").map(Number);
      assert.equal(color.length, 3);
      color.forEach((channel, i) => {
        const [x, y, z, , offset] = matrix.slice(i * 5);
        const value = (x * r + y * g + z * b) / 32 + offset;
        assert.ok(Math.abs(channel - Math.min(1, Math.max(0, value))) < 1e-6);
      });
    }
  }
});
