import type { Ledger } from "../ledger/types.js";
import { Rng } from "../util/rng.js";
import { check, type CheckOutcome } from "./checker.js";
import { drive } from "./driver.js";
import type { Scenario } from "./scenarios.js";

export interface ScenarioResult {
  id: string;
  title: string;
  status: "PASS" | "FAIL" | "BLOCKED";
  ops: number;
  checks: CheckOutcome[];
  note: string;
}

/** Initial stock for a scenario: hotRows rows spread over 8 locations. */
export function initialStock(s: Scenario, seed: number): Array<{ part: number; location: number; onHand: number }> {
  const r = Rng.for(seed, "scenario-stock", Number(s.id.slice(1)));
  const rows = [];
  const starved = s.id === "S16";
  for (let i = 0; i < s.workload.hotRows; i++) {
    rows.push({ part: 1000 + Math.floor(i / 8), location: 100 + (i % 8), onHand: starved ? r.int(0, 2) : r.int(5, 40) });
  }
  return rows;
}

/**
 * Runs one scenario against a ready (seeded) ledger. Fault injection is
 * the caller's job; `sample` takes a consistent snapshot while it runs.
 */
export async function runScenario(s: Scenario, ledger: Ledger, seed: number, clientsOverride?: number): Promise<ScenarioResult> {
  const initial = initialStock(s, seed);
  const samples: Awaited<ReturnType<Ledger["snapshot"]>>[] = [];
  let sampling = true;
  const sampler = (async () => {
    while (sampling) {
      await new Promise((r) => setTimeout(r, s.sampleEveryMs));
      if (sampling) samples.push(await ledger.snapshot());
    }
  })();
  const res = await drive(ledger, {
    ...s.workload,
    clients: clientsOverride ?? s.workload.clients,
    targets: initial.map((x) => ({ part: x.part, location: x.location })),
    seed,
  });
  sampling = false;
  await sampler;
  if (res.blockedBy) {
    return { id: s.id, title: s.title, status: "BLOCKED", ops: res.history.length, checks: [], note: `blocked by ${res.blockedBy}` };
  }
  const checks = check({
    initial,
    history: res.history,
    log: await ledger.movements(),
    final: await ledger.snapshot(),
    samples,
  });
  const ok = checks.every((c) => c.ok);
  return { id: s.id, title: s.title, status: ok ? "PASS" : "FAIL", ops: res.history.length, checks, note: ok ? "" : "see failed checks" };
}
