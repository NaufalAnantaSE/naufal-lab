# ADR-001: Fixed-Point `i128` Minor Units & Immutable Double-Entry Accounting

- **Status:** Accepted
- **Scope:** `crates/settlecore-core`

## Context
Financial ledgers built with IEEE 754 floating-point numbers (`f64`/`f32`) accumulate silent rounding drift (`0.1 + 0.2 != 0.3`). Mutable balance columns (`UPDATE accounts SET balance = balance - x`) erase audit history and make concurrent races difficult to detect or reconcile.

## Decision
1. Represent every monetary quantity as a signed 128-bit integer (`i128`) in currency minor units (`USD`/`EUR` cents, `IDR` minor units) with an explicit `Currency` tag on every account, transfer, and posting.
2. Perform all balance arithmetic strictly with `checked_add` / `checked_sub`, failing closed with `LedgerError::ArithmeticOverflow` on overflow.
3. Enforce strict double-entry conservation: every committed transaction appends an immutable `JournalEntry` whose postings satisfy `sum(debits) == sum(credits)` per currency. Corrections never mutate history; they append a compensating `Reversal` entry referencing `reverses_tx_id`.
4. Across the WASM JSON boundary, serialize all `i128` values as decimal **strings** because JavaScript `Number` loses integer precision above `2^53 - 1` (`Number.MAX_SAFE_INTEGER`).

## Consequences
- Zero rounding errors and exact auditability across 128-bit magnitude.
- Slight serialization overhead for stringified `i128` fields across JS/WASM, offset by eliminating precision corruption bugs.
- Every customer liability account tracks 4 separate monotonic/settled buckets (`debits_pending`, `debits_posted`, `credits_pending`, `credits_posted`).
