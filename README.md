# Naufal Systems Lab (`naufalananta.org`)

Open-source systems engineered to be inspected, stress-tested, and broken in your browser.

**Flagship System #1: `SettleCore` (`/systems/settlecore`)** — a deterministic, crash-safe double-entry core banking & ledger engine written in **Rust**, compiled to both **native binaries** (reproducible 5-way benchmarks + SQLite ACID baseline) and **WebAssembly** (running live inside a Web Worker with zero server cost).

## Workspace Layout

```text
crates/
  settlecore-core/     # #![forbid(unsafe_code)] i128 double-entry, two-phase, idempotency, proptest
  settlecore-wal/      # #![forbid(unsafe_code)] binary frame (SCWL), CRC32C, SHA-256 chain, snapshots
  settlecore-engine/   # #![forbid(unsafe_code)] Global Mutex, Ordered Locks, Partitioned Actor, FileWal
  settlecore-bench/    # Native 6-config benchmark harness (incl. embedded SQLite ACID WAL/FULL)
  settlecore-wasm/     # Thin C-ABI cdylib (wasm32-unknown-unknown, 355.4 KB)
docs/
  adr/                 # ADR-001 through ADR-004
  ai-review-log.md     # Real defects & tradeoffs caught during AI-assisted development
scripts/
  run-benchmarks.mjs   # Runs release benchmarks -> web/src/data/benchmarks.json
  build-wasm.mjs       # Runs cargo test + clippy -D warnings + release WASM build
web/                   # Next.js 16 static export (TypeScript strict, Tailwind v4, Web Worker)
```

## Verified Native Benchmarks

Measured on `AMD Ryzen 5 4600H` (6 cores / 12 threads, `22.8 GiB` RAM, `Linux 7.0.0-44-generic`, `rustc 1.100.1`), 1,000 accounts:

| Engine | Uniform TPS | Uniform p99 | Zipf 80/20 TPS | Zipf p99 | Durability |
| --- | ---: | ---: | ---: | ---: | --- |
| Ordered Account Locks | `1,835,882` | `2 us` | `1,890,571` | `2 us` | In-memory (lock-ordered) |
| Global `Mutex<Ledger>` | `326,417` | `142 us` | `499,715` | `84 us` | In-memory (single lock) |
| Partitioned Single-Writer (6 shards) | `225,640` | `67 us` | `248,875` | `67 us` | In-memory (channel actor) |
| Binary WAL (Group Commit, 32 writers) | `8,137` | `7,755 us` | `8,397` | `7,347 us` | Disk `sync_data` (256 / 2 ms) |
| Binary WAL (Per-Tx `fsync`) | `1,098` | `1,132 us` | `1,065` | `1,554 us` | Disk `sync_data` (every tx) |
| SQLite ACID (`WAL`, `FULL`) | `935` | `1,606 us` | `826` | `2,029 us` | Disk `fsync` (SQLite `FULL`) |

All runs verified `conservation_ok = true` (`sum(debits) == sum(credits)`).

## Reproduce Locally

```bash
# 1. Run all unit, proptest (256 sequences), WAL recovery, concurrency, and WASM contract tests
cargo test --workspace

# 2. Enforce zero warnings and zero unsafe in core/wal/engine
cargo clippy --workspace --all-targets -- -D warnings

# 3. Run native benchmarks -> web/src/data/benchmarks.json
node scripts/run-benchmarks.mjs

# 4. Build release WASM -> web/public/wasm/settlecore_wasm.wasm
node scripts/build-wasm.mjs

# 5. Build static web export -> web/out/
cd web && npm install && npx tsc --noEmit && npm run lint && npm run build
```

## Deploy to Cloudflare Pages (`naufalananta.org`)

- Framework preset: `None` (static export via Next.js `output: "export"`)
- Root directory: `web`
- Build command: `npm run build`
- Build output directory: `out`
