use proptest::prelude::*;
use settlecore_core::{AccountId, AccountKind, Currency, Ledger, LedgerCommand};

#[derive(Debug, Clone)]
enum Op {
    Transfer { from: u64, to: u64, amt: i128, key: Option<u8> },
    Hold { from: u64, to: u64, amt: i128, ttl: u64 },
    Post { idx: usize, partial_pct: u8 },
    Void { idx: usize },
    Expire { advance_ms: u64 },
    Reverse { idx: usize },
}

fn arb_op() -> impl Strategy<Value = Op> {
    prop_oneof![
        (1u64..=5, 1u64..=5, 1i128..=50_000, prop::option::of(0u8..8))
            .prop_map(|(from, to, amt, key)| Op::Transfer { from, to, amt, key }),
        (2u64..=5, 2u64..=5, 1i128..=20_000, 100u64..=5_000)
            .prop_map(|(from, to, amt, ttl)| Op::Hold { from, to, amt, ttl }),
        (0usize..20, 1u8..=100).prop_map(|(idx, partial_pct)| Op::Post { idx, partial_pct }),
        (0usize..20).prop_map(|idx| Op::Void { idx }),
        (0u64..=2_000).prop_map(|advance_ms| Op::Expire { advance_ms }),
        (0usize..20).prop_map(|idx| Op::Reverse { idx }),
    ]
}

fn seed_ledger() -> (Ledger, Vec<LedgerCommand>) {
    let mut l = Ledger::new();
    let mut log = Vec::new();
    for (id, label, allow_neg) in [
        (1, "Treasury", true),
        (2, "Alice", false),
        (3, "Bob", false),
        (4, "Carol", false),
        (5, "Merchant", false),
    ] {
        let cmd = LedgerCommand::CreateAccount {
            id: AccountId(id),
            label: label.into(),
            currency: Currency::USD,
            kind: AccountKind::Liability,
            allow_negative: allow_neg,
        };
        l.apply(cmd.clone()).expect("create");
        log.push(cmd);
    }
    for id in 2..=5 {
        let cmd = LedgerCommand::Transfer {
            tenant_id: "prop".into(),
            idempotency_key: None,
            debit_account: AccountId(1),
            credit_account: AccountId(id),
            currency: Currency::USD,
            amount: 100_000,
            memo: "seed".into(),
            now_ms: 1,
        };
        l.apply(cmd.clone()).expect("seed");
        log.push(cmd);
    }
    (l, log)
}

proptest! {
    #![proptest_config(ProptestConfig::with_cases(256))]

    #[test]
    fn random_sequences_preserve_conservation_and_deterministic_replay(ops in prop::collection::vec(arb_op(), 1..120)) {
        let (mut ledger, mut accepted_cmds) = seed_ledger();
        let mut pending_ids = Vec::new();
        let mut posted_ids = Vec::new();
        let mut now_ms: u64 = 10;

        for op in ops {
            now_ms += 50;
            let cmd = match op {
                Op::Transfer { from, to, amt, key } => LedgerCommand::Transfer {
                    tenant_id: "prop".into(),
                    idempotency_key: key.map(|k| format!("k-{k}")),
                    debit_account: AccountId(from),
                    credit_account: AccountId(to),
                    currency: Currency::USD,
                    amount: amt,
                    memo: "p".into(),
                    now_ms,
                },
                Op::Hold { from, to, amt, ttl } => LedgerCommand::CreatePending {
                    tenant_id: "prop".into(),
                    idempotency_key: None,
                    debit_account: AccountId(from),
                    credit_account: AccountId(to),
                    currency: Currency::USD,
                    amount: amt,
                    expires_at_ms: now_ms + ttl,
                    memo: "h".into(),
                    now_ms,
                },
                Op::Post { idx, partial_pct } => {
                    if pending_ids.is_empty() { continue; }
                    let pid = pending_ids[idx % pending_ids.len()];
                    let orig = ledger.transfer_record(pid).map(|r| r.amount).unwrap_or(1);
                    let capture = ((orig * partial_pct as i128) / 100).max(1);
                    LedgerCommand::PostPending {
                        tenant_id: "prop".into(),
                        idempotency_key: None,
                        pending_id: pid,
                        capture_amount: Some(capture),
                        memo: "cap".into(),
                        now_ms,
                    }
                }
                Op::Void { idx } => {
                    if pending_ids.is_empty() { continue; }
                    let pid = pending_ids[idx % pending_ids.len()];
                    LedgerCommand::VoidPending {
                        tenant_id: "prop".into(),
                        idempotency_key: None,
                        pending_id: pid,
                        memo: "v".into(),
                        now_ms,
                    }
                }
                Op::Expire { advance_ms } => {
                    now_ms += advance_ms;
                    LedgerCommand::ExpirePending { now_ms }
                }
                Op::Reverse { idx } => {
                    if posted_ids.is_empty() { continue; }
                    let tid = posted_ids[idx % posted_ids.len()];
                    LedgerCommand::ReversePosted {
                        tenant_id: "prop".into(),
                        idempotency_key: None,
                        original_tx_id: tid,
                        memo: "r".into(),
                        now_ms,
                    }
                }
            };

            let is_hold = matches!(cmd, LedgerCommand::CreatePending { .. });
            let is_transfer = matches!(cmd, LedgerCommand::Transfer { .. });
            if let Ok(receipt) = ledger.apply(cmd.clone()) {
                if !receipt.idempotent_replay {
                    accepted_cmds.push(cmd);
                    if let Some(tid) = receipt.tx_id {
                        if is_hold {
                            pending_ids.push(tid);
                        } else if is_transfer {
                            posted_ids.push(tid);
                        }
                    }
                }
            }

            let report = ledger.verify_conservation();
            prop_assert!(report.ok, "conservation violated: {:?}", report);
        }

        // Replay must produce bit-exact identical state_hash.
        let mut replayed = Ledger::new();
        for cmd in accepted_cmds {
            replayed.apply(cmd).expect("replay accepted cmd");
        }
        prop_assert_eq!(ledger.state_hash(), replayed.state_hash());
    }
}
