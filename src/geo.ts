import type { Site } from "./model.js";

/** Road speed used for all travel estimates (SPEC §3.3). */
export const TRAVEL_KMH = 60;

/** Travel minutes between two sites: straight-line km at 60 km/h, rounded up. */
export function travelMinutes(a: Site, b: Site): number {
  if (a.id === b.id) return 0;
  const km = Math.hypot(a.x - b.x, a.y - b.y);
  return Math.ceil((km * 60) / TRAVEL_KMH);
}
