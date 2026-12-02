import { test } from "node:test";
import assert from "node:assert/strict";
import { validatePlan, type ViolationCode } from "../src/plan/validator.js";
import type { Plan } from "../src/plan/types.js";
import { world, withPlan } from "./world.js";

function codes(edit: (p: Plan) => Plan): ViolationCode[] {
  const r = validatePlan(withPlan(world(), edit));
  return Object.keys(r.byCode).sort() as ViolationCode[];
}

function setAssignment(p: Plan, task: number, start: number, end: number, techs?: number[]): Plan {
  const a = p.assignments.find((x) => x.task === task);
  if (!a) throw new Error("no such assignment");
  a.start = start;
  a.end = end;
  if (techs) a.techs = techs;
  return p;
}

test("the hand-built plan is valid", () => {
  const r = validatePlan(world());
  assert.equal(r.total, 0, JSON.stringify(r.violations));
});

test("double booking is caught", () => {
  assert.ok(codes((p) => setAssignment(p, 2, 480, 600)).includes("V-OVERLAP"));
});

test("too little travel between jobs is caught", () => {
  // site 1 -> site 2 needs 30 minutes; leave only 10.
  assert.deepEqual(codes((p) => setAssignment(p, 2, 520, 640)), ["V-TRAVEL"]);
});

test("leaving the depot too late for the first job is caught", () => {
  // Shift starts 420; site 1 is 30 minutes away.
  assert.deepEqual(codes((p) => setAssignment(p, 1, 430, 490)), ["V-TRAVEL"]);
});

test("not getting back to the depot before the shift ends is caught", () => {
  // Shift ends 930; site 2 is 60 minutes from the depot.
  assert.deepEqual(codes((p) => setAssignment(p, 2, 790, 910)), ["V-TRAVEL"]);
});

test("work outside the shift is caught", () => {
  assert.ok(codes((p) => setAssignment(p, 1, 1000, 1060)).includes("V-SHIFT"));
});

test("work on a holiday is caught", () => {
  const d = 10 * 1440;
  assert.ok(codes((p) => setAssignment(p, 1, d + 480, d + 540)).includes("V-SHIFT"));
});

test("work during an absence is caught", () => {
  const d = 3 * 1440;
  assert.ok(codes((p) => setAssignment(p, 4, d + 480, d + 540)).includes("V-ABSENT"));
});

test("missing skill level is caught", () => {
  assert.ok(codes((p) => setAssignment(p, 2, 1920 + 60, 1920 + 180, [1])).includes("V-SKILL"));
});

test("wrong crew size is caught", () => {
  assert.ok(codes((p) => setAssignment(p, 3, 1920, 1950, [0])).includes("V-CREW"));
  assert.ok(codes((p) => setAssignment(p, 3, 1920, 1950, [0, 0])).includes("V-CREW"));
});

test("wrong duration and window are caught", () => {
  assert.ok(codes((p) => setAssignment(p, 1, 450, 500)).includes("V-DURATION"));
  const late = 8 * 1440 + 480;
  assert.ok(codes((p) => setAssignment(p, 1, late, late + 60)).includes("V-WINDOW"));
});

test("two jobs on one asset at once are caught", () => {
  // Task 4's asset differs; move task 1 (asset 1) onto task 3's slot (asset 1).
  assert.ok(codes((p) => setAssignment(p, 1, 1920, 1980, [1])).includes("V-ASSET"));
});

test("work during an asset blackout is caught", () => {
  const d = 2 * 1440;
  assert.ok(codes((p) => setAssignment(p, 4, d + 480, d + 540)).includes("V-BLACKOUT"));
});

test("coverage: missing, duplicate, unknown and bad reasons", () => {
  assert.ok(codes((p) => ({ ...p, unscheduled: [] })).includes("V-MISSING"));
  assert.ok(codes((p) => ({ ...p, unscheduled: [...p.unscheduled, { task: 1, reason: "NO_CAPACITY" }] })).includes("V-DUP"));
  assert.ok(codes((p) => ({ ...p, unscheduled: [...p.unscheduled, { task: 99, reason: "NO_CAPACITY" }] })).includes("V-UNKNOWN"));
  assert.ok(codes((p) => ({ ...p, unscheduled: [{ task: 5, reason: "BUSY" as never }] })).includes("V-REASON"));
});

test("parts: short, oversold, wrong place, too soon, duplicate, orphan", () => {
  assert.ok(codes((p) => ({ ...p, reservations: [] })).includes("V-PARTS"));
  assert.ok(codes((p) => ({ ...p, reservations: [{ id: "r1", task: 4, part: 9, location: 0, qty: 4 }] })).includes("V-STOCK"));
  assert.ok(codes((p) => ({ ...p, reservations: [{ id: "r1", task: 4, part: 9, location: 3, qty: 2 }] })).includes("V-PARTS-LOC"));
  // From another depot, on the plan's first day: the parts cannot arrive in time.
  const early = (p: Plan) => setAssignment({ ...p, reservations: [{ id: "r1", task: 4, part: 9, location: 4, qty: 2 }] }, 4, 480, 540);
  assert.deepEqual(codes(early), ["V-PARTS-LEAD"]);
  assert.deepEqual(codes((p) => ({ ...p, reservations: [{ id: "r1", task: 4, part: 9, location: 4, qty: 2 }] })), []);
  assert.ok(codes((p) => ({ ...p, reservations: [...p.reservations, { id: "r1", task: 4, part: 9, location: 0, qty: 1 }] })).includes("V-PARTS-DUP"));
  assert.ok(codes((p) => ({ ...p, reservations: [...p.reservations, { id: "r2", task: 5, part: 9, location: 0, qty: 1 }] })).includes("V-PARTS-ORPHAN"));
});
