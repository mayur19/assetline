import type { Workload } from "./driver.js";

/**
 * The sixteen ledger scenarios (SPEC §9.5). Every one runs 1,000 clients,
 * each with its own connection, against a freshly seeded ledger. Faults are
 * injected by the runner while the clients work.
 */
export type Fault = "none" | "kill-connections" | "restart-server" | "slow-commits" | "lock-timeouts";

export interface Scenario {
  id: string;
  title: string;
  workload: Omit<Workload, "seed" | "targets"> & { hotRows: number };
  fault: Fault;
  /** Take a consistent snapshot this often during the run (ms). */
  sampleEveryMs: number;
}

const BASE = { clients: 1000, opsPerClient: 40, retryRate: 0.05, linesPerReserve: [1, 1] as [number, number], timeoutMs: 5000 };

export const SCENARIOS: readonly Scenario[] = [
  { id: "S01", title: "reserve storm on ten hot rows", workload: { ...BASE, hotRows: 10, mix: { reserve: 8, release: 1, receive: 1 } }, fault: "none", sampleEveryMs: 200 },
  { id: "S02", title: "reserve and release churn", workload: { ...BASE, hotRows: 50, mix: { reserve: 5, release: 4, receive: 1 } }, fault: "none", sampleEveryMs: 200 },
  { id: "S03", title: "issue racing release and expiry on the same reservations", workload: { ...BASE, hotRows: 20, mix: { reserve: 4, issue: 3, release: 2, expire: 2, receive: 1 } }, fault: "none", sampleEveryMs: 200 },
  { id: "S04", title: "multi-line reservations, all or nothing", workload: { ...BASE, hotRows: 30, linesPerReserve: [2, 6], mix: { reserve: 6, release: 2, receive: 2 } }, fault: "none", sampleEveryMs: 200 },
  { id: "S05", title: "transfers in both directions between the same depots", workload: { ...BASE, hotRows: 8, mix: { transfer: 6, reserve: 2, receive: 2 } }, fault: "none", sampleEveryMs: 200 },
  { id: "S06", title: "cycle counts landing during reservations", workload: { ...BASE, hotRows: 20, mix: { adjust: 3, reserve: 5, release: 2, receive: 1 } }, fault: "none", sampleEveryMs: 200 },
  { id: "S07", title: "heavy retries with the same keys", workload: { ...BASE, hotRows: 20, retryRate: 0.5, mix: { reserve: 5, release: 2, issue: 2, receive: 1 } }, fault: "none", sampleEveryMs: 200 },
  { id: "S08", title: "one row, everyone wants it", workload: { ...BASE, hotRows: 1, mix: { reserve: 7, release: 2, receive: 1 } }, fault: "none", sampleEveryMs: 100 },
  { id: "S09", title: "connections killed mid-transaction", workload: { ...BASE, hotRows: 20, retryRate: 0.3, mix: { reserve: 5, release: 2, issue: 2, receive: 1 } }, fault: "kill-connections", sampleEveryMs: 200 },
  { id: "S10", title: "server restarted under load", workload: { ...BASE, hotRows: 20, retryRate: 0.3, mix: { reserve: 5, release: 2, transfer: 2, receive: 1 } }, fault: "restart-server", sampleEveryMs: 500 },
  { id: "S11", title: "slow commits stretch every lock", workload: { ...BASE, hotRows: 10, mix: { reserve: 5, transfer: 2, release: 2, receive: 1 } }, fault: "slow-commits", sampleEveryMs: 200 },
  { id: "S12", title: "lock timeouts and serialisation failures", workload: { ...BASE, hotRows: 5, linesPerReserve: [1, 4], mix: { reserve: 6, transfer: 2, release: 1, receive: 1 } }, fault: "lock-timeouts", sampleEveryMs: 200 },
  { id: "S13", title: "wide spread, low contention, high volume", workload: { ...BASE, opsPerClient: 200, hotRows: 20000, mix: { reserve: 5, release: 2, issue: 2, receive: 1 } }, fault: "none", sampleEveryMs: 1000 },
  { id: "S14", title: "every operation kind at once", workload: { ...BASE, hotRows: 40, linesPerReserve: [1, 3], mix: { reserve: 4, release: 2, expire: 1, issue: 2, transfer: 2, adjust: 1, receive: 1 } }, fault: "none", sampleEveryMs: 200 },
  { id: "S15", title: "every operation kind with killed connections", workload: { ...BASE, hotRows: 40, retryRate: 0.3, linesPerReserve: [1, 3], mix: { reserve: 4, release: 2, expire: 1, issue: 2, transfer: 2, adjust: 1, receive: 1 } }, fault: "kill-connections", sampleEveryMs: 200 },
  { id: "S16", title: "starved stock: almost nothing to reserve", workload: { ...BASE, hotRows: 10, mix: { reserve: 9, release: 1 } }, fault: "none", sampleEveryMs: 100 },
];
