import { test } from "node:test";
import assert from "node:assert/strict";
import { MemoryLedger } from "../src/concurrency/memory-ledger.js";
import { initialStock, runScenario } from "../src/concurrency/run.js";
import { SCENARIOS } from "../src/concurrency/scenarios.js";
import { check } from "../src/concurrency/checker.js";

const s08 = SCENARIOS.find((s) => s.id === "S08");
const s14 = SCENARIOS.find((s) => s.id === "S14");

test("sixteen scenarios, each with 1,000 clients", () => {
  assert.equal(SCENARIOS.length, 16);
  for (const s of SCENARIOS) assert.equal(s.workload.clients, 1000);
});

test("a correct ledger passes every check", async () => {
  assert.ok(s14);
  const r = await runScenario(s14, new MemoryLedger(initialStock(s14, 1)), 1, 300);
  assert.equal(r.status, "PASS", JSON.stringify(r.checks.filter((c) => !c.ok)));
});

test("a ledger with a check-then-act race is caught", async () => {
  assert.ok(s08);
  const r = await runScenario(s08, new MemoryLedger(initialStock(s08, 1), true), 1, 300);
  assert.equal(r.status, "FAIL");
  const failed = r.checks.filter((c) => !c.ok).map((c) => c.name);
  assert.ok(failed.includes("never-negative"));
  assert.ok(failed.includes("replay"));
});

test("a lost acknowledgement and a phantom write are caught", () => {
  const initial = [{ part: 1, location: 1, onHand: 5 }];
  const op = { kind: "receive" as const, key: "a", part: 1, location: 1, qty: 1 };
  const out = check({
    initial,
    history: [{ client: 0, op, invokedAt: 0, completedAt: 1, outcome: "ok", result: { ok: true } }],
    log: [],
    final: { stock: [{ part: 1, location: 1, onHand: 5, reserved: 0 }], reservations: [] },
    samples: [],
  });
  assert.equal(out.find((c) => c.name === "acknowledged")?.ok, false);

  const phantom = check({
    initial,
    history: [],
    log: [{ seq: 1, key: "zz", kind: "receive", part: 1, location: 1, dOnHand: 1, dReserved: 0, reservation: null }],
    final: { stock: [{ part: 1, location: 1, onHand: 6, reserved: 0 }], reservations: [] },
    samples: [],
  });
  assert.equal(phantom.find((c) => c.name === "replay")?.ok, false);
});

test("log order that contradicts real time is caught", () => {
  const initial = [{ part: 1, location: 1, onHand: 5 }];
  const a = { kind: "receive" as const, key: "a", part: 1, location: 1, qty: 1 };
  const b = { kind: "receive" as const, key: "b", part: 1, location: 1, qty: 1 };
  const out = check({
    initial,
    history: [
      { client: 0, op: a, invokedAt: 0, completedAt: 1, outcome: "ok", result: { ok: true } },
      { client: 1, op: b, invokedAt: 2, completedAt: 3, outcome: "ok", result: { ok: true } },
    ],
    log: [
      { seq: 1, key: "b", kind: "receive", part: 1, location: 1, dOnHand: 1, dReserved: 0, reservation: null },
      { seq: 2, key: "a", kind: "receive", part: 1, location: 1, dOnHand: 1, dReserved: 0, reservation: null },
    ],
    final: { stock: [{ part: 1, location: 1, onHand: 7, reserved: 0 }], reservations: [] },
    samples: [],
  });
  assert.equal(out.find((c) => c.name === "real-time-order")?.ok, false);
});
