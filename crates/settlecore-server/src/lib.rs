#![forbid(unsafe_code)]

use std::convert::Infallible;
use std::net::SocketAddr;
use std::path::Path;
use std::sync::{Arc, Mutex};
use std::time::{SystemTime, UNIX_EPOCH};

use axum::extract::{Path as AxumPath, State};
use axum::http::{HeaderMap, StatusCode};
use axum::response::sse::{Event, KeepAlive, Sse};
use axum::response::{IntoResponse, Response};
use axum::routing::{get, post};
use axum::{Json, Router};
use serde::{Deserialize, Serialize};
use settlecore_core::{
    AccountId, AccountKind, Currency, Ledger, LedgerCommand, LedgerError, TransferId,
};
use settlecore_wal::{FixedBinaryWal, FixedTransferRecord};
use tokio::net::TcpListener;
use tokio::sync::broadcast;
use tokio_stream::wrappers::BroadcastStream;
use tokio_stream::StreamExt;
use tonic::transport::Server as TonicServer;
use tonic::{Request, Response as TonicResponse, Status};

#[allow(clippy::result_large_err)]
pub mod pb {
    tonic::include_proto!("settlecore");
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ServerEvent {
    pub tx_id: u64,
    pub lsn: u64,
    pub kind: String,
    pub debit_account: u64,
    pub credit_account: u64,
    pub currency: String,
    pub amount_minor: String,
    pub status: String,
}

pub struct ServerLedger {
    ledger: Ledger,
    batch_wal: Option<FixedBinaryWal>,
}

impl ServerLedger {
    pub fn new(
        num_accounts: u64,
        initial_balance: i128,
        batch_wal_path: Option<&Path>,
    ) -> Result<Self, LedgerError> {
        let mut ledger = Ledger::with_journal_cap(128);
        ledger.apply_fast(LedgerCommand::CreateAccount {
            id: AccountId(0),
            label: "Treasury".into(),
            currency: Currency::USD,
            kind: AccountKind::Liability,
            allow_negative: true,
        })?;
        for id in 1..=num_accounts {
            ledger.apply_fast(LedgerCommand::CreateAccount {
                id: AccountId(id),
                label: format!("acc-{id}"),
                currency: Currency::USD,
                kind: AccountKind::Liability,
                allow_negative: false,
            })?;
            ledger.apply_fast(LedgerCommand::Transfer {
                tenant_id: "seed".into(),
                idempotency_key: None,
                debit_account: AccountId(0),
                credit_account: AccountId(id),
                currency: Currency::USD,
                amount: initial_balance,
                memo: "seed".into(),
                now_ms: 1,
            })?;
        }

        let batch_wal = match batch_wal_path {
            Some(path) => {
                let (w, _, _) = FixedBinaryWal::open(path).map_err(|e| {
                    LedgerError::InvariantViolation(format!("FixedBinaryWal open failed: {e}"))
                })?;
                Some(w)
            }
            None => None,
        };

        Ok(Self { ledger, batch_wal })
    }

    pub fn ledger(&self) -> &Ledger {
        &self.ledger
    }
}

#[derive(Clone)]
pub struct AppState {
    pub inner: Arc<Mutex<ServerLedger>>,
    pub events: broadcast::Sender<ServerEvent>,
}

impl AppState {
    pub fn new(
        num_accounts: u64,
        initial_balance: i128,
        batch_wal_path: Option<&Path>,
    ) -> Result<Self, LedgerError> {
        let (events, _) = broadcast::channel(2048);
        let sl = ServerLedger::new(num_accounts, initial_balance, batch_wal_path)?;
        Ok(Self {
            inner: Arc::new(Mutex::new(sl)),
            events,
        })
    }
}

fn now_ms() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_millis() as u64)
        .unwrap_or(1)
}

fn parse_currency(raw: &str) -> Result<Currency, LedgerError> {
    match raw.to_ascii_uppercase().as_str() {
        "USD" => Ok(Currency::USD),
        "IDR" => Ok(Currency::IDR),
        "EUR" => Ok(Currency::EUR),
        _ => Err(LedgerError::InvariantViolation(format!(
            "unsupported currency: {raw}"
        ))),
    }
}

fn parse_amount(raw: &str) -> Result<i128, LedgerError> {
    raw.trim()
        .parse::<i128>()
        .map_err(|_| LedgerError::NonPositiveAmount(0))
}

fn map_ledger_err(err: LedgerError) -> (StatusCode, &'static str, String) {
    match &err {
        LedgerError::IdempotencyConflict { .. } => {
            (StatusCode::CONFLICT, "idempotency_conflict", err.to_string())
        }
        LedgerError::AccountNotFound(_) | LedgerError::TransferNotFound(_) => {
            (StatusCode::NOT_FOUND, "not_found", err.to_string())
        }
        LedgerError::InsufficientFunds { .. }
        | LedgerError::AccountFrozen(_)
        | LedgerError::CurrencyMismatch { .. }
        | LedgerError::SameAccountTransfer(_)
        | LedgerError::NonPositiveAmount(_)
        | LedgerError::InvalidTransferState { .. }
        | LedgerError::PendingExpired { .. }
        | LedgerError::CaptureExceedsPending { .. }
        | LedgerError::ArithmeticOverflow { .. }
        | LedgerError::AccountAlreadyExists(_) => (
            StatusCode::UNPROCESSABLE_ENTITY,
            "domain_rejected",
            err.to_string(),
        ),
        LedgerError::InvariantViolation(_) => (
            StatusCode::INTERNAL_SERVER_ERROR,
            "invariant_violation",
            err.to_string(),
        ),
    }
}

#[derive(Debug, Deserialize)]
pub struct RestTransferReq {
    #[serde(default = "default_tenant")]
    pub tenant_id: String,
    pub debit_account: u64,
    pub credit_account: u64,
    #[serde(default = "default_usd")]
    pub currency: String,
    pub amount_minor: String,
    #[serde(default)]
    pub memo: String,
    #[serde(default)]
    pub idempotency_key: Option<String>,
}

fn default_tenant() -> String {
    "default".to_string()
}

fn default_usd() -> String {
    "USD".to_string()
}

#[derive(Debug, Deserialize)]
pub struct RestBatchReq {
    pub transfers: Vec<RestTransferReq>,
    #[serde(default)]
    pub sync_wal: bool,
}

#[derive(Debug, Deserialize)]
pub struct RestHoldReq {
    #[serde(default = "default_tenant")]
    pub tenant_id: String,
    pub debit_account: u64,
    pub credit_account: u64,
    #[serde(default = "default_usd")]
    pub currency: String,
    pub amount_minor: String,
    #[serde(default = "default_ttl")]
    pub expires_in_s: u64,
    #[serde(default)]
    pub memo: String,
}

fn default_ttl() -> u64 {
    300
}

#[derive(Debug, Deserialize)]
pub struct RestPostHoldReq {
    #[serde(default)]
    pub capture_amount_minor: Option<String>,
    #[serde(default)]
    pub memo: String,
}

#[derive(Debug, Serialize)]
pub struct RestErrorBody {
    pub error_code: &'static str,
    pub error: String,
}

#[derive(Debug, Serialize)]
pub struct AccountView {
    pub id: u64,
    pub label: String,
    pub currency: String,
    pub posted_minor: String,
    pub pending_debit_minor: String,
    pub available_minor: String,
    pub frozen: bool,
}

fn extract_idem_key(headers: &HeaderMap, body_key: Option<String>) -> Option<String> {
    headers
        .get("idempotency-key")
        .and_then(|v| v.to_str().ok())
        .map(|s| s.trim().to_string())
        .filter(|s| !s.is_empty())
        .or_else(|| body_key.map(|s| s.trim().to_string()).filter(|s| !s.is_empty()))
}

async fn health_handler(State(state): State<AppState>) -> impl IntoResponse {
    let guard = match state.inner.lock() {
        Ok(g) => g,
        Err(_) => {
            return (
                StatusCode::INTERNAL_SERVER_ERROR,
                Json(serde_json::json!({ "status": "error", "error": "mutex poisoned" })),
            );
        }
    };
    let report = guard.ledger.verify_conservation();
    (
        StatusCode::OK,
        Json(serde_json::json!({
            "status": "ok",
            "conservation_ok": report.ok,
            "total_accounts": report.total_accounts,
            "last_lsn": guard.ledger.last_lsn(),
        })),
    )
}

async fn list_accounts_handler(State(state): State<AppState>) -> Response {
    let guard = match state.inner.lock() {
        Ok(g) => g,
        Err(_) => {
            return (
                StatusCode::INTERNAL_SERVER_ERROR,
                Json(RestErrorBody {
                    error_code: "internal",
                    error: "mutex poisoned".into(),
                }),
            )
                .into_response();
        }
    };
    let list: Vec<AccountView> = guard
        .ledger
        .accounts()
        .values()
        .take(100)
        .map(|a| AccountView {
            id: a.id.0,
            label: a.label.clone(),
            currency: a.currency.code().to_string(),
            posted_minor: a.posted_balance().unwrap_or(0).to_string(),
            pending_debit_minor: a.debits_pending.to_string(),
            available_minor: a.available_balance().unwrap_or(0).to_string(),
            frozen: a.frozen,
        })
        .collect();
    (StatusCode::OK, Json(list)).into_response()
}

async fn get_account_handler(
    State(state): State<AppState>,
    AxumPath(id): AxumPath<u64>,
) -> Response {
    let guard = match state.inner.lock() {
        Ok(g) => g,
        Err(_) => {
            return (
                StatusCode::INTERNAL_SERVER_ERROR,
                Json(RestErrorBody {
                    error_code: "internal",
                    error: "mutex poisoned".into(),
                }),
            )
                .into_response();
        }
    };
    match guard.ledger.account(AccountId(id)) {
        Some(a) => (
            StatusCode::OK,
            Json(AccountView {
                id: a.id.0,
                label: a.label.clone(),
                currency: a.currency.code().to_string(),
                posted_minor: a.posted_balance().unwrap_or(0).to_string(),
                pending_debit_minor: a.debits_pending.to_string(),
                available_minor: a.available_balance().unwrap_or(0).to_string(),
                frozen: a.frozen,
            }),
        )
            .into_response(),
        None => (
            StatusCode::NOT_FOUND,
            Json(RestErrorBody {
                error_code: "not_found",
                error: format!("account {id} not found"),
            }),
        )
            .into_response(),
    }
}

async fn transfer_handler(
    State(state): State<AppState>,
    headers: HeaderMap,
    Json(req): Json<RestTransferReq>,
) -> Response {
    let currency = match parse_currency(&req.currency) {
        Ok(c) => c,
        Err(e) => {
            let (st, code, msg) = map_ledger_err(e);
            return (st, Json(RestErrorBody { error_code: code, error: msg })).into_response();
        }
    };
    let amount = match parse_amount(&req.amount_minor) {
        Ok(a) => a,
        Err(e) => {
            let (st, code, msg) = map_ledger_err(e);
            return (st, Json(RestErrorBody { error_code: code, error: msg })).into_response();
        }
    };
    let idem_key = extract_idem_key(&headers, req.idempotency_key);
    let ts = now_ms();

    let result = {
        let mut guard = match state.inner.lock() {
            Ok(g) => g,
            Err(_) => {
                return (
                    StatusCode::INTERNAL_SERVER_ERROR,
                    Json(RestErrorBody {
                        error_code: "internal",
                        error: "mutex poisoned".into(),
                    }),
                )
                    .into_response();
            }
        };
        guard.ledger.apply_fast(LedgerCommand::Transfer {
            tenant_id: req.tenant_id,
            idempotency_key: idem_key,
            debit_account: AccountId(req.debit_account),
            credit_account: AccountId(req.credit_account),
            currency,
            amount,
            memo: req.memo,
            now_ms: ts,
        })
    };

    match result {
        Ok(receipt) => {
            let status = if receipt.idempotent_replay {
                StatusCode::OK
            } else {
                StatusCode::CREATED
            };
            if !receipt.idempotent_replay && state.events.receiver_count() > 0 {
                let _ = state.events.send(ServerEvent {
                    tx_id: receipt.tx_id.map(|t| t.0).unwrap_or(0),
                    lsn: receipt.lsn,
                    kind: "transfer".into(),
                    debit_account: req.debit_account,
                    credit_account: req.credit_account,
                    currency: currency.code().to_string(),
                    amount_minor: amount.to_string(),
                    status: receipt.status.clone(),
                });
            }
            (status, Json(receipt)).into_response()
        }
        Err(e) => {
            let (st, code, msg) = map_ledger_err(e);
            (st, Json(RestErrorBody { error_code: code, error: msg })).into_response()
        }
    }
}

struct BatchTransferInput {
    tenant_id: String,
    idempotency_key: Option<String>,
    debit_account: u64,
    credit_account: u64,
    currency: Currency,
    amount: i128,
    memo: String,
}

fn execute_batch_internal(
    state: &AppState,
    items: Vec<BatchTransferInput>,
    sync_wal: bool,
) -> Result<(usize, usize, u64, bool), LedgerError> {
    let ts = now_ms();
    let has_subs = state.events.receiver_count() > 0;
    let mut committed = 0usize;
    let mut rejected = 0usize;
    let mut wal_recs = Vec::with_capacity(items.len());
    let mut events_buf = Vec::new();

    let (last_lsn, conservation_ok) = {
        let mut guard = state
            .inner
            .lock()
            .map_err(|_| LedgerError::InvariantViolation("mutex poisoned".into()))?;
        for item in items {
            let BatchTransferInput {
                tenant_id,
                idempotency_key,
                debit_account: debit,
                credit_account: credit,
                currency,
                amount,
                memo,
            } = item;
            match guard.ledger.apply_fast(LedgerCommand::Transfer {
                tenant_id,
                idempotency_key,
                debit_account: AccountId(debit),
                credit_account: AccountId(credit),
                currency,
                amount,
                memo,
                now_ms: ts,
            }) {
                Ok(receipt) => {
                    committed += 1;
                    if !receipt.idempotent_replay {
                        wal_recs.push(FixedTransferRecord::posted(
                            debit, credit, amount, currency, ts,
                        ));
                        if has_subs {
                            events_buf.push(ServerEvent {
                                tx_id: receipt.tx_id.map(|t| t.0).unwrap_or(0),
                                lsn: receipt.lsn,
                                kind: "transfer_batch".into(),
                                debit_account: debit,
                                credit_account: credit,
                                currency: currency.code().to_string(),
                                amount_minor: amount.to_string(),
                                status: receipt.status,
                            });
                        }
                    }
                }
                Err(_) => rejected += 1,
            }
        }
        if let Some(wal) = guard.batch_wal.as_mut() {
            if !wal_recs.is_empty() {
                wal.append_batch_records(&wal_recs, sync_wal)
                    .map_err(|e| LedgerError::InvariantViolation(format!("WAL batch error: {e}")))?;
            }
        }
        (guard.ledger.last_lsn(), guard.ledger.verify_conservation().ok)
    };

    for evt in events_buf {
        let _ = state.events.send(evt);
    }

    Ok((committed, rejected, last_lsn, conservation_ok))
}

async fn transfer_batch_handler(
    State(state): State<AppState>,
    Json(req): Json<RestBatchReq>,
) -> Response {
    let mut parsed = Vec::with_capacity(req.transfers.len());
    for t in req.transfers {
        let currency = match parse_currency(&t.currency) {
            Ok(c) => c,
            Err(e) => {
                let (st, code, msg) = map_ledger_err(e);
                return (st, Json(RestErrorBody { error_code: code, error: msg })).into_response();
            }
        };
        let amount = match parse_amount(&t.amount_minor) {
            Ok(a) => a,
            Err(e) => {
                let (st, code, msg) = map_ledger_err(e);
                return (st, Json(RestErrorBody { error_code: code, error: msg })).into_response();
            }
        };
        parsed.push(BatchTransferInput {
            tenant_id: t.tenant_id,
            idempotency_key: t.idempotency_key,
            debit_account: t.debit_account,
            credit_account: t.credit_account,
            currency,
            amount,
            memo: t.memo,
        });
    }

    match execute_batch_internal(&state, parsed, req.sync_wal) {
        Ok((committed, rejected, last_lsn, conservation_ok)) => (
            StatusCode::OK,
            Json(serde_json::json!({
                "committed": committed,
                "rejected": rejected,
                "last_lsn": last_lsn,
                "conservation_ok": conservation_ok,
            })),
        )
            .into_response(),
        Err(e) => {
            let (st, code, msg) = map_ledger_err(e);
            (st, Json(RestErrorBody { error_code: code, error: msg })).into_response()
        }
    }
}

async fn create_hold_handler(
    State(state): State<AppState>,
    headers: HeaderMap,
    Json(req): Json<RestHoldReq>,
) -> Response {
    let currency = match parse_currency(&req.currency) {
        Ok(c) => c,
        Err(e) => {
            let (st, code, msg) = map_ledger_err(e);
            return (st, Json(RestErrorBody { error_code: code, error: msg })).into_response();
        }
    };
    let amount = match parse_amount(&req.amount_minor) {
        Ok(a) => a,
        Err(e) => {
            let (st, code, msg) = map_ledger_err(e);
            return (st, Json(RestErrorBody { error_code: code, error: msg })).into_response();
        }
    };
    let ts = now_ms();
    let key = extract_idem_key(&headers, None);
    let result = {
        let mut guard = match state.inner.lock() {
            Ok(g) => g,
            Err(_) => {
                return (
                    StatusCode::INTERNAL_SERVER_ERROR,
                    Json(RestErrorBody {
                        error_code: "internal",
                        error: "mutex poisoned".into(),
                    }),
                )
                    .into_response();
            }
        };
        guard.ledger.apply_fast(LedgerCommand::CreatePending {
            tenant_id: req.tenant_id,
            idempotency_key: key,
            debit_account: AccountId(req.debit_account),
            credit_account: AccountId(req.credit_account),
            currency,
            amount,
            expires_at_ms: ts.saturating_add(req.expires_in_s.saturating_mul(1000)),
            memo: req.memo,
            now_ms: ts,
        })
    };
    match result {
        Ok(receipt) => (StatusCode::CREATED, Json(receipt)).into_response(),
        Err(e) => {
            let (st, code, msg) = map_ledger_err(e);
            (st, Json(RestErrorBody { error_code: code, error: msg })).into_response()
        }
    }
}

async fn post_hold_handler(
    State(state): State<AppState>,
    AxumPath(id): AxumPath<u64>,
    headers: HeaderMap,
    Json(req): Json<RestPostHoldReq>,
) -> Response {
    let capture_amount = match req.capture_amount_minor {
        Some(ref s) if !s.trim().is_empty() => match parse_amount(s) {
            Ok(a) => Some(a),
            Err(e) => {
                let (st, code, msg) = map_ledger_err(e);
                return (st, Json(RestErrorBody { error_code: code, error: msg })).into_response();
            }
        },
        _ => None,
    };
    let key = extract_idem_key(&headers, None);
    let result = {
        let mut guard = match state.inner.lock() {
            Ok(g) => g,
            Err(_) => {
                return (
                    StatusCode::INTERNAL_SERVER_ERROR,
                    Json(RestErrorBody {
                        error_code: "internal",
                        error: "mutex poisoned".into(),
                    }),
                )
                    .into_response();
            }
        };
        guard.ledger.apply_fast(LedgerCommand::PostPending {
            tenant_id: default_tenant(),
            idempotency_key: key,
            pending_id: TransferId(id),
            capture_amount,
            memo: req.memo,
            now_ms: now_ms(),
        })
    };
    match result {
        Ok(receipt) => (StatusCode::OK, Json(receipt)).into_response(),
        Err(e) => {
            let (st, code, msg) = map_ledger_err(e);
            (st, Json(RestErrorBody { error_code: code, error: msg })).into_response()
        }
    }
}

async fn void_hold_handler(
    State(state): State<AppState>,
    AxumPath(id): AxumPath<u64>,
    headers: HeaderMap,
) -> Response {
    let key = extract_idem_key(&headers, None);
    let result = {
        let mut guard = match state.inner.lock() {
            Ok(g) => g,
            Err(_) => {
                return (
                    StatusCode::INTERNAL_SERVER_ERROR,
                    Json(RestErrorBody {
                        error_code: "internal",
                        error: "mutex poisoned".into(),
                    }),
                )
                    .into_response();
            }
        };
        guard.ledger.apply_fast(LedgerCommand::VoidPending {
            tenant_id: default_tenant(),
            idempotency_key: key,
            pending_id: TransferId(id),
            memo: "void hold".into(),
            now_ms: now_ms(),
        })
    };
    match result {
        Ok(receipt) => (StatusCode::OK, Json(receipt)).into_response(),
        Err(e) => {
            let (st, code, msg) = map_ledger_err(e);
            (st, Json(RestErrorBody { error_code: code, error: msg })).into_response()
        }
    }
}

async fn reverse_handler(
    State(state): State<AppState>,
    AxumPath(id): AxumPath<u64>,
    headers: HeaderMap,
) -> Response {
    let key = extract_idem_key(&headers, None);
    let result = {
        let mut guard = match state.inner.lock() {
            Ok(g) => g,
            Err(_) => {
                return (
                    StatusCode::INTERNAL_SERVER_ERROR,
                    Json(RestErrorBody {
                        error_code: "internal",
                        error: "mutex poisoned".into(),
                    }),
                )
                    .into_response();
            }
        };
        guard.ledger.apply_fast(LedgerCommand::ReversePosted {
            tenant_id: default_tenant(),
            idempotency_key: key,
            original_tx_id: TransferId(id),
            memo: format!("reversal of tx #{id}"),
            now_ms: now_ms(),
        })
    };
    match result {
        Ok(receipt) => (StatusCode::CREATED, Json(receipt)).into_response(),
        Err(e) => {
            let (st, code, msg) = map_ledger_err(e);
            (st, Json(RestErrorBody { error_code: code, error: msg })).into_response()
        }
    }
}

async fn sse_events_handler(
    State(state): State<AppState>,
) -> Sse<impl tokio_stream::Stream<Item = Result<Event, Infallible>>> {
    let rx = state.events.subscribe();
    let stream = BroadcastStream::new(rx).filter_map(|msg| match msg {
        Ok(evt) => {
            let data = serde_json::to_string(&evt).unwrap_or_default();
            Some(Ok(Event::default().event("ledger").data(data)))
        }
        Err(_) => None,
    });
    Sse::new(stream).keep_alive(KeepAlive::default())
}

pub fn build_rest_router(state: AppState) -> Router {
    Router::new()
        .route("/health", get(health_handler))
        .route("/v1/accounts", get(list_accounts_handler))
        .route("/v1/accounts/{id}", get(get_account_handler))
        .route("/v1/transfers", post(transfer_handler))
        .route("/v1/transfers/batch", post(transfer_batch_handler))
        .route("/v1/holds", post(create_hold_handler))
        .route("/v1/holds/{id}/post", post(post_hold_handler))
        .route("/v1/holds/{id}/void", post(void_hold_handler))
        .route("/v1/transfers/{id}/reverse", post(reverse_handler))
        .route("/v1/events", get(sse_events_handler))
        .with_state(state)
}

pub struct GrpcServiceImpl {
    state: AppState,
}

impl GrpcServiceImpl {
    pub fn new(state: AppState) -> Self {
        Self { state }
    }
}

#[tonic::async_trait]
impl pb::settle_core_service_server::SettleCoreService for GrpcServiceImpl {
    async fn transfer(
        &self,
        request: Request<pb::TransferRequest>,
    ) -> Result<TonicResponse<pb::TransferReply>, Status> {
        let req = request.into_inner();
        let currency = parse_currency(&req.currency).map_err(|e| Status::invalid_argument(e.to_string()))?;
        let amount = parse_amount(&req.amount_minor).map_err(|e| Status::invalid_argument(e.to_string()))?;
        let idem_key = if req.idempotency_key.trim().is_empty() {
            None
        } else {
            Some(req.idempotency_key)
        };
        let ts = now_ms();
        let tenant = if req.tenant_id.is_empty() {
            default_tenant()
        } else {
            req.tenant_id
        };

        let result = {
            let mut guard = self
                .state
                .inner
                .lock()
                .map_err(|_| Status::internal("mutex poisoned"))?;
            guard.ledger.apply_fast(LedgerCommand::Transfer {
                tenant_id: tenant,
                idempotency_key: idem_key,
                debit_account: AccountId(req.debit_account),
                credit_account: AccountId(req.credit_account),
                currency,
                amount,
                memo: req.memo,
                now_ms: ts,
            })
        };

        match result {
            Ok(receipt) => {
                if !receipt.idempotent_replay && self.state.events.receiver_count() > 0 {
                    let _ = self.state.events.send(ServerEvent {
                        tx_id: receipt.tx_id.map(|t| t.0).unwrap_or(0),
                        lsn: receipt.lsn,
                        kind: "grpc_transfer".into(),
                        debit_account: req.debit_account,
                        credit_account: req.credit_account,
                        currency: currency.code().to_string(),
                        amount_minor: amount.to_string(),
                        status: receipt.status.clone(),
                    });
                }
                Ok(TonicResponse::new(pb::TransferReply {
                    ok: true,
                    tx_id: receipt.tx_id.map(|t| t.0).unwrap_or(0),
                    lsn: receipt.lsn,
                    status: receipt.status,
                    idempotent_replay: receipt.idempotent_replay,
                    amount_minor: receipt.amount.to_string(),
                    error_code: String::new(),
                    error_message: String::new(),
                }))
            }
            Err(e) => {
                let (_, code, msg) = map_ledger_err(e);
                Ok(TonicResponse::new(pb::TransferReply {
                    ok: false,
                    tx_id: 0,
                    lsn: 0,
                    status: "rejected".into(),
                    idempotent_replay: false,
                    amount_minor: "0".into(),
                    error_code: code.into(),
                    error_message: msg,
                }))
            }
        }
    }

    async fn transfer_batch(
        &self,
        request: Request<pb::TransferBatchRequest>,
    ) -> Result<TonicResponse<pb::TransferBatchReply>, Status> {
        let req = request.into_inner();
        let mut parsed = Vec::with_capacity(req.transfers.len());
        for t in req.transfers {
            let currency = parse_currency(&t.currency)
                .map_err(|e| Status::invalid_argument(e.to_string()))?;
            let amount = parse_amount(&t.amount_minor)
                .map_err(|e| Status::invalid_argument(e.to_string()))?;
            let key = if t.idempotency_key.trim().is_empty() {
                None
            } else {
                Some(t.idempotency_key)
            };
            let tenant = if t.tenant_id.is_empty() {
                default_tenant()
            } else {
                t.tenant_id
            };
            parsed.push(BatchTransferInput {
                tenant_id: tenant,
                idempotency_key: key,
                debit_account: t.debit_account,
                credit_account: t.credit_account,
                currency,
                amount,
                memo: t.memo,
            });
        }

        let (committed, rejected, last_lsn, conservation_ok) =
            execute_batch_internal(&self.state, parsed, req.sync_wal)
                .map_err(|e| Status::internal(e.to_string()))?;

        Ok(TonicResponse::new(pb::TransferBatchReply {
            committed: committed as u32,
            rejected: rejected as u32,
            last_lsn,
            conservation_ok,
        }))
    }

    async fn get_account(
        &self,
        request: Request<pb::AccountRequest>,
    ) -> Result<TonicResponse<pb::AccountReply>, Status> {
        let id = request.into_inner().account_id;
        let guard = self
            .state
            .inner
            .lock()
            .map_err(|_| Status::internal("mutex poisoned"))?;
        match guard.ledger.account(AccountId(id)) {
            Some(a) => Ok(TonicResponse::new(pb::AccountReply {
                found: true,
                id: a.id.0,
                label: a.label.clone(),
                currency: a.currency.code().to_string(),
                posted_minor: a.posted_balance().unwrap_or(0).to_string(),
                pending_debit_minor: a.debits_pending.to_string(),
                available_minor: a.available_balance().unwrap_or(0).to_string(),
                frozen: a.frozen,
            })),
            None => Ok(TonicResponse::new(pb::AccountReply {
                found: false,
                ..Default::default()
            })),
        }
    }

    type WatchEventsStream =
        std::pin::Pin<Box<dyn tokio_stream::Stream<Item = Result<pb::LedgerEvent, Status>> + Send>>;

    async fn watch_events(
        &self,
        _request: Request<pb::WatchRequest>,
    ) -> Result<TonicResponse<Self::WatchEventsStream>, Status> {
        let rx = self.state.events.subscribe();
        let stream = BroadcastStream::new(rx).filter_map(|item| match item {
            Ok(evt) => Some(Ok(pb::LedgerEvent {
                tx_id: evt.tx_id,
                lsn: evt.lsn,
                kind: evt.kind,
                debit_account: evt.debit_account,
                credit_account: evt.credit_account,
                currency: evt.currency,
                amount_minor: evt.amount_minor,
                status: evt.status,
            })),
            Err(_) => None,
        });
        Ok(TonicResponse::new(Box::pin(stream)))
    }
}

pub struct ServerHandle {
    pub rest_addr: SocketAddr,
    pub grpc_addr: SocketAddr,
    rest_task: tokio::task::JoinHandle<()>,
    grpc_task: tokio::task::JoinHandle<()>,
}

impl ServerHandle {
    pub fn abort(self) {
        self.rest_task.abort();
        self.grpc_task.abort();
    }
}

pub async fn spawn_servers(
    state: AppState,
    rest_bind: &str,
    grpc_bind: &str,
) -> Result<ServerHandle, Box<dyn std::error::Error + Send + Sync>> {
    let rest_listener = TcpListener::bind(rest_bind).await?;
    let rest_addr = rest_listener.local_addr()?;
    let router = build_rest_router(state.clone());

    let rest_task = tokio::spawn(async move {
        let _ = axum::serve(rest_listener, router).await;
    });

    let grpc_listener = TcpListener::bind(grpc_bind).await?;
    let grpc_addr = grpc_listener.local_addr()?;
    let incoming = tokio_stream::wrappers::TcpListenerStream::new(grpc_listener);
    let grpc_svc = pb::settle_core_service_server::SettleCoreServiceServer::new(GrpcServiceImpl::new(state));

    let grpc_task = tokio::spawn(async move {
        let _ = TonicServer::builder()
            .add_service(grpc_svc)
            .serve_with_incoming(incoming)
            .await;
    });

    Ok(ServerHandle {
        rest_addr,
        grpc_addr,
        rest_task,
        grpc_task,
    })
}
