# ADR-005: 3-Layer Production Interface (REST + gRPC Batch + SSE) & Fixed Binary Batch WAL

- **Status:** Accepted
- **Scope:** `crates/settlecore-wal`, `crates/settlecore-engine`, `crates/settlecore-server`, `crates/settlecore-bench`

## Context
Single-transaction JSON WAL frames (`SCWL`) serialize ~220 bytes per transfer and incur one `fdatasync()` per batch window, topping out near `8,137–8,397 TPS` on laptop NVMe. At the same time, exposing a ledger directly over plain REST JSON per transfer pays HTTP/1.1 framing and text parsing overhead on the internal hot path, while placing Redis as the ledger source of truth introduces async replication loss and RESP/TCP latency slower than in-process Rust.

## Decision
1. **3-Layer Production Interface (`crates/settlecore-server`):**
   - **External Edge (`axum` REST HTTP/JSON):** `POST /v1/transfers` with `Idempotency-Key` header (`201 Created`, `200 OK` replay, `409 Conflict` on mutation, `422` domain rejection), holds, reversals, and account reads.
   - **Internal Core Rail (`tonic` gRPC HTTP/2 Protobuf):** `Transfer`, `TransferBatch` (packed Protobuf batches of 256+ transfers per RPC), `GetAccount`, and `WatchEvents`.
   - **Real-Time Fan-Out (Read-Only):** `GET /v1/events` (SSE) and gRPC `WatchEvents` server stream backed by a bounded `tokio::sync::broadcast` channel.
2. **Fixed-Size Binary Batch WAL (`SCFB`, 48 bytes/record):**
   - Header (82 bytes): `MAGIC ("SCFB") | VERSION | COUNT | FIRST_LSN | PREV_HASH | BATCH_HASH (SHA-256)`.
   - Body: contiguous little-endian 48-byte `FixedTransferRecord` entries (`debit u64 | credit u64 | amount i128 | currency u8 | flags u8 | reserved 6B | timestamp_ms u64`).
   - Trailer: `CRC32C` over header + body.
   - Commits an entire batch in memory and executes **one `write_all` + one `sync_data()`** per batch.
3. **Redis Placement Principle:**
   - Redis is strictly an **edge/sidecar component** (sliding-window rate limiting, idempotency fast-path cache, or external event fan-out via Redis Streams), never the authoritative balance store.

## Consequences
- Cuts durable WAL footprint from ~220 B JSON/tx to **48 B binary/tx** (+86 B batch envelope amortized across 256+ records).
- Separates external integration ergonomics (REST/JSON) from internal high-throughput transport (gRPC Protobuf batching) and read-only real-time push (SSE).
