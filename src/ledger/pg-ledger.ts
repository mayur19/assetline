import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import pg from "pg";
import { notImplemented } from "../util/notimpl.js";
import type { Ledger, LedgerOp, LedgerResult, LedgerSnapshot, Movement, ReservationState } from "./types.js";

/**
 * PostgreSQL ledger (SPEC §8.4). Connection details come from
 * ASSETLINE_PG_URL, e.g. postgres://assetline@localhost/assetline_test.
 */
export function databaseUrl(): string | null {
  const v = process.env["ASSETLINE_PG_URL"];
  return v && v.length > 0 ? v : null;
}

function schemaPath(): string {
  const here = dirname(fileURLToPath(import.meta.url));
  // dist/src/ledger -> src/ledger
  return join(here, "..", "..", "..", "src", "ledger", "schema.sql");
}

export class PgLedger implements Ledger {
  private constructor(private readonly pool: pg.Pool) {}

  static async connect(url: string, maxConnections: number): Promise<PgLedger> {
    const pool = new pg.Pool({ connectionString: url, max: maxConnections });
    await pool.query("SELECT 1");
    return new PgLedger(pool);
  }

  /** Drops and recreates the ledger tables. Test databases only. */
  async reset(): Promise<void> {
    await this.pool.query("DROP TABLE IF EXISTS stock, reservations, movements, op_results CASCADE");
    await this.pool.query(readFileSync(schemaPath(), "utf8"));
  }

  async seed(rows: ReadonlyArray<{ part: number; location: number; onHand: number }>): Promise<void> {
    const batch = 5000;
    for (let i = 0; i < rows.length; i += batch) {
      const slice = rows.slice(i, i + batch);
      const values: number[] = [];
      const tuples = slice.map((r, j) => {
        values.push(r.part, r.location, r.onHand);
        return `($${j * 3 + 1}, $${j * 3 + 2}, $${j * 3 + 3})`;
      });
      await this.pool.query(`INSERT INTO stock (part, location, on_hand) VALUES ${tuples.join(", ")}`, values);
    }
  }

  async maxConnections(): Promise<number> {
    const r = await this.pool.query<{ max_connections: string }>("SHOW max_connections");
    return Number(r.rows[0]?.max_connections ?? 0);
  }

  /**
   * One transaction per operation: look up the key in op_results, lock the
   * stock rows in a fixed order, check, write movements and the result.
   */
  async apply(_op: LedgerOp): Promise<LedgerResult> {
    return notImplemented("AL-702", "PostgreSQL ledger operations with idempotency keys and ordered row locks");
  }

  async snapshot(): Promise<LedgerSnapshot> {
    const s = await this.pool.query<{ part: number; location: number; on_hand: number; reserved: number }>(
      "SELECT part, location, on_hand, reserved FROM stock ORDER BY part, location",
    );
    const r = await this.pool.query<{
      id: string; op_key: string; task: string; part: number; location: number; qty: number; state: ReservationState;
    }>("SELECT id, op_key, task, part, location, qty, state FROM reservations ORDER BY id");
    return {
      stock: s.rows.map((x) => ({ part: x.part, location: x.location, onHand: x.on_hand, reserved: x.reserved })),
      reservations: r.rows.map((x) => ({
        id: x.id, key: x.op_key, task: Number(x.task), part: x.part, location: x.location, qty: x.qty, state: x.state,
      })),
    };
  }

  async movements(): Promise<Movement[]> {
    const r = await this.pool.query<{
      seq: string; op_key: string; kind: Movement["kind"]; part: number; location: number;
      d_on_hand: number; d_reserved: number; reservation: string | null;
    }>("SELECT seq, op_key, kind, part, location, d_on_hand, d_reserved, reservation FROM movements ORDER BY seq");
    return r.rows.map((x) => ({
      seq: Number(x.seq), key: x.op_key, kind: x.kind, part: x.part, location: x.location,
      dOnHand: x.d_on_hand, dReserved: x.d_reserved, reservation: x.reservation,
    }));
  }

  async close(): Promise<void> {
    await this.pool.end();
  }
}
