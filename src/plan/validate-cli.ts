import { readFileSync } from "node:fs";
import { assets as readAssets, loadSmallTables } from "../data/load.js";
import type { Asset } from "../model.js";
import type { Plan, Task } from "./types.js";
import { validatePlan } from "./validator.js";

/**
 * Usage: validate --data <dir> --tasks <tasks.ndjson> --plan <plan.json>
 * Exits 0 only for a plan with zero violations.
 */
function arg(name: string): string {
  const i = process.argv.indexOf(`--${name}`);
  const v = i >= 0 ? process.argv[i + 1] : undefined;
  if (!v) throw new Error(`--${name} is required`);
  return v;
}

const dir = arg("data");
const small = loadSmallTables(dir);
const assetMap = new Map<number, Asset>();
for await (const a of readAssets(dir, small.manifest)) assetMap.set(a.id, a);
const tasks = new Map<number, Task>();
for (const l of readFileSync(arg("tasks"), "utf8").split("\n")) {
  if (!l) continue;
  const t = JSON.parse(l) as Task;
  tasks.set(t.id, t);
}
const plan = JSON.parse(readFileSync(arg("plan"), "utf8")) as Plan;
const t0 = performance.now();
const res = validatePlan({
  plan,
  tasks,
  techs: new Map(small.techs.map((t) => [t.id, t])),
  sites: new Map(small.sites.map((s) => [s.id, s])),
  regions: new Map(small.regions.map((r) => [r.id, r])),
  assets: assetMap,
  stock: small.stock,
});
const ms = performance.now() - t0;
console.log(`${plan.assignments.length} assignments, ${plan.unscheduled.length} unscheduled, checked in ${ms.toFixed(0)} ms`);
if (res.ok) {
  console.log("VALID: no violations");
} else {
  console.log(`INVALID: ${res.total} violations`);
  for (const [code, n] of Object.entries(res.byCode)) console.log(`  ${code.padEnd(16)} ${n}`);
  for (const v of res.violations.slice(0, 20)) console.log(`  ${v.code} task=${v.task ?? "-"} tech=${v.tech ?? "-"} ${v.detail}`);
  process.exitCode = 1;
}
