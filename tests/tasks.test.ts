import { test } from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";

function walk(dir: string): string[] {
  return readdirSync(dir).flatMap((f) => {
    const p = join(dir, f);
    return statSync(p).isDirectory() ? walk(p) : [p];
  });
}

test("every task ID named in the code exists in docs/TASKS.md", () => {
  const tasks = readFileSync("docs/TASKS.md", "utf8");
  const defined = new Set([...tasks.matchAll(/^### (AL-\d+)/gm)].map((m) => m[1]));
  const files = [...walk("src"), ...walk("web/src")].filter((f) => f.endsWith(".ts"));
  const missing: string[] = [];
  for (const f of files) {
    for (const m of readFileSync(f, "utf8").matchAll(/AL-\d+/g)) {
      if (!defined.has(m[0])) missing.push(`${f}: ${m[0]}`);
    }
  }
  assert.deepEqual(missing, []);
});
