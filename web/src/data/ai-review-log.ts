export interface ReviewLogEntry {
  id: string;
  title: string;
  category: "Correctness" | "Durability" | "Performance" | "WASM/Boundary";
  goal: string;
  initialDraft: string;
  defectCaught: string;
  fixAndProof: string;
}

export const AI_REVIEW_LOG: ReviewLogEntry[] = [
  {
    id: "REV-001",
    title: "serde_json rejected i128 inside internally-tagged enums",
    category: "Correctness",
    goal: "Serialize LedgerCommand into binary WAL frames and across the WASM JSON bridge with full i128 precision.",
    initialDraft: "Derived Serialize/Deserialize directly on raw i128 struct/enum fields.",
    defectCaught:
      "wal_recovery integration tests failed with `corrupted payload JSON: i128 is not supported`. Separately, JS Number silently corrupts integers above 2^53 - 1.",
    fixAndProof:
      "Built custom i128_str and opt_i128_str serde adapters encoding every minor-unit amount as a decimal string. All 4 WAL tests and WASM round-trip tests pass cleanly.",
  },
  {
    id: "REV-002",
    title: "Tuple map keys break JSON snapshots & risk delimiter collisions",
    category: "Durability",
    goal: "Serialize full ledger idempotency state into crash-recovery snapshots.",
    initialDraft: "Used HashMap<(String, String), IdempotencyEntry> keyed by (tenant_id, idempotency_key).",
    defectCaught:
      "serde_json rejects non-string map keys during Snapshot::capture, and naive `tenant:key` joining collides when tenant contains `:`.",
    fixAndProof:
      "Migrated to deterministic BTreeMap<String, IdempotencyEntry> keyed by length-prefixed `{len}:{tenant}\\0{key}`. Snapshot + WAL tail replay matches full replay SHA-256 hash.",
  },
  {
    id: "REV-003",
    title: "Per-batch ledger.clone() throttled WAL Group Commit by 4x",
    category: "Performance",
    goal: "Amortize disk sync_data() across batches of up to 256 frames / 2 ms in WalEngine.",
    initialDraft: "Cloned the entire 1,000-account BTreeMap ledger into a mutex after every batch solely for post-run verification.",
    defectCaught:
      "Initial Ryzen 5 4600H benchmark stalled at ~2,018 TPS (Uniform) / ~1,958 TPS (Zipf) because O(N) cloning ran inside the hot commit loop.",
    fixAndProof:
      "Replaced cloning with an on-demand WalMsg::Verify control message. Re-benchmarking jumped Group Commit to 8,137 TPS (Uniform) and 8,397 TPS (Zipf) — 4.1x faster, and 7.9x–10.2x faster than per-tx fsync / SQLite FULL.",
  },
  {
    id: "REV-004",
    title: "Synchronous 3-hop cross-shard actors lost to lock ordering in single-node RAM",
    category: "Performance",
    goal: "Measure partitioned single-writer shards honestly against canonical lock ordering.",
    initialDraft: "Assumed 6-shard actor threads would automatically outpace Mutex-based engines on every single-node workload.",
    defectCaught:
      "Real benchmark proved Ordered Account Locks hit 1.84M–1.89M TPS (p99 2 us), while synchronous 3-hop cross-shard channels hit 225K–249K TPS (p99 67 us) due to OS thread wakeup latency.",
    fixAndProof:
      "Kept both real numbers published verbatim and documented why sharded actors win under pipelined batching, heavy per-tx work, or multi-node horizontal scale — not synchronous single-op channel ping-pong.",
  },
  {
    id: "REV-005",
    title: "wasm32 Instant panic risk & panic=abort breaking proptest",
    category: "WASM/Boundary",
    goal: "Share one Rust workspace across native proptest/benchmarks and compact browser WASM.",
    initialDraft: "Risk of pulling std::time::Instant/std::fs into core crates and setting panic = \"abort\" on workspace release profile.",
    defectCaught:
      "std::time/std::fs break bare wasm32-unknown-unknown targets, and global panic = \"abort\" breaks unwind-based proptest harnesses.",
    fixAndProof:
      "Injected explicit logical clocks (now_ms: u64), timed WASM bursts with performance.now() in the Web Worker, gated FileWal behind Cargo feature `fs`, and scoped `-C opt-level=z -C panic=abort` strictly to scripts/build-wasm.mjs (355.6 KB WASM).",
  },
  {
    id: "REV-006",
    title: "48-byte SCFB fixed binary batch WAL pushed durable fsync past 264K TPS",
    category: "Performance",
    goal: "Eliminate ~220 B JSON serialization overhead on the durable WAL path and expose REST + gRPC Protobuf + SSE under strict clippy.",
    initialDraft:
      "Logged single-tx JSON frames (SCWL) through channel round-trips; generated tonic proto code triggered clippy::result_large_err and batch helper used a 7-tuple.",
    defectCaught:
      "JSON WAL group commit plateaued at ~8.5K TPS on NVMe, while generated tonic::Status (>=128 B) broke `-D warnings` and tuple args obscured intent.",
    fixAndProof:
      "Added SCFB fixed binary batch WAL (48 B/record, 256/fsync), isolated `#[allow(clippy::result_large_err)]` strictly on `pub mod pb`, and introduced `BatchTransferInput`. Verified 241,334–264,617 TPS disk-durable (289x SQLite FULL) and 91,814–108,438 TPS over loopback gRPC HTTP/2 + fsync.",
  },
];
