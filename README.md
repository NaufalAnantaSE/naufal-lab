# Naufal Systems Lab (`naufalananta.org`)

Open-source systems engineered to be inspected, stress-tested, and broken in your browser.

**Flagship System #1: `SettleCore` (`/systems/settlecore`)** — a deterministic, crash-safe double-entry core banking & ledger engine written in **Rust**, compiled to:
- **Native binaries & 3-layer production server** (`axum` REST + `Idempotency-Key`, `tonic` gRPC Protobuf `TransferBatch`, SSE `/v1/events`)
- **Fixed-Size Binary Batch WAL (`SCFB`)** (`48 B/tx` + `CRC32C` + SHA-256 chain) & **JSON Audit WAL (`SCWL`)**
- **WebAssembly (`355.6 KB`)** running live inside a Web Worker with zero server cost

## Workspace Layout

```text
crates/
  settlecore-core/     # #![forbid(unsafe_code)] i128 double-entry, two-phase, idempotency, proptest
  settlecore-wal/      # #![forbid(unsafe_code)] SCWL JSON + SCFB 48B fixed binary batch WAL, snapshots
  settlecore-engine/   # #![forbid(unsafe_code)] Global Mutex, Ordered Locks, Partitioned Actor, FileWal, BatchWalEngine
  settlecore-server/   # #![forbid(unsafe_code)] REST (axum) + gRPC (tonic) + SSE (/v1/events)
  settlecore-bench/    # Native 9-config benchmark harness (RAM, disk fsync, REST/gRPC, SQLite ACID)
  settlecore-wasm/     # Thin C-ABI cdylib (wasm32-unknown-unknown, 355.6 KB)
docs/
  adr/                 # ADR-001 through ADR-005
  ai-review-log.md     # Real defects & tradeoffs caught during AI-assisted development
scripts/
  run-benchmarks.mjs   # Runs release benchmarks -> web/src/data/benchmarks.json
  build-wasm.mjs       # Runs cargo test + clippy -D warnings + release WASM build
web/                   # Next.js 16 static export (TypeScript strict, Tailwind v4, Web Worker)
```

## Verified Native Benchmarks

Measured on `AMD Ryzen 5 4600H` (12 logical cores, `22.8 GiB` RAM, `Linux 7.0.0-44-generic`, `rustc 1.100.1`), 1,000 accounts:

| Engine | Uniform TPS | Uniform p99 | Zipf 80/20 TPS | Zipf p99 | Layer / Durability |
| --- | ---: | ---: | ---: | ---: | --- |
| Ordered Account Locks | `1,796,665` | `1 us` | `1,952,495` | `2 us` | In-memory (lock-ordered) |
| Global `Mutex<Ledger>` | `478,994` | `103 us` | `467,479` | `90 us` | In-memory (single lock) |
| Partitioned Single-Writer (6 shards) | `201,145` | `107 us` | `249,765` | `70 us` | In-memory (channel actor) |
| **Fixed Binary Batch WAL (`SCFB`, 48B, 256/fsync)** | **`241,334`** | `5,675 us`* | **`264,617`** | `1,537 us`* | Disk `sync_data` (batch-256) |
| **gRPC Protobuf Batch (256/RPC, loopback)** | **`108,438`** | `3,037 us`* | **`91,814`** | `3,259 us`* | Network HTTP/2 + Disk `sync_data` |
| JSON WAL (Group Commit, 32 writers) | `8,419` | `4,899 us` | `8,591` | `8,319 us` | Disk `sync_data` (256 / 2 ms) |
| REST HTTP/JSON Gateway (loopback) | `6,323` | `347 us` | `6,077` | `345 us` | Network HTTP/1.1 + Idempotency (in-mem) |
| JSON WAL (Per-Tx `fsync`) | `1,018` | `1,266 us` | `1,026` | `1,503 us` | Disk `sync_data` (every tx) |
| SQLite ACID (`WAL`, `FULL`) | `935` | `1,429 us` | `915` | `1,453 us` | Disk `fsync` (SQLite `FULL`) |

*\*Batch/RPC latencies measure the full 256-transfer commit or RPC round-trip. All 18 runs verified `conservation_ok = true`.*

## Run the 3-Layer Production Server Locally

```bash
WAL_PATH=/tmp/settlecore.scfb cargo run --release -p settlecore-server

# REST Gateway with Idempotency-Key
curl -s -X POST http://127.0.0.1:8080/v1/transfers \
  -H 'Content-Type: application/json' -H 'Idempotency-Key: order-901' \
  -d '{"debit_account":2,"credit_account":3,"currency":"USD","amount_minor":"2500"}'

# Live SSE event stream
curl -N http://127.0.0.1:8080/v1/events

# Health & conservation invariant
curl -s http://127.0.0.1:8080/health
```

## Reproduce Tests, Benchmarks & Builds

```bash
cargo test --workspace
cargo clippy --workspace --all-targets -- -D warnings
node scripts/run-benchmarks.mjs
node scripts/build-wasm.mjs
cd web && npm install && npx tsc --noEmit && npm run lint && npm run build
```

## Deploy to Cloudflare Pages (`naufalananta.org`)

- Framework preset: `None` (static export via Next.js `output: "export"`)
- Root directory: `web`
- Build command: `npm run build`
- Build output directory: `out`
