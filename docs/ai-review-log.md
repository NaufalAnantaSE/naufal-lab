# AI-Assisted Engineering Review Log

SettleCore was built in collaboration with AI coding agents while enforcing senior-level systems ownership: every generated design and module was subjected to compiler strictness (`#![forbid(unsafe_code)]`, `clippy -D warnings`), property-based testing (`proptest`), fault injection, and real hardware profiling.

Below are the real defects and architectural tradeoffs caught during this build.

---

## REV-001: `serde_json` Cannot Deserialize `i128` Inside Internally-Tagged Enums
- **Goal:** Serialize `LedgerCommand` (tagged with `#[serde(tag = "cmd")]`) into binary WAL frames and across the WASM JSON boundary while preserving full `i128` range.
- **Initial AI Draft:** Derived `Serialize`/`Deserialize` directly on raw `i128` fields.
- **Defect Caught (Automated Test):** `wal_recovery` tests failed immediately with `corrupted payload JSON: i128 is not supported` inside `serde_json`. Independently, JavaScript `Number` loses precision above `2^53 - 1`, risking silent cent corruption.
- **Fix & Proof:** Implemented `crates/settlecore-core/src/serde_i128.rs` (`i128_str` and `opt_i128_str`), encoding every `i128` minor-unit value as a canonical decimal string while accepting either string or integer inputs on decode. All 4 WAL recovery tests and WASM dispatch tests now pass with exact `i128` fidelity.

## REV-002: Non-String Map Keys Break JSON Snapshots & Risk Delimiter Collisions
- **Goal:** Persist `idempotency` state inside `Snapshot::capture(&ledger)`.
- **Initial AI Draft:** Stored idempotency entries in `HashMap<(String, String), IdempotencyEntry>`.
- **Defect Caught (Design Review):** `serde_json` rejects tuple map keys (`(String, String)`) during serialization, and naive `format!("{tenant}:{key}")` keys collide if `tenant` contains `:`.
- **Fix & Proof:** Switched to a deterministic `BTreeMap<String, IdempotencyEntry>` keyed by length-prefixed `format!("{}:{tenant}\0{key}", tenant.len())`. Snapshots serialize deterministically and replay to the identical SHA-256 `state_hash()`.

## REV-003: Per-Batch `ledger.clone()` Throttled Group-Commit WAL by 4x
- **Goal:** Benchmark durable `FileWal` with `GroupCommit` batching (up to 256 frames / 2 ms per `sync_data()`).
- **Initial AI Draft:** Cloned the entire 1,000-account `Ledger` into a shared `Arc<Mutex<Ledger>>` after every batch so `verify_conservation()` could inspect it.
- **Defect Caught (Real Profiling):** First benchmark run plateaued at `~2,018 TPS` (`Uniform`) and `~1,958 TPS` (`ZipfHot`) despite batching — the O(N) `BTreeMap` clone dominated every fsync cycle.
- **Fix & Proof:** Replaced the shared clone with a `WalMsg::Verify` control message executed on-demand after the burst completes. Re-running `node scripts/run-benchmarks.mjs` jumped `wal_group_commit` to **`8,137 TPS` (Uniform)** and **`8,397 TPS` (ZipfHot)** — a **4.1x speedup** and **~7.9x–10.2x faster** than per-tx `fsync` / SQLite `FULL`.

## REV-004: Honest Finding — Synchronous 3-Hop Cross-Shard Channels Lose to Direct Lock Ordering in Single-Node RAM
- **Goal:** Compare `GlobalMutexEngine`, `OrderedLocksEngine`, and `PartitionedActorEngine` under 6 threads.
- **Observed Result:** Direct array-indexed `OrderedLocksEngine` achieved **`1,835,882 TPS` (`p99 = 2 us`)**, while `PartitionedActorEngine` achieved **`225,640 TPS` (`p99 = 67 us`)**.
- **Architectural Review:** Rather than hiding or fudging the result, the benchmark exposes the real reason: synchronous 1-op-at-a-time cross-shard two-phase reservations pay 3 OS thread channel round-trips per transfer (`ReserveDebit -> ApplyCredit -> CommitDebit`), which costs far more than two uncontended cache-line mutex acquisitions on a single 6-core CPU. Partitioned actors win when workloads batch pipelined commands, carry full business/WAL logic per shard, or scale across physical nodes.

## REV-005: `wasm32-unknown-unknown` Panics on `std::time::Instant` & `panic=abort` Breaks `proptest`
- **Goal:** Share one Cargo workspace between native `proptest`/benchmarks and compact `wasm32-unknown-unknown` output.
- **Defect Caught (Architecture Review):** Calling `SystemTime::now()` / `Instant::now()` inside `settlecore-core` breaks deterministic replay and panics on bare `wasm32-unknown-unknown`. Enabling `panic = "abort"` globally in root `Cargo.toml` breaks unwind-based test harnesses.
- **Fix & Proof:** Injected explicit logical clocks (`now_ms: u64`) across every `LedgerCommand`, measured real browser WASM timing via `performance.now()` inside the Web Worker, gated `FileWal` behind default Cargo feature `fs`, and applied `RUSTFLAGS="-C opt-level=z -C panic=abort"` exclusively in `scripts/build-wasm.mjs`. Result: `settlecore_wasm.wasm` compiled cleanly to **`355.6 KB`**.

## REV-006: Replacing JSON WAL With 48-Byte `SCFB` Fixed Binary Batching & Isolating `tonic` Generated Code
- **Goal:** Push real disk-durable `fdatasync()` throughput far past `~8.5K TPS` and expose a runnable 3-layer production server (`REST` + `gRPC Protobuf` + `SSE`) without breaking `#![forbid(unsafe_code)]` or `clippy -D warnings`.
- **Initial AI Draft:** Used ~220-byte JSON WAL frames (`SCWL`) with 1-op channel round-trips; generated `tonic::include_proto!` code triggered `clippy::result_large_err` on `tonic::Status` (`>= 128 B`), and `execute_batch_internal` used a 7-tuple argument.
- **Fix & Proof:** Added `SCFB` fixed 48-byte binary batch WAL (`82 B` header + `48 B/tx` + `CRC32C` + SHA-256 chain) flushing 256 transfers per `sync_data()`, isolated `#[allow(clippy::result_large_err)]` strictly on `pub mod pb`, and introduced `struct BatchTransferInput`. Verified `wal_fixed_batch_256` hit **`241,334 TPS` (Uniform)** and **`264,617 TPS` (Zipf 80/20)** with real `sync_data()` (**289× faster than SQLite ACID `FULL`**), and `grpc_batch_256` hit **`108,438 TPS` / `91,814 TPS`** over loopback HTTP/2 + disk `fsync`.
