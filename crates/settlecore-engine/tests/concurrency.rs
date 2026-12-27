use std::sync::Arc;
use std::thread;

use settlecore_engine::{
    DurabilityMode, GlobalMutexEngine, OrderedLocksEngine, PartitionedActorEngine, WalEngine,
};

#[test]
fn global_mutex_preserves_conservation_under_threads() {
    let eng = Arc::new(GlobalMutexEngine::new(20, 100_000).expect("init"));
    let mut handles = Vec::new();
    for t in 0..4u64 {
        let e = Arc::clone(&eng);
        handles.push(thread::spawn(move || {
            for i in 0..500u64 {
                let from = ((t * 7 + i) % 20) + 1;
                let to = ((t * 13 + i + 3) % 20) + 1;
                if from != to {
                    let _ = e.transfer(from, to, 10, i + 1);
                }
            }
        }));
    }
    for h in handles {
        h.join().expect("join");
    }
    let (ok, d, c) = eng.verify_conservation().expect("verify");
    assert!(ok && d == c);
}

#[test]
fn ordered_locks_never_deadlocks_on_opposing_transfers() {
    let eng = Arc::new(OrderedLocksEngine::new(10, 1_000_000).expect("init"));
    let mut handles = Vec::new();
    for t in 0..6u64 {
        let e = Arc::clone(&eng);
        handles.push(thread::spawn(move || {
            for _ in 0..1_000 {
                let (from, to) = if t % 2 == 0 { (1, 2) } else { (2, 1) };
                let _ = e.transfer(from, to, 1);
            }
        }));
    }
    for h in handles {
        h.join().expect("join");
    }
    let (ok, d, c) = eng.verify_conservation().expect("verify");
    assert!(ok && d == c);
}

#[test]
fn partitioned_actor_preserves_conservation_cross_shard() {
    let eng = Arc::new(PartitionedActorEngine::new(60, 100_000, 6).expect("init"));
    let mut handles = Vec::new();
    for t in 0..6u64 {
        let e = Arc::clone(&eng);
        handles.push(thread::spawn(move || {
            for i in 0..800u64 {
                let from = ((t * 11 + i) % 60) + 1;
                let to = if i % 5 < 4 {
                    1 // hot merchant account (80% skew)
                } else {
                    ((t * 17 + i + 5) % 60) + 1
                };
                if from != to {
                    let _ = e.transfer(from, to, 5);
                }
            }
        }));
    }
    for h in handles {
        h.join().expect("join");
    }
    let (ok, d, c) = eng.verify_conservation().expect("verify");
    assert!(ok && d == c);
}

#[test]
fn wal_group_commit_persists_and_conserves() {
    let tmp = tempfile::tempdir().expect("tempdir");
    let wal_path = tmp.path().join("group.wal");
    let eng = Arc::new(
        WalEngine::open(
            &wal_path,
            10,
            100_000,
            DurabilityMode::GroupCommit {
                max_batch: 64,
                max_wait_us: 1000,
            },
        )
        .expect("open"),
    );
    let mut handles = Vec::new();
    for t in 0..4u64 {
        let e = Arc::clone(&eng);
        handles.push(thread::spawn(move || {
            for i in 0..50u64 {
                let from = ((t + i) % 10) + 1;
                let to = ((t + i + 1) % 10) + 1;
                let _ = e.transfer(from, to, 10, i + 1);
            }
        }));
    }
    for h in handles {
        h.join().expect("join");
    }
    let (ok, d, c) = eng.verify_conservation().expect("verify");
    assert!(ok && d == c);
    assert!(std::fs::metadata(&wal_path).expect("meta").len() > 0);
}

#[test]
fn batch_wal_engine_commits_10k_and_replays_cleanly() {
    use settlecore_core::Currency;
    use settlecore_engine::BatchWalEngine;

    let tmp = tempfile::tempdir().expect("tempdir");
    let wal_path = tmp.path().join("batch.scfb");
    let (expected_ok, expected_d, expected_c) = {
        let mut eng =
            BatchWalEngine::open(Some(&wal_path), 100, 100_000, Currency::USD).expect("open");
        let mut total_committed = 0usize;
        for b in 0..40u64 {
            let mut batch = Vec::with_capacity(250);
            for i in 0..250u64 {
                let from = ((b * 17 + i) % 100) + 1;
                let to = ((b * 31 + i + 7) % 100) + 1;
                let target = if from == to { (to % 100) + 1 } else { to };
                batch.push((from, target, 10i128, b * 250 + i + 1));
            }
            let (c, r) = eng.apply_batch(&batch, true).expect("batch");
            assert_eq!(r, 0);
            total_committed += c;
        }
        assert_eq!(total_committed, 10_000);
        assert_eq!(eng.wal_last_lsn(), 10_000);
        eng.verify_conservation().expect("verify")
    };
    assert!(expected_ok && expected_d == expected_c);

    let (replayed, count) =
        BatchWalEngine::open_and_replay(&wal_path, 100, 100_000, Currency::USD).expect("replay");
    assert_eq!(count, 10_000);
    let (rep_ok, rep_d, rep_c) = replayed.verify_conservation().expect("verify replay");
    assert!(rep_ok && rep_d == expected_d && rep_c == expected_c);
}
