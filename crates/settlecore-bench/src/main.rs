use std::env;
use std::fs;
use std::path::PathBuf;
use std::process::Command;
use std::sync::{Arc, Barrier};
use std::thread;
use std::time::{Instant, SystemTime, UNIX_EPOCH};

use hdrhistogram::Histogram;
use rusqlite::{params, Connection, TransactionBehavior};
use serde::Serialize;
use settlecore_core::Currency;
use settlecore_engine::{
    BatchWalEngine, DurabilityMode, GlobalMutexEngine, OrderedLocksEngine, PartitionedActorEngine,
    WalEngine,
};
use settlecore_server::pb::settle_core_service_client::SettleCoreServiceClient;
use settlecore_server::pb::{TransferBatchRequest, TransferRequest};
use settlecore_server::{spawn_servers, AppState};

#[derive(Debug, Clone, Copy, Serialize)]
#[serde(rename_all = "snake_case")]
enum Workload {
    Uniform,
    ZipfHot,
}

#[derive(Debug, Serialize)]
struct BenchEntry {
    id: String,
    label: String,
    durability: String,
    workload: Workload,
    threads: usize,
    total_ops: u64,
    elapsed_ms: f64,
    ops_per_sec: u64,
    p50_us: u64,
    p95_us: u64,
    p99_us: u64,
    p999_us: u64,
    conservation_ok: bool,
}

#[derive(Debug, Serialize)]
struct HardwareMeta {
    cpu_model: String,
    logical_cores: usize,
    memory_gib: String,
    os: String,
    rustc: String,
    accounts: u64,
    timestamp_unix: u64,
}

#[derive(Debug, Serialize)]
struct BenchmarkReport {
    hardware: HardwareMeta,
    results: Vec<BenchEntry>,
    reproduce_cmd: String,
}

/// Fast deterministic splitmix64 PRNG (zero external dep, reproducible across runs).
struct Rng(u64);
impl Rng {
    fn next_u64(&mut self) -> u64 {
        self.0 = self.0.wrapping_add(0x9e3779b97f4a7c15);
        let mut z = self.0;
        z = (z ^ (z >> 30)).wrapping_mul(0xbf58476d1ce4e5b9);
        z = (z ^ (z >> 27)).wrapping_mul(0x94d049bb133111eb);
        z ^ (z >> 31)
    }
}

fn pick_pair(rng: &mut Rng, num_accounts: u64, workload: Workload) -> (u64, u64) {
    let from = (rng.next_u64() % num_accounts) + 1;
    let to = match workload {
        Workload::Uniform => {
            let mut candidate = (rng.next_u64() % num_accounts) + 1;
            if candidate == from {
                candidate = (candidate % num_accounts) + 1;
            }
            candidate
        }
        Workload::ZipfHot => {
            // 80% of traffic targets merchant account #1 (classic hot-account contention).
            if rng.next_u64() % 10 < 8 {
                if from == 1 { 2 } else { 1 }
            } else {
                let mut candidate = (rng.next_u64() % num_accounts) + 1;
                if candidate == from {
                    candidate = (candidate % num_accounts) + 1;
                }
                candidate
            }
        }
    };
    (from, to)
}

fn new_hist() -> Histogram<u64> {
    Histogram::<u64>::new_with_bounds(1, 60_000_000, 3)
        .unwrap_or_else(|_| Histogram::<u64>::new(3).expect("hist"))
}

fn merge_hist(hists: Vec<Histogram<u64>>) -> (u64, u64, u64, u64) {
    let mut merged = new_hist();
    for h in hists {
        let _ = merged.add(&h);
    }
    (
        merged.value_at_quantile(0.50),
        merged.value_at_quantile(0.95),
        merged.value_at_quantile(0.99),
        merged.value_at_quantile(0.999),
    )
}

struct BenchSpec<'a> {
    id: &'a str,
    label: &'a str,
    durability: &'a str,
    workload: Workload,
    threads: usize,
    total_ops: u64,
    num_accounts: u64,
}

fn run_threaded<F>(spec: BenchSpec<'_>, f: F) -> (BenchEntry, bool)
where
    F: Fn(u64, u64, u64) + Send + Sync + 'static,
{
    let BenchSpec {
        id,
        label,
        durability,
        workload,
        threads,
        total_ops,
        num_accounts,
    } = spec;
    let per_thread = total_ops / threads as u64;
    let actual_ops = per_thread * threads as u64;
    let f = Arc::new(f);
    let barrier = Arc::new(Barrier::new(threads));

    let mut handles = Vec::with_capacity(threads);
    let wall_start = Instant::now();
    for t in 0..threads {
        let f = Arc::clone(&f);
        let b = Arc::clone(&barrier);
        handles.push(thread::spawn(move || {
            let mut rng = Rng(0x5E77_1EC0_0000_0000u64 ^ ((t as u64 + 1) * 0x9E37_79B9));
            let mut hist = new_hist();
            b.wait();
            for i in 0..per_thread {
                let (from, to) = pick_pair(&mut rng, num_accounts, workload);
                let t0 = Instant::now();
                f(from, to, i + 1);
                let us = t0.elapsed().as_micros().max(1) as u64;
                let _ = hist.record(us.min(60_000_000));
            }
            hist
        }));
    }

    let mut hists = Vec::with_capacity(threads);
    for h in handles {
        hists.push(h.join().expect("worker join"));
    }
    let elapsed = wall_start.elapsed();
    let elapsed_ms = elapsed.as_secs_f64() * 1000.0;
    let ops_per_sec = (actual_ops as f64 / elapsed.as_secs_f64().max(1e-9)).round() as u64;
    let (p50_us, p95_us, p99_us, p999_us) = merge_hist(hists);

    (
        BenchEntry {
            id: id.into(),
            label: label.into(),
            durability: durability.into(),
            workload,
            threads,
            total_ops: actual_ops,
            elapsed_ms: (elapsed_ms * 100.0).round() / 100.0,
            ops_per_sec,
            p50_us,
            p95_us,
            p99_us,
            p999_us,
            conservation_ok: true,
        },
        true,
    )
}

fn bench_fixed_batch_wal(
    num_accounts: u64,
    initial_balance: i128,
    total_ops: u64,
    batch_size: usize,
    workload: Workload,
) -> BenchEntry {
    let tmp = tempfile::tempdir().expect("scfb tempdir");
    let path = tmp.path().join("batch.scfb");
    let mut eng = BatchWalEngine::open(Some(&path), num_accounts, initial_balance, Currency::USD)
        .expect("open fixed batch wal");
    let mut rng = Rng(0x5CFB_0000_2560_0001);
    let mut hist = new_hist();
    let mut actual_ops = 0u64;
    let mut batch = Vec::with_capacity(batch_size);

    let wall_start = Instant::now();
    let mut remaining = total_ops;
    let mut ts = 1u64;
    while remaining > 0 {
        let take = remaining.min(batch_size as u64) as usize;
        batch.clear();
        for _ in 0..take {
            let (from, to) = pick_pair(&mut rng, num_accounts, workload);
            batch.push((from, to, 1i128, ts));
            ts += 1;
        }
        let t0 = Instant::now();
        let (committed, _) = eng.apply_batch(&batch, true).expect("apply batch");
        let us = t0.elapsed().as_micros().max(1) as u64;
        let _ = hist.record(us.min(60_000_000));
        actual_ops += committed as u64;
        remaining -= take as u64;
    }
    let elapsed = wall_start.elapsed();
    let ok = eng.verify_conservation().expect("verify batch").0;

    BenchEntry {
        id: "wal_fixed_batch_256".into(),
        label: "Fixed Binary Batch WAL (48B, 256/fsync)".into(),
        durability: "Disk fsync (batch-256 SCFB)".into(),
        workload,
        threads: 1,
        total_ops: actual_ops,
        elapsed_ms: (elapsed.as_secs_f64() * 1000.0 * 100.0).round() / 100.0,
        ops_per_sec: (actual_ops as f64 / elapsed.as_secs_f64().max(1e-9)).round() as u64,
        p50_us: hist.value_at_quantile(0.50),
        p95_us: hist.value_at_quantile(0.95),
        p99_us: hist.value_at_quantile(0.99),
        p999_us: hist.value_at_quantile(0.999),
        conservation_ok: ok,
    }
}

fn bench_network_layers(
    rt: &tokio::runtime::Runtime,
    num_accounts: u64,
    initial_balance: i128,
    workload: Workload,
) -> (BenchEntry, BenchEntry) {
    rt.block_on(async {
        let tmp = tempfile::tempdir().expect("srv tempdir");
        let wal_path = tmp.path().join("grpc.scfb");
        let state = AppState::new(num_accounts, initial_balance, Some(&wal_path)).expect("state");
        let handle = spawn_servers(state.clone(), "127.0.0.1:0", "127.0.0.1:0")
            .await
            .expect("spawn");

        // 1. gRPC Protobuf TransferBatch (100 RPCs x 256 transfers = 25,600 ops, sync_wal: true)
        let grpc_url = format!("http://{}", handle.grpc_addr);
        let mut grpc = SettleCoreServiceClient::connect(grpc_url)
            .await
            .expect("grpc connect");
        let batch_size = 256usize;
        let num_batches = 100u64;
        let mut rng = Rng(0x6C9C_B47C_0000_0256);
        let mut hist_grpc = new_hist();
        let mut grpc_ops = 0u64;

        let t_grpc_wall = Instant::now();
        for _ in 0..num_batches {
            let mut transfers = Vec::with_capacity(batch_size);
            for _ in 0..batch_size {
                let (from, to) = pick_pair(&mut rng, num_accounts, workload);
                transfers.push(TransferRequest {
                    tenant_id: "bench".into(),
                    idempotency_key: String::new(),
                    debit_account: from,
                    credit_account: to,
                    currency: "USD".into(),
                    amount_minor: "1".into(),
                    memo: String::new(),
                });
            }
            let t0 = Instant::now();
            let reply = grpc
                .transfer_batch(TransferBatchRequest {
                    transfers,
                    sync_wal: true,
                })
                .await
                .expect("grpc batch")
                .into_inner();
            let us = t0.elapsed().as_micros().max(1) as u64;
            let _ = hist_grpc.record(us.min(60_000_000));
            grpc_ops += reply.committed as u64;
        }
        let grpc_elapsed = t_grpc_wall.elapsed();
        let grpc_ok = state
            .inner
            .lock()
            .expect("lock")
            .ledger()
            .verify_conservation()
            .ok;

        let grpc_entry = BenchEntry {
            id: "grpc_batch_256".into(),
            label: "gRPC Protobuf Batch (256/RPC, loopback)".into(),
            durability: "Network HTTP/2 + Disk fsync".into(),
            workload,
            threads: 1,
            total_ops: grpc_ops,
            elapsed_ms: (grpc_elapsed.as_secs_f64() * 1000.0 * 100.0).round() / 100.0,
            ops_per_sec: (grpc_ops as f64 / grpc_elapsed.as_secs_f64().max(1e-9)).round() as u64,
            // Latency reflects per-batch RPC (256 transfers committed + fsynced).
            p50_us: hist_grpc.value_at_quantile(0.50),
            p95_us: hist_grpc.value_at_quantile(0.95),
            p99_us: hist_grpc.value_at_quantile(0.99),
            p999_us: hist_grpc.value_at_quantile(0.999),
            conservation_ok: grpc_ok,
        };

        // 2. REST HTTP/JSON single-transfer (keep-alive pool, 1,500 requests with Idempotency-Key)
        let base_http = format!("http://{}/v1/transfers", handle.rest_addr);
        let http = reqwest::Client::builder()
            .pool_max_idle_per_host(8)
            .build()
            .expect("http client");
        let rest_ops = 1_500u64;
        let mut rng_r = Rng(0xAE57_4779_0000_1500);
        let mut hist_rest = new_hist();

        let t_rest_wall = Instant::now();
        for i in 0..rest_ops {
            let (from, to) = pick_pair(&mut rng_r, num_accounts, workload);
            let body = serde_json::json!({
                "tenant_id": "bench",
                "debit_account": from,
                "credit_account": to,
                "currency": "USD",
                "amount_minor": "1",
                "memo": "rest"
            });
            let t0 = Instant::now();
            let resp = http
                .post(&base_http)
                .header("Idempotency-Key", format!("rb-{i}"))
                .json(&body)
                .send()
                .await
                .expect("rest send");
            assert!(resp.status().is_success(), "rest status: {}", resp.status());
            let _ = resp.bytes().await;
            let us = t0.elapsed().as_micros().max(1) as u64;
            let _ = hist_rest.record(us.min(60_000_000));
        }
        let rest_elapsed = t_rest_wall.elapsed();
        let rest_ok = state
            .inner
            .lock()
            .expect("lock")
            .ledger()
            .verify_conservation()
            .ok;

        let rest_entry = BenchEntry {
            id: "rest_json_http".into(),
            label: "REST HTTP/JSON Gateway (loopback)".into(),
            durability: "Network HTTP/1.1 + Idempotency".into(),
            workload,
            threads: 1,
            total_ops: rest_ops,
            elapsed_ms: (rest_elapsed.as_secs_f64() * 1000.0 * 100.0).round() / 100.0,
            ops_per_sec: (rest_ops as f64 / rest_elapsed.as_secs_f64().max(1e-9)).round() as u64,
            p50_us: hist_rest.value_at_quantile(0.50),
            p95_us: hist_rest.value_at_quantile(0.95),
            p99_us: hist_rest.value_at_quantile(0.99),
            p999_us: hist_rest.value_at_quantile(0.999),
            conservation_ok: rest_ok,
        };

        handle.abort();
        (grpc_entry, rest_entry)
    })
}

fn bench_sqlite_acid(
    num_accounts: u64,
    initial_balance: i64,
    total_ops: u64,
    workload: Workload,
) -> BenchEntry {
    let tmp = tempfile::tempdir().expect("sqlite tempdir");
    let db_path = tmp.path().join("ledger.sqlite");
    let mut conn = Connection::open(&db_path).expect("open sqlite");
    conn.execute_batch(
        "PRAGMA journal_mode=WAL;
         PRAGMA synchronous=FULL;
         CREATE TABLE accounts (
           id INTEGER PRIMARY KEY,
           debits_posted INTEGER NOT NULL DEFAULT 0,
           credits_posted INTEGER NOT NULL DEFAULT 0,
           allow_negative INTEGER NOT NULL DEFAULT 0
         );
         CREATE TABLE transfers (
           id INTEGER PRIMARY KEY AUTOINCREMENT,
           debit_account INTEGER NOT NULL,
           credit_account INTEGER NOT NULL,
           amount INTEGER NOT NULL
         );
         CREATE TABLE postings (
           id INTEGER PRIMARY KEY AUTOINCREMENT,
           transfer_id INTEGER NOT NULL,
           account_id INTEGER NOT NULL,
           side TEXT NOT NULL,
           amount INTEGER NOT NULL
         );",
    )
    .expect("schema");

    {
        let tx = conn.transaction().expect("seed tx");
        tx.execute(
            "INSERT INTO accounts (id, debits_posted, credits_posted, allow_negative) VALUES (0, ?1, 0, 1)",
            params![initial_balance * num_accounts as i64],
        )
        .expect("treasury");
        for id in 1..=num_accounts {
            tx.execute(
                "INSERT INTO accounts (id, debits_posted, credits_posted, allow_negative) VALUES (?1, 0, ?2, 0)",
                params![id as i64, initial_balance],
            )
            .expect("acc");
        }
        tx.commit().expect("commit seed");
    }

    let mut rng = Rng(0xA1B2_C3D4_E5F6_0718);
    let mut hist = new_hist();

    let wall_start = Instant::now();
    for _ in 0..total_ops {
        let (from, to) = pick_pair(&mut rng, num_accounts, workload);
        let t0 = Instant::now();
        let tx = conn
            .transaction_with_behavior(TransactionBehavior::Immediate)
            .expect("begin");
        {
            let mut stmt_bal = tx
                .prepare_cached("SELECT credits_posted - debits_posted, allow_negative FROM accounts WHERE id = ?1")
                .expect("prep bal");
            let (avail, allow_neg): (i64, i64) = stmt_bal
                .query_row(params![from as i64], |r| Ok((r.get(0)?, r.get(1)?)))
                .expect("row");
            if allow_neg != 0 || avail >= 1 {
                tx.execute(
                    "UPDATE accounts SET debits_posted = debits_posted + 1 WHERE id = ?1",
                    params![from as i64],
                )
                .expect("debit");
                tx.execute(
                    "UPDATE accounts SET credits_posted = credits_posted + 1 WHERE id = ?1",
                    params![to as i64],
                )
                .expect("credit");
                tx.execute(
                    "INSERT INTO transfers (debit_account, credit_account, amount) VALUES (?1, ?2, 1)",
                    params![from as i64, to as i64],
                )
                .expect("transfer");
                let tx_id = tx.last_insert_rowid();
                tx.execute(
                    "INSERT INTO postings (transfer_id, account_id, side, amount) VALUES (?1, ?2, 'D', 1), (?1, ?3, 'C', 1)",
                    params![tx_id, from as i64, to as i64],
                )
                .expect("postings");
            }
        }
        tx.commit().expect("commit");
        let us = t0.elapsed().as_micros().max(1) as u64;
        let _ = hist.record(us.min(60_000_000));
    }
    let elapsed = wall_start.elapsed();
    let (sum_d, sum_c): (i64, i64) = conn
        .query_row(
            "SELECT SUM(debits_posted), SUM(credits_posted) FROM accounts",
            [],
            |r| Ok((r.get(0)?, r.get(1)?)),
        )
        .expect("conservation");

    BenchEntry {
        id: "sqlite_acid_wal".into(),
        label: "SQLite ACID (WAL, FULL)".into(),
        durability: "Disk fsync (SQLite FULL)".into(),
        workload,
        threads: 1,
        total_ops,
        elapsed_ms: (elapsed.as_secs_f64() * 1000.0 * 100.0).round() / 100.0,
        ops_per_sec: (total_ops as f64 / elapsed.as_secs_f64().max(1e-9)).round() as u64,
        p50_us: hist.value_at_quantile(0.50),
        p95_us: hist.value_at_quantile(0.95),
        p99_us: hist.value_at_quantile(0.99),
        p999_us: hist.value_at_quantile(0.999),
        conservation_ok: sum_d == sum_c,
    }
}

fn read_hardware_meta(accounts: u64) -> HardwareMeta {
    let cpu_model = fs::read_to_string("/proc/cpuinfo")
        .ok()
        .and_then(|s| {
            s.lines()
                .find(|l| l.starts_with("model name"))
                .and_then(|l| l.split(':').nth(1))
                .map(|v| v.trim().to_string())
        })
        .unwrap_or_else(|| "Unknown CPU".into());

    let memory_gib = fs::read_to_string("/proc/meminfo")
        .ok()
        .and_then(|s| {
            s.lines()
                .find(|l| l.starts_with("MemTotal:"))
                .and_then(|l| l.split_whitespace().nth(1))
                .and_then(|kb| kb.parse::<f64>().ok())
                .map(|kb| format!("{:.1} GiB", kb / (1024.0 * 1024.0)))
        })
        .unwrap_or_else(|| "Unknown".into());

    let os = Command::new("uname")
        .arg("-sr")
        .output()
        .ok()
        .map(|o| String::from_utf8_lossy(&o.stdout).trim().to_string())
        .unwrap_or_else(|| std::env::consts::OS.into());

    let rustc = Command::new("rustc")
        .arg("--version")
        .output()
        .ok()
        .map(|o| String::from_utf8_lossy(&o.stdout).trim().to_string())
        .unwrap_or_else(|| "unknown".into());

    let logical_cores = thread::available_parallelism()
        .map(|n| n.get())
        .unwrap_or(1);

    let timestamp_unix = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_secs())
        .unwrap_or(0);

    HardwareMeta {
        cpu_model,
        logical_cores,
        memory_gib,
        os,
        rustc,
        accounts,
        timestamp_unix,
    }
}

fn main() {
    let args: Vec<String> = env::args().collect();
    let out_path = args
        .windows(2)
        .find(|w| w[0] == "--output")
        .map(|w| PathBuf::from(&w[1]))
        .unwrap_or_else(|| PathBuf::from("web/src/data/benchmarks.json"));

    let num_accounts: u64 = 1_000;
    let initial_balance: i128 = 10_000_000;
    let threads: usize = 6;
    let mem_ops: u64 = 60_000;
    let group_wal_ops: u64 = 6_000;
    let per_tx_fsync_ops: u64 = 250;
    let sqlite_ops: u64 = 400;

    let rt = tokio::runtime::Builder::new_multi_thread()
        .worker_threads(4)
        .enable_all()
        .build()
        .expect("tokio runtime");

    let mut results = Vec::new();

    for workload in [Workload::Uniform, Workload::ZipfHot] {
        eprintln!("Running workload: {:?}", workload);

        // 1. Ordered Per-Account Locks
        let ol = Arc::new(OrderedLocksEngine::new(num_accounts, initial_balance).expect("ol"));
        let ol_ref = Arc::clone(&ol);
        let (mut e, _) = run_threaded(
            BenchSpec {
                id: "ordered_locks",
                label: "Ordered Account Locks",
                durability: "In-memory (lock-ordered)",
                workload,
                threads,
                total_ops: mem_ops,
                num_accounts,
            },
            move |from, to, _| {
                let _ = ol_ref.transfer(from, to, 1);
            },
        );
        e.conservation_ok = ol.verify_conservation().expect("verify ol").0;
        eprintln!("  ordered_locks: {} TPS (p99={} us) ok={}", e.ops_per_sec, e.p99_us, e.conservation_ok);
        results.push(e);

        // 2. Global Mutex
        let gm = Arc::new(GlobalMutexEngine::new(num_accounts, initial_balance).expect("gm"));
        let gm_ref = Arc::clone(&gm);
        let (mut e, _) = run_threaded(
            BenchSpec {
                id: "global_mutex",
                label: "Global Mutex<Ledger>",
                durability: "In-memory (single lock)",
                workload,
                threads,
                total_ops: mem_ops,
                num_accounts,
            },
            move |from, to, ts| {
                let _ = gm_ref.transfer(from, to, 1, ts);
            },
        );
        e.conservation_ok = gm.verify_conservation().expect("verify gm").0;
        eprintln!("  global_mutex: {} TPS (p99={} us) ok={}", e.ops_per_sec, e.p99_us, e.conservation_ok);
        results.push(e);

        // 3. Partitioned Single-Writer Actor (6 shards)
        let pa = Arc::new(
            PartitionedActorEngine::new(num_accounts, initial_balance, threads).expect("pa"),
        );
        let pa_ref = Arc::clone(&pa);
        let (mut e, _) = run_threaded(
            BenchSpec {
                id: "partitioned_actor_mem",
                label: "Partitioned Single-Writer (6 shards)",
                durability: "In-memory (channel actor)",
                workload,
                threads,
                total_ops: mem_ops,
                num_accounts,
            },
            move |from, to, _| {
                let _ = pa_ref.transfer(from, to, 1);
            },
        );
        e.conservation_ok = pa.verify_conservation().expect("verify pa").0;
        eprintln!(
            "  partitioned_actor_mem: {} TPS (p99={} us) ok={}",
            e.ops_per_sec, e.p99_us, e.conservation_ok
        );
        results.push(e);

        // 4. Fixed Binary Batch WAL (48 B/tx, 256 per fsync)
        let e = bench_fixed_batch_wal(num_accounts, initial_balance, mem_ops, 256, workload);
        eprintln!(
            "  wal_fixed_batch_256: {} TPS (batch p99={} us) ok={}",
            e.ops_per_sec, e.p99_us, e.conservation_ok
        );
        results.push(e);

        // 5 & 6. Loopback gRPC Protobuf Batch (256/RPC + fsync) & REST HTTP/JSON Gateway
        let (grpc_e, rest_e) = bench_network_layers(&rt, num_accounts, initial_balance, workload);
        eprintln!(
            "  grpc_batch_256: {} TPS (rpc p99={} us) ok={}",
            grpc_e.ops_per_sec, grpc_e.p99_us, grpc_e.conservation_ok
        );
        eprintln!(
            "  rest_json_http: {} TPS (p99={} us) ok={}",
            rest_e.ops_per_sec, rest_e.p99_us, rest_e.conservation_ok
        );
        results.push(grpc_e);
        results.push(rest_e);

        // 7. JSON Binary WAL GroupCommit (32 writers, sync_data per batch <=256 / 2ms)
        let tmp_gc = tempfile::tempdir().expect("tmp gc");
        let gc = Arc::new(
            WalEngine::open(
                &tmp_gc.path().join("gc.wal"),
                num_accounts,
                initial_balance,
                DurabilityMode::GroupCommit {
                    max_batch: 256,
                    max_wait_us: 2000,
                },
            )
            .expect("gc"),
        );
        let gc_ref = Arc::clone(&gc);
        let (mut e, _) = run_threaded(
            BenchSpec {
                id: "wal_group_commit",
                label: "JSON WAL (Group Commit, 32 writers)",
                durability: "Disk fsync (batched 256/2ms)",
                workload,
                threads: 32,
                total_ops: group_wal_ops,
                num_accounts,
            },
            move |from, to, ts| {
                let _ = gc_ref.transfer(from, to, 1, ts);
            },
        );
        e.conservation_ok = gc.verify_conservation().expect("verify gc").0;
        eprintln!(
            "  wal_group_commit: {} TPS (p99={} us) ok={}",
            e.ops_per_sec, e.p99_us, e.conservation_ok
        );
        results.push(e);

        // 8. JSON Binary WAL Per-Tx fsync
        let tmp_sync = tempfile::tempdir().expect("tmp sync");
        let sync_eng = WalEngine::open(
            &tmp_sync.path().join("sync.wal"),
            num_accounts,
            initial_balance,
            DurabilityMode::PerTxFsync,
        )
        .expect("sync eng");
        let mut rng = Rng(0xC0FF_EE12_3456_7890);
        let mut hist = new_hist();
        let t_wall = Instant::now();
        for i in 0..per_tx_fsync_ops {
            let (from, to) = pick_pair(&mut rng, num_accounts, workload);
            let t0 = Instant::now();
            let _ = sync_eng.transfer(from, to, 1, i + 1);
            let _ = hist.record((t0.elapsed().as_micros().max(1) as u64).min(60_000_000));
        }
        let elapsed = t_wall.elapsed();
        let sync_ok = sync_eng.verify_conservation().expect("verify sync").0;
        let e = BenchEntry {
            id: "wal_per_tx_fsync".into(),
            label: "JSON WAL (Per-Tx fsync)".into(),
            durability: "Disk fsync (every tx)".into(),
            workload,
            threads: 1,
            total_ops: per_tx_fsync_ops,
            elapsed_ms: (elapsed.as_secs_f64() * 1000.0 * 100.0).round() / 100.0,
            ops_per_sec: (per_tx_fsync_ops as f64 / elapsed.as_secs_f64().max(1e-9)).round() as u64,
            p50_us: hist.value_at_quantile(0.50),
            p95_us: hist.value_at_quantile(0.95),
            p99_us: hist.value_at_quantile(0.99),
            p999_us: hist.value_at_quantile(0.999),
            conservation_ok: sync_ok,
        };
        eprintln!(
            "  wal_per_tx_fsync: {} TPS (p99={} us) ok={}",
            e.ops_per_sec, e.p99_us, e.conservation_ok
        );
        results.push(e);

        // 9. Embedded SQLite ACID baseline (WAL, FULL)
        let e = bench_sqlite_acid(num_accounts, initial_balance as i64, sqlite_ops, workload);
        eprintln!(
            "  sqlite_acid_wal: {} TPS (p99={} us) ok={}",
            e.ops_per_sec, e.p99_us, e.conservation_ok
        );
        results.push(e);
    }

    let report = BenchmarkReport {
        hardware: read_hardware_meta(num_accounts),
        results,
        reproduce_cmd: "node scripts/run-benchmarks.mjs".into(),
    };

    if let Some(parent) = out_path.parent() {
        fs::create_dir_all(parent).expect("mkdir out");
    }
    let json = serde_json::to_string_pretty(&report).expect("serialize");
    fs::write(&out_path, json).expect("write json");
    eprintln!("Wrote benchmark report to {}", out_path.display());
}
