import { MemoryLedger } from "./memory-ledger.js";
import { PgLedger, databaseUrl } from "../ledger/pg-ledger.js";
import { initialStock, runScenario, type ScenarioResult } from "./run.js";
import { SCENARIOS } from "./scenarios.js";

/**
 * Usage:
 *   concurrency                 run all scenarios against PostgreSQL
 *   concurrency --self-check    run them against the in-memory reference
 *   concurrency --only S01,S08  pick scenarios
 *
 * Fault injection (killed connections, server restarts, slow commits, lock
 * timeouts) is AL-806..AL-809; until then those scenarios run without it
 * and are reported as BLOCKED even if the ledger passes.
 */
const args = process.argv.slice(2);
const selfCheck = args.includes("--self-check");
const onlyIdx = args.indexOf("--only");
const only = onlyIdx >= 0 ? new Set((args[onlyIdx + 1] ?? "").split(",")) : null;
const seed = 1;
const picked = SCENARIOS.filter((s) => !only || only.has(s.id));
const url = databaseUrl();
const results: ScenarioResult[] = [];

for (const s of picked) {
  const initial = initialStock(s, seed);
  if (selfCheck) {
    results.push(await runScenario(s, new MemoryLedger(initial), seed));
    continue;
  }
  if (!url) {
    results.push({ id: s.id, title: s.title, status: "BLOCKED", ops: 0, checks: [], note: "ASSETLINE_PG_URL not set" });
    continue;
  }
  const ledger = await PgLedger.connect(url, s.workload.clients);
  try {
    const max = await ledger.maxConnections();
    if (max < s.workload.clients + 10) {
      results.push({ id: s.id, title: s.title, status: "BLOCKED", ops: 0, checks: [], note: `max_connections is ${max}, need ${s.workload.clients + 10} (docs/postgres.md)` });
      continue;
    }
    await ledger.reset();
    await ledger.seed(initial);
    const r = await runScenario(s, ledger, seed);
    if (s.fault !== "none" && r.status === "PASS") {
      r.status = "BLOCKED";
      r.note = `fault "${s.fault}" not injected yet (AL-806..AL-809)`;
    }
    results.push(r);
  } finally {
    await ledger.close();
  }
}

let pass = 0;
for (const r of results) {
  if (r.status === "PASS") pass++;
  console.log(`${r.id} ${r.status.padEnd(7)} ${String(r.ops).padStart(7)} ops  ${r.title}${r.note ? `  [${r.note}]` : ""}`);
  for (const c of r.checks.filter((x) => !x.ok)) {
    console.log(`    ${c.name}: ${c.problems.slice(0, 3).join(" | ")}`);
  }
}
console.log(`${selfCheck ? "self-check" : "ledger"}: ${pass}/${results.length} scenarios pass`);
if (pass !== results.length) process.exitCode = 1;
