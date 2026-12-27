use settlecore_core::{AccountId, AccountKind, Currency, Ledger, LedgerCommand, LedgerError, TransferId};

fn setup_basic() -> Ledger {
    let mut l = Ledger::new();
    l.apply(LedgerCommand::CreateAccount {
        id: AccountId(1),
        label: "Treasury".into(),
        currency: Currency::USD,
        kind: AccountKind::Liability,
        allow_negative: true,
    })
    .expect("treasury");
    l.apply(LedgerCommand::CreateAccount {
        id: AccountId(2),
        label: "Alice".into(),
        currency: Currency::USD,
        kind: AccountKind::Liability,
        allow_negative: false,
    })
    .expect("alice");
    l.apply(LedgerCommand::CreateAccount {
        id: AccountId(3),
        label: "Bob".into(),
        currency: Currency::USD,
        kind: AccountKind::Liability,
        allow_negative: false,
    })
    .expect("bob");
    l.apply(LedgerCommand::CreateAccount {
        id: AccountId(4),
        label: "EuroWallet".into(),
        currency: Currency::EUR,
        kind: AccountKind::Liability,
        allow_negative: false,
    })
    .expect("eur");
    l
}

#[test]
fn rejects_overflow_at_i128_max() {
    let mut l = setup_basic();
    l.apply(LedgerCommand::Transfer {
        tenant_id: "t1".into(),
        idempotency_key: None,
        debit_account: AccountId(1),
        credit_account: AccountId(2),
        currency: Currency::USD,
        amount: i128::MAX - 10,
        memo: "seed max".into(),
        now_ms: 1,
    })
    .expect("seed near max");

    let err = l
        .apply(LedgerCommand::Transfer {
            tenant_id: "t1".into(),
            idempotency_key: None,
            debit_account: AccountId(1),
            credit_account: AccountId(2),
            currency: Currency::USD,
            amount: 50,
            memo: "should overflow".into(),
            now_ms: 2,
        })
        .expect_err("must reject overflow");

    assert!(matches!(err, LedgerError::ArithmeticOverflow { .. }));
    assert!(l.verify_conservation().ok);
}

#[test]
fn rejects_frozen_and_cross_currency_and_same_account() {
    let mut l = setup_basic();
    l.apply(LedgerCommand::Transfer {
        tenant_id: "t1".into(),
        idempotency_key: None,
        debit_account: AccountId(1),
        credit_account: AccountId(2),
        currency: Currency::USD,
        amount: 10_000,
        memo: "fund".into(),
        now_ms: 1,
    })
    .expect("fund");

    assert!(matches!(
        l.apply(LedgerCommand::Transfer {
            tenant_id: "t1".into(),
            idempotency_key: None,
            debit_account: AccountId(2),
            credit_account: AccountId(4),
            currency: Currency::USD,
            amount: 100,
            memo: "fx mismatch".into(),
            now_ms: 2,
        }),
        Err(LedgerError::CurrencyMismatch { .. })
    ));

    assert!(matches!(
        l.apply(LedgerCommand::Transfer {
            tenant_id: "t1".into(),
            idempotency_key: None,
            debit_account: AccountId(2),
            credit_account: AccountId(2),
            currency: Currency::USD,
            amount: 100,
            memo: "self".into(),
            now_ms: 3,
        }),
        Err(LedgerError::SameAccountTransfer(_))
    ));

    l.apply(LedgerCommand::SetAccountFrozen {
        id: AccountId(2),
        frozen: true,
    })
    .expect("freeze");

    assert!(matches!(
        l.apply(LedgerCommand::Transfer {
            tenant_id: "t1".into(),
            idempotency_key: None,
            debit_account: AccountId(2),
            credit_account: AccountId(3),
            currency: Currency::USD,
            amount: 100,
            memo: "blocked".into(),
            now_ms: 4,
        }),
        Err(LedgerError::AccountFrozen(_))
    ));
}

#[test]
fn double_spend_100_attempts_allows_strictly_one() {
    let mut l = setup_basic();
    l.apply(LedgerCommand::Transfer {
        tenant_id: "t1".into(),
        idempotency_key: None,
        debit_account: AccountId(1),
        credit_account: AccountId(2),
        currency: Currency::USD,
        amount: 10_000,
        memo: "$100.00".into(),
        now_ms: 1,
    })
    .expect("fund");

    let mut committed = 0;
    let mut rejected = 0;
    for i in 0..100 {
        match l.apply(LedgerCommand::Transfer {
            tenant_id: "t1".into(),
            idempotency_key: Some(format!("ds-{i}")),
            debit_account: AccountId(2),
            credit_account: AccountId(3),
            currency: Currency::USD,
            amount: 10_000,
            memo: "race".into(),
            now_ms: 10 + i,
        }) {
            Ok(_) => committed += 1,
            Err(LedgerError::InsufficientFunds { .. }) => rejected += 1,
            Err(e) => panic!("unexpected error: {e}"),
        }
    }

    assert_eq!(committed, 1);
    assert_eq!(rejected, 99);
    assert_eq!(l.account(AccountId(2)).unwrap().available_balance().unwrap(), 0);
    assert_eq!(l.account(AccountId(3)).unwrap().available_balance().unwrap(), 10_000);
    assert!(l.verify_conservation().ok);
}

#[test]
fn idempotency_replays_matching_payload_and_conflicts_on_mutation() {
    let mut l = setup_basic();
    l.apply(LedgerCommand::Transfer {
        tenant_id: "t1".into(),
        idempotency_key: None,
        debit_account: AccountId(1),
        credit_account: AccountId(2),
        currency: Currency::USD,
        amount: 50_000,
        memo: "seed".into(),
        now_ms: 1,
    })
    .expect("seed");

    let first = l
        .apply(LedgerCommand::Transfer {
            tenant_id: "t1".into(),
            idempotency_key: Some("k-100".into()),
            debit_account: AccountId(2),
            credit_account: AccountId(3),
            currency: Currency::USD,
            amount: 4_000,
            memo: "order-42".into(),
            now_ms: 100,
        })
        .expect("first");
    assert!(!first.idempotent_replay);

    // Legitimate retry later in time (different now_ms) must return exact original receipt.
    let replay = l
        .apply(LedgerCommand::Transfer {
            tenant_id: "t1".into(),
            idempotency_key: Some("k-100".into()),
            debit_account: AccountId(2),
            credit_account: AccountId(3),
            currency: Currency::USD,
            amount: 4_000,
            memo: "order-42".into(),
            now_ms: 5_000,
        })
        .expect("replay");
    assert!(replay.idempotent_replay);
    assert_eq!(replay.tx_id, first.tx_id);
    assert_eq!(l.account(AccountId(2)).unwrap().posted_balance().unwrap(), 46_000);

    // Same key with mutated amount must return IdempotencyConflict (409).
    let conflict = l.apply(LedgerCommand::Transfer {
        tenant_id: "t1".into(),
        idempotency_key: Some("k-100".into()),
        debit_account: AccountId(2),
        credit_account: AccountId(3),
        currency: Currency::USD,
        amount: 4_500,
        memo: "order-42".into(),
        now_ms: 5_001,
    });
    assert!(matches!(conflict, Err(LedgerError::IdempotencyConflict { .. })));
}

#[test]
fn two_phase_partial_capture_void_expiry_and_double_reversal_guards() {
    let mut l = setup_basic();
    l.apply(LedgerCommand::Transfer {
        tenant_id: "t1".into(),
        idempotency_key: None,
        debit_account: AccountId(1),
        credit_account: AccountId(2),
        currency: Currency::USD,
        amount: 100_000,
        memo: "seed".into(),
        now_ms: 1,
    })
    .expect("seed");

    // 1) Hold $250, partial capture $200 (releases $50)
    let hold1 = l
        .apply(LedgerCommand::CreatePending {
            tenant_id: "t1".into(),
            idempotency_key: None,
            debit_account: AccountId(2),
            credit_account: AccountId(3),
            currency: Currency::USD,
            amount: 25_000,
            expires_at_ms: 10_000,
            memo: "hotel".into(),
            now_ms: 100,
        })
        .expect("hold1");
    assert_eq!(l.account(AccountId(2)).unwrap().available_balance().unwrap(), 75_000);
    assert_eq!(l.account(AccountId(2)).unwrap().posted_balance().unwrap(), 100_000);

    let post1 = l
        .apply(LedgerCommand::PostPending {
            tenant_id: "t1".into(),
            idempotency_key: None,
            pending_id: hold1.tx_id.unwrap(),
            capture_amount: Some(20_000),
            memo: "capture".into(),
            now_ms: 500,
        })
        .expect("post1");
    assert_eq!(post1.released_amount, 5_000);
    assert_eq!(l.account(AccountId(2)).unwrap().available_balance().unwrap(), 80_000);
    assert_eq!(l.account(AccountId(3)).unwrap().posted_balance().unwrap(), 20_000);

    // Reversal works once, fails twice, and cannot reverse a reversal itself.
    let rev = l
        .apply(LedgerCommand::ReversePosted {
            tenant_id: "t1".into(),
            idempotency_key: None,
            original_tx_id: post1.tx_id.unwrap_or(TransferId(0)),
            memo: "refund".into(),
            now_ms: 600,
        })
        .expect_err("original hold posted record lives on hold1 id");
    assert!(matches!(rev, LedgerError::TransferNotFound(_)));

    let rev_ok = l
        .apply(LedgerCommand::ReversePosted {
            tenant_id: "t1".into(),
            idempotency_key: None,
            original_tx_id: hold1.tx_id.unwrap(),
            memo: "refund".into(),
            now_ms: 601,
        })
        .expect("reversal");
    assert_eq!(l.account(AccountId(2)).unwrap().posted_balance().unwrap(), 100_000);
    assert_eq!(l.account(AccountId(3)).unwrap().posted_balance().unwrap(), 0);

    assert!(matches!(
        l.apply(LedgerCommand::ReversePosted {
            tenant_id: "t1".into(),
            idempotency_key: None,
            original_tx_id: hold1.tx_id.unwrap(),
            memo: "double refund".into(),
            now_ms: 602,
        }),
        Err(LedgerError::InvalidTransferState { .. })
    ));
    assert!(matches!(
        l.apply(LedgerCommand::ReversePosted {
            tenant_id: "t1".into(),
            idempotency_key: None,
            original_tx_id: rev_ok.tx_id.unwrap(),
            memo: "reverse reversal".into(),
            now_ms: 603,
        }),
        Err(LedgerError::InvalidTransferState { .. })
    ));

    // 2) Expired hold rejects PostPending and releases cleanly on ExpirePending
    let hold2 = l
        .apply(LedgerCommand::CreatePending {
            tenant_id: "t1".into(),
            idempotency_key: None,
            debit_account: AccountId(2),
            credit_account: AccountId(3),
            currency: Currency::USD,
            amount: 15_000,
            expires_at_ms: 2_000,
            memo: "auth".into(),
            now_ms: 1_000,
        })
        .expect("hold2");
    assert!(matches!(
        l.apply(LedgerCommand::PostPending {
            tenant_id: "t1".into(),
            idempotency_key: None,
            pending_id: hold2.tx_id.unwrap(),
            capture_amount: None,
            memo: "late".into(),
            now_ms: 2_500,
        }),
        Err(LedgerError::PendingExpired { .. })
    ));
    let exp = l
        .apply(LedgerCommand::ExpirePending { now_ms: 2_500 })
        .expect("expire");
    assert_eq!(exp.expired_count, 1);
    assert_eq!(l.account(AccountId(2)).unwrap().available_balance().unwrap(), 100_000);
    assert!(l.verify_conservation().ok);
}
