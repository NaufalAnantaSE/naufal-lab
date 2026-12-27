use settlecore_core::{AccountId, AccountKind, Currency, Ledger, LedgerCommand};
use settlecore_wal::{
    inspect_frame_bytes, recover_wal, replay_from_snapshot, verify_strict, FileWal, Snapshot,
    WalBuffer, WalError,
};

fn mk_create(id: u64, label: &str, allow_negative: bool) -> LedgerCommand {
    LedgerCommand::CreateAccount {
        id: AccountId(id),
        label: label.into(),
        currency: Currency::USD,
        kind: AccountKind::Liability,
        allow_negative,
    }
}

fn mk_tx(from: u64, to: u64, amount: i128, now_ms: u64) -> LedgerCommand {
    LedgerCommand::Transfer {
        tenant_id: "wal".into(),
        idempotency_key: None,
        debit_account: AccountId(from),
        credit_account: AccountId(to),
        currency: Currency::USD,
        amount,
        memo: format!("tx-{now_ms}"),
        now_ms,
    }
}

#[test]
fn torn_tail_recovers_cleanly_at_any_trailing_cut() {
    let mut wal = WalBuffer::new();
    let cmds = vec![
        mk_create(1, "Treasury", true),
        mk_create(2, "Alice", false),
        mk_create(3, "Bob", false),
        mk_tx(1, 2, 10_000, 1),
        mk_tx(2, 3, 2_500, 2),
    ];

    let mut expected = Ledger::new();
    for cmd in &cmds {
        expected.apply(cmd.clone()).expect("apply expected");
        wal.append_command(cmd.clone()).expect("append");
    }
    let valid_len = wal.bytes().len();

    // Append one extra frame and truncate across header, payload, and CRC trailer.
    let extra = mk_tx(2, 3, 500, 3);
    wal.append_command(extra).expect("append extra");
    let full_len = wal.bytes().len();

    for cut in [1usize, 3, 17, 40, full_len - valid_len - 1] {
        let mut torn = wal.bytes()[..full_len - cut].to_vec();
        let (frames, report) = recover_wal(&torn).expect("torn tail must recover");
        assert!(report.had_torn_tail);
        assert_eq!(report.valid_frames, cmds.len());
        assert_eq!(report.valid_bytes, valid_len);
        assert_eq!(report.truncated_bytes, full_len - cut - valid_len);
        torn.truncate(report.valid_bytes);
        assert_eq!(frames.len(), cmds.len());

        let mut recovered = Ledger::new();
        for f in frames {
            if let settlecore_wal::WalRecord::Command { command } = f.record {
                recovered.apply(command).expect("replay");
            }
        }
        assert_eq!(recovered.state_hash(), expected.state_hash());
    }
}

#[test]
fn single_bit_flip_in_mid_log_fails_closed() {
    let mut wal = WalBuffer::new();
    wal.append_command(mk_create(1, "Treasury", true)).unwrap();
    wal.append_command(mk_create(2, "Alice", false)).unwrap();
    wal.append_command(mk_tx(1, 2, 5_000, 1)).unwrap();
    wal.append_command(mk_tx(1, 2, 1_000, 2)).unwrap();

    let mut corrupted = wal.bytes().to_vec();
    let frame3 = wal.inspect_lsn(3).expect("inspect lsn 3");
    let flip_pos = frame3.byte_offset + 90;
    corrupted[flip_pos] ^= 0x01;

    let err = verify_strict(&corrupted).expect_err("strict audit must detect 1-bit flip");
    assert!(matches!(err, WalError::TamperDetected { lsn: 3, .. }));

    let rec_err = recover_wal(&corrupted).expect_err("mid-log tamper must fail closed");
    assert!(matches!(rec_err, WalError::TamperDetected { lsn: 3, .. }));

    let inspected = inspect_frame_bytes(&corrupted, frame3.byte_offset).unwrap();
    assert!(!inspected.crc_valid);
    assert!(!inspected.hash_valid);
}

#[test]
fn snapshot_plus_wal_tail_matches_full_replay_hash() {
    let mut wal = WalBuffer::new();
    let mut full = Ledger::new();

    let prefix = vec![
        mk_create(1, "Treasury", true),
        mk_create(2, "Alice", false),
        mk_create(3, "Bob", false),
        mk_tx(1, 2, 20_000, 1),
    ];
    for cmd in prefix {
        full.apply(cmd.clone()).unwrap();
        wal.append_command(cmd).unwrap();
    }

    let snap = Snapshot::capture(&full).expect("snapshot");

    let tail = vec![mk_tx(2, 3, 4_000, 2), mk_tx(2, 3, 1_250, 3)];
    for cmd in tail {
        full.apply(cmd.clone()).unwrap();
        wal.append_command(cmd).unwrap();
    }

    let frames = verify_strict(wal.bytes()).expect("strict");
    let restored = replay_from_snapshot(&snap, &frames).expect("replay from snapshot");
    assert_eq!(restored.state_hash(), full.state_hash());
    assert!(restored.verify_conservation().ok);
}

#[test]
fn file_wal_recovers_after_external_truncation() {
    let tmp = tempfile::tempdir().expect("tempdir");
    let path = tmp.path().join("ledger.wal");
    {
        let (mut wal, frames, _) = FileWal::open(&path).expect("open");
        assert!(frames.is_empty());
        wal.append_command(mk_create(1, "Treasury", true), true).unwrap();
        wal.append_command(mk_create(2, "Alice", false), true).unwrap();
        wal.append_command(mk_tx(1, 2, 500, 1), true).unwrap();
    }
    // Simulate a torn trailing write on disk.
    let mut bytes = std::fs::read(&path).unwrap();
    bytes.extend_from_slice(&[b'S', b'C', b'W', b'L', 1, 0, 1, 0, 4, 0, 0]);
    std::fs::write(&path, &bytes).unwrap();

    let (_wal, frames, report) = FileWal::open(&path).expect("recover");
    assert!(report.had_torn_tail);
    assert_eq!(report.valid_frames, 3);
    assert_eq!(frames.len(), 3);
}
