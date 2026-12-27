# ADR-002: Two-Phase Transfers & Payload-Fingerprinted Idempotency

- **Status:** Accepted
- **Scope:** `crates/settlecore-core`

## Context
Payment networks routinely separate authorization (fund reservation) from settlement (capture or void), and clients routinely retry timed-out requests. Naive idempotency that checks only the key string silently accepts mutated payloads (for example, retrying the same key with a different amount).

## Decision
1. Support two-phase transfers natively via `CreatePending` (with explicit `expires_at_ms`), `PostPending` (supports partial capture `0 < capture <= pending`, releasing the unused remainder automatically), `VoidPending`, and deterministic `ExpirePending`.
2. Compute `available_balance = posted_balance - pending_outbound`, ensuring pending holds immediately prevent double-spend without altering settled posted totals.
3. Scope idempotency keys by `(tenant_id, idempotency_key)` and store the SHA-256 fingerprint of the canonical business payload (`accounts`, `currency`, `amount`, `expires_at_ms`, `memo` — intentionally excluding retry wall-clock `now_ms`).
   - Same key + identical hash returns the original committed receipt with `idempotent_replay: true`.
   - Same key + different hash fails closed with `LedgerError::IdempotencyConflict` (`409`).
4. Cache only committed receipts; rejected domain errors (such as `InsufficientFunds`) remain retryable after remediation.

## Consequences
- Matches real card/payment-rail authorization semantics (ISO 8583 / Stripe / TigerBeetle).
- Prevents silent retry mutations while keeping legitimate network retries safe across timestamps.
