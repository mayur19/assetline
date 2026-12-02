import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { AssetClass, Site } from "../model.js";
import { Rng } from "../util/rng.js";
import { countsFor, FULL_TARGETS, type Counts } from "./scale.js";
import { genAsset, genClass, genPart, genRegion, genSite, genTech } from "./entities.js";
import { calibrate, genReadings, genWorkOrders, readingCsv, workOrderCsv, type Calibration } from "./history.js";
import { TableSink } from "./sink.js";

export interface GenerateOptions {
  seed: number;
  scale: number;
  out: string;
  /** Called every 100k assets with the number done so far. */
  progress?: (done: number, total: number) => void;
}

export interface TableSummary {
  table: string;
  count: number;
  fingerprint: string;
  files: string[];
}

export interface Manifest {
  format: "assetline-gen/1";
  seed: number;
  scale: number;
  counts: Counts;
  calibration: Calibration;
  targets: { meterReadings: number; workOrders: number };
  tables: TableSummary[];
  elapsedMs: number;
}

/** Shared lookups every per-entity generator needs. */
export interface GenContext {
  seed: number;
  counts: Counts;
  sites: Site[];
  depotsByRegion: Map<number, Site[]>;
  classes: AssetClass[];
  calibration: Calibration;
}

export function buildContext(seed: number, scale: number): GenContext {
  const counts = countsFor(scale);
  const sites: Site[] = [];
  for (let i = 0; i < counts.sites; i++) sites.push(genSite(seed, i, counts));
  const depotsByRegion = new Map<number, Site[]>();
  for (const s of sites) {
    if (!s.isDepot) continue;
    const list = depotsByRegion.get(s.region) ?? [];
    list.push(s);
    depotsByRegion.set(s.region, list);
  }
  const classes: AssetClass[] = [];
  for (let i = 0; i < counts.classes; i++) classes.push(genClass(seed, i, counts));
  const calibration = calibrate(seed, counts, classes, (i) => genAsset(seed, i, counts, classes));
  return { seed, counts, sites, depotsByRegion, classes, calibration };
}

/**
 * Writes the whole data set. Single-threaded for now; splitting the asset
 * range across worker threads is AL-104.
 */
export function generate(opts: GenerateOptions): Manifest {
  const t0 = performance.now();
  const ctx = buildContext(opts.seed, opts.scale);
  const { seed, counts } = ctx;
  mkdirSync(opts.out, { recursive: true });
  const sink = (table: string, ext: string, per: number, header: string | null) =>
    new TableSink(opts.out, table, ext, per, header);

  const tables: TableSummary[] = [];

  const regions = sink("regions", "ndjson", 1_000_000, null);
  for (let i = 0; i < counts.regions; i++) regions.write(JSON.stringify(genRegion(seed, i)));
  tables.push(regions.close());

  const sites = sink("sites", "ndjson", 1_000_000, null);
  for (const s of ctx.sites) sites.write(JSON.stringify(s));
  tables.push(sites.close());

  const classes = sink("classes", "ndjson", 1_000_000, null);
  for (const c of ctx.classes) classes.write(JSON.stringify(c));
  tables.push(classes.close());

  const parts = sink("parts", "ndjson", 500_000, null);
  for (let i = 0; i < counts.parts; i++) parts.write(JSON.stringify(genPart(seed, i)));
  tables.push(parts.close());

  const techs = sink("techs", "ndjson", 500_000, null);
  for (let i = 0; i < counts.techs; i++) {
    techs.write(JSON.stringify(genTech(seed, i, counts, ctx.sites, ctx.depotsByRegion, ctx.classes)));
  }
  tables.push(techs.close());

  const stock = sink("stock", "csv", 2_000_000, "part,location,onHand");
  for (const s of ctx.sites) {
    if (!s.isDepot) continue;
    const r = Rng.for(seed, "stock", s.id);
    const seen = new Set<number>();
    const pool = Math.min(300, counts.parts);
    for (let i = 0; i < counts.stockPartsPerDepot * 2 && seen.size < counts.stockPartsPerDepot; i++) {
      const cls = r.int(0, counts.classes - 1);
      const part = ((cls * 3301) % counts.parts + r.powerLaw(pool, 2)) % counts.parts;
      if (seen.has(part)) continue;
      seen.add(part);
      stock.write(`${part},${s.id},${r.int(0, 20)}`);
    }
  }
  tables.push(stock.close());

  const assets = sink("assets", "ndjson", 100_000, null);
  const orders = sink("workorders", "csv", 1_000_000, "id,asset,kind,strategy,failure,downStart,downEnd,laborMin,tech,parts");
  const readings = sink("readings", "csv", 2_000_000, "meter,asset,at,value,reset");
  for (let i = 0; i < counts.assets; i++) {
    const a = genAsset(seed, i, counts, ctx.classes);
    const cls = ctx.classes[a.cls] as AssetClass;
    assets.write(JSON.stringify(a));
    for (const w of genWorkOrders(seed, a, cls, counts, ctx.calibration)) orders.write(workOrderCsv(w));
    for (const m of genReadings(seed, a, cls, ctx.calibration)) readings.write(readingCsv(m));
    if (opts.progress && (i + 1) % 100_000 === 0) opts.progress(i + 1, counts.assets);
  }
  tables.push(assets.close(), orders.close(), readings.close());

  const manifest: Manifest = {
    format: "assetline-gen/1",
    seed,
    scale: opts.scale,
    counts,
    calibration: ctx.calibration,
    targets: {
      meterReadings: Math.round(FULL_TARGETS.meterReadings * opts.scale),
      workOrders: Math.round(FULL_TARGETS.workOrders * opts.scale),
    },
    tables,
    elapsedMs: Math.round(performance.now() - t0),
  };
  writeFileSync(join(opts.out, "manifest.json"), JSON.stringify(manifest, null, 2) + "\n");
  return manifest;
}
