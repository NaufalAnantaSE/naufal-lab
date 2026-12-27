use std::collections::BTreeMap;

use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};

use crate::error::LedgerError;
use crate::serde_i128::{i128_str, opt_i128_str};
use crate::types::{
    Account, AccountId, AccountKind, Currency, JournalEntry, JournalKind, Posting, PostingSide,
    TransferId, TransferRecord, TransferStatus,
};

pub use crate::types::TransferStatus as Status;

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(tag = "cmd", rename_all = "snake_case")]
pub enum LedgerCommand {
    CreateAccount {
        id: AccountId,
        label: String,
        currency: Currency,
        kind: AccountKind,
        allow_negative: bool,
    },
    SetAccountFrozen {
        id: AccountId,
        frozen: bool,
    },
    Transfer {
        tenant_id: String,
        idempotency_key: Option<String>,
        debit_account: AccountId,
        credit_account: AccountId,
        currency: Currency,
        #[serde(with = "i128_str")]
        amount: i128,
        memo: String,
        now_ms: u64,
    },
    CreatePending {
        tenant_id: String,
        idempotency_key: Option<String>,
        debit_account: AccountId,
        credit_account: AccountId,
        currency: Currency,
        #[serde(with = "i128_str")]
        amount: i128,
        expires_at_ms: u64,
        memo: String,
        now_ms: u64,
    },
    PostPending {
        tenant_id: String,
        idempotency_key: Option<String>,
        pending_id: TransferId,
        #[serde(default, with = "opt_i128_str")]
        capture_amount: Option<i128>,
        memo: String,
        now_ms: u64,
    },
    VoidPending {
        tenant_id: String,
        idempotency_key: Option<String>,
        pending_id: TransferId,
        memo: String,
        now_ms: u64,
    },
    ExpirePending {
        now_ms: u64,
    },
    ReversePosted {
        tenant_id: String,
        idempotency_key: Option<String>,
        original_tx_id: TransferId,
        memo: String,
        now_ms: u64,
    },
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct Receipt {
    pub tx_id: Option<TransferId>,
    pub lsn: u64,
    pub status: String,
    pub idempotent_replay: bool,
    pub expired_count: usize,
    #[serde(with = "i128_str")]
    pub amount: i128,
    #[serde(with = "i128_str")]
    pub released_amount: i128,
    pub currency: Option<Currency>,
    pub state_hash_hex: String,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
struct IdempotencyEntry {
    payload_hash: [u8; 32],
    receipt: Receipt,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct CurrencyTotals {
    pub currency: Currency,
    #[serde(with = "i128_str")]
    pub debits_posted: i128,
    #[serde(with = "i128_str")]
    pub credits_posted: i128,
    #[serde(with = "i128_str")]
    pub debits_pending: i128,
    #[serde(with = "i128_str")]
    pub credits_pending: i128,
    pub balanced_posted: bool,
    pub balanced_pending: bool,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct VerificationReport {
    pub ok: bool,
    pub currencies: Vec<CurrencyTotals>,
    pub negative_account_violations: Vec<AccountId>,
    pub journal_balanced: bool,
    pub total_accounts: usize,
    pub total_journal_entries: usize,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Ledger {
    accounts: BTreeMap<AccountId, Account>,
    transfers: BTreeMap<TransferId, TransferRecord>,
    journal: Vec<JournalEntry>,
    idempotency: BTreeMap<String, IdempotencyEntry>,
    next_tx_id: u64,
    next_lsn: u64,
    keep_full_journal: bool,
    journal_cap: usize,
}

impl Default for Ledger {
    fn default() -> Self {
        Self::new()
    }
}

impl Ledger {
    pub fn new() -> Self {
        Self {
            accounts: BTreeMap::new(),
            transfers: BTreeMap::new(),
            journal: Vec::new(),
            idempotency: BTreeMap::new(),
            next_tx_id: 1,
            next_lsn: 1,
            keep_full_journal: true,
            journal_cap: usize::MAX,
        }
    }

    /// Creates a ledger with bounded in-memory journal retention (useful for 50k+ tx bursts).
    /// Account totals and double-entry invariants remain exact regardless of retention cap.
    pub fn with_journal_cap(journal_cap: usize) -> Self {
        Self {
            keep_full_journal: false,
            journal_cap,
            ..Self::new()
        }
    }

    pub fn accounts(&self) -> &BTreeMap<AccountId, Account> {
        &self.accounts
    }

    pub fn account(&self, id: AccountId) -> Option<&Account> {
        self.accounts.get(&id)
    }

    pub fn transfers(&self) -> &BTreeMap<TransferId, TransferRecord> {
        &self.transfers
    }

    pub fn transfer_record(&self, id: TransferId) -> Option<&TransferRecord> {
        self.transfers.get(&id)
    }

    pub fn journal(&self) -> &[JournalEntry] {
        &self.journal
    }

    pub fn last_lsn(&self) -> u64 {
        self.next_lsn.saturating_sub(1)
    }

    pub fn next_lsn(&self) -> u64 {
        self.next_lsn
    }

    pub fn apply(&mut self, cmd: LedgerCommand) -> Result<Receipt, LedgerError> {
        self.apply_inner(cmd, true)
    }

    /// Fast-path command execution skipping SHA-256 `state_hash()` computation on every call.
    /// Ideal for high-throughput bursts; callers can still call `state_hash()` and `verify_conservation()` afterward.
    pub fn apply_fast(&mut self, cmd: LedgerCommand) -> Result<Receipt, LedgerError> {
        self.apply_inner(cmd, false)
    }

    fn apply_inner(
        &mut self,
        cmd: LedgerCommand,
        compute_hash: bool,
    ) -> Result<Receipt, LedgerError> {
        match cmd {
            LedgerCommand::CreateAccount {
                id,
                label,
                currency,
                kind,
                allow_negative,
            } => {
                if self.accounts.contains_key(&id) {
                    return Err(LedgerError::AccountAlreadyExists(id));
                }
                self.accounts
                    .insert(id, Account::new(id, label, currency, kind, allow_negative));
                let lsn = self.alloc_lsn()?;
                Ok(self.make_receipt(None, lsn, "account_created", false, 0, 0, 0, Some(currency), compute_hash))
            }

            LedgerCommand::SetAccountFrozen { id, frozen } => {
                let acc = self
                    .accounts
                    .get_mut(&id)
                    .ok_or(LedgerError::AccountNotFound(id))?;
                acc.frozen = frozen;
                let currency = acc.currency;
                let lsn = self.alloc_lsn()?;
                Ok(self.make_receipt(
                    None,
                    lsn,
                    if frozen { "account_frozen" } else { "account_unfrozen" },
                    false,
                    0,
                    0,
                    0,
                    Some(currency),
                    compute_hash,
                ))
            }

            LedgerCommand::Transfer {
                ref tenant_id,
                ref idempotency_key,
                debit_account,
                credit_account,
                currency,
                amount,
                ref memo,
                now_ms,
            } => {
                let payload_hash = hash_command(&cmd);
                if let Some(key) = idempotency_key.as_deref() {
                    if let Some(replay) = self.check_idempotency(tenant_id, key, payload_hash)? {
                        return Ok(replay);
                    }
                }

                self.validate_transfer_accounts(debit_account, credit_account, currency, amount)?;
                self.ensure_sufficient_available(debit_account, amount)?;

                let tx_id = self.alloc_tx_id()?;
                let lsn = self.alloc_lsn()?;

                self.apply_posted_posting(debit_account, credit_account, amount)?;

                let entry = JournalEntry {
                    tx_id,
                    lsn,
                    timestamp_ms: now_ms,
                    kind: JournalKind::SinglePhaseTransfer,
                    currency,
                    postings: vec![
                        Posting {
                            account_id: debit_account,
                            side: PostingSide::Debit,
                            amount,
                            currency,
                        },
                        Posting {
                            account_id: credit_account,
                            side: PostingSide::Credit,
                            amount,
                            currency,
                        },
                    ],
                    amount,
                    memo: memo.clone(),
                    idempotency_key: idempotency_key.clone(),
                    pending_ref_id: None,
                    reverses_tx_id: None,
                };
                self.assert_entry_balanced(&entry)?;
                self.push_journal(entry);

                self.transfers.insert(
                    tx_id,
                    TransferRecord {
                        id: tx_id,
                        debit_account,
                        credit_account,
                        currency,
                        amount,
                        captured_amount: amount,
                        status: TransferStatus::Posted,
                        created_at_ms: now_ms,
                        expires_at_ms: None,
                        memo: memo.clone(),
                        reverses_tx_id: None,
                    },
                );

                let receipt = self.make_receipt(
                    Some(tx_id),
                    lsn,
                    "posted",
                    false,
                    0,
                    amount,
                    0,
                    Some(currency),
                    compute_hash,
                );
                if let Some(key) = idempotency_key.as_deref() {
                    self.store_idempotency(tenant_id, key, payload_hash, receipt.clone());
                }
                Ok(receipt)
            }

            LedgerCommand::CreatePending {
                ref tenant_id,
                ref idempotency_key,
                debit_account,
                credit_account,
                currency,
                amount,
                expires_at_ms,
                ref memo,
                now_ms,
            } => {
                let payload_hash = hash_command(&cmd);
                if let Some(key) = idempotency_key.as_deref() {
                    if let Some(replay) = self.check_idempotency(tenant_id, key, payload_hash)? {
                        return Ok(replay);
                    }
                }

                self.validate_transfer_accounts(debit_account, credit_account, currency, amount)?;
                self.ensure_sufficient_available(debit_account, amount)?;

                let tx_id = self.alloc_tx_id()?;
                let lsn = self.alloc_lsn()?;

                {
                    let d = self
                        .accounts
                        .get_mut(&debit_account)
                        .ok_or(LedgerError::AccountNotFound(debit_account))?;
                    d.debits_pending = d.debits_pending.checked_add(amount).ok_or_else(|| {
                        LedgerError::ArithmeticOverflow {
                            context: format!("debits_pending on account {debit_account}"),
                        }
                    })?;
                }
                {
                    let c = self
                        .accounts
                        .get_mut(&credit_account)
                        .ok_or(LedgerError::AccountNotFound(credit_account))?;
                    c.credits_pending = c.credits_pending.checked_add(amount).ok_or_else(|| {
                        LedgerError::ArithmeticOverflow {
                            context: format!("credits_pending on account {credit_account}"),
                        }
                    })?;
                }

                let entry = JournalEntry {
                    tx_id,
                    lsn,
                    timestamp_ms: now_ms,
                    kind: JournalKind::PendingHold,
                    currency,
                    postings: vec![
                        Posting {
                            account_id: debit_account,
                            side: PostingSide::Debit,
                            amount,
                            currency,
                        },
                        Posting {
                            account_id: credit_account,
                            side: PostingSide::Credit,
                            amount,
                            currency,
                        },
                    ],
                    amount,
                    memo: memo.clone(),
                    idempotency_key: idempotency_key.clone(),
                    pending_ref_id: Some(tx_id),
                    reverses_tx_id: None,
                };
                self.assert_entry_balanced(&entry)?;
                self.push_journal(entry);

                self.transfers.insert(
                    tx_id,
                    TransferRecord {
                        id: tx_id,
                        debit_account,
                        credit_account,
                        currency,
                        amount,
                        captured_amount: 0,
                        status: TransferStatus::Pending,
                        created_at_ms: now_ms,
                        expires_at_ms: Some(expires_at_ms),
                        memo: memo.clone(),
                        reverses_tx_id: None,
                    },
                );

                let receipt = self.make_receipt(
                    Some(tx_id),
                    lsn,
                    "pending",
                    false,
                    0,
                    amount,
                    0,
                    Some(currency),
                    compute_hash,
                );
                if let Some(key) = idempotency_key.as_deref() {
                    self.store_idempotency(tenant_id, key, payload_hash, receipt.clone());
                }
                Ok(receipt)
            }

            LedgerCommand::PostPending {
                ref tenant_id,
                ref idempotency_key,
                pending_id,
                capture_amount,
                ref memo,
                now_ms,
            } => {
                let payload_hash = hash_command(&cmd);
                if let Some(key) = idempotency_key.as_deref() {
                    if let Some(replay) = self.check_idempotency(tenant_id, key, payload_hash)? {
                        return Ok(replay);
                    }
                }

                let rec = self
                    .transfers
                    .get(&pending_id)
                    .cloned()
                    .ok_or(LedgerError::TransferNotFound(pending_id))?;

                if rec.status != TransferStatus::Pending {
                    return Err(LedgerError::InvalidTransferState {
                        transfer: pending_id,
                        expected: "pending",
                        actual: rec.status.as_str(),
                    });
                }

                if let Some(exp) = rec.expires_at_ms {
                    if now_ms >= exp {
                        return Err(LedgerError::PendingExpired {
                            transfer: pending_id,
                            expires_at_ms: exp,
                            now_ms,
                        });
                    }
                }

                let capture = capture_amount.unwrap_or(rec.amount);
                if capture <= 0 {
                    return Err(LedgerError::NonPositiveAmount(capture));
                }
                if capture > rec.amount {
                    return Err(LedgerError::CaptureExceedsPending {
                        transfer: pending_id,
                        capture,
                        pending: rec.amount,
                    });
                }
                let released = rec.amount.checked_sub(capture).ok_or_else(|| {
                    LedgerError::ArithmeticOverflow {
                        context: "pending release calculation".to_string(),
                    }
                })?;

                self.release_pending_buckets(rec.debit_account, rec.credit_account, rec.amount)?;
                self.apply_posted_posting(rec.debit_account, rec.credit_account, capture)?;

                let tx_id = self.alloc_tx_id()?;
                let lsn = self.alloc_lsn()?;

                if let Some(mut_rec) = self.transfers.get_mut(&pending_id) {
                    mut_rec.status = TransferStatus::Posted;
                    mut_rec.captured_amount = capture;
                }

                let entry = JournalEntry {
                    tx_id,
                    lsn,
                    timestamp_ms: now_ms,
                    kind: JournalKind::PendingPosted,
                    currency: rec.currency,
                    postings: vec![
                        Posting {
                            account_id: rec.debit_account,
                            side: PostingSide::Debit,
                            amount: capture,
                            currency: rec.currency,
                        },
                        Posting {
                            account_id: rec.credit_account,
                            side: PostingSide::Credit,
                            amount: capture,
                            currency: rec.currency,
                        },
                    ],
                    amount: capture,
                    memo: memo.clone(),
                    idempotency_key: idempotency_key.clone(),
                    pending_ref_id: Some(pending_id),
                    reverses_tx_id: None,
                };
                self.assert_entry_balanced(&entry)?;
                self.push_journal(entry);

                let receipt = self.make_receipt(
                    Some(tx_id),
                    lsn,
                    "posted",
                    false,
                    0,
                    capture,
                    released,
                    Some(rec.currency),
                    compute_hash,
                );
                if let Some(key) = idempotency_key.as_deref() {
                    self.store_idempotency(tenant_id, key, payload_hash, receipt.clone());
                }
                Ok(receipt)
            }

            LedgerCommand::VoidPending {
                ref tenant_id,
                ref idempotency_key,
                pending_id,
                ref memo,
                now_ms,
            } => {
                let payload_hash = hash_command(&cmd);
                if let Some(key) = idempotency_key.as_deref() {
                    if let Some(replay) = self.check_idempotency(tenant_id, key, payload_hash)? {
                        return Ok(replay);
                    }
                }

                let rec = self
                    .transfers
                    .get(&pending_id)
                    .cloned()
                    .ok_or(LedgerError::TransferNotFound(pending_id))?;

                if rec.status != TransferStatus::Pending {
                    return Err(LedgerError::InvalidTransferState {
                        transfer: pending_id,
                        expected: "pending",
                        actual: rec.status.as_str(),
                    });
                }

                self.release_pending_buckets(rec.debit_account, rec.credit_account, rec.amount)?;

                let tx_id = self.alloc_tx_id()?;
                let lsn = self.alloc_lsn()?;

                if let Some(mut_rec) = self.transfers.get_mut(&pending_id) {
                    mut_rec.status = TransferStatus::Voided;
                }

                let entry = JournalEntry {
                    tx_id,
                    lsn,
                    timestamp_ms: now_ms,
                    kind: JournalKind::PendingVoided,
                    currency: rec.currency,
                    postings: vec![
                        Posting {
                            account_id: rec.credit_account,
                            side: PostingSide::Debit,
                            amount: rec.amount,
                            currency: rec.currency,
                        },
                        Posting {
                            account_id: rec.debit_account,
                            side: PostingSide::Credit,
                            amount: rec.amount,
                            currency: rec.currency,
                        },
                    ],
                    amount: rec.amount,
                    memo: memo.clone(),
                    idempotency_key: idempotency_key.clone(),
                    pending_ref_id: Some(pending_id),
                    reverses_tx_id: None,
                };
                self.assert_entry_balanced(&entry)?;
                self.push_journal(entry);

                let receipt = self.make_receipt(
                    Some(tx_id),
                    lsn,
                    "voided",
                    false,
                    0,
                    0,
                    rec.amount,
                    Some(rec.currency),
                    compute_hash,
                );
                if let Some(key) = idempotency_key.as_deref() {
                    self.store_idempotency(tenant_id, key, payload_hash, receipt.clone());
                }
                Ok(receipt)
            }

            LedgerCommand::ExpirePending { now_ms } => {
                let expired_ids: Vec<TransferId> = self
                    .transfers
                    .values()
                    .filter(|r| {
                        r.status == TransferStatus::Pending
                            && r.expires_at_ms.is_some_and(|exp| now_ms >= exp)
                    })
                    .map(|r| r.id)
                    .collect();

                let mut last_lsn = self.last_lsn();
                let mut total_released: i128 = 0;

                for pid in &expired_ids {
                    let rec = match self.transfers.get(pid).cloned() {
                        Some(r) => r,
                        None => continue,
                    };
                    self.release_pending_buckets(
                        rec.debit_account,
                        rec.credit_account,
                        rec.amount,
                    )?;
                    if let Some(mut_rec) = self.transfers.get_mut(pid) {
                        mut_rec.status = TransferStatus::Expired;
                    }
                    let tx_id = self.alloc_tx_id()?;
                    last_lsn = self.alloc_lsn()?;
                    total_released = total_released.checked_add(rec.amount).ok_or_else(|| {
                        LedgerError::ArithmeticOverflow {
                            context: "expire total_released overflow".to_string(),
                        }
                    })?;

                    let entry = JournalEntry {
                        tx_id,
                        lsn: last_lsn,
                        timestamp_ms: now_ms,
                        kind: JournalKind::PendingExpired,
                        currency: rec.currency,
                        postings: vec![
                            Posting {
                                account_id: rec.credit_account,
                                side: PostingSide::Debit,
                                amount: rec.amount,
                                currency: rec.currency,
                            },
                            Posting {
                                account_id: rec.debit_account,
                                side: PostingSide::Credit,
                                amount: rec.amount,
                                currency: rec.currency,
                            },
                        ],
                        amount: rec.amount,
                        memo: format!("expired pending hold #{pid}"),
                        idempotency_key: None,
                        pending_ref_id: Some(*pid),
                        reverses_tx_id: None,
                    };
                    self.assert_entry_balanced(&entry)?;
                    self.push_journal(entry);
                }

                Ok(self.make_receipt(
                    None,
                    last_lsn,
                    "expired",
                    false,
                    expired_ids.len(),
                    0,
                    total_released,
                    None,
                    compute_hash,
                ))
            }

            LedgerCommand::ReversePosted {
                ref tenant_id,
                ref idempotency_key,
                original_tx_id,
                ref memo,
                now_ms,
            } => {
                let payload_hash = hash_command(&cmd);
                if let Some(key) = idempotency_key.as_deref() {
                    if let Some(replay) = self.check_idempotency(tenant_id, key, payload_hash)? {
                        return Ok(replay);
                    }
                }

                let orig = self
                    .transfers
                    .get(&original_tx_id)
                    .cloned()
                    .ok_or(LedgerError::TransferNotFound(original_tx_id))?;

                if orig.reverses_tx_id.is_some() {
                    return Err(LedgerError::InvalidTransferState {
                        transfer: original_tx_id,
                        expected: "original posted transfer",
                        actual: "reversal entry",
                    });
                }

                if orig.status != TransferStatus::Posted {
                    return Err(LedgerError::InvalidTransferState {
                        transfer: original_tx_id,
                        expected: "posted",
                        actual: orig.status.as_str(),
                    });
                }

                let rev_amount = orig.captured_amount;
                self.validate_transfer_accounts(
                    orig.credit_account,
                    orig.debit_account,
                    orig.currency,
                    rev_amount,
                )?;
                self.ensure_sufficient_available(orig.credit_account, rev_amount)?;

                let tx_id = self.alloc_tx_id()?;
                let lsn = self.alloc_lsn()?;

                self.apply_posted_posting(orig.credit_account, orig.debit_account, rev_amount)?;

                if let Some(mut_orig) = self.transfers.get_mut(&original_tx_id) {
                    mut_orig.status = TransferStatus::Reversed;
                }

                self.transfers.insert(
                    tx_id,
                    TransferRecord {
                        id: tx_id,
                        debit_account: orig.credit_account,
                        credit_account: orig.debit_account,
                        currency: orig.currency,
                        amount: rev_amount,
                        captured_amount: rev_amount,
                        status: TransferStatus::Posted,
                        created_at_ms: now_ms,
                        expires_at_ms: None,
                        memo: memo.clone(),
                        reverses_tx_id: Some(original_tx_id),
                    },
                );

                let entry = JournalEntry {
                    tx_id,
                    lsn,
                    timestamp_ms: now_ms,
                    kind: JournalKind::Reversal,
                    currency: orig.currency,
                    postings: vec![
                        Posting {
                            account_id: orig.credit_account,
                            side: PostingSide::Debit,
                            amount: rev_amount,
                            currency: orig.currency,
                        },
                        Posting {
                            account_id: orig.debit_account,
                            side: PostingSide::Credit,
                            amount: rev_amount,
                            currency: orig.currency,
                        },
                    ],
                    amount: rev_amount,
                    memo: memo.clone(),
                    idempotency_key: idempotency_key.clone(),
                    pending_ref_id: None,
                    reverses_tx_id: Some(original_tx_id),
                };
                self.assert_entry_balanced(&entry)?;
                self.push_journal(entry);

                let receipt = self.make_receipt(
                    Some(tx_id),
                    lsn,
                    "reversed",
                    false,
                    0,
                    rev_amount,
                    0,
                    Some(orig.currency),
                    compute_hash,
                );
                if let Some(key) = idempotency_key.as_deref() {
                    self.store_idempotency(tenant_id, key, payload_hash, receipt.clone());
                }
                Ok(receipt)
            }
        }
    }

    /// Mathematically verifies double-entry conservation (`Σ debits == Σ credits` per currency),
    /// non-negative available balances on non-contra accounts, and every retained journal entry.
    pub fn verify_conservation(&self) -> VerificationReport {
        let mut by_currency: BTreeMap<Currency, (i128, i128, i128, i128)> = BTreeMap::new();
        let mut negative_account_violations = Vec::new();

        for acc in self.accounts.values() {
            let entry = by_currency.entry(acc.currency).or_insert((0, 0, 0, 0));
            entry.0 = entry.0.saturating_add(acc.debits_posted);
            entry.1 = entry.1.saturating_add(acc.credits_posted);
            entry.2 = entry.2.saturating_add(acc.debits_pending);
            entry.3 = entry.3.saturating_add(acc.credits_pending);

            if !acc.allow_negative {
                match acc.available_balance() {
                    Ok(avail) if avail < 0 => negative_account_violations.push(acc.id),
                    Err(_) => negative_account_violations.push(acc.id),
                    _ => {}
                }
            }
        }

        let mut currencies = Vec::with_capacity(by_currency.len());
        let mut all_balanced = true;
        for (currency, (dp, cp, dpend, cpend)) in by_currency {
            let balanced_posted = dp == cp;
            let balanced_pending = dpend == cpend;
            if !balanced_posted || !balanced_pending {
                all_balanced = false;
            }
            currencies.push(CurrencyTotals {
                currency,
                debits_posted: dp,
                credits_posted: cp,
                debits_pending: dpend,
                credits_pending: cpend,
                balanced_posted,
                balanced_pending,
            });
        }

        let journal_balanced = self.journal.iter().all(|entry| {
            let mut d: i128 = 0;
            let mut c: i128 = 0;
            for p in &entry.postings {
                if p.currency != entry.currency {
                    return false;
                }
                match p.side {
                    PostingSide::Debit => d = d.saturating_add(p.amount),
                    PostingSide::Credit => c = c.saturating_add(p.amount),
                }
            }
            d == c
        });

        let ok = all_balanced && journal_balanced && negative_account_violations.is_empty();
        VerificationReport {
            ok,
            currencies,
            negative_account_violations,
            journal_balanced,
            total_accounts: self.accounts.len(),
            total_journal_entries: self.journal.len(),
        }
    }

    /// Canonical SHA-256 digest of ledger state (used to prove snapshot + WAL replay equivalence).
    pub fn state_hash(&self) -> [u8; 32] {
        let mut hasher = Sha256::new();
        hasher.update(self.next_tx_id.to_le_bytes());
        hasher.update(self.next_lsn.to_le_bytes());
        hasher.update((self.accounts.len() as u64).to_le_bytes());

        for acc in self.accounts.values() {
            hasher.update(acc.id.0.to_le_bytes());
            hasher.update([acc.currency as u8, acc.kind as u8, acc.allow_negative as u8, acc.frozen as u8]);
            hasher.update(acc.debits_pending.to_le_bytes());
            hasher.update(acc.debits_posted.to_le_bytes());
            hasher.update(acc.credits_pending.to_le_bytes());
            hasher.update(acc.credits_posted.to_le_bytes());
        }

        hasher.update((self.transfers.len() as u64).to_le_bytes());
        for tr in self.transfers.values() {
            hasher.update(tr.id.0.to_le_bytes());
            hasher.update(tr.debit_account.0.to_le_bytes());
            hasher.update(tr.credit_account.0.to_le_bytes());
            hasher.update(tr.amount.to_le_bytes());
            hasher.update(tr.captured_amount.to_le_bytes());
            hasher.update([tr.status as u8, tr.currency as u8]);
        }

        hasher.finalize().into()
    }

    pub fn state_hash_hex(&self) -> String {
        hex::encode(self.state_hash())
    }

    fn alloc_tx_id(&mut self) -> Result<TransferId, LedgerError> {
        let id = self.next_tx_id;
        self.next_tx_id = id
            .checked_add(1)
            .ok_or_else(|| LedgerError::ArithmeticOverflow {
                context: "tx_id overflow".to_string(),
            })?;
        Ok(TransferId(id))
    }

    fn alloc_lsn(&mut self) -> Result<u64, LedgerError> {
        let lsn = self.next_lsn;
        self.next_lsn = lsn
            .checked_add(1)
            .ok_or_else(|| LedgerError::ArithmeticOverflow {
                context: "lsn overflow".to_string(),
            })?;
        Ok(lsn)
    }

    fn validate_transfer_accounts(
        &self,
        debit_account: AccountId,
        credit_account: AccountId,
        currency: Currency,
        amount: i128,
    ) -> Result<(), LedgerError> {
        if amount <= 0 {
            return Err(LedgerError::NonPositiveAmount(amount));
        }
        if debit_account == credit_account {
            return Err(LedgerError::SameAccountTransfer(debit_account));
        }
        let d = self
            .accounts
            .get(&debit_account)
            .ok_or(LedgerError::AccountNotFound(debit_account))?;
        let c = self
            .accounts
            .get(&credit_account)
            .ok_or(LedgerError::AccountNotFound(credit_account))?;

        if d.frozen {
            return Err(LedgerError::AccountFrozen(debit_account));
        }
        if c.frozen {
            return Err(LedgerError::AccountFrozen(credit_account));
        }
        if d.currency != currency {
            return Err(LedgerError::CurrencyMismatch {
                expected: d.currency,
                got: currency,
            });
        }
        if c.currency != currency {
            return Err(LedgerError::CurrencyMismatch {
                expected: c.currency,
                got: currency,
            });
        }
        Ok(())
    }

    fn ensure_sufficient_available(
        &self,
        debit_account: AccountId,
        amount: i128,
    ) -> Result<(), LedgerError> {
        let d = self
            .accounts
            .get(&debit_account)
            .ok_or(LedgerError::AccountNotFound(debit_account))?;
        if d.allow_negative {
            return Ok(());
        }
        let available = d
            .available_balance()
            .map_err(|ctx| LedgerError::ArithmeticOverflow {
                context: ctx.to_string(),
            })?;
        if available < amount {
            return Err(LedgerError::InsufficientFunds {
                account: debit_account,
                required: amount,
                available,
            });
        }
        Ok(())
    }

    fn apply_posted_posting(
        &mut self,
        debit_account: AccountId,
        credit_account: AccountId,
        amount: i128,
    ) -> Result<(), LedgerError> {
        {
            let d = self
                .accounts
                .get_mut(&debit_account)
                .ok_or(LedgerError::AccountNotFound(debit_account))?;
            d.debits_posted = d.debits_posted.checked_add(amount).ok_or_else(|| {
                LedgerError::ArithmeticOverflow {
                    context: format!("debits_posted on account {debit_account}"),
                }
            })?;
        }
        {
            let c = self
                .accounts
                .get_mut(&credit_account)
                .ok_or(LedgerError::AccountNotFound(credit_account))?;
            c.credits_posted = c.credits_posted.checked_add(amount).ok_or_else(|| {
                LedgerError::ArithmeticOverflow {
                    context: format!("credits_posted on account {credit_account}"),
                }
            })?;
        }
        Ok(())
    }

    fn release_pending_buckets(
        &mut self,
        debit_account: AccountId,
        credit_account: AccountId,
        amount: i128,
    ) -> Result<(), LedgerError> {
        {
            let d = self
                .accounts
                .get_mut(&debit_account)
                .ok_or(LedgerError::AccountNotFound(debit_account))?;
            d.debits_pending = d.debits_pending.checked_sub(amount).ok_or_else(|| {
                LedgerError::InvariantViolation(format!(
                    "debits_pending underflow on account {debit_account}"
                ))
            })?;
        }
        {
            let c = self
                .accounts
                .get_mut(&credit_account)
                .ok_or(LedgerError::AccountNotFound(credit_account))?;
            c.credits_pending = c.credits_pending.checked_sub(amount).ok_or_else(|| {
                LedgerError::InvariantViolation(format!(
                    "credits_pending underflow on account {credit_account}"
                ))
            })?;
        }
        Ok(())
    }

    fn assert_entry_balanced(&self, entry: &JournalEntry) -> Result<(), LedgerError> {
        let mut debits: i128 = 0;
        let mut credits: i128 = 0;
        for p in &entry.postings {
            if p.currency != entry.currency {
                return Err(LedgerError::InvariantViolation(
                    "journal entry mixes currencies".to_string(),
                ));
            }
            match p.side {
                PostingSide::Debit => {
                    debits = debits
                        .checked_add(p.amount)
                        .ok_or_else(|| LedgerError::ArithmeticOverflow {
                            context: "journal debit sum overflow".to_string(),
                        })?;
                }
                PostingSide::Credit => {
                    credits = credits
                        .checked_add(p.amount)
                        .ok_or_else(|| LedgerError::ArithmeticOverflow {
                            context: "journal credit sum overflow".to_string(),
                        })?;
                }
            }
        }
        if debits != credits {
            return Err(LedgerError::InvariantViolation(format!(
                "unbalanced journal entry: debits={debits}, credits={credits}"
            )));
        }
        Ok(())
    }

    fn push_journal(&mut self, entry: JournalEntry) {
        if self.keep_full_journal {
            self.journal.push(entry);
        } else if self.journal_cap > 0 {
            if self.journal.len() >= self.journal_cap {
                self.journal.remove(0);
            }
            self.journal.push(entry);
        }
    }

    fn idempotency_map_key(tenant: &str, key: &str) -> String {
        format!("{}:{tenant}\0{key}", tenant.len())
    }

    fn check_idempotency(
        &self,
        tenant: &str,
        key: &str,
        payload_hash: [u8; 32],
    ) -> Result<Option<Receipt>, LedgerError> {
        let map_key = Self::idempotency_map_key(tenant, key);
        if let Some(existing) = self.idempotency.get(&map_key) {
            if existing.payload_hash == payload_hash {
                let mut replay = existing.receipt.clone();
                replay.idempotent_replay = true;
                return Ok(Some(replay));
            }
            return Err(LedgerError::IdempotencyConflict {
                tenant: tenant.to_string(),
                key: key.to_string(),
            });
        }
        Ok(None)
    }

    fn store_idempotency(
        &mut self,
        tenant: &str,
        key: &str,
        payload_hash: [u8; 32],
        receipt: Receipt,
    ) {
        self.idempotency.insert(
            Self::idempotency_map_key(tenant, key),
            IdempotencyEntry {
                payload_hash,
                receipt,
            },
        );
    }

    #[allow(clippy::too_many_arguments)]
    fn make_receipt(
        &self,
        tx_id: Option<TransferId>,
        lsn: u64,
        status: &str,
        idempotent_replay: bool,
        expired_count: usize,
        amount: i128,
        released_amount: i128,
        currency: Option<Currency>,
        compute_hash: bool,
    ) -> Receipt {
        Receipt {
            tx_id,
            lsn,
            status: status.to_string(),
            idempotent_replay,
            expired_count,
            amount,
            released_amount,
            currency,
            state_hash_hex: if compute_hash {
                self.state_hash_hex()
            } else {
                String::new()
            },
        }
    }
}

/// Computes canonical SHA-256 fingerprint of a command (excluding logical wall-clock jitter on retries?
/// We include `amount`, `currency`, `accounts`, `memo`, and `expires_at` — NOT `now_ms` — so legitimate
/// client retries seconds later with the same business payload match cleanly while any payload mutation conflicts).
pub fn hash_command(cmd: &LedgerCommand) -> [u8; 32] {
    let mut hasher = Sha256::new();
    match cmd {
        LedgerCommand::Transfer {
            tenant_id,
            idempotency_key,
            debit_account,
            credit_account,
            currency,
            amount,
            memo,
            ..
        } => {
            hasher.update(b"transfer");
            hasher.update(tenant_id.as_bytes());
            if let Some(k) = idempotency_key {
                hasher.update(k.as_bytes());
            }
            hasher.update(debit_account.0.to_le_bytes());
            hasher.update(credit_account.0.to_le_bytes());
            hasher.update([*currency as u8]);
            hasher.update(amount.to_le_bytes());
            hasher.update(memo.as_bytes());
        }
        LedgerCommand::CreatePending {
            tenant_id,
            idempotency_key,
            debit_account,
            credit_account,
            currency,
            amount,
            expires_at_ms,
            memo,
            ..
        } => {
            hasher.update(b"create_pending");
            hasher.update(tenant_id.as_bytes());
            if let Some(k) = idempotency_key {
                hasher.update(k.as_bytes());
            }
            hasher.update(debit_account.0.to_le_bytes());
            hasher.update(credit_account.0.to_le_bytes());
            hasher.update([*currency as u8]);
            hasher.update(amount.to_le_bytes());
            hasher.update(expires_at_ms.to_le_bytes());
            hasher.update(memo.as_bytes());
        }
        LedgerCommand::PostPending {
            tenant_id,
            idempotency_key,
            pending_id,
            capture_amount,
            memo,
            ..
        } => {
            hasher.update(b"post_pending");
            hasher.update(tenant_id.as_bytes());
            if let Some(k) = idempotency_key {
                hasher.update(k.as_bytes());
            }
            hasher.update(pending_id.0.to_le_bytes());
            hasher.update(capture_amount.unwrap_or(-1).to_le_bytes());
            hasher.update(memo.as_bytes());
        }
        LedgerCommand::VoidPending {
            tenant_id,
            idempotency_key,
            pending_id,
            memo,
            ..
        } => {
            hasher.update(b"void_pending");
            hasher.update(tenant_id.as_bytes());
            if let Some(k) = idempotency_key {
                hasher.update(k.as_bytes());
            }
            hasher.update(pending_id.0.to_le_bytes());
            hasher.update(memo.as_bytes());
        }
        LedgerCommand::ReversePosted {
            tenant_id,
            idempotency_key,
            original_tx_id,
            memo,
            ..
        } => {
            hasher.update(b"reverse_posted");
            hasher.update(tenant_id.as_bytes());
            if let Some(k) = idempotency_key {
                hasher.update(k.as_bytes());
            }
            hasher.update(original_tx_id.0.to_le_bytes());
            hasher.update(memo.as_bytes());
        }
        other => {
            if let Ok(bytes) = serde_json::to_vec(other) {
                hasher.update(bytes);
            }
        }
    }
    hasher.finalize().into()
}
