#!/usr/bin/env node
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");
const OUT_FILE = path.join(ROOT, "web", "src", "data", "benchmarks.json");

fs.mkdirSync(path.dirname(OUT_FILE), { recursive: true });

console.log("==> Running native 5-way SettleCore benchmarks (--release)...");
const res = spawnSync(
  "cargo",
  ["run", "--release", "-p", "settlecore-bench", "--", "--output", OUT_FILE],
  {
    cwd: ROOT,
    stdio: "inherit",
    env: process.env,
  }
);

if (res.error) {
  console.error(`[run-benchmarks] Failed to run cargo: ${res.error.message}`);
  process.exit(1);
}
if (res.status !== 0) {
  console.error(`[run-benchmarks] Benchmark failed with exit code ${res.status}`);
  process.exit(res.status ?? 1);
}
console.log(`\n[run-benchmarks] Benchmark JSON written to ${OUT_FILE}`);
