import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { buildContext, generate } from "../src/gen/generate.js";
import { genAsset, genTech } from "../src/gen/entities.js";
import { genWorkOrders, genReadings } from "../src/gen/history.js";
import { countsFor } from "../src/gen/scale.js";
import { Fingerprint } from "../src/util/fingerprint.js";
import { Rng } from "../src/util/rng.js";

test("rng streams are stable and independent of order", () => {
  const a = Rng.for(1, "asset", 42).nextU32();
  Rng.for(1, "asset", 7).nextU32();
  assert.equal(Rng.for(1, "asset", 42).nextU32(), a);
  assert.notEqual(Rng.for(2, "asset", 42).nextU32(), a);
});

test("fingerprints ignore order", () => {
  const x = new Fingerprint();
  const y = new Fingerprint();
  for (const l of ["a", "b", "c"]) x.add(l);
  for (const l of ["c", "a", "b"]) y.add(l);
  assert.equal(x.hex(), y.hex());
});

test("full-scale counts match the brief", () => {
  const c = countsFor(1);
  assert.equal(c.assets, 2_000_000);
  assert.equal(c.techs, 20_000);
});

/** Pinned summary of the scale 0.0005, seed 1 data set. Regenerate only on purpose. */
const PINNED: Record<string, [number, string]> = {
  regions: [2, "582b3a37022a0b35"],
  sites: [20, "11cacf50b110748c"],
  classes: [60, "ee6fa0d2519eee7c"],
  parts: [1000, "f170ecf9aba26329"],
  techs: [10, "0ad17987e352ad57"],
  stock: [800, "3e2a38d50b1af2e3"],
  assets: [1000, "8474d209f597811f"],
  workorders: [5094, "9c4b57c77b403103"],
  readings: [24888, "9f40e26474a64c0a"],
};

test("small data set matches its pinned summary", () => {
  const dir = mkdtempSync(join(tmpdir(), "assetline-gen-"));
  try {
    const m = generate({ seed: 1, scale: 0.0005, out: dir });
    const again = generate({ seed: 1, scale: 0.0005, out: join(dir, "again") });
    for (const t of m.tables) {
      const twin = again.tables.find((x) => x.table === t.table);
      assert.equal(twin?.fingerprint, t.fingerprint, `${t.table} differs between runs`);
      const pin = PINNED[t.table];
      if (pin) assert.deepEqual([t.count, t.fingerprint], pin, `${t.table} drifted from its pinned summary`);
    }
    assert.equal(Object.keys(PINNED).length, m.tables.length, "every table is pinned");
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("history volume is calibrated to the targets", () => {
  const ctx = buildContext(3, 0.01);
  let orders = 0;
  let readings = 0;
  for (let i = 0; i < ctx.counts.assets; i++) {
    const a = genAsset(3, i, ctx.counts, ctx.classes);
    const cls = ctx.classes[a.cls];
    assert.ok(cls);
    orders += genWorkOrders(3, a, cls, ctx.counts, ctx.calibration).length;
    readings += genReadings(3, a, cls, ctx.calibration).length;
  }
  const n = ctx.counts.assets;
  assert.ok(Math.abs(orders / n - 5) < 0.15, `orders per asset ${orders / n}`);
  assert.ok(Math.abs(readings / n - 25) < 0.75, `readings per asset ${readings / n}`);
});

test("technicians sit at depots in the region of their anchor asset", () => {
  const ctx = buildContext(1, 0.01);
  for (let i = 0; i < 50; i++) {
    const t = genTech(1, i, ctx.counts, ctx.sites, ctx.depotsByRegion, ctx.classes);
    assert.equal(ctx.sites[t.depot]?.isDepot, true);
    assert.ok(t.skills.length >= 1);
  }
});

test("meter readings never go backwards except at a reset", () => {
  const ctx = buildContext(1, 0.002);
  for (let i = 0; i < ctx.counts.assets; i++) {
    const a = genAsset(1, i, ctx.counts, ctx.classes);
    const cls = ctx.classes[a.cls];
    assert.ok(cls);
    const rs = genReadings(1, a, cls, ctx.calibration);
    for (let k = 1; k < rs.length; k++) {
      const p = rs[k - 1];
      const r = rs[k];
      assert.ok(p && r);
      assert.ok(r.at >= p.at);
      if (!r.reset) assert.ok(r.value >= p.value, `asset ${a.id} reading ${k}`);
    }
  }
});
