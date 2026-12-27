#!/usr/bin/env node
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");
const WASM_OUT_DIR = path.join(ROOT, "web", "public", "wasm");
const WASM_SRC = path.join(
  ROOT,
  "target",
  "wasm32-unknown-unknown",
  "release",
  "settlecore_wasm.wasm"
);
const WASM_DEST = path.join(WASM_OUT_DIR, "settlecore_wasm.wasm");

function run(label, cmd, args, extraEnv = {}) {
  console.log(`\n==> ${label}`);
  const res = spawnSync(cmd, args, {
    cwd: ROOT,
    stdio: "inherit",
    env: { ...process.env, ...extraEnv },
  });
  if (res.error) {
    console.error(`[build-wasm] Failed to run ${cmd}: ${res.error.message}`);
    process.exit(1);
  }
  if (res.status !== 0) {
    console.error(`[build-wasm] Step failed (${label}) with exit code ${res.status}`);
    process.exit(res.status ?? 1);
  }
}

run("1/3 Rust workspace tests", "cargo", ["test", "--workspace"]);
run("2/3 Rust clippy (-D warnings)", "cargo", [
  "clippy",
  "--workspace",
  "--all-targets",
  "--",
  "-D",
  "warnings",
]);
run(
  "3/3 Build settlecore_wasm.wasm (wasm32-unknown-unknown --release)",
  "cargo",
  ["build", "--release", "-p", "settlecore-wasm", "--target", "wasm32-unknown-unknown"],
  { RUSTFLAGS: "-C opt-level=z -C panic=abort" }
);

fs.mkdirSync(WASM_OUT_DIR, { recursive: true });
fs.copyFileSync(WASM_SRC, WASM_DEST);
const kb = (fs.statSync(WASM_DEST).size / 1024).toFixed(1);
console.log(`\n[build-wasm] Wrote ${WASM_DEST} (${kb} KB)`);
