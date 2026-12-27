use thiserror::Error;

use crate::types::{AccountId, Currency, TransferId};

#[derive(Debug, Clone, PartialEq, Eq, Error)]
pub enum LedgerError {
    #[error("account {0} not found")]
    AccountNotFound(AccountId),

    #[error("account {0} already exists")]
    AccountAlreadyExists(AccountId),

    #[error("account {0} is frozen")]
    AccountFrozen(AccountId),

    #[error("currency mismatch: expected {expected:?}, got {got:?}")]
    CurrencyMismatch { expected: Currency, got: Currency },

    #[error("cannot transfer from account {0} to itself")]
    SameAccountTransfer(AccountId),

    #[error("transfer amount must be positive, got {0}")]
    NonPositiveAmount(i128),

    #[error("insufficient available funds on account {account}: required {required}, available {available}")]
    InsufficientFunds {
        account: AccountId,
        required: i128,
        available: i128,
    },

    #[error("arithmetic overflow: {context}")]
    ArithmeticOverflow { context: String },

    #[error("transfer {0} not found")]
    TransferNotFound(TransferId),

    #[error("invalid transfer state for {transfer}: expected {expected}, got {actual}")]
    InvalidTransferState {
        transfer: TransferId,
        expected: &'static str,
        actual: &'static str,
    },

    #[error("pending transfer {transfer} expired at {expires_at_ms} (now={now_ms})")]
    PendingExpired {
        transfer: TransferId,
        expires_at_ms: u64,
        now_ms: u64,
    },

    #[error("capture amount {capture} exceeds pending amount {pending} on transfer {transfer}")]
    CaptureExceedsPending {
        transfer: TransferId,
        capture: i128,
        pending: i128,
    },

    #[error("idempotency conflict for key '{key}' (tenant '{tenant}'): payload hash mismatch")]
    IdempotencyConflict { tenant: String, key: String },

    #[error("double-entry invariant violation: {0}")]
    InvariantViolation(String),
}
