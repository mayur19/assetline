/** Ledger operations and results (SPEC §8.2). */

export interface ReserveLine {
  part: number;
  location: number;
  qty: number;
}

export type LedgerOp =
  | { kind: "receive"; key: string; part: number; location: number; qty: number }
  | { kind: "reserve"; key: string; task: number; lines: ReserveLine[] }
  | { kind: "release"; key: string; reservation: string }
  | { kind: "expire"; key: string; reservation: string }
  | { kind: "issue"; key: string; reservation: string }
  | { kind: "transfer"; key: string; part: number; from: number; to: number; qty: number }
  | { kind: "adjust"; key: string; part: number; location: number; counted: number };

export type LedgerError = "INSUFFICIENT" | "NOT_FOUND" | "BAD_STATE" | "SHORTAGE" | "INVALID";

export type LedgerResult =
  | { ok: true; reservations?: string[] }
  | { ok: false; error: LedgerError };

export type ReservationState = "ACTIVE" | "ISSUED" | "RELEASED" | "EXPIRED";

export interface ReservationRow {
  id: string;
  key: string;
  task: number;
  part: number;
  location: number;
  qty: number;
  state: ReservationState;
}

export interface StockState {
  part: number;
  location: number;
  onHand: number;
  reserved: number;
}

export interface Movement {
  seq: number;
  key: string;
  kind: LedgerOp["kind"];
  part: number;
  location: number;
  dOnHand: number;
  dReserved: number;
  reservation: string | null;
}

export interface LedgerSnapshot {
  stock: StockState[];
  reservations: ReservationRow[];
}

/** What every ledger implementation offers the harness. */
export interface Ledger {
  apply(op: LedgerOp): Promise<LedgerResult>;
  snapshot(): Promise<LedgerSnapshot>;
  movements(): Promise<Movement[]>;
  close(): Promise<void>;
}

export function stockKey(part: number, location: number): string {
  return `${part}@${location}`;
}
