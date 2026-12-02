import type { Ledger, LedgerOp, ReserveLine } from "../ledger/types.js";
import { isNotImplemented } from "../util/notimpl.js";
import { Rng } from "../util/rng.js";
import type { OpEvent } from "./history.js";

/**
 * Client workload driver (SPEC §9.3). Each client runs its own loop of
 * operations drawn from the scenario's mix. Clients share a pool of live
 * reservation IDs so releases, issues and expiries race each other.
 */

export type OpKind = LedgerOp["kind"];

export interface Workload {
  clients: number;
  opsPerClient: number;
  mix: Partial<Record<OpKind, number>>;
  /** Stock rows clients aim at; a small set makes contention fierce. */
  targets: ReadonlyArray<{ part: number; location: number }>;
  /** Chance a client re-sends the same operation (same key) after a reply. */
  retryRate: number;
  /** Lines per reservation, inclusive range. */
  linesPerReserve: [number, number];
  timeoutMs: number;
  seed: number;
}

export interface DriveResult {
  history: OpEvent[];
  blockedBy: string | null;
}

function pickKind(r: Rng, mix: Partial<Record<OpKind, number>>): OpKind {
  const entries = Object.entries(mix) as Array<[OpKind, number]>;
  const total = entries.reduce((s, [, w]) => s + w, 0);
  let u = r.next() * total;
  for (const [k, w] of entries) {
    if (u < w) return k;
    u -= w;
  }
  return entries[0]?.[0] ?? "reserve";
}

function makeOp(r: Rng, w: Workload, client: number, n: number, live: string[]): LedgerOp {
  const key = `c${client}-${n}`;
  const t = w.targets[r.int(0, w.targets.length - 1)] ?? { part: 0, location: 0 };
  const kind = pickKind(r, w.mix);
  switch (kind) {
    case "receive":
      return { kind, key, part: t.part, location: t.location, qty: r.int(1, 5) };
    case "reserve": {
      const lines: ReserveLine[] = [];
      const k = r.int(w.linesPerReserve[0], w.linesPerReserve[1]);
      for (let i = 0; i < k; i++) {
        const x = w.targets[r.int(0, w.targets.length - 1)] ?? t;
        lines.push({ part: x.part, location: x.location, qty: r.int(1, 3) });
      }
      return { kind, key, task: client * 1_000_000 + n, lines };
    }
    case "release":
    case "expire":
    case "issue": {
      const id = live.length > 0 ? (live[r.int(0, live.length - 1)] as string) : "R-none";
      return { kind, key, reservation: id };
    }
    case "transfer": {
      const to = w.targets[r.int(0, w.targets.length - 1)] ?? t;
      return { kind, key, part: t.part, from: t.location, to: to.location === t.location ? t.location + 1 : to.location, qty: r.int(1, 3) };
    }
    case "adjust":
      return { kind, key, part: t.part, location: t.location, counted: r.int(0, 30) };
  }
}

function withTimeout<T>(p: Promise<T>, ms: number): Promise<T | "timeout"> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => resolve("timeout"), ms);
    p.then(
      (v) => {
        clearTimeout(timer);
        resolve(v);
      },
      (e: unknown) => {
        clearTimeout(timer);
        reject(e);
      },
    );
  });
}

export async function drive(ledger: Ledger, w: Workload): Promise<DriveResult> {
  const history: OpEvent[] = [];
  const live: string[] = [];
  let blockedBy: string | null = null;

  const runOne = async (client: number, op: LedgerOp): Promise<void> => {
    const ev: OpEvent = { client, op, invokedAt: performance.now(), completedAt: null, outcome: "unknown", result: null };
    history.push(ev);
    try {
      const res = await withTimeout(ledger.apply(op), w.timeoutMs);
      if (res === "timeout") return;
      ev.completedAt = performance.now();
      ev.result = res;
      ev.outcome = res.ok ? "ok" : "fail";
      if (res.ok && res.reservations) live.push(...res.reservations);
    } catch (err) {
      if (isNotImplemented(err)) {
        blockedBy = err.taskId;
        throw err;
      }
      // Connection errors leave the outcome unknown.
    }
  };

  const client = async (c: number): Promise<void> => {
    const r = Rng.for(w.seed, "client", c);
    for (let n = 0; n < w.opsPerClient && blockedBy === null; n++) {
      const op = makeOp(r, w, c, n, live);
      await runOne(c, op);
      if (r.chance(w.retryRate)) await runOne(c, op);
    }
  };

  const all = [];
  for (let c = 0; c < w.clients; c++) all.push(client(c).catch(() => undefined));
  await Promise.all(all);
  return { history, blockedBy };
}
