import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { existsSync, readFileSync } from "node:fs";
import { extname, join, normalize } from "node:path";
import { loadSmallTables, type SmallTables } from "../data/load.js";
import type { Plan } from "../plan/types.js";

/**
 * Small HTTP server for the browser UI (SPEC §10).
 *   node dist/src/server/main.js --data data/dev [--plan plan.json] [--port 8740]
 */
function arg(name: string): string | undefined {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? process.argv[i + 1] : undefined;
}

const port = Number(arg("port") ?? "8740");
const dataDir = arg("data");
const planPath = arg("plan");
const webRoot = join(process.cwd(), "web");
const data: SmallTables | null = dataDir ? loadSmallTables(dataDir) : null;
const plan: Plan | null = planPath ? (JSON.parse(readFileSync(planPath, "utf8")) as Plan) : null;

const TYPES: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".map": "application/json",
};

function json(res: ServerResponse, status: number, body: unknown): void {
  res.writeHead(status, { "content-type": "application/json" });
  res.end(JSON.stringify(body));
}

function notBuilt(res: ServerResponse, task: string, what: string): void {
  json(res, 501, { error: { code: "NOT_IMPLEMENTED", task, message: `${what} is not built yet (${task})` } });
}

function int(v: string | null, fallback: number): number {
  const n = v === null ? NaN : Number(v);
  return Number.isInteger(n) ? n : fallback;
}

function api(req: IncomingMessage, res: ServerResponse, url: URL): void {
  if (req.method !== "GET") return notBuilt(res, "AL-1006", "write operations");
  switch (url.pathname) {
    case "/api/summary":
      return json(res, 200, {
        data: data ? { seed: data.manifest.seed, scale: data.manifest.scale, tables: data.manifest.tables.map((t) => ({ table: t.table, count: t.count })) } : null,
        plan: plan ? { assignments: plan.assignments.length, unscheduled: plan.unscheduled.length } : null,
      });
    case "/api/techs": {
      if (!data) return json(res, 404, { error: { code: "NO_DATA", message: "start the server with --data" } });
      const offset = Math.max(0, int(url.searchParams.get("offset"), 0));
      const limit = Math.min(500, Math.max(1, int(url.searchParams.get("limit"), 100)));
      return json(res, 200, { total: data.techs.length, techs: data.techs.slice(offset, offset + limit) });
    }
    case "/api/plan": {
      if (!plan) return notBuilt(res, "AL-301", "the planner (no plan file was loaded)");
      const lo = int(url.searchParams.get("techFrom"), 0);
      const hi = int(url.searchParams.get("techTo"), lo + 50);
      const from = int(url.searchParams.get("from"), 0);
      const to = int(url.searchParams.get("to"), from + 7 * 1440);
      // Linear scan; the indexed slice API that meets U02 is AL-1003.
      const rows = plan.assignments.filter((a) => a.end > from && a.start < to && a.techs.some((t) => t >= lo && t < hi));
      return json(res, 200, { assignments: rows });
    }
    case "/api/stock": {
      if (!data) return json(res, 404, { error: { code: "NO_DATA", message: "start the server with --data" } });
      const loc = int(url.searchParams.get("location"), -1);
      const rows = data.stock.filter((s) => loc < 0 || s.location === loc).slice(0, 500);
      return json(res, 200, { rows, note: "on-hand from the generated snapshot; live ledger reads are AL-1005" });
    }
    default:
      return json(res, 404, { error: { code: "NOT_FOUND", message: url.pathname } });
  }
}

function serveStatic(res: ServerResponse, path: string): void {
  const rel = normalize(path === "/" ? "/index.html" : path).replace(/^(\.\.[/\\])+/, "");
  const file = join(webRoot, rel);
  if (!file.startsWith(webRoot) || !existsSync(file)) {
    res.writeHead(404);
    res.end("not found");
    return;
  }
  res.writeHead(200, { "content-type": TYPES[extname(file)] ?? "application/octet-stream" });
  res.end(readFileSync(file));
}

createServer((req, res) => {
  const url = new URL(req.url ?? "/", "http://localhost");
  if (url.pathname.startsWith("/api/")) api(req, res, url);
  else serveStatic(res, url.pathname);
}).listen(port, "127.0.0.1", () => {
  console.log(`assetline UI on http://127.0.0.1:${port}`);
});
