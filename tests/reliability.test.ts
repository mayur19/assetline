import { test } from "node:test";
import assert from "node:assert/strict";
import { fixtureCases } from "../src/reliability/check.js";
import { loadFixtures, toOrders } from "../src/reliability/fixtures.js";
import { failuresIn, mttrHours } from "../src/reliability/metrics.js";

const DIR = "fixtures/reliability";

test("fixtures load and carry their working", () => {
  const { assets, weibull } = loadFixtures(DIR);
  assert.equal(assets.length, 12);
  assert.equal(weibull.length, 5);
  for (const f of [...assets, ...weibull]) assert.ok(f.working.length > 0, f.id);
});

test("failure counts and MTTR match every hand-worked case", () => {
  for (const fx of loadFixtures(DIR).assets) {
    const o = toOrders(fx);
    assert.equal(failuresIn(o, fx.window).length, fx.expect.failures, fx.id);
    const m = mttrHours(o, fx.window);
    if (fx.expect.mttrHours === null) assert.equal(m, null, fx.id);
    else assert.ok(m !== null && Math.abs(m - fx.expect.mttrHours) < 1e-9, fx.id);
  }
});

test("the fixture runner counts what is built", () => {
  const cases = fixtureCases(DIR);
  const pass = cases.filter((c) => c.ok).length;
  assert.equal(pass, 24);
  assert.ok(cases.length > 100);
});
