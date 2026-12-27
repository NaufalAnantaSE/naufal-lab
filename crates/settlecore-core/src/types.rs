use std::fmt;

use serde::{Deserialize, Serialize};

use crate::serde_i128::i128_str;

#[derive(Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord, Hash, Serialize, Deserialize)]
pub struct AccountId(pub u64);

impl fmt::Display for AccountId {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        write!(f, "{}", self.0)
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord, Hash, Serialize, Deserialize)]
pub struct TransferId(pub u64);

impl fmt::Display for TransferId {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        write!(f, "{}", self.0)
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord, Hash, Serialize, Deserialize)]
pub enum Currency {
    USD,
    IDR,
    EUR,
}

impl Currency {
    pub fn minor_unit_decimals(self) -> u32 {
        match self {
            Self::USD | Self::EUR => 2,
            Self::IDR => 2,
        }
    }

    pub fn code(self) -> &'static str {
        match self {
            Self::USD => "USD",
            Self::IDR => "IDR",
            Self::EUR => "EUR",
        }
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Serialize, Deserialize)]
pub enum AccountKind {
    Asset,
    Liability,
    Equity,
    Revenue,
    Expense,
}

impl AccountKind {
    /// True for debit-normal accounts (Asset, Expense); false for credit-normal (Liability, Equity, Revenue).
    pub fn is_debit_normal(self) -> bool {
        matches!(self, Self::Asset | Self::Expense)
    }
}

/// All amounts use fixed-point `i128` minor units; floating point is strictly disallowed.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct Account {
    pub id: AccountId,
    pub label: String,
    pub currency: Currency,
    pub kind: AccountKind,
    #[serde(with = "i128_str")]
    pub debits_pending: i128,
    #[serde(with = "i128_str")]
    pub debits_posted: i128,
    #[serde(with = "i128_str")]
    pub credits_pending: i128,
    #[serde(with = "i128_str")]
    pub credits_posted: i128,
    /// Only treasury/contra clearing accounts are allowed to carry a negative balance.
    pub allow_negative: bool,
    pub frozen: bool,
}

impl Account {
    pub fn new(
        id: AccountId,
        label: impl Into<String>,
        currency: Currency,
        kind: AccountKind,
        allow_negative: bool,
    ) -> Self {
        Self {
            id,
            label: label.into(),
            currency,
            kind,
            debits_pending: 0,
            debits_posted: 0,
            credits_pending: 0,
            credits_posted: 0,
            allow_negative,
            frozen: false,
        }
    }

    /// Returns posted balance according to account normal side (`credits - debits` for Liability/Equity/Revenue,
    /// `debits - credits` for Asset/Expense).
    pub fn posted_balance(&self) -> Result<i128, &'static str> {
        if self.kind.is_debit_normal() {
            self.debits_posted
                .checked_sub(self.credits_posted)
                .ok_or("posted_balance overflow")
        } else {
            self.credits_posted
                .checked_sub(self.debits_posted)
                .ok_or("posted_balance overflow")
        }
    }

    /// Returns balance available for outbound spend after subtracting pending holds on the spending side.
    pub fn available_balance(&self) -> Result<i128, &'static str> {
        let posted = self.posted_balance()?;
        if self.kind.is_debit_normal() {
            posted
                .checked_sub(self.credits_pending)
                .ok_or("available_balance overflow")
        } else {
            posted
                .checked_sub(self.debits_pending)
                .ok_or("available_balance overflow")
        }
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
pub enum PostingSide {
    Debit,
    Credit,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct Posting {
    pub account_id: AccountId,
    pub side: PostingSide,
    #[serde(with = "i128_str")]
    pub amount: i128,
    pub currency: Currency,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
pub enum JournalKind {
    SinglePhaseTransfer,
    PendingHold,
    PendingPosted,
    PendingVoided,
    PendingExpired,
    Reversal,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct JournalEntry {
    pub tx_id: TransferId,
    pub lsn: u64,
    pub timestamp_ms: u64,
    pub kind: JournalKind,
    pub currency: Currency,
    pub postings: Vec<Posting>,
    #[serde(with = "i128_str")]
    pub amount: i128,
    pub memo: String,
    pub idempotency_key: Option<String>,
    pub pending_ref_id: Option<TransferId>,
    pub reverses_tx_id: Option<TransferId>,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
pub enum TransferStatus {
    Pending,
    Posted,
    Voided,
    Expired,
    Reversed,
}

impl TransferStatus {
    pub fn as_str(self) -> &'static str {
        match self {
            Self::Pending => "pending",
            Self::Posted => "posted",
            Self::Voided => "voided",
            Self::Expired => "expired",
            Self::Reversed => "reversed",
        }
    }
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct TransferRecord {
    pub id: TransferId,
    pub debit_account: AccountId,
    pub credit_account: AccountId,
    pub currency: Currency,
    #[serde(with = "i128_str")]
    pub amount: i128,
    #[serde(with = "i128_str")]
    pub captured_amount: i128,
    pub status: TransferStatus,
    pub created_at_ms: u64,
    pub expires_at_ms: Option<u64>,
    pub memo: String,
    pub reverses_tx_id: Option<TransferId>,
}
