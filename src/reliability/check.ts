import type { AssetClass } from "../model.js";
import { buildContext } from "../gen/generate.js";
import { genAsset } from "../gen/entities.js";
import { genWorkOrders } from "../gen/history.js";
import { HISTORY_START } from "../time.js";
import { isNotImplemented } from "../util/notimpl.js";
import { close, loadFixtures, toOrders, TOL_CLOSED, TOL_ITERATIVE, type AssetFixture } from "./fixtures.js";
import * as M from "./metrics.js";

export interface CaseResult {
  id: string;
  figure: string;
  ok: boolean;
  note: string;
}

function attempt(id: string, figure: string, fn: () => boolean, expected: unknown): CaseResult {
  try {
    const ok = fn();
    return { id, figure, ok, note: ok ? "" : `expected ${JSON.stringify(expected)}` };
  } catch (err) {
    if (isNotImplemented(err)) return { id, figure, ok: false, note: err.taskId };
    return { id, figure, ok: false, note: String(err) };
  }
}

function assetCases(fx: AssetFixture): CaseResult[] {
  const o = toOrders(fx);
  const w = fx.window;
  const e = fx.expect;
  const out: CaseResult[] = [
    attempt(fx.id, "failures", () => M.failuresIn(o, w).length === e.failures, e.failures),
    attempt(fx.id, "downtime", () => close(M.downtimeMinutes(o, w), e.downtimeMinutes, TOL_CLOSED), e.downtimeMinutes),
    attempt(fx.id, "MTTR", () => close(M.mttrHours(o, w), e.mttrHours, TOL_CLOSED), e.mttrHours),
    attempt(fx.id, "MTBF", () => close(M.mtbfHours(o, w), e.mtbfHours, TOL_CLOSED), e.mtbfHours),
    attempt(fx.id, "failure rate", () => close(M.failureRatePer1000h(o, w), e.failureRatePer1000h, TOL_CLOSED), e.failureRatePer1000h),
    attempt(fx.id, "Ai", () => close(M.inherentAvailability(o, w), e.inherentAvailability, TOL_CLOSED), e.inherentAvailability),
    attempt(fx.id, "Ao", () => close(M.operationalAvailability(o, w), e.operationalAvailability, TOL_CLOSED), e.operationalAvailability),
  ];
  if (e.intervals) {
    const want = e.intervals;
    out.push(attempt(fx.id, "intervals", () => {
      const got = M.renewalIntervals(o, fx.installedAt, w);
      return got.length === want.length && got.every((g, i) => g.complete === want[i]?.complete && close(g.days, want[i]?.days ?? NaN, TOL_CLOSED));
    }, want));
  }
  if (e.weibull) {
    const want = e.weibull;
    const iv = e.intervals ?? [];
    out.push(attempt(fx.id, "Weibull", () => {
      const f = M.fitWeibull(iv);
      return f !== null && close(f.beta, want.beta, TOL_ITERATIVE) && close(f.etaDays, want.etaDays, TOL_ITERATIVE);
    }, want));
  }
  if (e.b10Days !== undefined && e.weibull) {
    const fit = e.weibull;
    const want = e.b10Days;
    out.push(attempt(fx.id, "B10", () => close(M.b10Days(fit), want, TOL_CLOSED), want));
  }
  if (e.powerLaw !== undefined) {
    const want = e.powerLaw;
    out.push(attempt(fx.id, "power law", () => {
      const f = M.fitPowerLaw(o, w);
      if (want === null) return f === null;
      return f !== null && close(f.beta, want.beta, TOL_CLOSED) && close(f.lambda, want.lambda, TOL_CLOSED);
    }, want));
  }
  return out;
}

export function fixtureCases(dir: string): CaseResult[] {
  const { assets, weibull } = loadFixtures(dir);
  const out = assets.flatMap(assetCases);
  for (const fx of weibull) {
    const want = fx.expect.weibull;
    out.push(attempt(fx.id, "Weibull", () => {
      const f = M.fitWeibull(fx.intervals);
      if (want === null) return f === null;
      return f !== null && close(f.beta, want.beta, TOL_ITERATIVE) && close(f.etaDays, want.etaDays, TOL_ITERATIVE);
    }, want));
    if (want && fx.expect.b10Days !== null) {
      const b = fx.expect.b10Days;
      out.push(attempt(fx.id, "B10", () => close(M.b10Days(want), b, TOL_CLOSED), b));
    }
  }
  return out;
}

/** Fitted parameters must land within 5% of the generator's ground truth. */
export const RECOVERY_TOLERANCE = 0.05;

/**
 * Ground-truth recovery (SPEC §7.5): generate failure histories, fit a
 * Weibull per asset class from renewal intervals and compare with the
 * class parameters the generator used.
 */
export function recoveryCases(seed: number, scale: number): CaseResult[] {
  const ctx = buildContext(seed, scale);
  const byClass = new Map<number, M.Interval[]>();
  const out: CaseResult[] = [];
  try {
    for (let i = 0; i < ctx.counts.assets; i++) {
      const a = genAsset(seed, i, ctx.counts, ctx.classes);
      const cls = ctx.classes[a.cls] as AssetClass;
      const orders = genWorkOrders(seed, a, cls, ctx.counts, ctx.calibration);
      const w = { start: Math.max(a.installedAt, HISTORY_START), end: 0 };
      const list = byClass.get(a.cls) ?? [];
      list.push(...M.renewalIntervals(orders, a.installedAt, w));
      byClass.set(a.cls, list);
    }
  } catch (err) {
    const note = isNotImplemented(err) ? err.taskId : String(err);
    return ctx.classes.map((c) => ({ id: `class-${c.id}`, figure: "Weibull recovery", ok: false, note }));
  }
  for (const cls of ctx.classes) {
    const iv = byClass.get(cls.id) ?? [];
    out.push(attempt(`class-${cls.id}`, "Weibull recovery", () => {
      const f = M.fitWeibull(iv);
      if (!f) return false;
      const db = Math.abs(f.beta - cls.weibullBeta) / cls.weibullBeta;
      const de = Math.abs(f.etaDays - cls.weibullEtaDays) / cls.weibullEtaDays;
      return db <= RECOVERY_TOLERANCE && de <= RECOVERY_TOLERANCE;
    }, { beta: cls.weibullBeta, etaDays: cls.weibullEtaDays }));
  }
  return out;
}
