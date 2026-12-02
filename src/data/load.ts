import { createReadStream, readFileSync } from "node:fs";
import { join } from "node:path";
import { createInterface } from "node:readline";
import type { Asset, AssetClass, MeterReading, Region, Site, StockRow, Technician, WorkOrder } from "../model.js";
import type { Manifest } from "../gen/generate.js";
import { parseWorkOrderCsv } from "../gen/history.js";

/** Readers for a generated data directory (SPEC §4.6). */

export function readManifest(dir: string): Manifest {
  return JSON.parse(readFileSync(join(dir, "manifest.json"), "utf8")) as Manifest;
}

function files(m: Manifest, table: string): string[] {
  const t = m.tables.find((x) => x.table === table);
  if (!t) throw new Error(`table ${table} missing from manifest`);
  return t.files;
}

function readLinesSync(dir: string, m: Manifest, table: string, skipHeader: boolean): string[] {
  const out: string[] = [];
  for (const f of files(m, table)) {
    const lines = readFileSync(join(dir, f), "utf8").split("\n");
    for (let i = skipHeader ? 1 : 0; i < lines.length; i++) {
      const l = lines[i];
      if (l) out.push(l);
    }
  }
  return out;
}

async function* lines(dir: string, m: Manifest, table: string, skipHeader: boolean): AsyncGenerator<string> {
  for (const f of files(m, table)) {
    const rl = createInterface({ input: createReadStream(join(dir, f)), crlfDelay: Infinity });
    let first = true;
    for await (const l of rl) {
      if (first && skipHeader) {
        first = false;
        continue;
      }
      first = false;
      if (l) yield l;
    }
  }
}

export interface SmallTables {
  manifest: Manifest;
  regions: Region[];
  sites: Site[];
  classes: AssetClass[];
  techs: Technician[];
  stock: StockRow[];
}

/** Everything except assets, orders and readings fits comfortably in memory. */
export function loadSmallTables(dir: string): SmallTables {
  const manifest = readManifest(dir);
  const json = <T>(table: string) => readLinesSync(dir, manifest, table, false).map((l) => JSON.parse(l) as T);
  const stock = readLinesSync(dir, manifest, "stock", true).map((l) => {
    const [part, location, onHand] = l.split(",").map(Number);
    return { part: part ?? 0, location: location ?? 0, onHand: onHand ?? 0 };
  });
  return {
    manifest,
    regions: json<Region>("regions"),
    sites: json<Site>("sites"),
    classes: json<AssetClass>("classes"),
    techs: json<Technician>("techs"),
    stock,
  };
}

export async function* assets(dir: string, m: Manifest): AsyncGenerator<Asset> {
  for await (const l of lines(dir, m, "assets", false)) yield JSON.parse(l) as Asset;
}

export async function* workOrders(dir: string, m: Manifest): AsyncGenerator<WorkOrder> {
  for await (const l of lines(dir, m, "workorders", true)) yield parseWorkOrderCsv(l);
}

export async function* readings(dir: string, m: Manifest): AsyncGenerator<MeterReading> {
  for await (const l of lines(dir, m, "readings", true)) {
    const f = l.split(",");
    yield { meter: Number(f[0]), asset: Number(f[1]), at: Number(f[2]), value: Number(f[3]), reset: f[4] === "1" };
  }
}
