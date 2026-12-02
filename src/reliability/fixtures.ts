import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import type { WorkOrder } from "../model.js";
import type { Interval, PowerLawFit, WeibullFit, Window } from "./metrics.js";

/**
 * Hand-worked reliability cases (fixtures/reliability). Each file carries
 * its inputs, the expected figures and the working that produced them.
 */
export interface AssetFixture {
  id: string;
  title: string;
  window: Window;
  installedAt: number;
  orders: Array<{ id: number; failure: boolean; downStart: number; downEnd: number }>;
  expect: {
    failures: number;
    downtimeMinutes: number;
    mttrHours: number | null;
    mtbfHours: number | null;
    failureRatePer1000h: number | null;
    inherentAvailability: number | null;
    operationalAvailability: number;
    intervals?: Interval[];
    weibull?: WeibullFit;
    b10Days?: number;
    powerLaw?: PowerLawFit | null;
  };
  working: string[];
}

export interface WeibullFixture {
  id: string;
  title: string;
  intervals: Interval[];
  expect: { weibull: WeibullFit | null; b10Days: number | null };
  working: string[];
}

export function loadFixtures(dir: string): { assets: AssetFixture[]; weibull: WeibullFixture[] } {
  const assets: AssetFixture[] = [];
  const weibull: WeibullFixture[] = [];
  for (const f of readdirSync(dir).filter((x) => x.endsWith(".json")).sort()) {
    const fx = JSON.parse(readFileSync(join(dir, f), "utf8")) as { id: string };
    if (fx.id.startsWith("W")) weibull.push(fx as WeibullFixture);
    else assets.push(fx as AssetFixture);
  }
  return { assets, weibull };
}

export function toOrders(fx: AssetFixture): WorkOrder[] {
  return fx.orders.map((o) => ({
    id: o.id,
    asset: 0,
    kind: o.failure ? "CM" : "PM",
    strategy: null,
    failure: o.failure,
    downStart: o.downStart,
    downEnd: o.downEnd,
    laborMin: o.downEnd - o.downStart,
    tech: 0,
    parts: [],
  }));
}

/** Closed-form figures must match to 1e-9 relative; iterative fits to 1e-6. */
export const TOL_CLOSED = 1e-9;
export const TOL_ITERATIVE = 1e-6;

export function close(got: number | null, want: number | null, tol: number): boolean {
  if (want === null || got === null) return got === want;
  if (!Number.isFinite(got)) return false;
  const scale = Math.max(1, Math.abs(want));
  return Math.abs(got - want) <= tol * scale;
}
