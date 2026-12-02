import type { Assignment } from "./api.js";

/**
 * Technician Gantt for one week. Draws every row it is given; it does not
 * virtualise yet, so it slows down long before 20,000 rows (AL-1105).
 */
export const ROW_H = 22;
export const LABEL_W = 90;
const MIN_PER_DAY = 1440;

export interface GanttView {
  techFrom: number;
  techTo: number;
  weekStart: number;
}

export function drawGantt(canvas: HTMLCanvasElement, view: GanttView, rows: Assignment[]): void {
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  const techs = view.techTo - view.techFrom;
  const width = Math.max(900, canvas.parentElement?.clientWidth ?? 900);
  canvas.width = width;
  canvas.height = techs * ROW_H + 24;
  const span = 7 * MIN_PER_DAY;
  const x = (m: number) => LABEL_W + ((m - view.weekStart) / span) * (width - LABEL_W);

  ctx.clearRect(0, 0, canvas.width, canvas.height);
  ctx.font = "11px system-ui, sans-serif";
  ctx.fillStyle = "#5b6573";
  for (let d = 0; d <= 7; d++) {
    const px = x(view.weekStart + d * MIN_PER_DAY);
    ctx.fillRect(px, 0, 1, canvas.height);
    if (d < 7) ctx.fillText(`day ${Math.floor(view.weekStart / MIN_PER_DAY) + d}`, px + 4, 14);
  }
  for (let i = 0; i < techs; i++) {
    const y = 24 + i * ROW_H;
    ctx.fillStyle = i % 2 ? "#fafbfc" : "#ffffff";
    ctx.fillRect(LABEL_W, y, width - LABEL_W, ROW_H);
    ctx.fillStyle = "#1d232a";
    ctx.fillText(`tech ${view.techFrom + i}`, 6, y + 15);
  }
  ctx.fillStyle = "#3a78c2";
  for (const a of rows) {
    for (const t of a.techs) {
      if (t < view.techFrom || t >= view.techTo) continue;
      const y = 24 + (t - view.techFrom) * ROW_H + 3;
      const x0 = x(Math.max(a.start, view.weekStart));
      const x1 = x(Math.min(a.end, view.weekStart + span));
      ctx.fillRect(x0, y, Math.max(2, x1 - x0), ROW_H - 6);
    }
  }
}
