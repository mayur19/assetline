import {
  stockKey,
  type LedgerOp,
  type LedgerResult,
  type LedgerSnapshot,
  type Movement,
  type ReservationRow,
  type StockState,
} from "./types.js";

/**
 * Single-threaded reference ledger (SPEC §8.3). It is the meaning of every
 * operation: the concurrency checker replays the database's movement log
 * through it and demands the same final state.
 */
export class ReferenceLedger {
  private readonly stock = new Map<string, StockState>();
  private readonly reservations = new Map<string, ReservationRow>();
  private readonly results = new Map<string, LedgerResult>();
  private readonly log: Movement[] = [];

  constructor(initial: ReadonlyArray<{ part: number; location: number; onHand: number }> = []) {
    for (const s of initial) {
      this.stock.set(stockKey(s.part, s.location), { part: s.part, location: s.location, onHand: s.onHand, reserved: 0 });
    }
  }

  apply(op: LedgerOp): LedgerResult {
    const prior = this.results.get(op.key);
    if (prior) return prior;
    const res = this.applyNew(op);
    this.results.set(op.key, res);
    return res;
  }

  /** True if this key has already been applied (successfully or not). */
  seen(key: string): boolean {
    return this.results.has(key);
  }

  private applyNew(op: LedgerOp): LedgerResult {
    switch (op.kind) {
      case "receive":
        return this.receive(op.key, op.part, op.location, op.qty);
      case "reserve":
        return this.reserve(op);
      case "release":
      case "expire":
        return this.unreserve(op.key, op.reservation, op.kind);
      case "issue":
        return this.issue(op.key, op.reservation);
      case "transfer":
        return this.transfer(op);
      case "adjust":
        return this.adjust(op.key, op.part, op.location, op.counted);
    }
  }

  private row(part: number, location: number): StockState {
    const k = stockKey(part, location);
    let r = this.stock.get(k);
    if (!r) {
      r = { part, location, onHand: 0, reserved: 0 };
      this.stock.set(k, r);
    }
    return r;
  }

  private move(key: string, kind: LedgerOp["kind"], r: StockState, dOnHand: number, dReserved: number, res: string | null): void {
    r.onHand += dOnHand;
    r.reserved += dReserved;
    this.log.push({ seq: this.log.length + 1, key, kind, part: r.part, location: r.location, dOnHand, dReserved, reservation: res });
  }

  private receive(key: string, part: number, location: number, qty: number): LedgerResult {
    if (!(qty > 0)) return { ok: false, error: "INVALID" };
    this.move(key, "receive", this.row(part, location), qty, 0, null);
    return { ok: true };
  }

  /** All lines or none; lines on the same stock row are added up first. */
  private reserve(op: Extract<LedgerOp, { kind: "reserve" }>): LedgerResult {
    if (op.lines.length === 0 || op.lines.some((l) => !(l.qty > 0))) return { ok: false, error: "INVALID" };
    const need = new Map<string, number>();
    for (const l of op.lines) need.set(stockKey(l.part, l.location), (need.get(stockKey(l.part, l.location)) ?? 0) + l.qty);
    for (const [k, qty] of need) {
      const r = this.stock.get(k);
      if (!r || r.onHand - r.reserved < qty) return { ok: false, error: "INSUFFICIENT" };
    }
    const ids: string[] = [];
    op.lines.forEach((l, i) => {
      const id = `R-${op.key}-${i}`;
      ids.push(id);
      this.reservations.set(id, { id, key: op.key, task: op.task, part: l.part, location: l.location, qty: l.qty, state: "ACTIVE" });
      this.move(op.key, "reserve", this.row(l.part, l.location), 0, l.qty, id);
    });
    return { ok: true, reservations: ids };
  }

  /**
   * Test hook: performs a reservation without the availability check. Only
   * MemoryLedger's broken mode uses it, to prove the checker notices.
   */
  forceReserve(op: Extract<LedgerOp, { kind: "reserve" }>): LedgerResult {
    const prior = this.results.get(op.key);
    if (prior) return prior;
    const ids: string[] = [];
    op.lines.forEach((l, i) => {
      const id = `R-${op.key}-${i}`;
      ids.push(id);
      this.reservations.set(id, { id, key: op.key, task: op.task, part: l.part, location: l.location, qty: l.qty, state: "ACTIVE" });
      this.move(op.key, "reserve", this.row(l.part, l.location), 0, l.qty, id);
    });
    const res: LedgerResult = { ok: true, reservations: ids };
    this.results.set(op.key, res);
    return res;
  }

  private unreserve(key: string, id: string, kind: "release" | "expire"): LedgerResult {
    const res = this.reservations.get(id);
    if (!res) return { ok: false, error: "NOT_FOUND" };
    if (res.state !== "ACTIVE") return { ok: false, error: "BAD_STATE" };
    res.state = kind === "release" ? "RELEASED" : "EXPIRED";
    this.move(key, kind, this.row(res.part, res.location), 0, -res.qty, id);
    return { ok: true };
  }

  private issue(key: string, id: string): LedgerResult {
    const res = this.reservations.get(id);
    if (!res) return { ok: false, error: "NOT_FOUND" };
    if (res.state !== "ACTIVE") return { ok: false, error: "BAD_STATE" };
    res.state = "ISSUED";
    this.move(key, "issue", this.row(res.part, res.location), -res.qty, -res.qty, id);
    return { ok: true };
  }

  /** Moves unreserved stock between locations in one step. */
  private transfer(op: Extract<LedgerOp, { kind: "transfer" }>): LedgerResult {
    if (!(op.qty > 0) || op.from === op.to) return { ok: false, error: "INVALID" };
    const src = this.stock.get(stockKey(op.part, op.from));
    if (!src || src.onHand - src.reserved < op.qty) return { ok: false, error: "INSUFFICIENT" };
    this.move(op.key, "transfer", src, -op.qty, 0, null);
    this.move(op.key, "transfer", this.row(op.part, op.to), op.qty, 0, null);
    return { ok: true };
  }

  /**
   * Cycle count: sets on-hand, but never below what is already reserved.
   * A count that matches still writes a zero movement, so every successful
   * operation leaves at least one line in the log.
   */
  private adjust(key: string, part: number, location: number, counted: number): LedgerResult {
    if (!(counted >= 0)) return { ok: false, error: "INVALID" };
    const r = this.row(part, location);
    if (counted < r.reserved) return { ok: false, error: "SHORTAGE" };
    this.move(key, "adjust", r, counted - r.onHand, 0, null);
    return { ok: true };
  }

  snapshot(): LedgerSnapshot {
    const stock = [...this.stock.values()].map((s) => ({ ...s }));
    stock.sort((a, b) => a.part - b.part || a.location - b.location);
    const reservations = [...this.reservations.values()].map((r) => ({ ...r }));
    reservations.sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
    return { stock, reservations };
  }

  movements(): Movement[] {
    return this.log.map((m) => ({ ...m }));
  }

  movementCount(): number {
    return this.log.length;
  }

  movementsSince(i: number): Movement[] {
    return this.log.slice(i);
  }
}
