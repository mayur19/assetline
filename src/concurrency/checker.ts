import { ReferenceLedger } from "../ledger/reference.js";
import type { LedgerOp, LedgerResult, LedgerSnapshot, Movement, StockState } from "../ledger/types.js";
import type { OpEvent } from "./history.js";

/**
 * History checker for the ledger (SPEC §9.4). It needs only what any
 * implementation can hand over: the client history, the movement log, the
 * final state and any snapshots taken mid-run.
 */

export type CheckName =
  | "never-negative"
  | "single-transaction"
  | "replay"
  | "final-state"
  | "acknowledged"
  | "real-time-order";

export interface CheckOutcome {
  name: CheckName;
  ok: boolean;
  problems: string[];
}

export interface CheckInput {
  initial: ReadonlyArray<{ part: number; location: number; onHand: number }>;
  history: readonly OpEvent[];
  log: readonly Movement[];
  final: LedgerSnapshot;
  samples: readonly LedgerSnapshot[];
}

const MAX_PROBLEMS = 20;

class Problems {
  readonly list: string[] = [];
  count = 0;
  add(p: string): void {
    this.count++;
    if (this.list.length < MAX_PROBLEMS) this.list.push(p);
  }
  outcome(name: CheckName): CheckOutcome {
    const extra = this.count > this.list.length ? [`...and ${this.count - this.list.length} more`] : [];
    return { name, ok: this.count === 0, problems: [...this.list, ...extra] };
  }
}

/** Movements grouped by key, in log order. */
interface Group {
  key: string;
  firstSeq: number;
  moves: Movement[];
}

function groupLog(log: readonly Movement[], p: Problems): Group[] {
  const sorted = [...log].sort((a, b) => a.seq - b.seq);
  const groups: Group[] = [];
  const closed = new Set<string>();
  let cur: Group | null = null;
  for (const m of sorted) {
    if (cur && cur.key === m.key) {
      cur.moves.push(m);
      continue;
    }
    if (cur) closed.add(cur.key);
    if (closed.has(m.key)) p.add(`key ${m.key} has movements in two separate places in the log (seq ${m.seq})`);
    cur = { key: m.key, firstSeq: m.seq, moves: [m] };
    groups.push(cur);
  }
  return groups;
}

export function checkNeverNegative(states: readonly LedgerSnapshot[]): CheckOutcome {
  const p = new Problems();
  states.forEach((s, i) => {
    for (const r of s.stock) {
      if (r.onHand < 0) p.add(`snapshot ${i}: ${r.part}@${r.location} on hand ${r.onHand}`);
      if (r.reserved < 0) p.add(`snapshot ${i}: ${r.part}@${r.location} reserved ${r.reserved}`);
      if (r.reserved > r.onHand) p.add(`snapshot ${i}: ${r.part}@${r.location} reserved ${r.reserved} > on hand ${r.onHand}`);
    }
  });
  return p.outcome("never-negative");
}

function sameMoves(a: readonly Movement[], b: readonly Movement[]): boolean {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) {
    const x = a[i] as Movement;
    const y = b[i] as Movement;
    if (x.kind !== y.kind || x.part !== y.part || x.location !== y.location) return false;
    if (x.dOnHand !== y.dOnHand || x.dReserved !== y.dReserved || x.reservation !== y.reservation) return false;
  }
  return true;
}

function sameResult(a: LedgerResult, b: LedgerResult): boolean {
  return JSON.stringify(a) === JSON.stringify(b);
}

function normalise(stock: readonly StockState[]): string {
  return stock
    .filter((s) => s.onHand !== 0 || s.reserved !== 0)
    .map((s) => `${s.part}@${s.location}:${s.onHand}/${s.reserved}`)
    .sort()
    .join(";");
}

export function check(input: CheckInput): CheckOutcome[] {
  const out: CheckOutcome[] = [];
  out.push(checkNeverNegative([...input.samples, input.final]));

  const txn = new Problems();
  const groups = groupLog(input.log, txn);
  out.push(txn.outcome("single-transaction"));

  const opsByKey = new Map<string, LedgerOp>();
  for (const e of input.history) opsByKey.set(e.op.key, e.op);

  // Replay the log, in log order, through the reference ledger. Any group
  // the reference would refuse means the database let something through
  // that it should not have: an oversell or a double reservation.
  const ref = new ReferenceLedger(input.initial);
  const replay = new Problems();
  const replayed = new Map<string, LedgerResult>();
  const seqOf = new Map<string, number>();
  for (const g of groups) {
    seqOf.set(g.key, g.firstSeq);
    const op = opsByKey.get(g.key);
    if (!op) {
      replay.add(`log has key ${g.key} that no client sent`);
      continue;
    }
    const before = ref.movementCount();
    const res = ref.apply(op);
    replayed.set(g.key, res);
    if (!res.ok) {
      replay.add(`${op.kind} ${g.key} committed but the reference refuses it (${res.error})`);
      continue;
    }
    const mine = ref.movementsSince(before);
    if (!sameMoves(mine, g.moves)) replay.add(`${op.kind} ${g.key} wrote different movements than the reference`);
  }
  out.push(replay.outcome("replay"));

  const fin = new Problems();
  const want = normalise(ref.snapshot().stock);
  const got = normalise(input.final.stock);
  if (want !== got) fin.add("final stock differs from replaying the log");
  const refRes = new Map(ref.snapshot().reservations.map((r) => [r.id, r.state]));
  for (const r of input.final.reservations) {
    if (refRes.get(r.id) !== r.state) fin.add(`reservation ${r.id} is ${r.state}, replay says ${refRes.get(r.id) ?? "absent"}`);
  }
  if (refRes.size !== input.final.reservations.length) {
    fin.add(`${input.final.reservations.length} reservations stored, replay has ${refRes.size}`);
  }
  out.push(fin.outcome("final-state"));

  out.push(checkAcknowledged(input.history, replayed));
  out.push(checkRealTime(input.history, seqOf));
  return out;
}

/**
 * A success the client saw must be in the log with the same answer; a
 * refusal the client saw must not be in the log at all.
 */
function checkAcknowledged(history: readonly OpEvent[], replayed: ReadonlyMap<string, LedgerResult>): CheckOutcome {
  const p = new Problems();
  for (const e of history) {
    if (e.outcome === "unknown" || !e.result) continue;
    const r = replayed.get(e.op.key);
    if (e.outcome === "ok") {
      if (!r) p.add(`${e.op.kind} ${e.op.key} was acknowledged but is not in the log`);
      else if (!sameResult(r, e.result)) p.add(`${e.op.key} answered ${JSON.stringify(e.result)}, log implies ${JSON.stringify(r)}`);
    } else if (r) {
      p.add(`${e.op.kind} ${e.op.key} was refused (${JSON.stringify(e.result)}) but is in the log`);
    }
  }
  return p.outcome("acknowledged");
}

/**
 * If operation A finished before B started, A must come first in the log.
 * Only operations with movements in the log take part, and only the first
 * send of each key: a retry legitimately returns an answer committed
 * earlier.
 */
function checkRealTime(history: readonly OpEvent[], seqOf: ReadonlyMap<string, number>): CheckOutcome {
  const p = new Problems();
  const first = new Map<string, OpEvent>();
  for (const e of history) {
    const prev = first.get(e.op.key);
    if (!prev || e.invokedAt < prev.invokedAt) first.set(e.op.key, e);
  }
  const done = [...first.values()].filter((e) => e.outcome === "ok" && e.completedAt !== null && seqOf.has(e.op.key));
  const byEnd = [...done].sort((a, b) => (a.completedAt as number) - (b.completedAt as number));
  const byStart = [...done].sort((a, b) => a.invokedAt - b.invokedAt);
  let j = 0;
  let maxSeq = -Infinity;
  let maxKey = "";
  for (const b of byStart) {
    while (j < byEnd.length && (byEnd[j] as OpEvent).completedAt! < b.invokedAt) {
      const a = byEnd[j] as OpEvent;
      const s = seqOf.get(a.op.key) as number;
      if (s > maxSeq) {
        maxSeq = s;
        maxKey = a.op.key;
      }
      j++;
    }
    const sb = seqOf.get(b.op.key) as number;
    if (sb < maxSeq && maxKey !== b.op.key) p.add(`${b.op.key} started after ${maxKey} finished but is earlier in the log`);
  }
  return p.outcome("real-time-order");
}
