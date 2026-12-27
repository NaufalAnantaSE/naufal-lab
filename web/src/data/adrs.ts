export interface AdrItem {
  id: string;
  title: string;
  status: "Accepted";
  scope: string;
  context: string;
  decision: string[];
  consequences: string[];
}

export const ADRS: AdrItem[] = [
  {
    id: "ADR-001",
    title: "Fixed-Point i128 Minor Units & Immutable Double-Entry",
    status: "Accepted",
    scope: "crates/settlecore-core",
    context:
      "IEEE 754 floats introduce rounding drift and mutable balance rows erase audit history, masking concurrency defects.",
    decision: [
      "Represent every amount as signed i128 minor units tagged with an explicit Currency (USD, IDR, EUR).",
      "Use checked_add / checked_sub exclusively; fail closed with LedgerError::ArithmeticOverflow.",
      "Append immutable JournalEntry postings asserting sum(debits) == sum(credits) per currency; corrections use compensating Reversal entries.",
      "Serialize all i128 values as decimal strings across the WASM JSON boundary to prevent JS Number (>2^53-1) precision loss.",
    ],
    consequences: [
      "Zero rounding drift and bit-exact replay across 128-bit integer ranges.",
      "Customer liability accounts track 4 explicit buckets: debits_pending, debits_posted, credits_pending, credits_posted.",
    ],
  },
  {
    id: "ADR-002",
    title: "Two-Phase Transfers & Payload-Fingerprinted Idempotency",
    status: "Accepted",
    scope: "crates/settlecore-core",
    context:
      "Real payment rails separate authorization holds from capture/void, and retries with identical keys must reject mutated payloads.",
    decision: [
      "Support CreatePending (with expires_at_ms), PostPending (partial capture releasing unused remainder), VoidPending, and deterministic ExpirePending.",
      "Scope idempotency by (tenant_id, idempotency_key) storing a length-prefixed BTreeMap key and SHA-256 business payload fingerprint.",
      "Exclude logical retry timestamps (now_ms) from the hash so legitimate retries replay safely while mutated amounts fail with 409 IdempotencyConflict.",
    ],
    consequences: [
      "Matches ISO 8583 / Stripe / TigerBeetle hold semantics.",
      "Only committed receipts are cached; rejected domain errors remain retryable.",
    ],
  },
  {
    id: "ADR-003",
    title: "Binary WAL Envelope, CRC32C, and SHA-256 Hash Chain",
    status: "Accepted",
    scope: "crates/settlecore-wal",
    context:
      "High throughput without crash recovery loses committed money. Recovery must separate incomplete EOF tail writes from mid-log tampering.",
    decision: [
      "Encode every frame little-endian: MAGIC (SCWL) | VERSION | FLAGS | LSN | PAYLOAD_LEN | PREV_HASH | FRAME_HASH | PAYLOAD | CRC32C.",
      "recover_wal truncates cleanly only when corruption occurs at EOF with no subsequent SCWL magic.",
      "Mid-log CRC32C or SHA-256 chain mismatches fail closed with TamperDetected including exact LSN and byte offset.",
      "Gate std::fs behind default Cargo feature `fs` so settlecore-wasm compiles cleanly to wasm32-unknown-unknown.",
    ],
    consequences: [
      "Every committed byte is inspectable live in the browser X-Ray hex viewer.",
      "Snapshot + WAL tail replay produces the exact same SHA-256 state_hash as full replay from LSN 1.",
    ],
  },
  {
    id: "ADR-004",
    title: "Partitioned Single-Writer vs. Locks vs. Embedded SQLite ACID",
    status: "Accepted",
    scope: "crates/settlecore-engine, settlecore-bench",
    context:
      "In-memory TPS numbers mean little without contention skew (Zipf hot accounts) and physical fsync durability baselines.",
    decision: [
      "Benchmark 6 configurations head-to-head on identical invariants: Global Mutex, Ordered Account Locks, Partitioned Single-Writer (6 shards), Binary WAL Group Commit, Binary WAL Per-Tx fsync, and SQLite ACID (WAL, FULL).",
      "Evaluate both Uniform (1,000 accounts) and Zipf 80/20 Hot-Account distributions.",
      "Publish hardware specs, latency percentiles (hdrhistogram p50/p95/p99/p999), and reproduction commands transparently.",
    ],
    consequences: [
      "Exposes real tradeoffs including where synchronous cross-shard channels lose to direct lock ordering on a single node.",
      "100% locally reproducible with zero Docker or cloud dependencies.",
    ],
  },
];
