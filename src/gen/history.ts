import type { Asset, AssetClass, MeterReading, WorkOrder } from "../model.js";
import { Rng } from "../util/rng.js";
import { HISTORY_START, MIN_PER_DAY } from "../time.js";
import type { Counts } from "./scale.js";

/**
 * Failure and maintenance history for one asset (SPEC §4.4).
 *
 * Failures follow a renewal process: starting at installation, uptime until
 * the next failure is Weibull(beta, eta) for the asset's class, repair time
 * is lognormal, and the clock restarts when the repair ends. Only events
 * with downStart in [HISTORY_START, 0) are written. A repair still running
 * at minute 0 is written with downEnd > 0; it is open corrective work.
 */
export interface Calibration {
  /** PM orders per asset: uniform in [pmMin, pmMax] plus one with chance pmExtra. */
  pmMin: number;
  pmMax: number;
  pmExtra: number;
  /** Readings per metered asset: uniform in [readMin, readMax]. */
  readMin: number;
  readMax: number;
}

/** Orders and readings per asset that make scale 1 hit 10M and 50M. */
export const ORDERS_PER_ASSET = 5;
export const READINGS_PER_ASSET = 25;

export const MAX_ORDERS_PER_ASSET = 64;

export function genWorkOrders(seed: number, asset: Asset, cls: AssetClass, c: Counts, cal: Calibration): WorkOrder[] {
  const r = Rng.for(seed, "history", asset.id);
  const out: WorkOrder[] = [];
  let t = asset.installedAt;
  let k = 0;
  while (t < 0 && k < MAX_ORDERS_PER_ASSET / 2) {
    const up = Math.max(1, Math.round(r.weibull(cls.weibullBeta, cls.weibullEtaDays) * MIN_PER_DAY));
    const fail = t + up;
    const repair = Math.max(15, Math.round(r.lognormal(cls.repairMu, cls.repairSigma)));
    if (fail >= 0) break;
    if (fail >= HISTORY_START) {
      out.push({
        id: asset.id * MAX_ORDERS_PER_ASSET + k,
        asset: asset.id,
        kind: "CM",
        strategy: null,
        failure: true,
        downStart: fail,
        downEnd: fail + repair,
        laborMin: repair * (r.chance(0.15) ? 2 : 1),
        tech: r.int(0, c.techs - 1),
        parts: [],
      });
      k++;
    }
    t = fail + repair;
  }
  const obsStart = Math.max(asset.installedAt, HISTORY_START);
  const pmCount = r.int(cal.pmMin, cal.pmMax) + (r.chance(cal.pmExtra) ? 1 : 0);
  for (let i = 0; i < pmCount && k < MAX_ORDERS_PER_ASSET; i++) {
    const strat = asset.strategies[i % asset.strategies.length];
    if (!strat) break;
    const start = r.int(obsStart, -strat.durationMin - 1);
    out.push({
      id: asset.id * MAX_ORDERS_PER_ASSET + k,
      asset: asset.id,
      kind: "PM",
      strategy: strat.id,
      failure: false,
      downStart: start,
      downEnd: start + strat.durationMin,
      laborMin: strat.durationMin * strat.crew,
      tech: r.int(0, c.techs - 1),
      parts: strat.parts,
    });
    k++;
  }
  out.sort((a, b) => a.downStart - b.downStart || a.id - b.id);
  return out;
}

/** Days of meter history written before the horizon. */
export const METER_HISTORY_DAYS = 730;

export function genReadings(seed: number, asset: Asset, cls: AssetClass, cal: Calibration): MeterReading[] {
  if (asset.meter === null) return [];
  const r = Rng.for(seed, "readings", asset.id);
  const start = Math.max(asset.installedAt, -METER_HISTORY_DAYS * MIN_PER_DAY);
  const n = r.int(cal.readMin, cal.readMax);
  const times: number[] = [];
  for (let i = 0; i < n; i++) times.push(r.int(start, -1));
  times.sort((a, b) => a - b);
  const out: MeterReading[] = [];
  let value = Math.round(r.next() * 5000);
  let prev = start;
  for (const at of times) {
    const days = (at - prev) / MIN_PER_DAY;
    prev = at;
    const reset = r.chance(0.01);
    if (reset) value = r.int(0, 50);
    else value += cls.meterRatePerDay * days * r.lognormal(0, 0.25);
    out.push({ meter: asset.meter, asset: asset.id, at, value: Math.round(value * 10) / 10, reset });
  }
  return out;
}

export function workOrderCsv(w: WorkOrder): string {
  const parts = w.parts.map((p) => `${p.part}:${p.qty}`).join("|");
  return `${w.id},${w.asset},${w.kind},${w.strategy ?? ""},${w.failure ? 1 : 0},${w.downStart},${w.downEnd},${w.laborMin},${w.tech},${parts}`;
}

export function parseWorkOrderCsv(line: string): WorkOrder {
  const f = line.split(",");
  if (f.length !== 10) throw new Error(`bad work order line: ${line}`);
  const parts = (f[9] ?? "")
    .split("|")
    .filter((s) => s.length > 0)
    .map((s) => {
      const [p, q] = s.split(":");
      return { part: Number(p), qty: Number(q) };
    });
  return {
    id: Number(f[0]),
    asset: Number(f[1]),
    kind: f[2] === "CM" ? "CM" : "PM",
    strategy: f[3] ? Number(f[3]) : null,
    failure: f[4] === "1",
    downStart: Number(f[5]),
    downEnd: Number(f[6]),
    laborMin: Number(f[7]),
    tech: Number(f[8]),
    parts,
  };
}

export function readingCsv(m: MeterReading): string {
  return `${m.meter},${m.asset},${m.at},${m.value},${m.reset ? 1 : 0}`;
}

/**
 * Per-seed calibration. Failure counts depend on the generated class
 * parameters, so a fixed sample of assets is simulated first and the PM
 * count is set to make up the difference to ORDERS_PER_ASSET. Readings are
 * scaled by the share of metered classes.
 */
export function calibrate(seed: number, c: Counts, classes: readonly AssetClass[], sample: (i: number) => Asset): Calibration {
  const n = 4000;
  const probe: Calibration = { pmMin: 0, pmMax: 0, pmExtra: 0, readMin: 0, readMax: 0 };
  let failures = 0;
  for (let i = 0; i < n; i++) {
    const a = sample(i);
    const cls = classes[a.cls] as AssetClass;
    failures += genWorkOrders(seed, a, cls, c, probe).length;
  }
  const pmMean = Math.max(1, ORDERS_PER_ASSET - failures / n);
  const base = Math.floor(pmMean);
  const metered = classes.filter((k) => k.hasMeter).length / classes.length;
  const perMetered = metered > 0 ? READINGS_PER_ASSET / metered : 0;
  return {
    pmMin: Math.max(0, base - 1),
    pmMax: base + 1,
    pmExtra: pmMean - base,
    readMin: Math.max(1, Math.round(perMetered * 0.45)),
    readMax: Math.max(1, Math.round(perMetered * 1.55)),
  };
}
