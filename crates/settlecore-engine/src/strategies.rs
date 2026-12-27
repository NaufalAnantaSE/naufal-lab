use std::collections::HashMap;
use std::path::Path;
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::{Arc, Mutex};
use std::thread::{self, JoinHandle};
use std::time::{Duration, Instant};

use crossbeam_channel::{bounded, Receiver, Sender};
use settlecore_core::{AccountId, AccountKind, Currency, Ledger, LedgerCommand, LedgerError};
use settlecore_wal::{FileWal, FixedBinaryWal, FixedTransferRecord, WalRecord};

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct AccountSnapshot {
    pub id: u64,
    pub debits_pending: i128,
    pub debits_posted: i128,
    pub credits_pending: i128,
    pub credits_posted: i128,
    pub allow_negative: bool,
}

impl AccountSnapshot {
    fn new(id: u64, allow_negative: bool) -> Self {
        Self {
            id,
            debits_pending: 0,
            debits_posted: 0,
            credits_pending: 0,
            credits_posted: 0,
            allow_negative,
        }
    }

    fn available(&self) -> Result<i128, LedgerError> {
        let posted = self
            .credits_posted
            .checked_sub(self.debits_posted)
            .ok_or_else(|| LedgerError::ArithmeticOverflow {
                context: "posted balance overflow".into(),
            })?;
        posted
            .checked_sub(self.debits_pending)
            .ok_or_else(|| LedgerError::ArithmeticOverflow {
                context: "available balance overflow".into(),
            })
    }
}

/// Strategy 1: Global Mutex protecting the entire `Ledger`.
pub struct GlobalMutexEngine {
    inner: Arc<Mutex<Ledger>>,
}

impl GlobalMutexEngine {
    pub fn new(num_accounts: u64, initial_balance: i128) -> Result<Self, LedgerError> {
        let mut ledger = Ledger::with_journal_cap(0);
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
                tenant_id: "bench".into(),
                idempotency_key: None,
                debit_account: AccountId(0),
                credit_account: AccountId(id),
                currency: Currency::USD,
                amount: initial_balance,
                memo: String::new(),
                now_ms: 1,
            })?;
        }
        Ok(Self {
            inner: Arc::new(Mutex::new(ledger)),
        })
    }

    pub fn transfer(&self, from: u64, to: u64, amount: i128, now_ms: u64) -> Result<(), LedgerError> {
        let mut guard = self
            .inner
            .lock()
            .map_err(|_| LedgerError::InvariantViolation("global mutex poisoned".into()))?;
        guard
            .apply_fast(LedgerCommand::Transfer {
                tenant_id: "bench".into(),
                idempotency_key: None,
                debit_account: AccountId(from),
                credit_account: AccountId(to),
                currency: Currency::USD,
                amount,
                memo: String::new(),
                now_ms,
            })
            .map(|_| ())
    }

    pub fn verify_conservation(&self) -> Result<(bool, i128, i128), LedgerError> {
        let guard = self
            .inner
            .lock()
            .map_err(|_| LedgerError::InvariantViolation("global mutex poisoned".into()))?;
        let report = guard.verify_conservation();
        let (d, c) = report
            .currencies
            .first()
            .map(|ct| (ct.debits_posted, ct.credits_posted))
            .unwrap_or((0, 0));
        Ok((report.ok, d, c))
    }
}

/// Strategy 2: Per-account Mutex with strict canonical lock ordering (`min(from, to) -> max(from, to)`).
pub struct OrderedLocksEngine {
    accounts: Vec<Mutex<AccountSnapshot>>,
    tx_seq: AtomicU64,
}

impl OrderedLocksEngine {
    pub fn new(num_accounts: u64, initial_balance: i128) -> Result<Self, LedgerError> {
        let mut accounts = Vec::with_capacity((num_accounts + 1) as usize);
        let mut treasury = AccountSnapshot::new(0, true);
        treasury.debits_posted = initial_balance
            .checked_mul(num_accounts as i128)
            .ok_or_else(|| LedgerError::ArithmeticOverflow {
                context: "treasury seed overflow".into(),
            })?;
        accounts.push(Mutex::new(treasury));

        for id in 1..=num_accounts {
            let mut acc = AccountSnapshot::new(id, false);
            acc.credits_posted = initial_balance;
            accounts.push(Mutex::new(acc));
        }

        Ok(Self {
            accounts,
            tx_seq: AtomicU64::new(1),
        })
    }

    pub fn transfer(&self, from: u64, to: u64, amount: i128) -> Result<u64, LedgerError> {
        if amount <= 0 {
            return Err(LedgerError::NonPositiveAmount(amount));
        }
        if from == to {
            return Err(LedgerError::SameAccountTransfer(AccountId(from)));
        }
        let f_idx = from as usize;
        let t_idx = to as usize;
        if f_idx >= self.accounts.len() {
            return Err(LedgerError::AccountNotFound(AccountId(from)));
        }
        if t_idx >= self.accounts.len() {
            return Err(LedgerError::AccountNotFound(AccountId(to)));
        }

        // Canonical lock ordering prevents AB/BA deadlocks under arbitrary contention.
        let (first, second) = if f_idx < t_idx {
            (f_idx, t_idx)
        } else {
            (t_idx, f_idx)
        };

        let mut g1 = self.accounts[first]
            .lock()
            .map_err(|_| LedgerError::InvariantViolation("account mutex poisoned".into()))?;
        let mut g2 = self.accounts[second]
            .lock()
            .map_err(|_| LedgerError::InvariantViolation("account mutex poisoned".into()))?;

        let (debit, credit) = if from < to {
            (&mut *g1, &mut *g2)
        } else {
            (&mut *g2, &mut *g1)
        };

        if !debit.allow_negative {
            let avail = debit.available()?;
            if avail < amount {
                return Err(LedgerError::InsufficientFunds {
                    account: AccountId(from),
                    required: amount,
                    available: avail,
                });
            }
        }

        debit.debits_posted = debit.debits_posted.checked_add(amount).ok_or_else(|| {
            LedgerError::ArithmeticOverflow {
                context: "debits_posted overflow".into(),
            }
        })?;
        credit.credits_posted = credit.credits_posted.checked_add(amount).ok_or_else(|| {
            LedgerError::ArithmeticOverflow {
                context: "credits_posted overflow".into(),
            }
        })?;

        Ok(self.tx_seq.fetch_add(1, Ordering::Relaxed))
    }

    pub fn verify_conservation(&self) -> Result<(bool, i128, i128), LedgerError> {
        let mut total_d: i128 = 0;
        let mut total_c: i128 = 0;
        let mut neg = false;

        for m in &self.accounts {
            let acc = m
                .lock()
                .map_err(|_| LedgerError::InvariantViolation("account mutex poisoned".into()))?;
            total_d = total_d.saturating_add(acc.debits_posted);
            total_c = total_c.saturating_add(acc.credits_posted);
            if !acc.allow_negative && acc.available()? < 0 {
                neg = true;
            }
        }

        Ok((total_d == total_c && !neg, total_d, total_c))
    }
}

enum ShardMsg {
    IntraTransfer {
        from: u64,
        to: u64,
        amount: i128,
        reply: Sender<Result<(), LedgerError>>,
    },
    ReserveDebit {
        from: u64,
        amount: i128,
        reply: Sender<Result<(), LedgerError>>,
    },
    CommitDebit {
        from: u64,
        amount: i128,
        reply: Sender<Result<(), LedgerError>>,
    },
    AbortDebit {
        from: u64,
        amount: i128,
        reply: Sender<Result<(), LedgerError>>,
    },
    ApplyCredit {
        to: u64,
        amount: i128,
        reply: Sender<Result<(), LedgerError>>,
    },
    Snapshot {
        reply: Sender<Vec<AccountSnapshot>>,
    },
    Shutdown,
}

/// Strategy 3: Partitioned Single-Writer Actor engine (LMAX / TigerBeetle style).
/// Intra-shard transfers execute lock-free inside the owning shard thread.
/// Cross-shard transfers use deterministic two-phase reservation -> credit -> commit.
pub struct PartitionedActorEngine {
    shards: Vec<Sender<ShardMsg>>,
    handles: Vec<JoinHandle<()>>,
    shard_count: usize,
}

impl PartitionedActorEngine {
    pub fn new(
        num_accounts: u64,
        initial_balance: i128,
        shard_count: usize,
    ) -> Result<Self, LedgerError> {
        let shard_count = shard_count.max(1);
        let mut initial_maps: Vec<HashMap<u64, AccountSnapshot>> =
            (0..shard_count).map(|_| HashMap::new()).collect();

        let mut treasury = AccountSnapshot::new(0, true);
        treasury.debits_posted = initial_balance
            .checked_mul(num_accounts as i128)
            .ok_or_else(|| LedgerError::ArithmeticOverflow {
                context: "treasury seed overflow".into(),
            })?;
        initial_maps[0].insert(0, treasury);

        for id in 1..=num_accounts {
            let mut acc = AccountSnapshot::new(id, false);
            acc.credits_posted = initial_balance;
            let idx = (id as usize) % shard_count;
            initial_maps[idx].insert(id, acc);
        }

        let mut shards = Vec::with_capacity(shard_count);
        let mut handles = Vec::with_capacity(shard_count);

        for mut table in initial_maps {
            let (tx, rx): (Sender<ShardMsg>, Receiver<ShardMsg>) = bounded(4096);
            shards.push(tx);
            let handle = thread::spawn(move || {
                while let Ok(msg) = rx.recv() {
                    match msg {
                        ShardMsg::IntraTransfer {
                            from,
                            to,
                            amount,
                            reply,
                        } => {
                            let res = (|| {
                                if amount <= 0 {
                                    return Err(LedgerError::NonPositiveAmount(amount));
                                }
                                if from == to {
                                    return Err(LedgerError::SameAccountTransfer(AccountId(from)));
                                }
                                let debit = table
                                    .get(&from)
                                    .ok_or(LedgerError::AccountNotFound(AccountId(from)))?;
                                if !debit.allow_negative {
                                    let avail = debit.available()?;
                                    if avail < amount {
                                        return Err(LedgerError::InsufficientFunds {
                                            account: AccountId(from),
                                            required: amount,
                                            available: avail,
                                        });
                                    }
                                }
                                if !table.contains_key(&to) {
                                    return Err(LedgerError::AccountNotFound(AccountId(to)));
                                }
                                if let Some(d) = table.get_mut(&from) {
                                    d.debits_posted =
                                        d.debits_posted.checked_add(amount).ok_or_else(|| {
                                            LedgerError::ArithmeticOverflow {
                                                context: "debits_posted overflow".into(),
                                            }
                                        })?;
                                }
                                if let Some(c) = table.get_mut(&to) {
                                    c.credits_posted =
                                        c.credits_posted.checked_add(amount).ok_or_else(|| {
                                            LedgerError::ArithmeticOverflow {
                                                context: "credits_posted overflow".into(),
                                            }
                                        })?;
                                }
                                Ok(())
                            })();
                            let _ = reply.send(res);
                        }
                        ShardMsg::ReserveDebit {
                            from,
                            amount,
                            reply,
                        } => {
                            let res = (|| {
                                if amount <= 0 {
                                    return Err(LedgerError::NonPositiveAmount(amount));
                                }
                                let d = table
                                    .get_mut(&from)
                                    .ok_or(LedgerError::AccountNotFound(AccountId(from)))?;
                                if !d.allow_negative {
                                    let avail = d.available()?;
                                    if avail < amount {
                                        return Err(LedgerError::InsufficientFunds {
                                            account: AccountId(from),
                                            required: amount,
                                            available: avail,
                                        });
                                    }
                                }
                                d.debits_pending =
                                    d.debits_pending.checked_add(amount).ok_or_else(|| {
                                        LedgerError::ArithmeticOverflow {
                                            context: "debits_pending overflow".into(),
                                        }
                                    })?;
                                Ok(())
                            })();
                            let _ = reply.send(res);
                        }
                        ShardMsg::CommitDebit {
                            from,
                            amount,
                            reply,
                        } => {
                            let res = (|| {
                                let d = table
                                    .get_mut(&from)
                                    .ok_or(LedgerError::AccountNotFound(AccountId(from)))?;
                                d.debits_pending =
                                    d.debits_pending.checked_sub(amount).ok_or_else(|| {
                                        LedgerError::InvariantViolation(
                                            "debits_pending underflow on commit".into(),
                                        )
                                    })?;
                                d.debits_posted =
                                    d.debits_posted.checked_add(amount).ok_or_else(|| {
                                        LedgerError::ArithmeticOverflow {
                                            context: "debits_posted overflow on commit".into(),
                                        }
                                    })?;
                                Ok(())
                            })();
                            let _ = reply.send(res);
                        }
                        ShardMsg::AbortDebit {
                            from,
                            amount,
                            reply,
                        } => {
                            let res = (|| {
                                let d = table
                                    .get_mut(&from)
                                    .ok_or(LedgerError::AccountNotFound(AccountId(from)))?;
                                d.debits_pending =
                                    d.debits_pending.checked_sub(amount).ok_or_else(|| {
                                        LedgerError::InvariantViolation(
                                            "debits_pending underflow on abort".into(),
                                        )
                                    })?;
                                Ok(())
                            })();
                            let _ = reply.send(res);
                        }
                        ShardMsg::ApplyCredit { to, amount, reply } => {
                            let res = (|| {
                                let c = table
                                    .get_mut(&to)
                                    .ok_or(LedgerError::AccountNotFound(AccountId(to)))?;
                                c.credits_posted =
                                    c.credits_posted.checked_add(amount).ok_or_else(|| {
                                        LedgerError::ArithmeticOverflow {
                                            context: "credits_posted overflow".into(),
                                        }
                                    })?;
                                Ok(())
                            })();
                            let _ = reply.send(res);
                        }
                        ShardMsg::Snapshot { reply } => {
                            let _ = reply.send(table.values().copied().collect());
                        }
                        ShardMsg::Shutdown => break,
                    }
                }
            });
            handles.push(handle);
        }

        Ok(Self {
            shards,
            handles,
            shard_count,
        })
    }

    pub fn shard_count(&self) -> usize {
        self.shard_count
    }

    pub fn transfer(&self, from: u64, to: u64, amount: i128) -> Result<(), LedgerError> {
        if from == to {
            return Err(LedgerError::SameAccountTransfer(AccountId(from)));
        }
        let s_from = (from as usize) % self.shard_count;
        let s_to = (to as usize) % self.shard_count;

        if s_from == s_to {
            let (reply_tx, reply_rx) = bounded(1);
            self.shards[s_from]
                .send(ShardMsg::IntraTransfer {
                    from,
                    to,
                    amount,
                    reply: reply_tx,
                })
                .map_err(|_| LedgerError::InvariantViolation("shard closed".into()))?;
            return reply_rx
                .recv()
                .map_err(|_| LedgerError::InvariantViolation("shard reply dropped".into()))?;
        }

        // Cross-shard deterministic 2-phase reservation.
        let (r1_tx, r1_rx) = bounded(1);
        self.shards[s_from]
            .send(ShardMsg::ReserveDebit {
                from,
                amount,
                reply: r1_tx,
            })
            .map_err(|_| LedgerError::InvariantViolation("from shard closed".into()))?;
        r1_rx
            .recv()
            .map_err(|_| LedgerError::InvariantViolation("reserve reply dropped".into()))??;

        let (r2_tx, r2_rx) = bounded(1);
        if self.shards[s_to]
            .send(ShardMsg::ApplyCredit {
                to,
                amount,
                reply: r2_tx,
            })
            .is_err()
        {
            let (ab_tx, ab_rx) = bounded(1);
            let _ = self.shards[s_from].send(ShardMsg::AbortDebit {
                from,
                amount,
                reply: ab_tx,
            });
            let _ = ab_rx.recv();
            return Err(LedgerError::InvariantViolation("to shard closed".into()));
        }

        if let Err(err) = r2_rx
            .recv()
            .map_err(|_| LedgerError::InvariantViolation("credit reply dropped".into()))?
        {
            let (ab_tx, ab_rx) = bounded(1);
            let _ = self.shards[s_from].send(ShardMsg::AbortDebit {
                from,
                amount,
                reply: ab_tx,
            });
            let _ = ab_rx.recv();
            return Err(err);
        }

        let (r3_tx, r3_rx) = bounded(1);
        self.shards[s_from]
            .send(ShardMsg::CommitDebit {
                from,
                amount,
                reply: r3_tx,
            })
            .map_err(|_| LedgerError::InvariantViolation("from shard closed on commit".into()))?;
        r3_rx
            .recv()
            .map_err(|_| LedgerError::InvariantViolation("commit reply dropped".into()))?
    }

    pub fn verify_conservation(&self) -> Result<(bool, i128, i128), LedgerError> {
        let mut total_d: i128 = 0;
        let mut total_c: i128 = 0;
        let mut total_dp: i128 = 0;
        let mut total_cp: i128 = 0;
        let mut neg = false;

        for shard in &self.shards {
            let (tx, rx) = bounded(1);
            shard
                .send(ShardMsg::Snapshot { reply: tx })
                .map_err(|_| LedgerError::InvariantViolation("shard closed".into()))?;
            let list = rx
                .recv()
                .map_err(|_| LedgerError::InvariantViolation("snapshot reply dropped".into()))?;
            for acc in list {
                total_d = total_d.saturating_add(acc.debits_posted);
                total_c = total_c.saturating_add(acc.credits_posted);
                total_dp = total_dp.saturating_add(acc.debits_pending);
                total_cp = total_cp.saturating_add(acc.credits_pending);
                if !acc.allow_negative && acc.available()? < 0 {
                    neg = true;
                }
            }
        }

        Ok((total_d == total_c && total_dp == total_cp && !neg, total_d, total_c))
    }
}

impl Drop for PartitionedActorEngine {
    fn drop(&mut self) {
        for tx in &self.shards {
            let _ = tx.send(ShardMsg::Shutdown);
        }
        for h in self.handles.drain(..) {
            let _ = h.join();
        }
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum DurabilityMode {
    InMemory,
    GroupCommit { max_batch: usize, max_wait_us: u64 },
    PerTxFsync,
}

type VerifyReply = Sender<Result<(bool, i128, i128), LedgerError>>;

enum WalMsg {
    Apply {
        cmd: LedgerCommand,
        reply: Sender<Result<(), LedgerError>>,
    },
    Verify {
        reply: VerifyReply,
    },
}

/// Strategy 4: Single-writer durable engine backed by `FileWal` (supports `GroupCommit` and `PerTxFsync`).
pub struct WalEngine {
    tx: Sender<WalMsg>,
    handle: Option<JoinHandle<()>>,
}

impl WalEngine {
    pub fn open(
        wal_path: &Path,
        num_accounts: u64,
        initial_balance: i128,
        mode: DurabilityMode,
    ) -> Result<Self, LedgerError> {
        let (mut wal, _frames, _recovery) = FileWal::open(wal_path)
            .map_err(|e| LedgerError::InvariantViolation(format!("WAL open failed: {e}")))?;

        let mut ledger = Ledger::with_journal_cap(0);
        let init_cmds = {
            let mut v = Vec::with_capacity((num_accounts * 2 + 1) as usize);
            v.push(LedgerCommand::CreateAccount {
                id: AccountId(0),
                label: "Treasury".into(),
                currency: Currency::USD,
                kind: AccountKind::Liability,
                allow_negative: true,
            });
            for id in 1..=num_accounts {
                v.push(LedgerCommand::CreateAccount {
                    id: AccountId(id),
                    label: format!("acc-{id}"),
                    currency: Currency::USD,
                    kind: AccountKind::Liability,
                    allow_negative: false,
                });
                v.push(LedgerCommand::Transfer {
                    tenant_id: "bench".into(),
                    idempotency_key: None,
                    debit_account: AccountId(0),
                    credit_account: AccountId(id),
                    currency: Currency::USD,
                    amount: initial_balance,
                    memo: String::new(),
                    now_ms: 1,
                });
            }
            v
        };
        for c in init_cmds {
            ledger.apply_fast(c)?;
        }

        let (tx, rx): (Sender<WalMsg>, Receiver<WalMsg>) = bounded(4096);

        let handle = thread::spawn(move || {
            let mut batch: Vec<(LedgerCommand, Sender<Result<(), LedgerError>>)> =
                Vec::with_capacity(256);
            loop {
                let first = match rx.recv() {
                    Ok(r) => r,
                    Err(_) => break,
                };
                batch.clear();
                let mut pending_verify: Vec<VerifyReply> = Vec::new();

                match first {
                    WalMsg::Apply { cmd, reply } => batch.push((cmd, reply)),
                    WalMsg::Verify { reply } => pending_verify.push(reply),
                }

                if !batch.is_empty() {
                    if let DurabilityMode::GroupCommit {
                        max_batch,
                        max_wait_us,
                    } = mode
                    {
                        let deadline = Instant::now() + Duration::from_micros(max_wait_us);
                        while batch.len() < max_batch {
                            let now = Instant::now();
                            if now >= deadline {
                                break;
                            }
                            match rx.recv_deadline(deadline) {
                                Ok(WalMsg::Apply { cmd, reply }) => batch.push((cmd, reply)),
                                Ok(WalMsg::Verify { reply }) => pending_verify.push(reply),
                                Err(_) => break,
                            }
                        }
                    }

                    let mut wal_records = Vec::with_capacity(batch.len());
                    let mut outcomes: Vec<Result<(), LedgerError>> =
                        Vec::with_capacity(batch.len());

                    for (cmd, _) in &batch {
                        match ledger.apply_fast(cmd.clone()) {
                            Ok(_) => {
                                if !matches!(mode, DurabilityMode::InMemory) {
                                    wal_records.push(WalRecord::Command {
                                        command: cmd.clone(),
                                    });
                                }
                                outcomes.push(Ok(()));
                            }
                            Err(err) => outcomes.push(Err(err)),
                        }
                    }

                    if !wal_records.is_empty() {
                        let sync = matches!(
                            mode,
                            DurabilityMode::GroupCommit { .. } | DurabilityMode::PerTxFsync
                        );
                        if let Err(e) = wal.append_batch(&wal_records, sync) {
                            for (_, reply) in batch.drain(..) {
                                let _ = reply.send(Err(LedgerError::InvariantViolation(format!(
                                    "WAL write failed: {e}"
                                ))));
                            }
                            for v in pending_verify {
                                let _ = v.send(Err(LedgerError::InvariantViolation(format!(
                                    "WAL write failed: {e}"
                                ))));
                            }
                            break;
                        }
                    }

                    for ((_, reply), outcome) in batch.drain(..).zip(outcomes) {
                        let _ = reply.send(outcome);
                    }
                }

                for v in pending_verify {
                    let report = ledger.verify_conservation();
                    let (d, c) = report
                        .currencies
                        .first()
                        .map(|ct| (ct.debits_posted, ct.credits_posted))
                        .unwrap_or((0, 0));
                    let _ = v.send(Ok((report.ok, d, c)));
                }
            }
        });

        Ok(Self {
            tx,
            handle: Some(handle),
        })
    }

    pub fn transfer(&self, from: u64, to: u64, amount: i128, now_ms: u64) -> Result<(), LedgerError> {
        let (reply_tx, reply_rx) = bounded(1);
        let cmd = LedgerCommand::Transfer {
            tenant_id: "bench".into(),
            idempotency_key: None,
            debit_account: AccountId(from),
            credit_account: AccountId(to),
            currency: Currency::USD,
            amount,
            memo: String::new(),
            now_ms,
        };
        self.tx
            .send(WalMsg::Apply {
                cmd,
                reply: reply_tx,
            })
            .map_err(|_| LedgerError::InvariantViolation("WAL worker stopped".into()))?;
        reply_rx
            .recv()
            .map_err(|_| LedgerError::InvariantViolation("WAL reply dropped".into()))?
    }

    pub fn verify_conservation(&self) -> Result<(bool, i128, i128), LedgerError> {
        let (reply_tx, reply_rx) = bounded(1);
        self.tx
            .send(WalMsg::Verify { reply: reply_tx })
            .map_err(|_| LedgerError::InvariantViolation("WAL worker stopped".into()))?;
        reply_rx
            .recv()
            .map_err(|_| LedgerError::InvariantViolation("WAL verify reply dropped".into()))?
    }
}

impl Drop for WalEngine {
    fn drop(&mut self) {
        let (dummy_tx, _) = bounded(0);
        drop(std::mem::replace(&mut self.tx, dummy_tx));
        if let Some(h) = self.handle.take() {
            let _ = h.join();
        }
    }
}

/// Strategy 5: High-throughput flat-array engine paired with Fixed-Size Binary Batch WAL (`SCFB`, 48 B/tx).
/// Commits up to N transfers in memory in a single O(1) pass, then issues ONE `write_all` + ONE `sync_data()`.
pub struct BatchWalEngine {
    accounts: Vec<AccountSnapshot>,
    wal: Option<FixedBinaryWal>,
    currency: Currency,
}

impl BatchWalEngine {
    pub fn open(
        wal_path: Option<&Path>,
        num_accounts: u64,
        initial_balance: i128,
        currency: Currency,
    ) -> Result<Self, LedgerError> {
        let mut accounts = Vec::with_capacity((num_accounts + 1) as usize);
        let mut treasury = AccountSnapshot::new(0, true);
        treasury.debits_posted = initial_balance
            .checked_mul(num_accounts as i128)
            .ok_or_else(|| LedgerError::ArithmeticOverflow {
                context: "treasury seed overflow".into(),
            })?;
        accounts.push(treasury);
        for id in 1..=num_accounts {
            let mut acc = AccountSnapshot::new(id, false);
            acc.credits_posted = initial_balance;
            accounts.push(acc);
        }

        let wal = match wal_path {
            Some(path) => {
                let (w, _batches, _recovery) = FixedBinaryWal::open(path).map_err(|e| {
                    LedgerError::InvariantViolation(format!("FixedBinaryWal open failed: {e}"))
                })?;
                Some(w)
            }
            None => None,
        };

        Ok(Self {
            accounts,
            wal,
            currency,
        })
    }

    /// Replays existing fixed binary batch records on top of freshly seeded accounts.
    pub fn open_and_replay(
        wal_path: &Path,
        num_accounts: u64,
        initial_balance: i128,
        currency: Currency,
    ) -> Result<(Self, usize), LedgerError> {
        let mut engine = Self::open(None, num_accounts, initial_balance, currency)?;
        let (wal, batches, recovery) = FixedBinaryWal::open(wal_path).map_err(|e| {
            LedgerError::InvariantViolation(format!("FixedBinaryWal open failed: {e}"))
        })?;
        for batch in batches {
            for rec in batch.records {
                let f = rec.debit_account as usize;
                let t = rec.credit_account as usize;
                if f < engine.accounts.len() && t < engine.accounts.len() {
                    engine.accounts[f].debits_posted = engine.accounts[f]
                        .debits_posted
                        .checked_add(rec.amount)
                        .ok_or_else(|| LedgerError::ArithmeticOverflow {
                            context: "replay debit overflow".into(),
                        })?;
                    engine.accounts[t].credits_posted = engine.accounts[t]
                        .credits_posted
                        .checked_add(rec.amount)
                        .ok_or_else(|| LedgerError::ArithmeticOverflow {
                            context: "replay credit overflow".into(),
                        })?;
                }
            }
        }
        engine.wal = Some(wal);
        Ok((engine, recovery.valid_records))
    }

    /// Applies a batch of `(from, to, amount, timestamp_ms)` transfers and flushes 1 binary WAL frame.
    pub fn apply_batch(
        &mut self,
        transfers: &[(u64, u64, i128, u64)],
        sync: bool,
    ) -> Result<(usize, usize), LedgerError> {
        let mut records = Vec::with_capacity(transfers.len());
        let mut committed = 0usize;
        let mut rejected = 0usize;

        for &(from, to, amount, ts_ms) in transfers {
            let f_idx = from as usize;
            let t_idx = to as usize;
            if amount <= 0
                || from == to
                || f_idx >= self.accounts.len()
                || t_idx >= self.accounts.len()
            {
                rejected += 1;
                continue;
            }
            if !self.accounts[f_idx].allow_negative {
                let avail = self.accounts[f_idx].available()?;
                if avail < amount {
                    rejected += 1;
                    continue;
                }
            }
            self.accounts[f_idx].debits_posted = self.accounts[f_idx]
                .debits_posted
                .checked_add(amount)
                .ok_or_else(|| LedgerError::ArithmeticOverflow {
                    context: "batch debit overflow".into(),
                })?;
            self.accounts[t_idx].credits_posted = self.accounts[t_idx]
                .credits_posted
                .checked_add(amount)
                .ok_or_else(|| LedgerError::ArithmeticOverflow {
                    context: "batch credit overflow".into(),
                })?;
            records.push(FixedTransferRecord::posted(
                from,
                to,
                amount,
                self.currency,
                ts_ms,
            ));
            committed += 1;
        }

        if let Some(wal) = self.wal.as_mut() {
            wal.append_batch_records(&records, sync).map_err(|e| {
                LedgerError::InvariantViolation(format!("FixedBinaryWal write failed: {e}"))
            })?;
        }

        Ok((committed, rejected))
    }

    pub fn verify_conservation(&self) -> Result<(bool, i128, i128), LedgerError> {
        let mut total_d: i128 = 0;
        let mut total_c: i128 = 0;
        let mut neg = false;
        for acc in &self.accounts {
            total_d = total_d.saturating_add(acc.debits_posted);
            total_c = total_c.saturating_add(acc.credits_posted);
            if !acc.allow_negative && acc.available()? < 0 {
                neg = true;
            }
        }
        Ok((total_d == total_c && !neg, total_d, total_c))
    }

    pub fn wal_bytes_written(&self) -> usize {
        self.wal.as_ref().map(|w| w.bytes_written()).unwrap_or(0)
    }

    pub fn wal_last_lsn(&self) -> u64 {
        self.wal.as_ref().map(|w| w.last_lsn()).unwrap_or(0)
    }
}
