import { test } from "node:test";
import assert from "node:assert/strict";
import { containingWindow, shiftWindows } from "../src/calendar.js";
import type { Region, Site, Technician } from "../src/model.js";

const region: Region = { id: 0, holidays: [2] };
const depot: Site = { id: 0, region: 0, x: 0, y: 0, utcOffsetMin: 120, isDepot: true };
const tech = (pattern: number, phase = 0): Technician => ({ id: 0, depot: 0, skills: [], pattern, phase, absences: [] });

test("day shifts shift by the depot's UTC offset", () => {
  // 07:00 local at UTC+2 is 05:00 UTC.
  assert.deepEqual(shiftWindows(tech(0), depot, region, 0), [[300, 810]]);
});

test("weekends and holidays have no windows", () => {
  assert.deepEqual(shiftWindows(tech(0), depot, region, 5), []);
  assert.deepEqual(shiftWindows(tech(0), depot, region, 2), []);
});

test("night shifts run past midnight and work holidays", () => {
  const w = shiftWindows(tech(4), depot, region, 2);
  assert.deepEqual(w, [[2 * 1440 + 22 * 60 - 120, 2 * 1440 + 30 * 60 - 120]]);
  // A job at 01:00 local on day 3 belongs to the night shift that began on day 2.
  const start = 3 * 1440 + 60 - 120;
  assert.deepEqual(containingWindow(tech(4), depot, region, start, start + 60), w[0]);
});

test("phase moves the cycle", () => {
  assert.deepEqual(shiftWindows(tech(0, 5), depot, region, 0), []);
  assert.equal(shiftWindows(tech(0, 2), depot, region, 0).length, 1);
});

test("split shifts reject a job across the lunch break", () => {
  const base = -120;
  assert.equal(containingWindow(tech(7), depot, region, base + 10 * 60, base + 12 * 60), null);
  assert.notEqual(containingWindow(tech(7), depot, region, base + 13 * 60, base + 14 * 60), null);
});
