#!/usr/bin/env node
// Measures the CURRENT brain implementation against the five spec budgets.
// Run against the real Cortex vault, not a fixture.
import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import { performance } from "node:perf_hooks";

const VAULT = process.argv[2];
if (!VAULT) {
  console.error("usage: node cortex-baseline.mjs <vault-path>");
  process.exit(1);
}

async function walk(dir, out = []) {
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    if (entry.name.startsWith(".")) continue;
    const full = join(dir, entry.name);
    if (entry.isDirectory()) await walk(full, out);
    else if (entry.name.endsWith(".md")) out.push(full);
  }
  return out;
}

// Mirrors what importPersonalCortex does today: read every file, every time.
const t0 = performance.now();
const files = await walk(VAULT);
const contents = await Promise.all(files.map((f) => readFile(f, "utf8")));
const t1 = performance.now();

const bytes = contents.reduce((n, c) => n + Buffer.byteLength(c), 0);
console.log(
  JSON.stringify(
    {
      documents: files.length,
      bytes,
      fullVaultReadMs: Math.round(t1 - t0),
    },
    null,
    2,
  ),
);
