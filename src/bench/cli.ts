import { rmSync } from "node:fs";
import { generate } from "../gen/generate.js";
import { isNotImplemented } from "../util/notimpl.js";
import { plan } from "../plan/planner.js";
import { expandTimeStrategies } from "../plan/demand.js";
import { judge, loadBudgets, type Budget, type Measurement } from "./budgets.js";

/**
 * Usage: bench [--scale 1] [--out data/bench] [--keep]
 *
 * Measures every budget in bench/budgets.json that can be measured today.
 * Anything below scale 1 is reported, but as NOT ELIGIBLE.
 */
function arg(name: string, fallback: string): string {
  const i = process.argv.indexOf(`--${name}`);
  return (i >= 0 ? process.argv[i + 1] : undefined) ?? fallback;
}

const file = loadBudgets();
const scale = Number(arg("scale", "0.01"));
const out = arg("out", `data/bench-${scale}`);
const results: Measurement[] = [];

function blocked(b: Budget, task: string): Measurement {
  return { id: b.id, status: "BLOCKED", value: null, note: `needs ${task}` };
}

function probe(fn: () => unknown): string | null {
  try {
    fn();
    return null;
  } catch (err) {
    if (isNotImplemented(err)) return err.taskId;
    throw err;
  }
}

const planBlock = probe(() => plan({ tasks: [], techs: [], sites: [], regions: [], assets: new Map(), stock: [] }, { workers: 4, deadlineMs: 0 }));
const demandBlock = probe(() => expandTimeStrategies([], []));

for (const b of file.budgets) {
  switch (b.id) {
    case "G01": {
      const t0 = performance.now();
      generate({ seed: 1, scale, out });
      const secs = (performance.now() - t0) / 1000;
      results.push(judge(b, secs, scale, file.scale));
      if (!process.argv.includes("--keep")) rmSync(out, { recursive: true, force: true });
      break;
    }
    case "D01":
      results.push(blocked(b, demandBlock ?? "a full-scale run"));
      break;
    case "L01":
    case "L02":
      results.push(blocked(b, "AL-702 (ledger) and AL-812 (throughput harness)"));
      break;
    case "R01":
      results.push(blocked(b, "AL-901..AL-905, AL-910"));
      break;
    case "U01":
      results.push(blocked(b, "AL-1105 (virtualised Gantt) and AL-1110 (frame-time probe)"));
      break;
    case "U02":
      results.push(blocked(b, "AL-1003 (plan slice API)"));
      break;
    default:
      results.push(blocked(b, planBlock ?? "a full-scale run"));
  }
}

let met = 0;
for (const r of results) {
  if (r.status === "MET") met++;
  const b = file.budgets.find((x) => x.id === r.id) as Budget;
  const v = r.value === null ? "-" : r.value.toFixed(2);
  const limit = `${b.direction === "max" ? "<=" : ">="} ${b.limit} ${b.metric}`;
  console.log(`${r.id}  ${r.status.padEnd(12)} ${v.padStart(10)}  ${limit.padEnd(32)} ${b.title}${r.note ? `  [${r.note}]` : ""}`);
}
console.log(`budgets met: ${met}/${results.length}`);
