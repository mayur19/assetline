import { getJson, isError, type Assignment } from "./api.js";
import { drawGantt, type GanttView } from "./gantt.js";

const MIN_PER_DAY = 1440;
const view: GanttView = { techFrom: 0, techTo: 60, weekStart: 0 };
const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;

async function loadSummary(): Promise<void> {
  const s = await getJson<{ data: { scale: number; tables: Array<{ table: string; count: number }> } | null }>("/api/summary");
  if (isError(s) || !s.data) {
    $("summary").textContent = "no data loaded";
    return;
  }
  const n = (t: string) => s.data?.tables.find((x) => x.table === t)?.count.toLocaleString() ?? "0";
  $("summary").textContent = `${n("assets")} assets · ${n("techs")} technicians · scale ${s.data.scale}`;
}

async function loadPlan(): Promise<void> {
  const q = `techFrom=${view.techFrom}&techTo=${view.techTo}&from=${view.weekStart}&to=${view.weekStart + 7 * MIN_PER_DAY}`;
  const r = await getJson<{ assignments: Assignment[] }>(`/api/plan?${q}`);
  $("week").textContent = `days ${view.weekStart / MIN_PER_DAY}–${view.weekStart / MIN_PER_DAY + 6}`;
  if (isError(r)) {
    $("plan-note").textContent = r.error.message;
    drawGantt($("gantt"), view, []);
    return;
  }
  $("plan-note").textContent = `${r.assignments.length} assignments in view`;
  drawGantt($("gantt"), view, r.assignments);
}

async function loadStock(): Promise<void> {
  const loc = ($("loc") as HTMLInputElement).value;
  const r = await getJson<{ rows: Array<{ part: number; location: number; onHand: number }>; note: string }>(
    `/api/stock${loc ? `?location=${encodeURIComponent(loc)}` : ""}`,
  );
  const body = $("stock-table").querySelector("tbody");
  if (!body) return;
  body.replaceChildren();
  if (isError(r)) {
    $("stock-note").textContent = r.error.message;
    return;
  }
  for (const row of r.rows) {
    const tr = document.createElement("tr");
    for (const v of [row.part, row.location, row.onHand]) {
      const td = document.createElement("td");
      td.textContent = String(v);
      tr.appendChild(td);
    }
    body.appendChild(tr);
  }
  $("stock-note").textContent = r.note;
}

for (const b of document.querySelectorAll<HTMLButtonElement>("nav button")) {
  b.addEventListener("click", () => {
    for (const x of document.querySelectorAll("nav button")) x.classList.toggle("active", x === b);
    $("plan").hidden = b.dataset["view"] !== "plan";
    $("stock").hidden = b.dataset["view"] !== "stock";
    if (b.dataset["view"] === "stock") void loadStock();
  });
}
$("prev").addEventListener("click", () => {
  view.weekStart = Math.max(0, view.weekStart - 7 * MIN_PER_DAY);
  void loadPlan();
});
$("next").addEventListener("click", () => {
  view.weekStart = Math.min(358 * MIN_PER_DAY, view.weekStart + 7 * MIN_PER_DAY);
  void loadPlan();
});
$("loc").addEventListener("change", () => void loadStock());

void loadSummary();
void loadPlan();
