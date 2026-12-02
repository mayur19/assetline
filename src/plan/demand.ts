import type { Asset, MeterReading, WorkOrder } from "../model.js";
import { notImplemented } from "../util/notimpl.js";
import type { Task } from "./types.js";

/**
 * Demand expansion (SPEC §5.2): turns strategies, meter forecasts and open
 * corrective work into the task list for the horizon.
 */

/** Occurrences of every time-based strategy across the horizon. */
export function expandTimeStrategies(_assets: Iterable<Asset>, _history: Iterable<WorkOrder>): Task[] {
  return notImplemented("AL-201", "time-based strategy expansion anchored on last completed PM");
}

/** Projected meter crossings from recent readings, with resets handled. */
export function forecastMeterTasks(_assets: Iterable<Asset>, _readings: Iterable<MeterReading>): Task[] {
  return notImplemented("AL-204", "meter forecast and meter-based task expansion");
}

/** Corrective work still open at minute 0. */
export function openCorrectiveTasks(_history: Iterable<WorkOrder>): Task[] {
  return notImplemented("AL-208", "open corrective backlog");
}
