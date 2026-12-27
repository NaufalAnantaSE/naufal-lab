# ADR-003: Binary WAL Frame Format, CRC32C, and SHA-256 Hash Chain

- **Status:** Accepted
- **Scope:** `crates/settlecore-wal`

## Context
In-memory speed means nothing if a power cut loses committed transfers or silent bit-flips corrupt historical ledger records. A crash-safe banking log must distinguish between an **incomplete trailing write at EOF** (recoverable torn tail) and **mid-log corruption/tampering** (must fail closed).

## Decision
Every WAL frame uses an explicit little-endian binary envelope:

```text
[0..4]       MAGIC       = b"SCWL"
[4..6]       VERSION     = 1 (u16 LE)
[6..8]       FLAGS       = 0x01 Command | 0x02 SnapshotMarker (u16 LE)
[8..16]      LSN         = strictly monotonic u64 LE (starts at 1)
[16..20]     PAYLOAD_LEN = u32 LE
[20..52]     PREV_HASH   = SHA-256 of previous frame (zeroes for LSN 1)
[52..84]     FRAME_HASH  = SHA-256(bytes[0..52] || payload)
[84..84+N]   PAYLOAD     = canonical serialized WalRecord
[84+N..88+N] CRC32C      = Castagnoli checksum over bytes[0..84+N]
```

- **Torn-tail recovery (`recover_wal`):** Truncates cleanly to the last valid LSN only when truncation or checksum failure occurs at EOF with no subsequent `SCWL` frame marker.
- **Mid-log tamper detection:** Fails closed with `WalError::TamperDetected { lsn, byte_offset, ... }` whenever CRC32C, `PREV_HASH`, or `FRAME_HASH` fails prior to later frames or under `verify_strict`.
- **Filesystem gating:** OS `File` / `sync_data()` logic lives behind the default `fs` Cargo feature so `settlecore-wasm` compiles cleanly with `default-features = false` for `wasm32-unknown-unknown`.

## Consequences
- Byte-for-byte inspectable audit trail directly inside the browser X-Ray view.
- Snapshot + WAL tail replay is provably hash-equivalent to replaying the full WAL from LSN 1.
