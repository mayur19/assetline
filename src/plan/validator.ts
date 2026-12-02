import type { Asset, Region, Site, StockRow, Technician } from "../model.js";
import { containingWindow } from "../calendar.js";
import { travelMinutes } from "../geo.js";
import { MIN_PER_DAY } from "../time.js";
import { UNSCHEDULED_REASONS, type Assignment, type Plan, type Task } from "./types.js";

/**
 * Plan validator (SPEC §5.3). It is deliberately simple and independent of
 * the planner: a plan is accepted only when this finds nothing.
 */

export type ViolationCode =
  | "V-UNKNOWN"
  | "V-DUP"
  | "V-MISSING"
  | "V-REASON"
  | "V-DURATION"
  | "V-WINDOW"
  | "V-CREW"
  | "V-SKILL"
  | "V-ABSENT"
  | "V-SHIFT"
  | "V-BLACKOUT"
  | "V-OVERLAP"
  | "V-TRAVEL"
  | "V-ASSET"
  | "V-PARTS"
  | "V-PARTS-DUP"
  | "V-PARTS-LOC"
  | "V-PARTS-LEAD"
  | "V-PARTS-ORPHAN"
  | "V-STOCK";

export interface Violation {
  code: ViolationCode;
  task?: number;
  tech?: number;
  detail: string;
}

export interface ValidationInput {
  plan: Plan;
  tasks: ReadonlyMap<number, Task>;
  techs: ReadonlyMap<number, Technician>;
  sites: ReadonlyMap<number, Site>;
  regions: ReadonlyMap<number, Region>;
  assets: ReadonlyMap<number, Asset>;
  stock: readonly StockRow[];
}

export interface ValidationResult {
  ok: boolean;
  total: number;
  byCode: Partial<Record<ViolationCode, number>>;
  /** First violations found, capped at `maxReported`. */
  violations: Violation[];
}

interface Job {
  a: Assignment;
  task: Task;
  site: Site;
}

class Collector {
  readonly byCode: Partial<Record<ViolationCode, number>> = {};
  readonly list: Violation[] = [];
  total = 0;

  constructor(private readonly max: number) {}

  add(v: Violation): void {
    this.total++;
    this.byCode[v.code] = (this.byCode[v.code] ?? 0) + 1;
    if (this.list.length < this.max) this.list.push(v);
  }
}

function overlaps(s: number, e: number, ranges: ReadonlyArray<readonly [number, number]>): boolean {
  for (const [a, b] of ranges) if (s < b && a < e) return true;
  return false;
}

function siteOf(input: ValidationInput, assetId: number): Site | undefined {
  const asset = input.assets.get(assetId);
  return asset ? input.sites.get(asset.site) : undefined;
}

export function validatePlan(input: ValidationInput, maxReported = 1000): ValidationResult {
  const out = new Collector(maxReported);
  const placed = new Map<number, Assignment>();
  const jobsByTech = new Map<number, Job[]>();
  const jobsByAsset = new Map<number, Job[]>();

  for (const a of input.plan.assignments) {
    const task = input.tasks.get(a.task);
    if (!task) {
      out.add({ code: "V-UNKNOWN", task: a.task, detail: "assignment for a task that is not in the demand" });
      continue;
    }
    if (placed.has(a.task)) {
      out.add({ code: "V-DUP", task: a.task, detail: "task assigned more than once" });
      continue;
    }
    placed.set(a.task, a);
    const site = siteOf(input, task.asset);
    if (!site) {
      out.add({ code: "V-UNKNOWN", task: a.task, detail: `asset ${task.asset} or its site is unknown` });
      continue;
    }
    checkAssignment(input, a, task, out);
    const job: Job = { a, task, site };
    for (const t of new Set(a.techs)) push(jobsByTech, t, job);
    push(jobsByAsset, task.asset, job);
  }

  checkCoverage(input, placed, out);
  for (const [tech, jobs] of jobsByTech) checkTechDay(input, tech, jobs, out);
  for (const [asset, jobs] of jobsByAsset) checkAssetOverlap(asset, jobs, out);
  checkParts(input, placed, out);

  return { ok: out.total === 0, total: out.total, byCode: out.byCode, violations: out.list };
}

function push<K, V>(m: Map<K, V[]>, k: K, v: V): void {
  const list = m.get(k);
  if (list) list.push(v);
  else m.set(k, [v]);
}

function checkAssignment(input: ValidationInput, a: Assignment, task: Task, out: Collector): void {
  if (a.end - a.start !== task.durationMin) {
    out.add({ code: "V-DURATION", task: task.id, detail: `runs ${a.end - a.start} min, needs ${task.durationMin}` });
  }
  if (a.start < task.earliest || a.end > task.latest) {
    out.add({ code: "V-WINDOW", task: task.id, detail: `[${a.start}, ${a.end}) outside [${task.earliest}, ${task.latest}]` });
  }
  if (a.techs.length !== task.crew || new Set(a.techs).size !== a.techs.length) {
    out.add({ code: "V-CREW", task: task.id, detail: `crew of ${task.crew} needed, got [${a.techs.join(", ")}]` });
  }
  const asset = input.assets.get(task.asset);
  if (asset && overlaps(a.start, a.end, asset.blackouts)) {
    out.add({ code: "V-BLACKOUT", task: task.id, detail: `asset ${asset.id} is blacked out` });
  }
  for (const techId of a.techs) checkTechFit(input, a, task, techId, out);
}

function checkTechFit(input: ValidationInput, a: Assignment, task: Task, techId: number, out: Collector): void {
  const tech = input.techs.get(techId);
  if (!tech) {
    out.add({ code: "V-UNKNOWN", task: task.id, tech: techId, detail: "unknown technician" });
    return;
  }
  const lvl = tech.skills.find((s) => s.skill === task.skill)?.level ?? 0;
  if (lvl < task.minLevel) {
    out.add({ code: "V-SKILL", task: task.id, tech: techId, detail: `skill ${task.skill} level ${lvl} < ${task.minLevel}` });
  }
  if (overlaps(a.start, a.end, tech.absences)) {
    out.add({ code: "V-ABSENT", task: task.id, tech: techId, detail: "technician is absent" });
  }
  const depot = input.sites.get(tech.depot);
  const region = depot ? input.regions.get(depot.region) : undefined;
  if (!depot || !region || !containingWindow(tech, depot, region, a.start, a.end)) {
    out.add({ code: "V-SHIFT", task: task.id, tech: techId, detail: "not inside one shift window" });
  }
}

function checkCoverage(input: ValidationInput, placed: ReadonlyMap<number, Assignment>, out: Collector): void {
  const left = new Set<number>();
  for (const u of input.plan.unscheduled) {
    if (!input.tasks.has(u.task)) out.add({ code: "V-UNKNOWN", task: u.task, detail: "unscheduled entry for unknown task" });
    else if (placed.has(u.task) || left.has(u.task)) out.add({ code: "V-DUP", task: u.task, detail: "task listed twice" });
    if (!(UNSCHEDULED_REASONS as readonly string[]).includes(u.reason)) {
      out.add({ code: "V-REASON", task: u.task, detail: `unknown reason ${String(u.reason)}` });
    }
    left.add(u.task);
  }
  for (const id of input.tasks.keys()) {
    if (!placed.has(id) && !left.has(id)) out.add({ code: "V-MISSING", task: id, detail: "neither assigned nor unscheduled" });
  }
}

/**
 * Within each shift window the technician leaves the depot, visits jobs in
 * start order with enough travel time between them, and gets back before
 * the window ends.
 */
function checkTechDay(input: ValidationInput, techId: number, jobs: Job[], out: Collector): void {
  const tech = input.techs.get(techId);
  const depot = tech ? input.sites.get(tech.depot) : undefined;
  const region = depot ? input.regions.get(depot.region) : undefined;
  jobs.sort((x, y) => x.a.start - y.a.start || x.a.end - y.a.end);
  for (let i = 1; i < jobs.length; i++) {
    const p = jobs[i - 1] as Job;
    const n = jobs[i] as Job;
    if (n.a.start < p.a.end) {
      out.add({ code: "V-OVERLAP", task: n.task.id, tech: techId, detail: `overlaps task ${p.task.id}` });
    }
  }
  if (!tech || !depot || !region) return;
  let prev: Job | null = null;
  let prevWin: [number, number] | null = null;
  for (const j of jobs) {
    const w = containingWindow(tech, depot, region, j.a.start, j.a.end);
    if (!w) continue;
    const sameWin = prevWin !== null && prev !== null && prevWin[0] === w[0];
    if (sameWin && prev) {
      const need = travelMinutes(prev.site, j.site);
      if (j.a.start - prev.a.end < need && j.a.start >= prev.a.end) {
        out.add({ code: "V-TRAVEL", task: j.task.id, tech: techId, detail: `needs ${need} min from task ${prev.task.id}` });
      }
    } else {
      if (prev && prevWin) checkReturn(prev, prevWin, depot, techId, out);
      const need = travelMinutes(depot, j.site);
      if (j.a.start - w[0] < need) {
        out.add({ code: "V-TRAVEL", task: j.task.id, tech: techId, detail: `needs ${need} min from the depot` });
      }
    }
    prev = j;
    prevWin = w;
  }
  if (prev && prevWin) checkReturn(prev, prevWin, depot, techId, out);
}

function checkReturn(last: Job, win: [number, number], depot: Site, techId: number, out: Collector): void {
  const need = travelMinutes(last.site, depot);
  if (win[1] - last.a.end < need) {
    out.add({ code: "V-TRAVEL", task: last.task.id, tech: techId, detail: `cannot get back to the depot (${need} min)` });
  }
}

function checkAssetOverlap(asset: number, jobs: Job[], out: Collector): void {
  jobs.sort((x, y) => x.a.start - y.a.start);
  let maxEnd = -Infinity;
  let holder = -1;
  for (const j of jobs) {
    if (j.a.start < maxEnd) {
      out.add({ code: "V-ASSET", task: j.task.id, detail: `asset ${asset} already worked on by task ${holder}` });
    }
    if (j.a.end > maxEnd) {
      maxEnd = j.a.end;
      holder = j.task.id;
    }
  }
}

function checkParts(input: ValidationInput, placed: ReadonlyMap<number, Assignment>, out: Collector): void {
  const onHand = new Map<string, number>();
  for (const s of input.stock) onHand.set(`${s.part}@${s.location}`, s.onHand);
  const used = new Map<string, number>();
  const ids = new Set<string>();
  const perTask = new Map<number, Map<number, number>>();

  for (const r of input.plan.reservations) {
    if (ids.has(r.id)) {
      out.add({ code: "V-PARTS-DUP", task: r.task, detail: `reservation ${r.id} used twice` });
      continue;
    }
    ids.add(r.id);
    const a = placed.get(r.task);
    const task = input.tasks.get(r.task);
    if (!a || !task) {
      out.add({ code: "V-PARTS-ORPHAN", task: r.task, detail: `reservation ${r.id} for a task that is not placed` });
      continue;
    }
    const key = `${r.part}@${r.location}`;
    used.set(key, (used.get(key) ?? 0) + r.qty);
    const m = perTask.get(r.task) ?? new Map<number, number>();
    m.set(r.part, (m.get(r.part) ?? 0) + r.qty);
    perTask.set(r.task, m);
    checkReservationPlace(input, a, task, r.location, r.id, out);
  }

  for (const [key, qty] of used) {
    const have = onHand.get(key) ?? 0;
    if (qty > have) out.add({ code: "V-STOCK", detail: `${key}: reserved ${qty}, on hand ${have}` });
  }
  for (const [id, a] of placed) {
    const task = input.tasks.get(id);
    if (!task) continue;
    const got = perTask.get(id);
    for (const line of task.parts) {
      const qty = got?.get(line.part) ?? 0;
      if (qty < line.qty) {
        out.add({ code: "V-PARTS", task: a.task, detail: `part ${line.part}: reserved ${qty} of ${line.qty}` });
      }
    }
  }
}

function checkReservationPlace(
  input: ValidationInput,
  a: Assignment,
  task: Task,
  location: number,
  id: string,
  out: Collector,
): void {
  const loc = input.sites.get(location);
  const site = siteOf(input, task.asset);
  if (!loc || !loc.isDepot || !site || loc.region !== site.region) {
    out.add({ code: "V-PARTS-LOC", task: task.id, detail: `reservation ${id} is not at a depot in the asset's region` });
    return;
  }
  const atOwnDepot = a.techs.some((t) => input.techs.get(t)?.depot === location);
  if (!atOwnDepot && a.start < input.plan.madeAt + MIN_PER_DAY) {
    out.add({ code: "V-PARTS-LEAD", task: task.id, detail: `parts from depot ${location} need a day to arrive` });
  }
}
