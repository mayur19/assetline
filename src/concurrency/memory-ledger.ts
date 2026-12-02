import { ReferenceLedger } from "../ledger/reference.js";
import type { Ledger, LedgerOp, LedgerResult, LedgerSnapshot, Movement } from "../ledger/types.js";

/**
 * The reference ledger behind the async Ledger interface, with random
 * yields so operations from different clients interleave. Used to check
 * the harness itself: a correct ledger must pass every scenario.
 *
 * `broken` makes it read availability before yielding and write after,
 * the classic check-then-act race, so the checker has something to catch.
 */
export class MemoryLedger implements Ledger {
  private readonly ref: ReferenceLedger;
  private readonly onHand = new Map<string, number>();

  constructor(
    initial: ReadonlyArray<{ part: number; location: number; onHand: number }>,
    private readonly broken = false,
  ) {
    this.ref = new ReferenceLedger(initial);
    for (const s of initial) this.onHand.set(`${s.part}@${s.location}`, s.onHand);
  }

  async apply(op: LedgerOp): Promise<LedgerResult> {
    await tick();
    if (!this.broken || op.kind !== "reserve") return this.ref.apply(op);
    // Broken path: decide on a stale view, then force the write through.
    const before = this.ref.snapshot();
    await tick();
    const ok = op.lines.every((l) => {
      const row = before.stock.find((s) => s.part === l.part && s.location === l.location);
      return row !== undefined && row.onHand - row.reserved >= l.qty;
    });
    if (!ok) return this.ref.apply(op);
    return this.ref.forceReserve(op);
  }

  async snapshot(): Promise<LedgerSnapshot> {
    return this.ref.snapshot();
  }

  async movements(): Promise<Movement[]> {
    return this.ref.movements();
  }

  async close(): Promise<void> {}
}

function tick(): Promise<void> {
  return new Promise((r) => setImmediate(r));
}
