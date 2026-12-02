import type { Asset, Region, Site, StockRow, Technician } from "../model.js";
import { notImplemented } from "../util/notimpl.js";
import type { Plan, Task } from "./types.js";

export interface PlanInput {
  tasks: readonly Task[];
  techs: readonly Technician[];
  sites: readonly Site[];
  regions: readonly Region[];
  assets: ReadonlyMap<number, Asset>;
  stock: readonly StockRow[];
}

export interface PlanOptions {
  /** Worker threads to use; the budgets assume 4. */
  workers: number;
  /** Hard stop; the planner must return its best valid plan by then. */
  deadlineMs: number;
}

/**
 * The planning engine (SPEC §6). It must return a plan with zero validator
 * violations, place as much criticality-weighted work as it can, and finish
 * the full 2M-asset year inside budget P01.
 */
export function plan(_input: PlanInput, _opts: PlanOptions): Plan {
  return notImplemented("AL-301", "planning engine: construction heuristic");
}

/** Repairs the live plan after a disruption without replanning the year. */
export function replan(_current: Plan, _input: PlanInput, _change: unknown): Plan {
  return notImplemented("AL-501", "incremental replanning after a disruption");
}
