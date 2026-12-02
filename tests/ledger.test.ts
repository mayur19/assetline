import { test } from "node:test";
import assert from "node:assert/strict";
import { ReferenceLedger } from "../src/ledger/reference.js";
import { PgLedger, databaseUrl } from "../src/ledger/pg-ledger.js";
import { isNotImplemented } from "../src/util/notimpl.js";

const seed = [
  { part: 1, location: 10, onHand: 5 },
  { part: 2, location: 10, onHand: 1 },
];

test("reserve is all or nothing", () => {
  const l = new ReferenceLedger(seed);
  const r = l.apply({ kind: "reserve", key: "k1", task: 1, lines: [{ part: 1, location: 10, qty: 2 }, { part: 2, location: 10, qty: 2 }] });
  assert.deepEqual(r, { ok: false, error: "INSUFFICIENT" });
  assert.equal(l.movements().length, 0);
});

test("lines on the same row add up before the check", () => {
  const l = new ReferenceLedger(seed);
  const r = l.apply({ kind: "reserve", key: "k1", task: 1, lines: [{ part: 1, location: 10, qty: 3 }, { part: 1, location: 10, qty: 3 }] });
  assert.equal(r.ok, false);
});

test("a retried key returns the first answer and changes nothing", () => {
  const l = new ReferenceLedger(seed);
  const op = { kind: "reserve" as const, key: "k1", task: 1, lines: [{ part: 1, location: 10, qty: 2 }] };
  const a = l.apply(op);
  const b = l.apply(op);
  assert.deepEqual(a, b);
  assert.equal(l.snapshot().stock.find((s) => s.part === 1)?.reserved, 2);
});

test("issue consumes, release frees, and neither works twice", () => {
  const l = new ReferenceLedger(seed);
  const r = l.apply({ kind: "reserve", key: "k1", task: 1, lines: [{ part: 1, location: 10, qty: 2 }] });
  assert.ok(r.ok && r.reservations);
  const id = r.reservations[0] as string;
  assert.deepEqual(l.apply({ kind: "issue", key: "k2", reservation: id }), { ok: true });
  assert.deepEqual(l.apply({ kind: "release", key: "k3", reservation: id }), { ok: false, error: "BAD_STATE" });
  const row = l.snapshot().stock.find((s) => s.part === 1);
  assert.deepEqual(row, { part: 1, location: 10, onHand: 3, reserved: 0 });
});

test("transfers move only unreserved stock", () => {
  const l = new ReferenceLedger(seed);
  l.apply({ kind: "reserve", key: "k1", task: 1, lines: [{ part: 1, location: 10, qty: 4 }] });
  assert.deepEqual(l.apply({ kind: "transfer", key: "k2", part: 1, from: 10, to: 11, qty: 2 }), { ok: false, error: "INSUFFICIENT" });
  assert.deepEqual(l.apply({ kind: "transfer", key: "k3", part: 1, from: 10, to: 11, qty: 1 }), { ok: true });
});

test("a cycle count below what is reserved is refused", () => {
  const l = new ReferenceLedger(seed);
  l.apply({ kind: "reserve", key: "k1", task: 1, lines: [{ part: 1, location: 10, qty: 4 }] });
  assert.deepEqual(l.apply({ kind: "adjust", key: "k2", part: 1, location: 10, counted: 3 }), { ok: false, error: "SHORTAGE" });
  assert.deepEqual(l.apply({ kind: "adjust", key: "k3", part: 1, location: 10, counted: 4 }), { ok: true });
});

test("PostgreSQL ledger: schema, seed and snapshot", { skip: databaseUrl() === null ? "ASSETLINE_PG_URL not set" : false }, async () => {
  const l = await PgLedger.connect(databaseUrl() as string, 4);
  try {
    await l.reset();
    await l.seed(seed);
    const s = await l.snapshot();
    assert.equal(s.stock.length, 2);
    await assert.rejects(l.apply({ kind: "receive", key: "k", part: 1, location: 10, qty: 1 }), (e: unknown) => isNotImplemented(e));
  } finally {
    await l.close();
  }
});
