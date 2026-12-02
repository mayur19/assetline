import { readFileSync } from "node:fs";

export interface Budget {
  id: string;
  title: string;
  metric: string;
  limit: number;
  direction: "max" | "min";
}

export interface BudgetFile {
  machine: string;
  scale: number;
  note: string;
  budgets: Budget[];
}

export type Status = "MET" | "MISSED" | "BLOCKED" | "NOT ELIGIBLE";

export interface Measurement {
  id: string;
  status: Status;
  value: number | null;
  note: string;
}

export function loadBudgets(path = "bench/budgets.json"): BudgetFile {
  return JSON.parse(readFileSync(path, "utf8")) as BudgetFile;
}

export function judge(b: Budget, value: number, scale: number, fullScale: number): Measurement {
  const within = b.direction === "max" ? value <= b.limit : value >= b.limit;
  if (scale < fullScale) {
    return { id: b.id, status: "NOT ELIGIBLE", value, note: `measured at scale ${scale}; ${within ? "within" : "outside"} the limit` };
  }
  return { id: b.id, status: within ? "MET" : "MISSED", value, note: "" };
}
