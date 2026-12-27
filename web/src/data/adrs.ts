import type { Locale } from "@/lib/i18n";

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
  {
    id: "ADR-005",
    title: "3-Layer Interface (REST + gRPC Batch + SSE) & Fixed Binary Batch WAL",
    status: "Accepted",
    scope: "crates/settlecore-wal, settlecore-engine, settlecore-server",
    context:
      "JSON WAL frames (~220 B/tx) and single-request HTTP/1.1 JSON add unnecessary serialization and framing cost on the hot path, while placing Redis as the authoritative ledger store introduces async replication loss.",
    decision: [
      "Separate external edge (axum REST HTTP/JSON + Idempotency-Key returning 201/200/409/422), internal hot-path (tonic gRPC HTTP/2 Protobuf TransferBatch), and read-only push (SSE /v1/events & gRPC WatchEvents).",
      "Add FixedBinaryWal (SCFB): 82-byte batch header, contiguous 48-byte little-endian transfer records, SHA-256 chain hash, and trailing CRC32C flushed with one write_all + one sync_data() per batch.",
      "Keep Redis strictly at the edge (rate limiting, idempotency cache, or external event fan-out), never as the ledger source of truth.",
    ],
    consequences: [
      "Slashes durable WAL record size from ~220 B JSON to 48 B fixed binary (+86 B batch envelope amortized across 256+ records).",
      "Gives clients universal REST ergonomics while reserving HTTP/2 Protobuf batching for internal core throughput.",
    ],
  },
];

export const ADRS_ID: AdrItem[] = [
  {
    id: "ADR-001",
    title: "Unit Minor Fixed-Point i128 & Double-Entry Imutabel",
    status: "Accepted",
    scope: "crates/settlecore-core",
    context:
      "Float IEEE 754 menimbulkan selisih pembulatan dan baris saldo mutable menghapus riwayat audit sehingga menyembunyikan bug konkurensi.",
    decision: [
      "Representasikan setiap nominal sebagai integer minor unit i128 bertanda dengan label Currency eksplisit (USD, IDR, EUR).",
      "Gunakan checked_add / checked_sub secara eksklusif; fail-closed dengan LedgerError::ArithmeticOverflow.",
      "Tambahkan entri JournalEntry imutabel yang menjamin sum(debit) == sum(kredit) per mata uang; koreksi menggunakan entri kompensasi Reversal.",
      "Serialisasi seluruh nilai i128 sebagai string desimal melintasi batas JSON WASM untuk mencegah hilangnya presisi Number JS (>2^53-1).",
    ],
    consequences: [
      "Nol selisih pembulatan dan replay bit-eksak di seluruh rentang integer 128-bit.",
      "Akun liabilitas nasabah melacak 4 ember eksplisit: debits_pending, debits_posted, credits_pending, credits_posted.",
    ],
  },
  {
    id: "ADR-002",
    title: "Transfer Two-Phase & Idempotency Sidik Jari Payload",
    status: "Accepted",
    scope: "crates/settlecore-core",
    context:
      "Jalur pembayaran nyata memisahkan penahanan dana (hold) dari capture/void, dan retry dengan kunci yang sama wajib menolak payload yang berubah.",
    decision: [
      "Dukung CreatePending (dengan expires_at_ms), PostPending (capture parsial yang melepas sisa dana), VoidPending, dan ExpirePending deterministik.",
      "Isolasi idempotency berdasarkan (tenant_id, idempotency_key) dengan kunci BTreeMap berawalan panjang dan sidik jari SHA-256 payload bisnis.",
      "Kecualikan timestamp logis retry (now_ms) dari hash agar retry sah tetap aman sementara nominal berubah gagal dengan 409 IdempotencyConflict.",
    ],
    consequences: [
      "Selaras dengan semantik hold ISO 8583 / Stripe / TigerBeetle.",
      "Hanya tanda terima yang ter-commit yang di-cache; error domain yang ditolak tetap dapat di-retry.",
    ],
  },
  {
    id: "ADR-003",
    title: "Amplop Binary WAL, CRC32C, dan Rantai Hash SHA-256",
    status: "Accepted",
    scope: "crates/settlecore-wal",
    context:
      "Throughput tinggi tanpa pemulihan crash berisiko menghilangkan uang yang sudah di-commit. Pemulihan wajib memisahkan penulisan akhir tak utuh (EOF) dari manipulasi di tengah log.",
    decision: [
      "Enkode setiap frame little-endian: MAGIC (SCWL) | VERSION | FLAGS | LSN | PAYLOAD_LEN | PREV_HASH | FRAME_HASH | PAYLOAD | CRC32C.",
      "recover_wal memotong log dengan bersih hanya jika korupsi terjadi di EOF tanpa magic SCWL berikutnya.",
      "Ketidakcocokan CRC32C atau rantai SHA-256 di tengah log fail-closed dengan TamperDetected beserta LSN dan offset byte tepat.",
      "Pisahkan std::fs di balik feature Cargo default `fs` agar settlecore-wasm terkompilasi bersih ke wasm32-unknown-unknown.",
    ],
    consequences: [
      "Setiap byte yang di-commit dapat diperiksa langsung di inspektor hex X-Ray browser.",
      "Replay Snapshot + ekor WAL menghasilkan state_hash SHA-256 yang sama persis dengan replay penuh dari LSN 1.",
    ],
  },
  {
    id: "ADR-004",
    title: "Partitioned Single-Writer vs. Locks vs. SQLite ACID Embedded",
    status: "Accepted",
    scope: "crates/settlecore-engine, settlecore-bench",
    context:
      "Angka TPS in-memory kurang bermakna tanpa ketimpangan kontensi (akun panas Zipf) dan baseline durabilitas fsync fisik.",
    decision: [
      "Bandingkan konfigurasi secara setara pada invarian identik: Global Mutex, Ordered Account Locks, Partitioned Single-Writer (6 shard), Binary WAL Group Commit, Binary WAL Per-Tx fsync, dan SQLite ACID (WAL, FULL).",
      "Evaluasi distribusi Uniform (1.000 akun) maupun Zipf 80/20 Hot-Account.",
      "Publikasikan spesifikasi perangkat keras, persentil latensi (hdrhistogram p50/p95/p99/p999), dan perintah reproduksi secara transparan.",
    ],
    consequences: [
      "Menampilkan kompromi nyata, termasuk di mana channel lintas shard sinkron kalah dari urutan lock langsung pada satu mesin.",
      "100% dapat direproduksi lokal tanpa Docker atau dependensi cloud.",
    ],
  },
  {
    id: "ADR-005",
    title: "Antarmuka 3-Lapis (REST + gRPC Batch + SSE) & Fixed Binary Batch WAL",
    status: "Accepted",
    scope: "crates/settlecore-wal, settlecore-engine, settlecore-server",
    context:
      "Frame WAL JSON (~220 B/tx) dan HTTP/1.1 JSON tunggal menambah overhead serialisasi di jalur panas, sementara menjadikan Redis sebagai penyimpanan utama berisiko kehilangan data akibat replikasi asinkron.",
    decision: [
      "Pisahkan tepi eksternal (axum REST HTTP/JSON + Idempotency-Key 201/200/409/422), jalur panas internal (tonic gRPC HTTP/2 Protobuf TransferBatch), dan push baca-saja (SSE /v1/events & gRPC WatchEvents).",
      "Tambahkan FixedBinaryWal (SCFB): header batch 82-byte, catatan transfer little-endian 48-byte berurutan, rantai hash SHA-256, dan CRC32C di akhir yang di-flush dengan satu write_all + satu sync_data() per batch.",
      "Pertahankan Redis ketat di tepi (rate limiting, cache idempotency, atau fan-out event eksternal), bukan sebagai sumber kebenaran buku besar.",
    ],
    consequences: [
      "Memangkas ukuran catatan WAL durabel dari ~220 B JSON menjadi 48 B biner tetap (+86 B amplop batch teramortisasi di 256+ catatan).",
      "Memberi klien ergonomi REST universal sambil mencadangkan batching HTTP/2 Protobuf untuk throughput inti internal.",
    ],
  },
];

export function getAdrs(locale: Locale): AdrItem[] {
  return locale === "id" ? ADRS_ID : ADRS;
}
