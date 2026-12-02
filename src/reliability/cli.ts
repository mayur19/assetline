import { fixtureCases, recoveryCases, type CaseResult } from "./check.js";

/**
 * Usage: reliability [--fixtures fixtures/reliability] [--scale 0.2] [--seed 1]
 * Prints pass/total for the hand-worked cases and for ground-truth recovery.
 */
function arg(name: string, fallback: string): string {
  const i = process.argv.indexOf(`--${name}`);
  return (i >= 0 ? process.argv[i + 1] : undefined) ?? fallback;
}

function report(label: string, cases: CaseResult[]): void {
  const pass = cases.filter((c) => c.ok).length;
  const blocked = new Map<string, number>();
  for (const c of cases) if (!c.ok && c.note.startsWith("AL-")) blocked.set(c.note, (blocked.get(c.note) ?? 0) + 1);
  console.log(`${label}: ${pass}/${cases.length} pass`);
  for (const c of cases.filter((x) => !x.ok && !x.note.startsWith("AL-")).slice(0, 10)) {
    console.log(`  FAIL ${c.id} ${c.figure}: ${c.note}`);
  }
  for (const [task, n] of [...blocked.entries()].sort((a, b) => b[1] - a[1])) console.log(`  blocked by ${task}: ${n}`);
}

report("hand-worked figures", fixtureCases(arg("fixtures", "fixtures/reliability")));
report("ground-truth recovery", recoveryCases(Number(arg("seed", "1")), Number(arg("scale", "0.2"))));
