/** Time helpers. See SPEC §2.1. */

export const HORIZON_START_ISO = "2027-01-01T00:00:00Z";
export const HORIZON_START_MS = Date.parse(HORIZON_START_ISO);
export const MIN_PER_DAY = 1440;
export const HORIZON_DAYS = 365;
export const HORIZON_END = HORIZON_DAYS * MIN_PER_DAY;

/** First minute of the generated history (2017-01-01). */
export const HISTORY_START = Math.round((Date.parse("2017-01-01T00:00:00Z") - HORIZON_START_MS) / 60000);

export function minuteToIso(m: number): string {
  return new Date(HORIZON_START_MS + m * 60000).toISOString().slice(0, 16) + "Z";
}

export function dayOf(m: number): number {
  return Math.floor(m / MIN_PER_DAY);
}
