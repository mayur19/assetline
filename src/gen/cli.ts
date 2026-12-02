import { generate } from "./generate.js";

function arg(name: string, fallback: string): string {
  const i = process.argv.indexOf(`--${name}`);
  const v = i >= 0 ? process.argv[i + 1] : undefined;
  return v ?? fallback;
}

const seed = Number(arg("seed", "1"));
const scale = Number(arg("scale", "0.001"));
const out = arg("out", `data/scale-${scale}-seed-${seed}`);

const m = generate({
  seed,
  scale,
  out,
  progress: (done, total) => process.stderr.write(`assets ${done}/${total}\r`),
});
for (const t of m.tables) {
  console.log(`${t.table.padEnd(12)} ${String(t.count).padStart(12)}  ${t.fingerprint}`);
}
const wo = m.tables.find((t) => t.table === "workorders")?.count ?? 0;
const rd = m.tables.find((t) => t.table === "readings")?.count ?? 0;
console.log(`work orders ${wo} (target ${m.targets.workOrders}), readings ${rd} (target ${m.targets.meterReadings})`);
console.log(`wrote ${out} in ${(m.elapsedMs / 1000).toFixed(1)} s`);
