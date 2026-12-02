import type { WorkOrder } from "../model.js";
import { notImplemented } from "../util/notimpl.js";

/**
 * Reliability figures (SPEC §7). Inputs are one asset's work orders and its
 * observation window [start, end) in minutes. Outputs are in hours unless
 * stated otherwise. A figure that is undefined (for example MTBF with no
 * failures) is null, never 0 or Infinity.
 */

export interface Window {
  start: number;
  end: number;
}

/** Failures counted in the window: failure orders whose downtime starts inside it. */
export function failuresIn(orders: readonly WorkOrder[], w: Window): WorkOrder[] {
  return orders.filter((o) => o.failure && o.downStart >= w.start && o.downStart < w.end);
}

/**
 * Mean time to repair, in hours: the mean of (downEnd - downStart) over
 * failures in the window whose repair finished by the window end.
 */
export function mttrHours(orders: readonly WorkOrder[], w: Window): number | null {
  const done = failuresIn(orders, w).filter((o) => o.downEnd <= w.end);
  if (done.length === 0) return null;
  let sum = 0;
  for (const o of done) sum += o.downEnd - o.downStart;
  return sum / done.length / 60;
}

/** Downtime of every order clipped to the window and merged, in minutes. */
export function downtimeMinutes(_orders: readonly WorkOrder[], _w: Window): number {
  return notImplemented("AL-901", "merged, clipped downtime");
}

/** Uptime divided by the number of failures, in hours. */
export function mtbfHours(_orders: readonly WorkOrder[], _w: Window): number | null {
  return notImplemented("AL-902", "MTBF from merged uptime");
}

/** Failures per 1,000 hours of uptime. */
export function failureRatePer1000h(_orders: readonly WorkOrder[], _w: Window): number | null {
  return notImplemented("AL-902", "failure rate per 1,000 uptime hours");
}

/** MTBF / (MTBF + MTTR). */
export function inherentAvailability(_orders: readonly WorkOrder[], _w: Window): number | null {
  return notImplemented("AL-903", "inherent availability");
}

/** Uptime / window length. */
export function operationalAvailability(_orders: readonly WorkOrder[], _w: Window): number {
  return notImplemented("AL-903", "operational availability");
}

export interface Interval {
  /** Length in days. */
  days: number;
  /** True when the interval ended in a failure; false when cut off by the window end. */
  complete: boolean;
}

/** Times between renewals for one asset, per SPEC §7.4. */
export function renewalIntervals(_orders: readonly WorkOrder[], _installedAt: number, _w: Window): Interval[] {
  return notImplemented("AL-904", "renewal intervals with left truncation and right censoring");
}

export interface WeibullFit {
  beta: number;
  etaDays: number;
}

/** Two-parameter Weibull, maximum likelihood with right censoring. */
export function fitWeibull(_intervals: readonly Interval[]): WeibullFit | null {
  return notImplemented("AL-905", "Weibull maximum likelihood fit with censoring");
}

/** Age by which 10% of units have failed, in days. */
export function b10Days(_fit: WeibullFit): number {
  return notImplemented("AL-906", "B10 life");
}

export interface PowerLawFit {
  beta: number;
  lambda: number;
}

/** Crow-AMSAA (power-law process) for one repairable asset, time-terminated. */
export function fitPowerLaw(_orders: readonly WorkOrder[], _w: Window): PowerLawFit | null {
  return notImplemented("AL-907", "power-law process fit for repairable assets");
}
