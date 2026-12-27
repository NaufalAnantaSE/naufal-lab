import type { Locale } from "@/lib/i18n";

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

export const AI_REVIEW_LOG_ID: ReviewLogEntry[] = [
  {
    id: "REV-001",
    title: "serde_json menolak i128 di dalam enum bertag internal",
    category: "Correctness",
    goal: "Menyerialisasi LedgerCommand ke frame WAL biner dan jembatan JSON WASM dengan presisi penuh i128.",
    initialDraft: "Menurunkan Serialize/Deserialize langsung pada field struct/enum i128 mentah.",
    defectCaught:
      "Tes integrasi wal_recovery gagal dengan `corrupted payload JSON: i128 is not supported`. Selain itu, Number JS diam-diam merusak integer di atas 2^53 - 1.",
    fixAndProof:
      "Membangun adapter serde kustom i128_str dan opt_i128_str untuk mengenkode setiap minor unit sebagai string desimal. Seluruh 4 tes WAL dan uji round-trip WASM lulus bersih.",
  },
  {
    id: "REV-002",
    title: "Kunci map tuple merusak snapshot JSON & rawan benturan pemisah",
    category: "Durability",
    goal: "Menyerialisasi seluruh state idempotency buku besar ke dalam snapshot pemulihan crash.",
    initialDraft: "Menggunakan HashMap<(String, String), IdempotencyEntry> berkunci (tenant_id, idempotency_key).",
    defectCaught:
      "serde_json menolak kunci map non-string saat Snapshot::capture, dan penggabungan polos `tenant:key` bentrok bila tenant memuat karakter `:`.",
    fixAndProof:
      "Bermigrasi ke BTreeMap<String, IdempotencyEntry> deterministik dengan kunci berawalan panjang `{len}:{tenant}\\0{key}`. Replay snapshot + ekor WAL cocok persis dengan hash SHA-256 replay penuh.",
  },
  {
    id: "REV-003",
    title: "ledger.clone() per-batch membatasi WAL Group Commit hingga 4x",
    category: "Performance",
    goal: "Mengamortisasi sync_data() disk di batch hingga 256 frame / 2 ms pada WalEngine.",
    initialDraft: "Mengkloning seluruh BTreeMap 1.000 akun ke mutex setiap batch hanya untuk verifikasi pasca-eksekusi.",
    defectCaught:
      "Benchmark awal Ryzen 5 4600H tertahan di ~2.018 TPS (Uniform) / ~1.958 TPS (Zipf) karena kloning O(N) berjalan di dalam loop commit panas.",
    fixAndProof:
      "Mengganti kloning dengan pesan kontrol WalMsg::Verify sesuai permintaan. Benchmark ulang melonjakkan Group Commit ke 8.137 TPS (Uniform) dan 8.397 TPS (Zipf) — 4,1x lebih cepat.",
  },
  {
    id: "REV-004",
    title: "Aktor lintas shard 3-hop sinkron kalah dari urutan lock di RAM tunggal",
    category: "Performance",
    goal: "Mengukur shard penulis tunggal secara jujur terhadap penguncian berurutan kanonik.",
    initialDraft: "Berasumsi 6 thread aktor shard akan otomatis melampaui mesin berbasis Mutex pada setiap beban satu mesin.",
    defectCaught:
      "Benchmark nyata membuktikan Ordered Account Locks menembus 1,84M–1,89M TPS (p99 2 us), sementara channel lintas shard 3-hop sinkron mencatat 225K–249K TPS (p99 67 us) karena latensi bangun thread OS.",
    fixAndProof:
      "Mempertahankan kedua angka nyata apa adanya dan mendokumentasikan mengapa aktor sharded unggul pada batching pipeline, kerja per-tx berat, atau skala horizontal multi-node.",
  },
  {
    id: "REV-005",
    title: "Risiko panik Instant di wasm32 & panic=abort memutus proptest",
    category: "WASM/Boundary",
    goal: "Berbagi satu workspace Rust antara proptest/benchmark native dan WASM browser yang ringkas.",
    initialDraft: "Risiko menarik std::time::Instant/std::fs ke crate inti dan memasang panic = \"abort\" pada profil rilis workspace.",
    defectCaught:
      "std::time/std::fs mematahkan target bare wasm32-unknown-unknown, dan panic = \"abort\" global merusak harness proptest berbasis unwind.",
    fixAndProof:
      "Menyuntikkan jam logis eksplisit (now_ms: u64), mengukur burst WASM dengan performance.now() di Web Worker, membatasi FileWal dengan feature Cargo `fs`, dan menerapkan `-C opt-level=z -C panic=abort` hanya di scripts/build-wasm.mjs (355,6 KB WASM).",
  },
  {
    id: "REV-006",
    title: "SCFB fixed binary batch WAL 48-byte menembus 264rb+ TPS durabel fsync",
    category: "Performance",
    goal: "Menghapus overhead serialisasi JSON ~220 B di jalur WAL durabel dan mengekspos REST + gRPC Protobuf + SSE di bawah clippy ketat.",
    initialDraft:
      "Mencatat frame JSON 1-tx (SCWL) lewat bolak-balik channel; kode proto hasil generate tonic memicu clippy::result_large_err dan helper batch memakai 7-tuple.",
    defectCaught:
      "Group commit WAL JSON mentok di ~8,5K TPS pada NVMe, sementara tonic::Status (>=128 B) gagal `-D warnings` dan argumen tuple mengaburkan maksud.",
    fixAndProof:
      "Menambahkan SCFB fixed binary batch WAL (48 B/catatan, 256/fsync), mengisolasi `#[allow(clippy::result_large_err)]` ketat pada `pub mod pb`, dan memperkenalkan `BatchTransferInput`. Terverifikasi 241.334–264.617 TPS tahan disk (289x SQLite FULL) dan 91.814–108.438 TPS lewat gRPC HTTP/2 loopback + fsync.",
  },
];

export function getReviewLog(locale: Locale): ReviewLogEntry[] {
  return locale === "id" ? AI_REVIEW_LOG_ID : AI_REVIEW_LOG;
}
