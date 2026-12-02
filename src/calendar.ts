import type { Region, Site, Technician } from "./model.js";
import { MIN_PER_DAY } from "./time.js";

/**
 * Shift patterns (SPEC §3.2). Each pattern is a cycle of days; each day has
 * zero or more windows in local minutes from local midnight. A window may
 * end after 1440, which means it runs past midnight into the next day.
 */
export interface ShiftPattern {
  id: number;
  name: string;
  days: Array<Array<[number, number]>>;
  worksHolidays: boolean;
}

const DAY: [number, number] = [7 * 60, 15 * 60 + 30];
const LONG_DAY: [number, number] = [6 * 60, 16 * 60 + 30];
const EARLY: [number, number] = [6 * 60, 14 * 60];
const LATE: [number, number] = [14 * 60, 22 * 60];
const NIGHT: [number, number] = [22 * 60, 30 * 60];
const TWELVE_D: [number, number] = [7 * 60, 19 * 60];
const TWELVE_N: [number, number] = [19 * 60, 31 * 60];

export const PATTERNS: readonly ShiftPattern[] = [
  { id: 0, name: "weekday days", days: [[DAY], [DAY], [DAY], [DAY], [DAY], [], []], worksHolidays: false },
  { id: 1, name: "four tens", days: [[LONG_DAY], [LONG_DAY], [LONG_DAY], [LONG_DAY], [], [], []], worksHolidays: false },
  { id: 2, name: "weekday earlies", days: [[EARLY], [EARLY], [EARLY], [EARLY], [EARLY], [], []], worksHolidays: false },
  { id: 3, name: "weekday lates", days: [[LATE], [LATE], [LATE], [LATE], [LATE], [], []], worksHolidays: false },
  { id: 4, name: "rotating nights", days: [[NIGHT], [NIGHT], [NIGHT], [NIGHT], [], [], [], []], worksHolidays: true },
  {
    id: 5,
    name: "2-2-3 days",
    days: [[TWELVE_D], [TWELVE_D], [], [], [TWELVE_D], [TWELVE_D], [TWELVE_D], [], [], [TWELVE_D], [TWELVE_D], [], [], []],
    worksHolidays: true,
  },
  {
    id: 6,
    name: "2-2-3 nights",
    days: [[TWELVE_N], [TWELVE_N], [], [], [TWELVE_N], [TWELVE_N], [TWELVE_N], [], [], [TWELVE_N], [TWELVE_N], [], [], []],
    worksHolidays: true,
  },
  { id: 7, name: "split weekday", days: [[[7 * 60, 11 * 60], [13 * 60, 17 * 60]], [[7 * 60, 11 * 60], [13 * 60, 17 * 60]], [[7 * 60, 11 * 60], [13 * 60, 17 * 60]], [[7 * 60, 11 * 60], [13 * 60, 17 * 60]], [[7 * 60, 11 * 60], [13 * 60, 17 * 60]], [], []], worksHolidays: false },
];

export function patternById(id: number): ShiftPattern {
  const p = PATTERNS[id];
  if (!p) throw new Error(`unknown shift pattern ${id}`);
  return p;
}

/**
 * Windows (in horizon minutes, UTC) that start on the technician's local day
 * `day`. Holidays remove the day's windows unless the pattern works them.
 * Absences are not applied here; the validator checks them separately.
 */
export function shiftWindows(tech: Technician, depot: Site, region: Region, day: number): Array<[number, number]> {
  const pattern = patternById(tech.pattern);
  const len = pattern.days.length;
  const idx = (((day + tech.phase) % len) + len) % len;
  const local = pattern.days[idx] ?? [];
  if (local.length === 0) return [];
  if (!pattern.worksHolidays && region.holidays.includes(day)) return [];
  const base = day * MIN_PER_DAY - depot.utcOffsetMin;
  return local.map(([s, e]) => [base + s, base + e] as [number, number]);
}

/**
 * The window that wholly contains [start, end), or null. Night shifts start
 * on the previous local day, so both days are searched.
 */
export function containingWindow(
  tech: Technician,
  depot: Site,
  region: Region,
  start: number,
  end: number,
): [number, number] | null {
  const localDay = Math.floor((start + depot.utcOffsetMin) / MIN_PER_DAY);
  for (const d of [localDay - 1, localDay]) {
    for (const w of shiftWindows(tech, depot, region, d)) {
      if (start >= w[0] && end <= w[1]) return w;
    }
  }
  return null;
}
