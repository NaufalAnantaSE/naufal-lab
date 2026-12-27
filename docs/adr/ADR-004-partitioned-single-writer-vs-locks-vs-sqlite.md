# ADR-004: Partitioned Single-Writer vs. Locks vs. Embedded SQLite ACID

- **Status:** Accepted
- **Scope:** `crates/settlecore-engine`, `crates/settlecore-bench`

## Context
Throughput claims like "1,000,000 TPS" are meaningless without specifying contention skew and durability guarantees. A naive global mutex collapses under multi-core concurrency, per-account locking improves uniform traffic but stalls on hot merchant accounts (Zipf skew), and per-transaction `fsync` is bounded by physical storage latency rather than CPU speed.

## Decision
Implement and benchmark five distinct execution/durability configurations on identical double-entry invariants under both **Uniform** (1,000 accounts) and **Zipf 80/20 Hot-Account** skew:
1. `global_mutex`: `Arc<Mutex<Ledger>>` baseline.
2. `ordered_locks`: Per-account `Mutex<Account>` acquired in strict canonical order (`min(from, to) -> max(from, to)`) to guarantee deadlock freedom.
3. `partitioned_actor_mem`: `P` dedicated single-writer shard threads communicating over bounded `crossbeam-channel` queues. Intra-shard transfers execute lock-free; cross-shard transfers run a deterministic two-phase reservation protocol (`debit pending -> credit post -> debit finalize`).
4. `wal_group_commit`: Single-writer ledger paired with `FileWal`, amortizing `sync_data()` across batches (up to 256 frames or 1 ms window).
5. `wal_per_tx_fsync`: Single-writer ledger calling `sync_data()` on every transaction.
6. `sqlite_acid_wal`: Embedded SQLite (`PRAGMA journal_mode=WAL; synchronous=FULL;`) using normalized `accounts`, `transfers`, and `postings` tables inside `BEGIN IMMEDIATE` transactions.

## Consequences
- Exposes real hardware tradeoffs clearly: memory throughput vs. lock contention vs. Zipf hot-account skew vs. `fsync` physics vs. general-purpose SQL ACID overhead.
- Keeps all benchmarks reproducible locally without Docker or external services.
