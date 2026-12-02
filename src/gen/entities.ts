import type { Asset, AssetClass, Part, PartLine, Region, Site, Strategy, Technician } from "../model.js";
import { PATTERNS } from "../calendar.js";
import { Rng } from "../util/rng.js";
import { HORIZON_DAYS, HORIZON_END, HISTORY_START, MIN_PER_DAY } from "../time.js";
import type { Counts } from "./scale.js";

/**
 * Per-entity generators. Each function derives everything from
 * (seed, kind, id) so entities can be produced in any order or in parallel.
 */

export const SKILL_NAMES = [
  "mechanical", "electrical", "instrumentation", "hydraulics", "pneumatics", "hvac",
  "welding", "rigging", "controls", "lubrication", "vibration", "thermography",
  "high-voltage", "low-voltage", "rotating", "static", "civil", "coatings",
  "boilers", "compressors", "conveyors", "cranes", "pumps", "valves",
];

const CLASS_STEMS = [
  "pump", "motor", "compressor", "conveyor", "fan", "valve", "transformer", "breaker",
  "boiler", "chiller", "crane", "gearbox", "heat-exchanger", "turbine", "generator",
];
const CLASS_VARIANTS = ["light", "standard", "heavy", "critical"];

/** Interval choices for time strategies and their weights (SPEC §4.3). */
const INTERVALS: Array<[number, number]> = [[30, 0.05], [60, 0.1], [90, 0.25], [180, 0.3], [365, 0.3]];

export function genRegion(seed: number, id: number): Region {
  const r = Rng.for(seed, "region", id);
  const days = new Set<number>();
  while (days.size < 10) days.add(r.int(0, HORIZON_DAYS - 1));
  return { id, holidays: [...days].sort((a, b) => a - b) };
}

function regionCentre(seed: number, region: number): [number, number] {
  const r = Rng.for(seed, "region-centre", region);
  return [r.int(150, 1850), r.int(150, 1850)];
}

export function genSite(seed: number, id: number, c: Counts): Site {
  const r = Rng.for(seed, "site", id);
  const region = id % c.regions;
  const [cx, cy] = regionCentre(seed, region);
  const ang = r.next() * Math.PI * 2;
  const dist = 150 * Math.sqrt(r.next());
  const offsetHours = (region % 7) - 3;
  return {
    id,
    region,
    x: Math.round((cx + Math.cos(ang) * dist) * 10) / 10,
    y: Math.round((cy + Math.sin(ang) * dist) * 10) / 10,
    utcOffsetMin: offsetHours * 60,
    isDepot: Math.floor(id / c.regions) < c.depotsPerRegion,
  };
}

export function genClass(seed: number, id: number, c: Counts): AssetClass {
  const r = Rng.for(seed, "class", id);
  const stem = CLASS_STEMS[id % CLASS_STEMS.length];
  const variant = CLASS_VARIANTS[Math.floor(id / CLASS_STEMS.length) % CLASS_VARIANTS.length];
  return {
    id,
    name: `${stem}-${variant}`,
    skill: r.int(0, c.skills - 1),
    weibullBeta: Math.round((0.8 + r.next() * 2.7) * 100) / 100,
    weibullEtaDays: r.int(800, 3000),
    repairMu: Math.round((4.5 + r.next() * 1.5) * 1000) / 1000,
    repairSigma: Math.round((0.3 + r.next() * 0.5) * 1000) / 1000,
    hasMeter: r.chance(0.6),
    meterRatePerDay: r.int(4, 24),
  };
}

export function genPart(seed: number, id: number): Part {
  const r = Rng.for(seed, "part", id);
  return {
    id,
    name: `P-${String(id).padStart(7, "0")}`,
    unitCost: Math.round(r.lognormal(4, 1.2) * 100) / 100,
    leadDays: r.int(1, 60),
  };
}

/** Which site an asset sits at; cheap so technician placement can sample it. */
export function assetSite(seed: number, id: number, c: Counts): number {
  const r = Rng.for(seed, "asset-site", id);
  return r.powerLaw(c.sites, 1.6);
}

function pickInterval(r: Rng): number {
  let u = r.next();
  for (const [days, w] of INTERVALS) {
    if (u < w) return days;
    u -= w;
  }
  return 365;
}

function partLines(r: Rng, cls: number, c: Counts): PartLine[] {
  const n = r.int(0, 3);
  const pool = Math.min(300, c.parts);
  const base = (cls * 3301) % c.parts;
  const lines: PartLine[] = [];
  const seen = new Set<number>();
  for (let i = 0; i < n; i++) {
    const part = (base + r.powerLaw(pool, 2)) % c.parts;
    if (seen.has(part)) continue;
    seen.add(part);
    lines.push({ part, qty: r.int(1, 4) });
  }
  return lines;
}

export function genAsset(seed: number, id: number, c: Counts, classes: readonly AssetClass[]): Asset {
  const r = Rng.for(seed, "asset", id);
  const clsId = r.int(0, c.classes - 1);
  const cls = classes[clsId];
  if (!cls) throw new Error(`missing class ${clsId}`);
  const installedAt = HISTORY_START + r.int(-3650, 3400) * MIN_PER_DAY;
  const strategies: Strategy[] = [];
  const n = r.int(1, 3);
  for (let k = 0; k < n; k++) {
    const meter = cls.hasMeter && k === 0 && r.chance(0.5);
    strategies.push({
      id: id * 4 + k,
      kind: meter ? "meter" : "time",
      intervalDays: meter ? 0 : pickInterval(r),
      intervalUnits: meter ? cls.meterRatePerDay * pickInterval(r) : 0,
      durationMin: r.int(4, 12) * 15,
      skill: r.chance(0.75) ? cls.skill : r.int(0, c.skills - 1),
      minLevel: r.pick([1, 1, 1, 2, 2, 3]),
      crew: r.chance(0.1) ? 2 : 1,
      tolerance: 0.1,
      parts: partLines(r, clsId, c),
    });
  }
  const blackouts: Array<[number, number]> = [];
  if (r.chance(0.2)) {
    const k = r.int(1, 3);
    for (let i = 0; i < k; i++) {
      const start = r.int(0, HORIZON_DAYS - 15) * MIN_PER_DAY;
      blackouts.push([start, Math.min(HORIZON_END, start + r.int(1, 14) * MIN_PER_DAY)]);
    }
    blackouts.sort((a, b) => a[0] - b[0]);
  }
  return {
    id,
    site: assetSite(seed, id, c),
    cls: clsId,
    criticality: r.pick([1, 2, 2, 3, 3, 3, 4, 4, 5]),
    installedAt: Math.min(installedAt, -30 * MIN_PER_DAY),
    meter: cls.hasMeter ? id : null,
    strategies,
    blackouts,
  };
}

/** Nearest depot in the same region as `site`. */
export function nearestDepot(site: Site, depotsByRegion: ReadonlyMap<number, readonly Site[]>): Site {
  const depots = depotsByRegion.get(site.region);
  if (!depots || depots.length === 0) throw new Error(`region ${site.region} has no depot`);
  let best = depots[0] as Site;
  let bestD = Infinity;
  for (const d of depots) {
    const dist = Math.hypot(d.x - site.x, d.y - site.y);
    if (dist < bestD || (dist === bestD && d.id < best.id)) {
      best = d;
      bestD = dist;
    }
  }
  return best;
}

/**
 * Technicians are placed where the work is: each one samples an asset and
 * joins the depot nearest to it, and leans towards that asset's class skill.
 */
export function genTech(
  seed: number,
  id: number,
  c: Counts,
  sites: readonly Site[],
  depotsByRegion: ReadonlyMap<number, readonly Site[]>,
  classes: readonly AssetClass[],
): Technician {
  const r = Rng.for(seed, "tech", id);
  const anchor = r.int(0, c.assets - 1);
  const site = sites[assetSite(seed, anchor, c)];
  if (!site) throw new Error("bad anchor site");
  const depot = nearestDepot(site, depotsByRegion);
  const anchorClass = classes[Rng.for(seed, "asset", anchor).int(0, c.classes - 1)];
  const skills = new Map<number, number>();
  skills.set(anchorClass ? anchorClass.skill : 0, r.int(1, 3));
  const extra = r.int(0, 3);
  for (let i = 0; i < extra; i++) skills.set(r.int(0, c.skills - 1), r.int(1, 3));
  const absences: Array<[number, number]> = [];
  const blocks = r.int(2, 4);
  for (let i = 0; i < blocks; i++) {
    const start = r.int(0, HORIZON_DAYS - 11) * MIN_PER_DAY;
    absences.push([start, start + r.int(3, 10) * MIN_PER_DAY]);
  }
  if (r.chance(0.01)) {
    const start = r.int(0, HORIZON_DAYS - 91) * MIN_PER_DAY;
    absences.push([start, start + r.int(30, 90) * MIN_PER_DAY]);
  }
  absences.sort((a, b) => a[0] - b[0]);
  const pattern = r.powerLaw(PATTERNS.length, 1.8);
  const len = PATTERNS[pattern]?.days.length ?? 7;
  return {
    id,
    depot: depot.id,
    skills: [...skills.entries()].sort((a, b) => a[0] - b[0]).map(([skill, level]) => ({ skill, level })),
    pattern,
    phase: r.int(0, len - 1),
    absences,
  };
}
