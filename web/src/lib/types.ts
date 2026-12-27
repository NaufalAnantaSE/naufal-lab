import type { Metadata } from "next";

export interface SettleCoreCurrencyTotal {
  currency: "USD" | "IDR" | "EUR";
  debits_posted: string;
  credits_posted: string;
  debits_pending: string;
  credits_pending: string;
  balanced_posted: boolean;
  balanced_pending: boolean;
}

export interface SettleCoreAccount {
  id: number;
  label: string;
  currency: "USD" | "IDR" | "EUR";
  kind: string;
  debits_pending: string;
  debits_posted: string;
  credits_pending: string;
  credits_posted: string;
  posted_balance: string;
  available_balance: string;
  allow_negative: boolean;
  frozen: boolean;
}

export interface SettleCoreJournalEntry {
  tx_id: number;
  lsn: number;
  timestamp_ms: number;
  kind: string;
  currency: "USD" | "IDR" | "EUR";
  amount: string;
  debit_account: number;
  credit_account: number;
  memo: string;
  idempotency_key: string | null;
  pending_ref_id: number | null;
  reverses_tx_id: number | null;
  status: string;
}

export interface SettleCorePendingTransfer {
  id: number;
  debit_account: number;
  credit_account: number;
  currency: "USD" | "IDR" | "EUR";
  amount: string;
  expires_at_ms: number | null;
  memo: string;
}

export interface SettleCoreSnapshot {
  now_ms: number;
  state_hash_hex: string;
  last_stage: string;
  conservation: {
    ok: boolean;
    journal_balanced: boolean;
    total_accounts: number;
    total_journal_entries: number;
    negative_account_violations: number[];
    currencies: SettleCoreCurrencyTotal[];
  };
  wal: {
    frame_count: number;
    byte_len: number;
    last_lsn: number;
    last_hash_hex: string;
    chain_valid: boolean;
    chain_error: string | null;
    tampered_lsn: number | null;
    tampered_offset: number | null;
    tampered_expected_hex: string | null;
    tampered_actual_hex: string | null;
    tampered_reason: string | null;
    recent_frames: { lsn: number; byte_offset: number }[];
  };
  accounts: SettleCoreAccount[];
  journal: SettleCoreJournalEntry[];
  pending_transfers: SettleCorePendingTransfer[];
}

export interface FrameSegment {
  name: string;
  offset: number;
  len: number;
  hex: string;
}

export interface InspectedFrame {
  magic: string;
  version: number;
  flags: number;
  lsn: number;
  payload_len: number;
  prev_hash_hex: string;
  frame_hash_hex: string;
  crc32c_hex: string;
  crc_valid: boolean;
  hash_valid: boolean;
  byte_offset: number;
  total_len: number;
  payload_json: string;
  segments: FrameSegment[];
}

export interface WasmEnvelope<T = Record<string, unknown>> {
  ok: boolean;
  result?: T;
  snapshot?: SettleCoreSnapshot;
  error?: string;
  error_code?: string;
  elapsedMs: number;
}

export const LAB_META: Metadata = {
  title: "Naufal Systems Lab — Interactive Systems Engineering",
  description:
    "Open-source systems built in Rust & WebAssembly to be inspected, stress-tested, and broken in your browser.",
};
