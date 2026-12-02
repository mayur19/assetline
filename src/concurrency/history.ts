import type { LedgerOp, LedgerResult } from "../ledger/types.js";

/**
 * One client operation as the harness saw it (SPEC §9.2). Times are from
 * performance.now() in the harness process. An operation whose reply never
 * arrived (timeout, killed connection) has outcome "unknown": it may or may
 * not have taken effect, and the checker accepts either.
 */
export interface OpEvent {
  client: number;
  op: LedgerOp;
  invokedAt: number;
  completedAt: number | null;
  outcome: "ok" | "fail" | "unknown";
  result: LedgerResult | null;
}
