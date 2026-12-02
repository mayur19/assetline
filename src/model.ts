/**
 * Core data model (SPEC §2). All times are integer minutes since the plan
 * horizon start, 2027-01-01T00:00Z; history before the horizon is negative.
 */

export type Minute = number;

export interface Region {
  id: number;
  /** Day indexes (0 = horizon start) that are public holidays. */
  holidays: number[];
}

export interface Site {
  id: number;
  region: number;
  /** Position on a flat 2,000 km x 2,000 km plane. */
  x: number;
  y: number;
  /** Fixed offset from UTC in minutes (no daylight saving in v1 data). */
  utcOffsetMin: number;
  /** Depots are where technicians start and end their shifts. */
  isDepot: boolean;
}

export interface PartLine {
  part: number;
  qty: number;
}

export type StrategyKind = "time" | "meter";

export interface Strategy {
  id: number;
  kind: StrategyKind;
  /** For time strategies: days between occurrences. */
  intervalDays: number;
  /** For meter strategies: meter units between occurrences. */
  intervalUnits: number;
  durationMin: number;
  skill: number;
  minLevel: number;
  crew: number;
  /** Fraction of the interval the task may move early or late. */
  tolerance: number;
  parts: PartLine[];
}

export interface AssetClass {
  id: number;
  name: string;
  skill: number;
  /** Ground truth for generated failures (SPEC §7.5). */
  weibullBeta: number;
  weibullEtaDays: number;
  /** Repair time is lognormal in minutes with these parameters. */
  repairMu: number;
  repairSigma: number;
  hasMeter: boolean;
  /** Mean meter units accumulated per day for metered classes. */
  meterRatePerDay: number;
}

export interface Asset {
  id: number;
  site: number;
  cls: number;
  /** 1 is most critical, 5 least. */
  criticality: number;
  installedAt: Minute;
  meter: number | null;
  strategies: Strategy[];
  /** Windows when the asset may not be worked on (production blackouts). */
  blackouts: Array<[Minute, Minute]>;
}

export interface SkillLevel {
  skill: number;
  level: number;
}

export interface Technician {
  id: number;
  depot: number;
  skills: SkillLevel[];
  pattern: number;
  /** Day offset into the shift pattern's cycle. */
  phase: number;
  absences: Array<[Minute, Minute]>;
}

export interface Part {
  id: number;
  name: string;
  unitCost: number;
  leadDays: number;
}

export interface StockRow {
  part: number;
  location: number;
  onHand: number;
}

export type WorkOrderKind = "PM" | "CM";

export interface WorkOrder {
  id: number;
  asset: number;
  kind: WorkOrderKind;
  /** Strategy a PM order carried out; null for corrective work. */
  strategy: number | null;
  /** True when the order records a functional failure. */
  failure: boolean;
  downStart: Minute;
  downEnd: Minute;
  laborMin: number;
  tech: number;
  parts: PartLine[];
}

export interface MeterReading {
  meter: number;
  asset: number;
  at: Minute;
  value: number;
  /** Set when the meter was replaced or rolled over before this reading. */
  reset: boolean;
}
