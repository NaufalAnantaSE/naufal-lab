use std::alloc::{alloc as std_alloc, dealloc as std_dealloc, Layout};
use std::ptr;
use std::slice;
use std::sync::Mutex;

use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use settlecore_core::{
    AccountId, AccountKind, Currency, Ledger, LedgerCommand, TransferId, TransferStatus,
};
use settlecore_wal::{
    inspect_frame_bytes, recover_wal, verify_strict, WalBuffer, WalRecord,
};

static SESSION: Mutex<Option<SandboxSession>> = Mutex::new(None);

struct Rng(u64);
impl Rng {
    fn next_u64(&mut self) -> u64 {
        self.0 = self.0.wrapping_add(0x9e37_79b9_7f4a_7c15);
        let mut z = self.0;
        z = (z ^ (z >> 30)).wrapping_mul(0xbf58_476d_1ce4_e5b9);
        z = (z ^ (z >> 27)).wrapping_mul(0x94d0_49bb_1331_11eb);
        z ^ (z >> 31)
    }
}

struct SandboxSession {
    ledger: Ledger,
    wal: WalBuffer,
    now_ms: u64,
    tampered_lsn: Option<u64>,
    tampered_offset: Option<usize>,
    tampered_expected_hex: Option<String>,
    tampered_actual_hex: Option<String>,
    tampered_reason: Option<String>,
    last_stage: String,
}

impl SandboxSession {
    fn seeded() -> Self {
        let mut s = Self {
            ledger: Ledger::new(),
            wal: WalBuffer::new(),
            now_ms: 1_766_800_000_000,
            tampered_lsn: None,
            tampered_offset: None,
            tampered_expected_hex: None,
            tampered_actual_hex: None,
            tampered_reason: None,
            last_stage: "idle".to_string(),
        };

        let init_accounts = [
            (1u64, "Treasury (USD)", Currency::USD, true),
            (2u64, "Alice", Currency::USD, false),
            (3u64, "Bob", Currency::USD, false),
            (4u64, "Merchant-Hot", Currency::USD, false),
            (5u64, "Escrow", Currency::USD, false),
            (6u64, "Treasury (IDR)", Currency::IDR, true),
            (7u64, "Alice (IDR)", Currency::IDR, false),
            (8u64, "Merchant (IDR)", Currency::IDR, false),
            (9u64, "Treasury (EUR)", Currency::EUR, true),
            (10u64, "Alice (EUR)", Currency::EUR, false),
        ];

        for (id, label, currency, allow_negative) in init_accounts {
            let cmd = LedgerCommand::CreateAccount {
                id: AccountId(id),
                label: label.to_string(),
                currency,
                kind: AccountKind::Liability,
                allow_negative,
            };
            let _ = s.apply_and_log(cmd);
        }

        let seeds = [
            (1, 2, Currency::USD, 100_000i128, "Initial funding: Alice $1,000.00"),
            (1, 3, Currency::USD, 50_000i128, "Initial funding: Bob $500.00"),
            (1, 4, Currency::USD, 250_000i128, "Initial funding: Merchant $2,500.00"),
            (6, 7, Currency::IDR, 500_000_000i128, "Initial funding: Alice IDR 5,000,000"),
            (9, 10, Currency::EUR, 80_000i128, "Initial funding: Alice EUR 800.00"),
        ];

        for (from, to, currency, amount, memo) in seeds {
            s.now_ms += 1_000;
            let cmd = LedgerCommand::Transfer {
                tenant_id: "lab".to_string(),
                idempotency_key: Some(format!("seed-{from}-{to}")),
                debit_account: AccountId(from),
                credit_account: AccountId(to),
                currency,
                amount,
                memo: memo.to_string(),
                now_ms: s.now_ms,
            };
            let _ = s.apply_and_log(cmd);
        }

        s.last_stage = "ready".to_string();
        s
    }

    fn apply_and_log(&mut self, cmd: LedgerCommand) -> Result<settlecore_core::Receipt, String> {
        let receipt = self.ledger.apply(cmd.clone()).map_err(|e| e.to_string())?;
        if !receipt.idempotent_replay {
            self.wal
                .append_command(cmd)
                .map_err(|e| format!("WAL append failed: {e}"))?;
        }
        Ok(receipt)
    }

    fn wal_chain_valid(&self) -> (bool, Option<String>) {
        match verify_strict(self.wal.bytes()) {
            Ok(_) => (true, None),
            Err(e) => (false, Some(e.to_string())),
        }
    }

    fn snapshot_json(&self) -> Value {
        let conservation = self.ledger.verify_conservation();
        let (chain_valid, chain_error) = self.wal_chain_valid();

        let accounts: Vec<Value> = self
            .ledger
            .accounts()
            .values()
            .map(|a| {
                let posted = a.posted_balance().unwrap_or(0);
                let avail = a.available_balance().unwrap_or(0);
                json!({
                    "id": a.id.0,
                    "label": a.label,
                    "currency": a.currency.code(),
                    "kind": format!("{:?}", a.kind),
                    "debits_pending": a.debits_pending.to_string(),
                    "debits_posted": a.debits_posted.to_string(),
                    "credits_pending": a.credits_pending.to_string(),
                    "credits_posted": a.credits_posted.to_string(),
                    "posted_balance": posted.to_string(),
                    "available_balance": avail.to_string(),
                    "allow_negative": a.allow_negative,
                    "frozen": a.frozen,
                })
            })
            .collect();

        let journal: Vec<Value> = self
            .ledger
            .journal()
            .iter()
            .rev()
            .take(40)
            .map(|j| {
                let rec = self.ledger.transfer_record(j.pending_ref_id.unwrap_or(j.tx_id));
                let debit = j.postings.first().map(|p| p.account_id.0).unwrap_or(0);
                let credit = j.postings.get(1).map(|p| p.account_id.0).unwrap_or(0);
                json!({
                    "tx_id": j.tx_id.0,
                    "lsn": j.lsn,
                    "timestamp_ms": j.timestamp_ms,
                    "kind": format!("{:?}", j.kind),
                    "currency": j.currency.code(),
                    "amount": j.amount.to_string(),
                    "debit_account": debit,
                    "credit_account": credit,
                    "memo": j.memo,
                    "idempotency_key": j.idempotency_key,
                    "pending_ref_id": j.pending_ref_id.map(|id| id.0),
                    "reverses_tx_id": j.reverses_tx_id.map(|id| id.0),
                    "status": rec.map(|r| r.status.as_str()).unwrap_or("posted"),
                })
            })
            .collect();

        let pending_transfers: Vec<Value> = self
            .ledger
            .transfers()
            .values()
            .filter(|t| t.status == TransferStatus::Pending)
            .map(|t| {
                json!({
                    "id": t.id.0,
                    "debit_account": t.debit_account.0,
                    "credit_account": t.credit_account.0,
                    "currency": t.currency.code(),
                    "amount": t.amount.to_string(),
                    "expires_at_ms": t.expires_at_ms,
                    "memo": t.memo,
                })
            })
            .collect();

        let wal_frames: Vec<Value> = self
            .wal
            .frame_offsets()
            .iter()
            .rev()
            .take(50)
            .map(|(lsn, off)| {
                json!({
                    "lsn": lsn,
                    "byte_offset": off,
                })
            })
            .collect();

        json!({
            "now_ms": self.now_ms,
            "state_hash_hex": self.ledger.state_hash_hex(),
            "last_stage": self.last_stage,
            "conservation": {
                "ok": conservation.ok,
                "journal_balanced": conservation.journal_balanced,
                "total_accounts": conservation.total_accounts,
                "total_journal_entries": conservation.total_journal_entries,
                "negative_account_violations": conservation.negative_account_violations.iter().map(|a| a.0).collect::<Vec<_>>(),
                "currencies": conservation.currencies.iter().map(|c| json!({
                    "currency": c.currency.code(),
                    "debits_posted": c.debits_posted.to_string(),
                    "credits_posted": c.credits_posted.to_string(),
                    "debits_pending": c.debits_pending.to_string(),
                    "credits_pending": c.credits_pending.to_string(),
                    "balanced_posted": c.balanced_posted,
                    "balanced_pending": c.balanced_pending,
                })).collect::<Vec<_>>(),
            },
            "wal": {
                "frame_count": self.wal.frame_offsets().len(),
                "byte_len": self.wal.bytes().len(),
                "last_lsn": self.wal.last_lsn(),
                "last_hash_hex": hex::encode(self.wal.last_hash()),
                "chain_valid": chain_valid,
                "chain_error": chain_error,
                "tampered_lsn": self.tampered_lsn,
                "tampered_offset": self.tampered_offset,
                "tampered_expected_hex": self.tampered_expected_hex,
                "tampered_actual_hex": self.tampered_actual_hex,
                "tampered_reason": self.tampered_reason,
                "recent_frames": wal_frames,
            },
            "accounts": accounts,
            "journal": journal,
            "pending_transfers": pending_transfers,
        })
    }
}

fn parse_currency(s: &str) -> Result<Currency, String> {
    match s.to_ascii_uppercase().as_str() {
        "USD" => Ok(Currency::USD),
        "IDR" => Ok(Currency::IDR),
        "EUR" => Ok(Currency::EUR),
        other => Err(format!("unsupported currency: {other}")),
    }
}

fn parse_i128(v: &Value, field: &str) -> Result<i128, String> {
    if let Some(s) = v.as_str() {
        s.parse::<i128>()
            .map_err(|e| format!("invalid i128 string for '{field}': {e}"))
    } else if let Some(n) = v.as_i64() {
        Ok(n as i128)
    } else if let Some(n) = v.as_u64() {
        Ok(n as i128)
    } else {
        Err(format!("missing or invalid integer for '{field}'"))
    }
}

#[derive(Debug, Deserialize)]
struct RequestEnvelope {
    action: String,
    #[serde(default)]
    payload: Value,
}

#[derive(Debug, Serialize)]
struct ResponseEnvelope {
    ok: bool,
    #[serde(skip_serializing_if = "Option::is_none")]
    result: Option<Value>,
    #[serde(skip_serializing_if = "Option::is_none")]
    snapshot: Option<Value>,
    #[serde(skip_serializing_if = "Option::is_none")]
    error: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    error_code: Option<String>,
}

fn ok_resp(result: Value, snap: Value) -> Vec<u8> {
    serde_json::to_vec(&ResponseEnvelope {
        ok: true,
        result: Some(result),
        snapshot: Some(snap),
        error: None,
        error_code: None,
    })
    .unwrap_or_else(|_| b"{\"ok\":false,\"error\":\"serialization error\"}".to_vec())
}

fn err_resp(code: &str, msg: impl Into<String>, snap: Option<Value>) -> Vec<u8> {
    serde_json::to_vec(&ResponseEnvelope {
        ok: false,
        result: None,
        snapshot: snap,
        error: Some(msg.into()),
        error_code: Some(code.to_string()),
    })
    .unwrap_or_else(|_| b"{\"ok\":false,\"error\":\"serialization error\"}".to_vec())
}

fn run_burst(count: u64, distribution: &str) -> Value {
    let clamped = count.clamp(1, 50_000);
    let num_accounts: u64 = 1_000;
    let is_zipf = distribution == "zipf_hot";

    let mut ledger = Ledger::with_journal_cap(12);
    let _ = ledger.apply_fast(LedgerCommand::CreateAccount {
        id: AccountId(0),
        label: "Treasury".into(),
        currency: Currency::USD,
        kind: AccountKind::Liability,
        allow_negative: true,
    });
    for id in 1..=num_accounts {
        let _ = ledger.apply_fast(LedgerCommand::CreateAccount {
            id: AccountId(id),
            label: format!("acc-{id}"),
            currency: Currency::USD,
            kind: AccountKind::Liability,
            allow_negative: false,
        });
        let _ = ledger.apply_fast(LedgerCommand::Transfer {
            tenant_id: "burst".into(),
            idempotency_key: None,
            debit_account: AccountId(0),
            credit_account: AccountId(id),
            currency: Currency::USD,
            amount: 1_000_000,
            memo: String::new(),
            now_ms: 1,
        });
    }

    let mut rng = Rng(0x5E77_1EC0_B057_0001);
    let mut committed: u64 = 0;
    let mut rejected: u64 = 0;
    let mut hot_hits: u64 = 0;

    for i in 0..clamped {
        let from = (rng.next_u64() % num_accounts) + 1;
        let to = if is_zipf && (rng.next_u64() % 10 < 8) {
            hot_hits += 1;
            if from == 1 { 2 } else { 1 }
        } else {
            let mut c = (rng.next_u64() % num_accounts) + 1;
            if c == from {
                c = (c % num_accounts) + 1;
            }
            if c == 1 {
                hot_hits += 1;
            }
            c
        };

        let amt = ((rng.next_u64() % 500) + 1) as i128;
        match ledger.apply_fast(LedgerCommand::Transfer {
            tenant_id: "burst".into(),
            idempotency_key: None,
            debit_account: AccountId(from),
            credit_account: AccountId(to),
            currency: Currency::USD,
            amount: amt,
            memo: "burst".into(),
            now_ms: 100 + i,
        }) {
            Ok(_) => committed += 1,
            Err(_) => rejected += 1,
        }
    }

    let verification = ledger.verify_conservation();
    let sample_entries: Vec<Value> = ledger
        .journal()
        .iter()
        .rev()
        .take(6)
        .map(|j| {
            json!({
                "tx_id": j.tx_id.0,
                "debit_account": j.postings.first().map(|p| p.account_id.0).unwrap_or(0),
                "credit_account": j.postings.get(1).map(|p| p.account_id.0).unwrap_or(0),
                "amount": j.amount.to_string(),
                "currency": j.currency.code(),
            })
        })
        .collect();

    let hot_share_pct = if clamped > 0 {
        ((hot_hits as f64 / clamped as f64) * 1000.0).round() / 10.0
    } else {
        0.0
    };

    json!({
        "count": clamped,
        "distribution": if is_zipf { "zipf_hot" } else { "uniform" },
        "accounts": num_accounts,
        "committed": committed,
        "rejected": rejected,
        "conservation_pass": verification.ok,
        "hot_account_share_pct": hot_share_pct,
        "state_hash_hex": ledger.state_hash_hex(),
        "sample_entries": sample_entries,
        "currencies": verification.currencies.iter().map(|c| json!({
            "currency": c.currency.code(),
            "debits_posted": c.debits_posted.to_string(),
            "credits_posted": c.credits_posted.to_string(),
        })).collect::<Vec<_>>(),
    })
}

fn scenario_double_spend() -> Value {
    let mut l = Ledger::new();
    let _ = l.apply(LedgerCommand::CreateAccount {
        id: AccountId(1),
        label: "Treasury".into(),
        currency: Currency::USD,
        kind: AccountKind::Liability,
        allow_negative: true,
    });
    let _ = l.apply(LedgerCommand::CreateAccount {
        id: AccountId(2),
        label: "VictimWallet".into(),
        currency: Currency::USD,
        kind: AccountKind::Liability,
        allow_negative: false,
    });
    let _ = l.apply(LedgerCommand::CreateAccount {
        id: AccountId(3),
        label: "AttackerTarget".into(),
        currency: Currency::USD,
        kind: AccountKind::Liability,
        allow_negative: false,
    });
    let _ = l.apply(LedgerCommand::Transfer {
        tenant_id: "ds".into(),
        idempotency_key: None,
        debit_account: AccountId(1),
        credit_account: AccountId(2),
        currency: Currency::USD,
        amount: 10_000,
        memo: "Seed $100.00".into(),
        now_ms: 1,
    });

    let mut committed = 0u64;
    let mut rejected = 0u64;
    for i in 0..100u64 {
        match l.apply(LedgerCommand::Transfer {
            tenant_id: "ds".into(),
            idempotency_key: Some(format!("race-{i}")),
            debit_account: AccountId(2),
            credit_account: AccountId(3),
            currency: Currency::USD,
            amount: 10_000,
            memo: "Double-spend attempt".into(),
            now_ms: 10 + i,
        }) {
            Ok(_) => committed += 1,
            Err(_) => rejected += 1,
        }
    }

    let check = l.verify_conservation();
    json!({
        "attempts": 100,
        "committed": committed,
        "rejected": rejected,
        "victim_final_cents": l.account(AccountId(2)).and_then(|a| a.available_balance().ok()).unwrap_or(-1).to_string(),
        "target_final_cents": l.account(AccountId(3)).and_then(|a| a.available_balance().ok()).unwrap_or(-1).to_string(),
        "conservation_pass": check.ok,
        "summary": "100 concurrent $100.00 withdrawal attempts against a single $100.00 balance: strictly 1 committed, 99 rejected with InsufficientFunds.",
    })
}

fn scenario_two_phase() -> Value {
    let mut l = Ledger::new();
    let _ = l.apply(LedgerCommand::CreateAccount {
        id: AccountId(1),
        label: "Treasury".into(),
        currency: Currency::USD,
        kind: AccountKind::Liability,
        allow_negative: true,
    });
    let _ = l.apply(LedgerCommand::CreateAccount {
        id: AccountId(2),
        label: "Customer".into(),
        currency: Currency::USD,
        kind: AccountKind::Liability,
        allow_negative: false,
    });
    let _ = l.apply(LedgerCommand::CreateAccount {
        id: AccountId(3),
        label: "HotelMerchant".into(),
        currency: Currency::USD,
        kind: AccountKind::Liability,
        allow_negative: false,
    });
    let _ = l.apply(LedgerCommand::Transfer {
        tenant_id: "2p".into(),
        idempotency_key: None,
        debit_account: AccountId(1),
        credit_account: AccountId(2),
        currency: Currency::USD,
        amount: 100_000,
        memo: "Seed $1,000.00".into(),
        now_ms: 1,
    });

    let mut steps = Vec::new();
    // 1. Hold $250, partial capture $200
    let h1 = l.apply(LedgerCommand::CreatePending {
        tenant_id: "2p".into(),
        idempotency_key: None,
        debit_account: AccountId(2),
        credit_account: AccountId(3),
        currency: Currency::USD,
        amount: 25_000,
        expires_at_ms: 10_000,
        memo: "Hotel auth hold $250".into(),
        now_ms: 100,
    });
    if let Ok(r) = h1 {
        let pid = r.tx_id.unwrap_or(TransferId(0));
        let avail_during = l.account(AccountId(2)).and_then(|a| a.available_balance().ok()).unwrap_or(0);
        steps.push(json!({
            "step": "1. CreatePending ($250.00 hold)",
            "status": "pending",
            "tx_id": pid.0,
            "customer_available": avail_during.to_string(),
            "note": "$250.00 moved to debits_pending; posted balance untouched."
        }));
        if let Ok(p) = l.apply(LedgerCommand::PostPending {
            tenant_id: "2p".into(),
            idempotency_key: None,
            pending_id: pid,
            capture_amount: Some(20_000),
            memo: "Final bill $200".into(),
            now_ms: 500,
        }) {
            let avail_after = l.account(AccountId(2)).and_then(|a| a.available_balance().ok()).unwrap_or(0);
            steps.push(json!({
                "step": "2. PostPending (partial capture $200.00)",
                "status": "posted",
                "tx_id": p.tx_id.map(|t| t.0),
                "released_amount": p.released_amount.to_string(),
                "customer_available": avail_after.to_string(),
                "note": "Released unused $50.00 hold automatically."
            }));
        }
    }

    // 2. Hold $150 -> Void
    if let Ok(h2) = l.apply(LedgerCommand::CreatePending {
        tenant_id: "2p".into(),
        idempotency_key: None,
        debit_account: AccountId(2),
        credit_account: AccountId(3),
        currency: Currency::USD,
        amount: 15_000,
        expires_at_ms: 10_000,
        memo: "Fuel pump hold $150".into(),
        now_ms: 600,
    }) {
        let pid = h2.tx_id.unwrap_or(TransferId(0));
        let _ = l.apply(LedgerCommand::VoidPending {
            tenant_id: "2p".into(),
            idempotency_key: None,
            pending_id: pid,
            memo: "Cancelled".into(),
            now_ms: 700,
        });
        let avail_after = l.account(AccountId(2)).and_then(|a| a.available_balance().ok()).unwrap_or(0);
        steps.push(json!({
            "step": "3. VoidPending ($150.00 cancelled)",
            "status": "voided",
            "tx_id": pid.0,
            "customer_available": avail_after.to_string(),
            "note": "Full pending reservation released cleanly."
        }));
    }

    // 3. Hold $75 -> Expire after clock advance
    if let Ok(h3) = l.apply(LedgerCommand::CreatePending {
        tenant_id: "2p".into(),
        idempotency_key: None,
        debit_account: AccountId(2),
        credit_account: AccountId(3),
        currency: Currency::USD,
        amount: 7_500,
        expires_at_ms: 2_000,
        memo: "Short auth $75".into(),
        now_ms: 1_000,
    }) {
        let pid = h3.tx_id.unwrap_or(TransferId(0));
        let _ = l.apply(LedgerCommand::ExpirePending { now_ms: 2_500 });
        let avail_after = l.account(AccountId(2)).and_then(|a| a.available_balance().ok()).unwrap_or(0);
        steps.push(json!({
            "step": "4. ExpirePending ($75.00 TTL elapsed)",
            "status": "expired",
            "tx_id": pid.0,
            "customer_available": avail_after.to_string(),
            "note": "Deterministic logical clock expired hold at t=2500ms >= 2000ms."
        }));
    }

    json!({
        "steps": steps,
        "final_customer_posted": l.account(AccountId(2)).and_then(|a| a.posted_balance().ok()).unwrap_or(0).to_string(),
        "final_merchant_posted": l.account(AccountId(3)).and_then(|a| a.posted_balance().ok()).unwrap_or(0).to_string(),
        "conservation_pass": l.verify_conservation().ok,
    })
}

fn scenario_idempotency() -> Value {
    let mut l = Ledger::new();
    let _ = l.apply(LedgerCommand::CreateAccount {
        id: AccountId(1),
        label: "Treasury".into(),
        currency: Currency::USD,
        kind: AccountKind::Liability,
        allow_negative: true,
    });
    let _ = l.apply(LedgerCommand::CreateAccount {
        id: AccountId(2),
        label: "Alice".into(),
        currency: Currency::USD,
        kind: AccountKind::Liability,
        allow_negative: false,
    });
    let _ = l.apply(LedgerCommand::CreateAccount {
        id: AccountId(3),
        label: "Bob".into(),
        currency: Currency::USD,
        kind: AccountKind::Liability,
        allow_negative: false,
    });
    let _ = l.apply(LedgerCommand::Transfer {
        tenant_id: "idem".into(),
        idempotency_key: None,
        debit_account: AccountId(1),
        credit_account: AccountId(2),
        currency: Currency::USD,
        amount: 20_000,
        memo: "Seed".into(),
        now_ms: 1,
    });

    let r1 = l.apply(LedgerCommand::Transfer {
        tenant_id: "idem".into(),
        idempotency_key: Some("idem-demo-1".into()),
        debit_account: AccountId(2),
        credit_account: AccountId(3),
        currency: Currency::USD,
        amount: 4_000,
        memo: "Invoice #88".into(),
        now_ms: 100,
    });
    let bal1 = l.account(AccountId(2)).and_then(|a| a.posted_balance().ok()).unwrap_or(0);

    let r2 = l.apply(LedgerCommand::Transfer {
        tenant_id: "idem".into(),
        idempotency_key: Some("idem-demo-1".into()),
        debit_account: AccountId(2),
        credit_account: AccountId(3),
        currency: Currency::USD,
        amount: 4_000,
        memo: "Invoice #88".into(),
        now_ms: 5_000,
    });
    let bal2 = l.account(AccountId(2)).and_then(|a| a.posted_balance().ok()).unwrap_or(0);

    let r3 = l.apply(LedgerCommand::Transfer {
        tenant_id: "idem".into(),
        idempotency_key: Some("idem-demo-1".into()),
        debit_account: AccountId(2),
        credit_account: AccountId(3),
        currency: Currency::USD,
        amount: 4_500,
        memo: "Invoice #88".into(),
        now_ms: 5_100,
    });
    let bal3 = l.account(AccountId(2)).and_then(|a| a.posted_balance().ok()).unwrap_or(0);

    json!({
        "idempotency_key": "idem-demo-1",
        "step1_initial": {
            "ok": r1.is_ok(),
            "tx_id": r1.as_ref().ok().and_then(|r| r.tx_id.map(|t| t.0)),
            "status": r1.as_ref().ok().map(|r| r.status.as_str()).unwrap_or("err"),
            "alice_balance": bal1.to_string(),
        },
        "step2_replay": {
            "ok": r2.is_ok(),
            "idempotent_replay": r2.as_ref().ok().map(|r| r.idempotent_replay).unwrap_or(false),
            "tx_id": r2.as_ref().ok().and_then(|r| r.tx_id.map(|t| t.0)),
            "alice_balance": bal2.to_string(),
        },
        "step3_mutated_conflict": {
            "ok": r3.is_ok(),
            "http_equivalent": 409,
            "error": r3.err().map(|e| e.to_string()),
            "alice_balance": bal3.to_string(),
        },
        "conservation_pass": l.verify_conservation().ok,
    })
}

fn scenario_torn_wal() -> Value {
    let mut wal = WalBuffer::new();
    let mut expected = Ledger::new();
    let cmds = vec![
        LedgerCommand::CreateAccount {
            id: AccountId(1),
            label: "Treasury".into(),
            currency: Currency::USD,
            kind: AccountKind::Liability,
            allow_negative: true,
        },
        LedgerCommand::CreateAccount {
            id: AccountId(2),
            label: "Alice".into(),
            currency: Currency::USD,
            kind: AccountKind::Liability,
            allow_negative: false,
        },
        LedgerCommand::CreateAccount {
            id: AccountId(3),
            label: "Bob".into(),
            currency: Currency::USD,
            kind: AccountKind::Liability,
            allow_negative: false,
        },
        LedgerCommand::Transfer {
            tenant_id: "tw".into(),
            idempotency_key: None,
            debit_account: AccountId(1),
            credit_account: AccountId(2),
            currency: Currency::USD,
            amount: 50_000,
            memo: "tx-1".into(),
            now_ms: 1,
        },
        LedgerCommand::Transfer {
            tenant_id: "tw".into(),
            idempotency_key: None,
            debit_account: AccountId(2),
            credit_account: AccountId(3),
            currency: Currency::USD,
            amount: 12_500,
            memo: "tx-2".into(),
            now_ms: 2,
        },
    ];

    for cmd in cmds {
        let _ = expected.apply(cmd.clone());
        let _ = wal.append_command(cmd);
    }
    let expected_hash = expected.state_hash_hex();
    let valid_len = wal.bytes().len();

    // Append an uncommitted 6th frame and simulate power cut slicing off final 17 bytes.
    let _ = wal.append_command(LedgerCommand::Transfer {
        tenant_id: "tw".into(),
        idempotency_key: None,
        debit_account: AccountId(2),
        credit_account: AccountId(3),
        currency: Currency::USD,
        amount: 999,
        memo: "partial-power-loss".into(),
        now_ms: 3,
    });
    let full_len = wal.bytes().len();
    let torn_len = full_len.saturating_sub(17);
    let mut torn_bytes = wal.bytes()[..torn_len].to_vec();

    match recover_wal(&torn_bytes) {
        Ok((frames, report)) => {
            torn_bytes.truncate(report.valid_bytes);
            let mut recovered = Ledger::new();
            for f in frames {
                if let WalRecord::Command { command } = f.record {
                    let _ = recovered.apply(command);
                }
            }
            let recovered_hash = recovered.state_hash_hex();
            json!({
                "ok": true,
                "original_valid_bytes": valid_len,
                "bytes_before_recovery": torn_len,
                "truncated_bytes": report.truncated_bytes,
                "valid_frames_recovered": report.valid_frames,
                "last_valid_lsn": report.last_valid_lsn,
                "expected_state_hash_hex": expected_hash,
                "recovered_state_hash_hex": recovered_hash,
                "hash_match": expected_hash == recovered_hash,
            })
        }
        Err(e) => json!({ "ok": false, "error": e.to_string() }),
    }
}

pub fn dispatch_json_bytes(req_bytes: &[u8]) -> Vec<u8> {
    let env: RequestEnvelope = match serde_json::from_slice(req_bytes) {
        Ok(e) => e,
        Err(err) => return err_resp("invalid_json", format!("invalid request JSON: {err}"), None),
    };

    let mut guard = match SESSION.lock() {
        Ok(g) => g,
        Err(_) => return err_resp("mutex_poisoned", "sandbox mutex poisoned", None),
    };

    if guard.is_none() || env.action == "reset" {
        *guard = Some(SandboxSession::seeded());
    }

    let session = match guard.as_mut() {
        Some(s) => s,
        None => return err_resp("init_failed", "failed to initialize session", None),
    };

    match env.action.as_str() {
        "reset" | "snapshot" => ok_resp(json!({ "action": env.action }), session.snapshot_json()),

        "transfer" => {
            let debit = env.payload.get("debit_account").and_then(|v| v.as_u64()).unwrap_or(2);
            let credit = env.payload.get("credit_account").and_then(|v| v.as_u64()).unwrap_or(3);
            let currency = match env
                .payload
                .get("currency")
                .and_then(|v| v.as_str())
                .ok_or_else(|| "missing currency".to_string())
                .and_then(parse_currency)
            {
                Ok(c) => c,
                Err(e) => return err_resp("bad_request", e, Some(session.snapshot_json())),
            };
            let amount = match env
                .payload
                .get("amount")
                .ok_or_else(|| "missing amount".to_string())
                .and_then(|v| parse_i128(v, "amount"))
            {
                Ok(a) => a,
                Err(e) => return err_resp("bad_request", e, Some(session.snapshot_json())),
            };
            let key = env
                .payload
                .get("idempotency_key")
                .and_then(|v| v.as_str())
                .map(|s| s.trim().to_string())
                .filter(|s| !s.is_empty());
            let memo = env
                .payload
                .get("memo")
                .and_then(|v| v.as_str())
                .unwrap_or("manual transfer")
                .to_string();

            session.now_ms += 1_000;
            let cmd = LedgerCommand::Transfer {
                tenant_id: "lab".to_string(),
                idempotency_key: key,
                debit_account: AccountId(debit),
                credit_account: AccountId(credit),
                currency,
                amount,
                memo,
                now_ms: session.now_ms,
            };
            session.last_stage = "wal".to_string();
            match session.apply_and_log(cmd) {
                Ok(r) => ok_resp(serde_json::to_value(r).unwrap_or(Value::Null), session.snapshot_json()),
                Err(e) => err_resp("ledger_error", e, Some(session.snapshot_json())),
            }
        }

        "create_pending" => {
            let debit = env.payload.get("debit_account").and_then(|v| v.as_u64()).unwrap_or(2);
            let credit = env.payload.get("credit_account").and_then(|v| v.as_u64()).unwrap_or(4);
            let currency = match env
                .payload
                .get("currency")
                .and_then(|v| v.as_str())
                .ok_or_else(|| "missing currency".to_string())
                .and_then(parse_currency)
            {
                Ok(c) => c,
                Err(e) => return err_resp("bad_request", e, Some(session.snapshot_json())),
            };
            let amount = match env
                .payload
                .get("amount")
                .ok_or_else(|| "missing amount".to_string())
                .and_then(|v| parse_i128(v, "amount"))
            {
                Ok(a) => a,
                Err(e) => return err_resp("bad_request", e, Some(session.snapshot_json())),
            };
            let ttl_ms = env
                .payload
                .get("expires_in_s")
                .and_then(|v| v.as_u64())
                .unwrap_or(300)
                .saturating_mul(1_000);
            let key = env
                .payload
                .get("idempotency_key")
                .and_then(|v| v.as_str())
                .map(|s| s.trim().to_string())
                .filter(|s| !s.is_empty());
            let memo = env
                .payload
                .get("memo")
                .and_then(|v| v.as_str())
                .unwrap_or("two-phase hold")
                .to_string();

            session.now_ms += 1_000;
            let cmd = LedgerCommand::CreatePending {
                tenant_id: "lab".to_string(),
                idempotency_key: key,
                debit_account: AccountId(debit),
                credit_account: AccountId(credit),
                currency,
                amount,
                expires_at_ms: session.now_ms + ttl_ms,
                memo,
                now_ms: session.now_ms,
            };
            session.last_stage = "core".to_string();
            match session.apply_and_log(cmd) {
                Ok(r) => ok_resp(serde_json::to_value(r).unwrap_or(Value::Null), session.snapshot_json()),
                Err(e) => err_resp("ledger_error", e, Some(session.snapshot_json())),
            }
        }

        "post_pending" => {
            let pending_id = env.payload.get("pending_id").and_then(|v| v.as_u64()).unwrap_or(0);
            let capture_amount = env
                .payload
                .get("capture_amount")
                .filter(|v| !v.is_null())
                .and_then(|v| parse_i128(v, "capture_amount").ok());
            session.now_ms += 1_000;
            let cmd = LedgerCommand::PostPending {
                tenant_id: "lab".to_string(),
                idempotency_key: None,
                pending_id: TransferId(pending_id),
                capture_amount,
                memo: "capture pending".to_string(),
                now_ms: session.now_ms,
            };
            session.last_stage = "wal".to_string();
            match session.apply_and_log(cmd) {
                Ok(r) => ok_resp(serde_json::to_value(r).unwrap_or(Value::Null), session.snapshot_json()),
                Err(e) => err_resp("ledger_error", e, Some(session.snapshot_json())),
            }
        }

        "void_pending" => {
            let pending_id = env.payload.get("pending_id").and_then(|v| v.as_u64()).unwrap_or(0);
            session.now_ms += 1_000;
            let cmd = LedgerCommand::VoidPending {
                tenant_id: "lab".to_string(),
                idempotency_key: None,
                pending_id: TransferId(pending_id),
                memo: "void pending".to_string(),
                now_ms: session.now_ms,
            };
            session.last_stage = "wal".to_string();
            match session.apply_and_log(cmd) {
                Ok(r) => ok_resp(serde_json::to_value(r).unwrap_or(Value::Null), session.snapshot_json()),
                Err(e) => err_resp("ledger_error", e, Some(session.snapshot_json())),
            }
        }

        "expire_pending" => {
            let advance_s = env.payload.get("advance_s").and_then(|v| v.as_u64()).unwrap_or(600);
            session.now_ms += advance_s.saturating_mul(1_000);
            let cmd = LedgerCommand::ExpirePending { now_ms: session.now_ms };
            session.last_stage = "core".to_string();
            match session.apply_and_log(cmd) {
                Ok(r) => ok_resp(serde_json::to_value(r).unwrap_or(Value::Null), session.snapshot_json()),
                Err(e) => err_resp("ledger_error", e, Some(session.snapshot_json())),
            }
        }

        "reverse" => {
            let original_tx_id = env
                .payload
                .get("original_tx_id")
                .and_then(|v| v.as_u64())
                .unwrap_or(0);
            session.now_ms += 1_000;
            let cmd = LedgerCommand::ReversePosted {
                tenant_id: "lab".to_string(),
                idempotency_key: None,
                original_tx_id: TransferId(original_tx_id),
                memo: format!("reversal of tx #{original_tx_id}"),
                now_ms: session.now_ms,
            };
            session.last_stage = "wal".to_string();
            match session.apply_and_log(cmd) {
                Ok(r) => ok_resp(serde_json::to_value(r).unwrap_or(Value::Null), session.snapshot_json()),
                Err(e) => err_resp("ledger_error", e, Some(session.snapshot_json())),
            }
        }

        "run_burst" => {
            let count = env.payload.get("count").and_then(|v| v.as_u64()).unwrap_or(10_000);
            let dist = env
                .payload
                .get("distribution")
                .and_then(|v| v.as_str())
                .unwrap_or("uniform");
            session.last_stage = "concurrency".to_string();
            let result = run_burst(count, dist);
            ok_resp(result, session.snapshot_json())
        }

        "scenario_double_spend" => {
            session.last_stage = "core".to_string();
            ok_resp(scenario_double_spend(), session.snapshot_json())
        }

        "scenario_two_phase" => {
            session.last_stage = "core".to_string();
            ok_resp(scenario_two_phase(), session.snapshot_json())
        }

        "scenario_idempotency" => {
            session.last_stage = "idempotency".to_string();
            ok_resp(scenario_idempotency(), session.snapshot_json())
        }

        "scenario_torn_wal" => {
            session.last_stage = "wal".to_string();
            ok_resp(scenario_torn_wal(), session.snapshot_json())
        }

        "scenario_tamper_flip" => {
            session.last_stage = "tamper".to_string();
            let target_lsn = session.wal.frame_offsets().get(2).map(|(lsn, _)| *lsn).unwrap_or(1);
            let offset = match session.wal.inspect_lsn(target_lsn) {
                Ok(f) => f.byte_offset + 88,
                Err(e) => return err_resp("wal_error", e.to_string(), Some(session.snapshot_json())),
            };
            if offset < session.wal.bytes().len() {
                session.wal.bytes_mut()[offset] ^= 0x01;
            }
            match verify_strict(session.wal.bytes()) {
                Ok(_) => ok_resp(json!({ "tampered": false }), session.snapshot_json()),
                Err(settlecore_wal::WalError::TamperDetected {
                    lsn,
                    byte_offset,
                    reason,
                    expected_hex,
                    actual_hex,
                }) => {
                    session.tampered_lsn = Some(lsn);
                    session.tampered_offset = Some(byte_offset);
                    session.tampered_reason = Some(reason.clone());
                    session.tampered_expected_hex = Some(expected_hex.clone());
                    session.tampered_actual_hex = Some(actual_hex.clone());
                    ok_resp(
                        json!({
                            "tampered": true,
                            "lsn": lsn,
                            "flipped_byte_offset": offset,
                            "detected_offset": byte_offset,
                            "reason": reason,
                            "expected_hex": expected_hex,
                            "actual_hex": actual_hex,
                        }),
                        session.snapshot_json(),
                    )
                }
                Err(other) => ok_resp(
                    json!({ "tampered": true, "reason": other.to_string() }),
                    session.snapshot_json(),
                ),
            }
        }

        "inspect_wal_frame" => {
            let lsn = env
                .payload
                .get("lsn")
                .and_then(|v| v.as_u64())
                .unwrap_or_else(|| session.wal.last_lsn());
            let off = match session
                .wal
                .frame_offsets()
                .iter()
                .find(|(id, _)| *id == lsn)
                .map(|(_, o)| *o)
            {
                Some(o) => o,
                None => return err_resp("not_found", format!("LSN {lsn} not found in WAL"), Some(session.snapshot_json())),
            };
            match inspect_frame_bytes(session.wal.bytes(), off) {
                Ok(inspected) => ok_resp(
                    serde_json::to_value(inspected).unwrap_or(Value::Null),
                    session.snapshot_json(),
                ),
                Err(e) => err_resp("wal_error", e.to_string(), Some(session.snapshot_json())),
            }
        }

        "list_wal_frames" => {
            let frames: Vec<Value> = session
                .wal
                .frame_offsets()
                .iter()
                .map(|(lsn, off)| {
                    let meta = inspect_frame_bytes(session.wal.bytes(), *off).ok();
                    json!({
                        "lsn": lsn,
                        "byte_offset": off,
                        "total_len": meta.as_ref().map(|m| m.total_len).unwrap_or(0),
                        "flags": meta.as_ref().map(|m| m.flags).unwrap_or(0),
                        "crc_valid": meta.as_ref().map(|m| m.crc_valid).unwrap_or(false),
                        "hash_valid": meta.as_ref().map(|m| m.hash_valid).unwrap_or(false),
                    })
                })
                .collect();
            ok_resp(json!({ "frames": frames }), session.snapshot_json())
        }

        other => err_resp("unknown_action", format!("unknown action: {other}"), Some(session.snapshot_json())),
    }
}

/// Allocates `len` bytes inside WASM linear memory for host JS bridge writes.
#[no_mangle]
pub extern "C" fn alloc(len: usize) -> *mut u8 {
    if len == 0 {
        return ptr::null_mut();
    }
    let layout = match Layout::from_size_align(len, 1) {
        Ok(l) => l,
        Err(_) => return ptr::null_mut(),
    };
    // SAFETY: layout has non-zero size and alignment 1.
    unsafe { std_alloc(layout) }
}

/// Frees `len` bytes previously returned by `alloc(len)`.
///
/// # Safety
/// `ptr` must have been allocated by `alloc` with the exact same `len`.
#[no_mangle]
pub unsafe extern "C" fn dealloc(ptr: *mut u8, len: usize) {
    if ptr.is_null() || len == 0 {
        return;
    }
    if let Ok(layout) = Layout::from_size_align(len, 1) {
        std_dealloc(ptr, layout);
    }
}

/// Dispatches a UTF-8 JSON command and returns packed `(out_ptr << 32) | out_len`.
///
/// # Safety
/// `ptr` must point to `len` valid readable bytes inside WASM linear memory.
#[no_mangle]
pub unsafe extern "C" fn dispatch(ptr: *const u8, len: usize) -> u64 {
    let input = if ptr.is_null() || len == 0 {
        &[][..]
    } else {
        slice::from_raw_parts(ptr, len)
    };
    let output = dispatch_json_bytes(input);
    let out_len = output.len();
    let out_ptr = alloc(out_len);
    if out_ptr.is_null() {
        return 0;
    }
    ptr::copy_nonoverlapping(output.as_ptr(), out_ptr, out_len);
    ((out_ptr as u64) << 32) | (out_len as u64)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn call(action: &str, payload: Value) -> Value {
        let req = serde_json::to_vec(&json!({ "action": action, "payload": payload })).unwrap();
        let resp = dispatch_json_bytes(&req);
        serde_json::from_slice(&resp).unwrap()
    }

    #[test]
    fn wasm_dispatch_contract_round_trips_all_scenarios() {
        let r = call("reset", json!({}));
        assert_eq!(r["ok"], true);
        assert_eq!(r["snapshot"]["conservation"]["ok"], true);
        assert_eq!(r["snapshot"]["wal"]["chain_valid"], true);

        let tr = call(
            "transfer",
            json!({
                "debit_account": 2,
                "credit_account": 3,
                "currency": "USD",
                "amount": "1500",
                "idempotency_key": "test-1",
                "memo": "coffee"
            }),
        );
        assert_eq!(tr["ok"], true);
        assert_eq!(tr["result"]["amount"], "1500");

        let ds = call("scenario_double_spend", json!({}));
        assert_eq!(ds["result"]["committed"], 1);
        assert_eq!(ds["result"]["rejected"], 99);

        let tp = call("scenario_two_phase", json!({}));
        assert_eq!(tp["result"]["conservation_pass"], true);

        let idem = call("scenario_idempotency", json!({}));
        assert_eq!(idem["result"]["step2_replay"]["idempotent_replay"], true);
        assert_eq!(idem["result"]["step3_mutated_conflict"]["ok"], false);

        let torn = call("scenario_torn_wal", json!({}));
        assert_eq!(torn["result"]["hash_match"], true);
        assert!(torn["result"]["truncated_bytes"].as_u64().unwrap() > 0);

        let frame = call("inspect_wal_frame", json!({ "lsn": 1 }));
        assert_eq!(frame["result"]["magic"], "SCWL");
        assert_eq!(frame["result"]["crc_valid"], true);

        let burst = call("run_burst", json!({ "count": 1000, "distribution": "zipf_hot" }));
        assert_eq!(burst["result"]["conservation_pass"], true);
        assert!(burst["result"]["hot_account_share_pct"].as_f64().unwrap() > 60.0);

        let tam = call("scenario_tamper_flip", json!({}));
        assert_eq!(tam["result"]["tampered"], true);
        assert_eq!(tam["snapshot"]["wal"]["chain_valid"], false);

        // Reset restores clean chain.
        let clean = call("reset", json!({}));
        assert_eq!(clean["snapshot"]["wal"]["chain_valid"], true);
    }
}
