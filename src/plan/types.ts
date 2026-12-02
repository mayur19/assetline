import type { Minute, PartLine } from "../model.js";

/**
 * One unit of work the planner must place (SPEC §5.1). Preventive tasks come
 * from expanding strategies over the horizon; corrective tasks come from
 * open work orders and from breakdowns reported while the plan is live.
 */
export interface Task {
  id: number;
  asset: number;
  source: "time" | "meter" | "corrective";
  strategy: number | null;
  earliest: Minute;
  latest: Minute;
  due: Minute;
  durationMin: number;
  skill: number;
  minLevel: number;
  crew: number;
  criticality: number;
  parts: PartLine[];
}

export interface Assignment {
  task: number;
  /** Technician IDs; length must equal the task's crew size. */
  techs: number[];
  start: Minute;
  end: Minute;
}

export interface Reservation {
  id: string;
  task: number;
  part: number;
  location: number;
  qty: number;
}

/** Reasons a task may be left out of the plan (SPEC §5.4). */
export const UNSCHEDULED_REASONS = [
  "NO_SKILLED_TECH",
  "NO_CAPACITY",
  "NO_PARTS",
  "ASSET_BLACKOUT",
  "WINDOW_TOO_NARROW",
] as const;
export type UnscheduledReason = (typeof UNSCHEDULED_REASONS)[number];

export interface Unscheduled {
  task: number;
  reason: UnscheduledReason;
}

export interface Plan {
  format: "assetline-plan/1";
  /** Minute the plan was made; reservations away from the technician's depot need a day's notice. */
  madeAt: Minute;
  assignments: Assignment[];
  unscheduled: Unscheduled[];
  reservations: Reservation[];
}
