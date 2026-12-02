import type { Asset, Region, Site, StockRow, Technician } from "../src/model.js";
import type { Plan, Task } from "../src/plan/types.js";
import type { ValidationInput } from "../src/plan/validator.js";

/**
 * A tiny hand-built world for validator tests. Day 0 and day 1 are working
 * days for pattern 0 (07:00-15:30 UTC). Site 1 is 30 minutes from depot 0,
 * site 2 is 60 minutes from depot 0 and 30 from site 1.
 */
export function world(): ValidationInput {
  const regions: Region[] = [{ id: 0, holidays: [10] }, { id: 1, holidays: [] }];
  const sites: Site[] = [
    { id: 0, region: 0, x: 0, y: 0, utcOffsetMin: 0, isDepot: true },
    { id: 1, region: 0, x: 30, y: 0, utcOffsetMin: 0, isDepot: false },
    { id: 2, region: 0, x: 60, y: 0, utcOffsetMin: 0, isDepot: false },
    { id: 3, region: 1, x: 500, y: 500, utcOffsetMin: 0, isDepot: true },
    { id: 4, region: 0, x: 10, y: 0, utcOffsetMin: 0, isDepot: true },
  ];
  const techs: Technician[] = [
    { id: 0, depot: 0, skills: [{ skill: 1, level: 2 }], pattern: 0, phase: 0, absences: [] },
    { id: 1, depot: 0, skills: [{ skill: 1, level: 1 }, { skill: 2, level: 3 }], pattern: 0, phase: 0, absences: [[3 * 1440, 4 * 1440]] },
  ];
  const asset = (id: number, site: number, blackouts: Array<[number, number]> = []): Asset => ({
    id, site, cls: 0, criticality: 2, installedAt: -100000, meter: null, strategies: [], blackouts,
  });
  const assets = [asset(1, 1), asset(2, 2), asset(3, 1, [[2 * 1440, 3 * 1440]])];
  const task = (id: number, a: number, over: Partial<Task> = {}): Task => ({
    id, asset: a, source: "time", strategy: null, earliest: 0, latest: 7 * 1440, due: 3 * 1440,
    durationMin: 60, skill: 1, minLevel: 1, crew: 1, criticality: 2, parts: [], ...over,
  });
  const tasks = [
    task(1, 1),
    task(2, 2, { durationMin: 120, minLevel: 2 }),
    task(3, 1, { durationMin: 30, crew: 2 }),
    task(4, 3, { skill: 2, minLevel: 3, parts: [{ part: 9, qty: 2 }] }),
    task(5, 2),
  ];
  const stock: StockRow[] = [
    { part: 9, location: 0, onHand: 3 },
    { part: 9, location: 4, onHand: 5 },
    { part: 9, location: 3, onHand: 5 },
  ];
  const plan: Plan = {
    format: "assetline-plan/1",
    madeAt: 0,
    assignments: [
      { task: 1, techs: [0], start: 450, end: 510 },
      { task: 2, techs: [0], start: 540, end: 660 },
      { task: 3, techs: [0, 1], start: 1920, end: 1950 },
      { task: 4, techs: [1], start: 2000, end: 2060 },
    ],
    unscheduled: [{ task: 5, reason: "NO_CAPACITY" }],
    reservations: [{ id: "r1", task: 4, part: 9, location: 0, qty: 2 }],
  };
  return {
    plan,
    tasks: new Map(tasks.map((t) => [t.id, t])),
    techs: new Map(techs.map((t) => [t.id, t])),
    sites: new Map(sites.map((s) => [s.id, s])),
    regions: new Map(regions.map((r) => [r.id, r])),
    assets: new Map(assets.map((a) => [a.id, a])),
    stock,
  };
}

export function withPlan(base: ValidationInput, edit: (p: Plan) => Plan): ValidationInput {
  const copy = JSON.parse(JSON.stringify(base.plan)) as Plan;
  return { ...base, plan: edit(copy) };
}
