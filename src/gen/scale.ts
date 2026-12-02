/**
 * Entity counts for a given scale (SPEC §4). Scale 1 is the full-size fleet
 * the budgets are written against; anything smaller is for development.
 */
export interface Counts {
  regions: number;
  sites: number;
  depotsPerRegion: number;
  classes: number;
  skills: number;
  parts: number;
  assets: number;
  techs: number;
  stockPartsPerDepot: number;
}

export const FULL: Counts = {
  regions: 40,
  sites: 2_000,
  depotsPerRegion: 10,
  classes: 60,
  skills: 24,
  parts: 200_000,
  assets: 2_000_000,
  techs: 20_000,
  stockPartsPerDepot: 2_500,
};

/** Targets the history generator is calibrated to hit at scale 1 (within 1%). */
export const FULL_TARGETS = {
  meterReadings: 50_000_000,
  workOrders: 10_000_000,
};

export function countsFor(scale: number): Counts {
  if (!(scale > 0 && scale <= 1)) throw new Error(`scale must be in (0, 1], got ${scale}`);
  const s = (n: number, min: number) => Math.max(min, Math.round(n * scale));
  return {
    regions: s(FULL.regions, 2),
    sites: s(FULL.sites, 20),
    depotsPerRegion: Math.max(2, Math.min(FULL.depotsPerRegion, Math.round(FULL.depotsPerRegion * Math.sqrt(scale) * 3))),
    classes: FULL.classes,
    skills: FULL.skills,
    parts: s(FULL.parts, 1_000),
    assets: s(FULL.assets, 500),
    techs: s(FULL.techs, 10),
    stockPartsPerDepot: Math.min(s(FULL.stockPartsPerDepot, 200), s(FULL.parts, 1_000)),
  };
}
