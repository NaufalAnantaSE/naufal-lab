"use client";

import {
  AlertTriangle,
  ArrowRightLeft,
  CheckCircle2,
  Clock,
  Cpu,
  Database,
  Flame,
  Lock,
  RotateCcw,
  ShieldAlert,
  ShieldCheck,
  Terminal,
  Zap,
} from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { LabHeader } from "@/components/lab/LabHeader";
import { formatMinor, SettleCoreClient } from "@/lib/settlecore-client";
import type { InspectedFrame, SettleCoreSnapshot } from "@/lib/types";
import { ArchitectureXRay } from "./ArchitectureXRay";
import { BenchmarksView } from "./BenchmarksView";
import { RigorTab } from "./RigorTab";

type TabId = "sandbox" | "xray" | "benchmarks" | "rigor";

function decimalToMinorString(input: string): string | null {
  const cleaned = input.trim().replaceAll(",", "");
  if (!/^\d+(\.\d{1,2})?$/.test(cleaned)) return null;
  const [intPart = "0", fracPart = ""] = cleaned.split(".");
  const padded = fracPart.padEnd(2, "0");
  const combined = `${intPart}${padded}`.replace(/^0+/, "") || "0";
  return combined === "0" ? null : combined;
}

export function SettleCoreWorkbench() {
  const clientRef = useRef<SettleCoreClient | null>(null);
  const [tab, setTab] = useState<TabId>("sandbox");
  const [snapshot, setSnapshot] = useState<SettleCoreSnapshot | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [initError, setInitError] = useState<string | null>(null);

  // Scenario controls & result banner
  const [burstCount, setBurstCount] = useState<1000 | 10000 | 50000>(10000);
  const [burstDist, setBurstDist] = useState<"uniform" | "zipf_hot">("zipf_hot");
  const [scenarioOutput, setScenarioOutput] = useState<{
    title: string;
    ok: boolean;
    elapsedMs: number;
    data: Record<string, unknown>;
  } | null>(null);

  // WAL Inspector state
  const [selectedLsn, setSelectedLsn] = useState<number>(1);
  const [inspected, setInspected] = useState<InspectedFrame | null>(null);

  // Manual Console state
  const [debitId, setDebitId] = useState<number>(2);
  const [creditId, setCreditId] = useState<number>(3);
  const [currency, setCurrency] = useState<"USD" | "IDR" | "EUR">("USD");
  const [amountInput, setAmountInput] = useState<string>("25.00");
  const [idemKey, setIdemKey] = useState<string>("");
  const [memo, setMemo] = useState<string>("manual demo transfer");
  const [txMode, setTxMode] = useState<"single" | "pending">("single");
  const [ttlSeconds, setTtlSeconds] = useState<number>(300);
  const [consoleMsg, setConsoleMsg] = useState<{
    ok: boolean;
    title: string;
    detail: string;
  } | null>(null);

  const inspectLsn = useCallback(async (lsn: number) => {
    const client = clientRef.current;
    if (!client) return;
    setSelectedLsn(lsn);
    const res = await client.call<InspectedFrame>("inspect_wal_frame", { lsn });
    if (res.ok && res.result) {
      setInspected(res.result);
    }
    if (res.snapshot) setSnapshot(res.snapshot);
  }, []);

  const bootstrap = useCallback(async () => {
    if (!clientRef.current) {
      clientRef.current = new SettleCoreClient();
    }
    setBusy("init");
    setInitError(null);
    try {
      const res = await clientRef.current.call("reset");
      if (!res.ok) throw new Error(res.error || "Failed to initialize WASM ledger");
      if (res.snapshot) {
        setSnapshot(res.snapshot);
        const latest = res.snapshot.wal.last_lsn || 1;
        setSelectedLsn(latest);
        const frameRes = await clientRef.current.call<InspectedFrame>("inspect_wal_frame", {
          lsn: latest,
        });
        if (frameRes.ok && frameRes.result) setInspected(frameRes.result);
      }
      setScenarioOutput(null);
      setConsoleMsg(null);
    } catch (err) {
      setInitError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(null);
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    const params = new URLSearchParams(window.location.search);
    const t = params.get("tab");
    if (t === "xray" || t === "benchmarks" || t === "rigor" || t === "sandbox") {
      queueMicrotask(() => {
        if (!cancelled) setTab(t);
      });
    }
    queueMicrotask(() => {
      if (!cancelled) void bootstrap();
    });
    return () => {
      cancelled = true;
      clientRef.current?.terminate();
      clientRef.current = null;
    };
  }, [bootstrap]);

  const accountsByCurrency = useMemo(() => {
    return (snapshot?.accounts ?? []).filter((a) => a.currency === currency);
  }, [snapshot, currency]);

  const handleCurrencyChange = (next: "USD" | "IDR" | "EUR") => {
    setCurrency(next);
    const matching = (snapshot?.accounts ?? []).filter((a) => a.currency === next && !a.allow_negative);
    if (matching[0]) setDebitId(matching[0].id);
    if (matching[1]) {
      setCreditId(matching[1].id);
    } else {
      const alt = (snapshot?.accounts ?? []).find((a) => a.currency === next && a.id !== matching[0]?.id);
      if (alt) setCreditId(alt.id);
    }
  };

  const runScenario = async (
    action: string,
    title: string,
    payload: Record<string, unknown> = {}
  ) => {
    const client = clientRef.current;
    if (!client) return;
    setBusy(action);
    try {
      const res = await client.call(action, payload);
      if (res.snapshot) {
        setSnapshot(res.snapshot);
        if (action === "scenario_tamper_flip" && res.snapshot.wal.tampered_lsn) {
          void inspectLsn(res.snapshot.wal.tampered_lsn);
        }
      }
      const data = { ...(res.result ?? {}) };
      if (action === "run_burst" && typeof data.count === "number" && res.elapsedMs > 0) {
        data.wasm_elapsed_ms = Number(res.elapsedMs.toFixed(2));
        data.wasm_ops_per_sec = Math.round(data.count / (res.elapsedMs / 1000));
      }
      setScenarioOutput({
        title,
        ok: res.ok,
        elapsedMs: res.elapsedMs,
        data,
      });
    } catch (err) {
      setScenarioOutput({
        title,
        ok: false,
        elapsedMs: 0,
        data: { error: err instanceof Error ? err.message : String(err) },
      });
    } finally {
      setBusy(null);
    }
  };

  const handleManualSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const client = clientRef.current;
    if (!client) return;
    const minor = decimalToMinorString(amountInput);
    if (!minor) {
      setConsoleMsg({
        ok: false,
        title: "Invalid amount",
        detail: "Enter a positive amount with up to 2 decimal places (e.g. 25.00).",
      });
      return;
    }
    setBusy("manual");
    try {
      const action = txMode === "pending" ? "create_pending" : "transfer";
      const payload: Record<string, unknown> = {
        debit_account: debitId,
        credit_account: creditId,
        currency,
        amount: minor,
        memo,
      };
      if (idemKey.trim()) payload.idempotency_key = idemKey.trim();
      if (txMode === "pending") payload.expires_in_s = ttlSeconds;

      const res = await client.call(action, payload);
      if (res.snapshot) {
        setSnapshot(res.snapshot);
        if (res.snapshot.wal.last_lsn) void inspectLsn(res.snapshot.wal.last_lsn);
      }
      if (res.ok) {
        setConsoleMsg({
          ok: true,
          title:
            res.result?.idempotent_replay === true
              ? "Idempotent Replay (No Balance Mutation)"
              : txMode === "pending"
                ? "Pending Hold Reserved"
                : "Transfer Posted",
          detail: JSON.stringify(res.result, null, 2),
        });
      } else {
        setConsoleMsg({
          ok: false,
          title: res.error_code || "Rejected",
          detail: res.error || "Command rejected",
        });
      }
    } finally {
      setBusy(null);
    }
  };

  const handleJournalAction = async (action: string, payload: Record<string, unknown>) => {
    const client = clientRef.current;
    if (!client) return;
    setBusy(action);
    try {
      const res = await client.call(action, payload);
      if (res.snapshot) {
        setSnapshot(res.snapshot);
        if (res.snapshot.wal.last_lsn) void inspectLsn(res.snapshot.wal.last_lsn);
      }
      setConsoleMsg({
        ok: res.ok,
        title: res.ok ? `Action '${action}' committed` : `Action '${action}' rejected`,
        detail: res.ok ? JSON.stringify(res.result, null, 2) : res.error || "Error",
      });
    } finally {
      setBusy(null);
    }
  };

  const accountLabel = (id: number) =>
    snapshot?.accounts.find((a) => a.id === id)?.label ?? `Account #${id}`;

  const conservationOk = snapshot?.conservation.ok ?? true;
  const walValid = snapshot?.wal.chain_valid ?? true;

  return (
    <div className="min-h-screen bg-[var(--bg)] text-[var(--ink)]">
      <LabHeader current="settlecore" />

      {/* Sticky Invariant Bar */}
      <div className="sticky top-14 z-20 border-b border-[var(--border)] bg-[var(--surface)]/95 backdrop-blur-sm">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-2 px-4 py-2.5 sm:px-6">
          <div className="flex flex-wrap items-center gap-2 text-[11px] font-mono-tabular">
            <span
              data-testid="conservation-badge"
              className={`inline-flex items-center gap-1.5 rounded border px-2 py-0.5 font-medium ${
                conservationOk
                  ? "border-[var(--pass-border)] bg-[var(--pass-bg)] text-[var(--pass)]"
                  : "border-[var(--fail-border)] bg-[var(--fail-bg)] text-[var(--fail)]"
              }`}
            >
              {conservationOk ? (
                <CheckCircle2 className="h-3.5 w-3.5" />
              ) : (
                <AlertTriangle className="h-3.5 w-3.5" />
              )}
              sum(D) == sum(C): {conservationOk ? "PASS" : "FAIL"}
            </span>

            <span
              data-testid="wal-badge"
              className={`inline-flex items-center gap-1.5 rounded border px-2 py-0.5 font-medium ${
                walValid
                  ? "border-[var(--pass-border)] bg-[var(--pass-bg)] text-[var(--pass)]"
                  : "border-[var(--fail-border)] bg-[var(--fail-bg)] text-[var(--fail)]"
              }`}
            >
              {walValid ? (
                <ShieldCheck className="h-3.5 w-3.5" />
              ) : (
                <ShieldAlert className="h-3.5 w-3.5" />
              )}
              WAL LSN #{snapshot?.wal.last_lsn ?? 0} · {walValid ? "VALID" : "TAMPERED"}
            </span>

            <span className="hidden items-center gap-1 rounded border border-[var(--border)] bg-[var(--surface-subtle)] px-2 py-0.5 text-[var(--muted)] md:inline-flex">
              <Cpu className="h-3 w-3" />
              Rust WASM (Web Worker)
            </span>
          </div>

          <button
            type="button"
            onClick={() => void bootstrap()}
            disabled={busy !== null}
            className="inline-flex h-7 items-center gap-1.5 rounded border border-[var(--border)] bg-[var(--surface)] px-2.5 text-xs font-medium text-[var(--muted)] transition-colors hover:border-[var(--border-strong)] hover:text-[var(--ink)] disabled:opacity-50"
          >
            <RotateCcw className="h-3 w-3" />
            Reset Ledger
          </button>
        </div>
      </div>

      <main className="mx-auto max-w-6xl px-4 py-8 sm:px-6">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="font-mono-tabular text-[11px] font-medium uppercase tracking-widest text-[var(--muted)]">
              System #01 · Core Banking Engine
            </p>
            <h1 className="mt-1 text-2xl font-semibold tracking-tight sm:text-3xl">SettleCore</h1>
            <p className="mt-1 text-sm text-[var(--muted)]">
              Fixed-point <code className="font-mono-tabular">i128</code> double-entry ledger,
              two-phase holds, idempotency fingerprinting, and crash-safe Binary WAL running live
              in your browser.
            </p>
          </div>
          {snapshot && (
            <div className="editorial-subtle rounded px-3 py-2 text-right font-mono-tabular text-[11px]">
              <p className="text-[10px] uppercase tracking-wider text-[var(--muted)]">
                State Hash (SHA-256)
              </p>
              <p className="text-[var(--ink)]">{snapshot.state_hash_hex.slice(0, 18)}...</p>
            </div>
          )}
        </div>

        {/* Navigation Tabs */}
        <div
          role="tablist"
          aria-label="SettleCore views"
          className="mt-6 flex overflow-x-auto border-b border-[var(--border)]"
        >
          {[
            { id: "sandbox", label: "Interactive Sandbox" },
            { id: "xray", label: "Architecture & WAL X-Ray" },
            { id: "benchmarks", label: "Native Benchmarks" },
            { id: "rigor", label: "Rigor & AI Review Log" },
          ].map((item) => {
            const active = tab === item.id;
            return (
              <button
                key={item.id}
                role="tab"
                type="button"
                aria-selected={active}
                onClick={() => setTab(item.id as TabId)}
                className={`whitespace-nowrap border-b-2 px-4 py-2.5 text-xs font-medium transition-colors sm:text-sm ${
                  active
                    ? "border-[var(--ink)] text-[var(--ink)]"
                    : "border-transparent text-[var(--muted)] hover:text-[var(--ink)]"
                }`}
              >
                {item.label}
              </button>
            );
          })}
        </div>

        {initError && (
          <div className="mt-6 rounded border border-[var(--fail-border)] bg-[var(--fail-bg)] p-4 text-xs text-[var(--fail)]">
            Failed to initialize Rust WASM module: {initError}
          </div>
        )}

        <div className="mt-6">
          {tab === "sandbox" && (
            <div className="space-y-6">
              {/* Guided 6-Scenario Bar */}
              <section>
                <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h2 className="text-sm font-semibold tracking-tight">
                      Guided Proof Scenarios (1-Click)
                    </h2>
                    <p className="text-xs text-[var(--muted)]">
                      Each button runs real Rust code inside the Web Worker to prove one core
                      banking guarantee.
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    <select
                      aria-label="Burst transaction count"
                      value={burstCount}
                      onChange={(e) => setBurstCount(Number(e.target.value) as 1000 | 10000 | 50000)}
                      className="h-7 rounded border border-[var(--border)] bg-[var(--surface)] px-2 font-mono-tabular text-[11px]"
                    >
                      <option value={1000}>1,000 txs</option>
                      <option value={10000}>10,000 txs</option>
                      <option value={50000}>50,000 txs</option>
                    </select>
                    <select
                      aria-label="Burst traffic distribution"
                      value={burstDist}
                      onChange={(e) => setBurstDist(e.target.value as "uniform" | "zipf_hot")}
                      className="h-7 rounded border border-[var(--border)] bg-[var(--surface)] px-2 font-mono-tabular text-[11px]"
                    >
                      <option value="uniform">Uniform</option>
                      <option value="zipf_hot">Zipf 80/20 Hot</option>
                    </select>
                  </div>
                </div>

                <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                  <button
                    type="button"
                    disabled={busy !== null}
                    onClick={() =>
                      void runScenario(
                        "run_burst",
                        `Burst Load (${burstCount.toLocaleString()} txs · ${burstDist})`,
                        { count: burstCount, distribution: burstDist }
                      )
                    }
                    className="editorial-card group flex flex-col items-start rounded-md p-4 text-left transition-colors hover:border-[var(--border-strong)] disabled:opacity-50"
                  >
                    <div className="flex w-full items-center justify-between">
                      <span className="inline-flex h-7 w-7 items-center justify-center rounded border border-[var(--border)] bg-[var(--surface-subtle)]">
                        <Zap className="h-3.5 w-3.5" />
                      </span>
                      <span className="font-mono-tabular text-[10px] uppercase text-[var(--muted)]">
                        {busy === "run_burst" ? "Running..." : "Run ->"}
                      </span>
                    </div>
                    <h3 className="mt-3 text-sm font-semibold">Burst Load Test</h3>
                    <p className="mt-1 text-xs text-[var(--muted)]">
                      Fires {burstCount.toLocaleString()} transfers across 1,000 accounts in WASM
                      and verifies conservation.
                    </p>
                  </button>

                  <button
                    type="button"
                    disabled={busy !== null}
                    onClick={() =>
                      void runScenario("scenario_double_spend", "Double-Spend Race (100x)")
                    }
                    className="editorial-card flex flex-col items-start rounded-md p-4 text-left transition-colors hover:border-[var(--border-strong)] disabled:opacity-50"
                  >
                    <div className="flex w-full items-center justify-between">
                      <span className="inline-flex h-7 w-7 items-center justify-center rounded border border-[var(--border)] bg-[var(--surface-subtle)]">
                        <Lock className="h-3.5 w-3.5" />
                      </span>
                      <span className="font-mono-tabular text-[10px] uppercase text-[var(--muted)]">
                        {busy === "scenario_double_spend" ? "Running..." : "Run ->"}
                      </span>
                    </div>
                    <h3 className="mt-3 text-sm font-semibold">Double-Spend Race</h3>
                    <p className="mt-1 text-xs text-[var(--muted)]">
                      100 attempts to drain a single $100 balance: strictly 1 succeeds, 99 rejected.
                    </p>
                  </button>

                  <button
                    type="button"
                    disabled={busy !== null}
                    onClick={() =>
                      void runScenario("scenario_two_phase", "Two-Phase Lifecycle")
                    }
                    className="editorial-card flex flex-col items-start rounded-md p-4 text-left transition-colors hover:border-[var(--border-strong)] disabled:opacity-50"
                  >
                    <div className="flex w-full items-center justify-between">
                      <span className="inline-flex h-7 w-7 items-center justify-center rounded border border-[var(--border)] bg-[var(--surface-subtle)]">
                        <Clock className="h-3.5 w-3.5" />
                      </span>
                      <span className="font-mono-tabular text-[10px] uppercase text-[var(--muted)]">
                        {busy === "scenario_two_phase" ? "Running..." : "Run ->"}
                      </span>
                    </div>
                    <h3 className="mt-3 text-sm font-semibold">Two-Phase Hold / Capture</h3>
                    <p className="mt-1 text-xs text-[var(--muted)]">
                      Partial capture ($250 hold -&gt; $200 post), void, and TTL expiration via
                      logical clock.
                    </p>
                  </button>

                  <button
                    type="button"
                    disabled={busy !== null}
                    onClick={() =>
                      void runScenario(
                        "scenario_idempotency",
                        "Idempotency Replay & Conflict (409)"
                      )
                    }
                    className="editorial-card flex flex-col items-start rounded-md p-4 text-left transition-colors hover:border-[var(--border-strong)] disabled:opacity-50"
                  >
                    <div className="flex w-full items-center justify-between">
                      <span className="inline-flex h-7 w-7 items-center justify-center rounded border border-[var(--border)] bg-[var(--surface-subtle)]">
                        <ArrowRightLeft className="h-3.5 w-3.5" />
                      </span>
                      <span className="font-mono-tabular text-[10px] uppercase text-[var(--muted)]">
                        {busy === "scenario_idempotency" ? "Running..." : "Run ->"}
                      </span>
                    </div>
                    <h3 className="mt-3 text-sm font-semibold">Idempotency 409 Guard</h3>
                    <p className="mt-1 text-xs text-[var(--muted)]">
                      Exact retry replays receipt; mutated amount with same key fails with 409
                      conflict.
                    </p>
                  </button>

                  <button
                    type="button"
                    disabled={busy !== null}
                    onClick={() =>
                      void runScenario("scenario_torn_wal", "Crash & Torn-WAL Recovery")
                    }
                    className="editorial-card flex flex-col items-start rounded-md p-4 text-left transition-colors hover:border-[var(--border-strong)] disabled:opacity-50"
                  >
                    <div className="flex w-full items-center justify-between">
                      <span className="inline-flex h-7 w-7 items-center justify-center rounded border border-[var(--border)] bg-[var(--surface-subtle)]">
                        <Database className="h-3.5 w-3.5" />
                      </span>
                      <span className="font-mono-tabular text-[10px] uppercase text-[var(--muted)]">
                        {busy === "scenario_torn_wal" ? "Running..." : "Run ->"}
                      </span>
                    </div>
                    <h3 className="mt-3 text-sm font-semibold">Torn-WAL Recovery</h3>
                    <p className="mt-1 text-xs text-[var(--muted)]">
                      Slices 17 bytes off trailing frame, recovers cleanly, and verifies SHA-256
                      state hash match.
                    </p>
                  </button>

                  <button
                    type="button"
                    disabled={busy !== null}
                    onClick={() =>
                      void runScenario("scenario_tamper_flip", "1-Byte Mid-Log Tamper Flip")
                    }
                    className="editorial-card flex flex-col items-start rounded-md p-4 text-left transition-colors hover:border-[var(--fail-border)] disabled:opacity-50"
                  >
                    <div className="flex w-full items-center justify-between">
                      <span className="inline-flex h-7 w-7 items-center justify-center rounded border border-[var(--fail-border)] bg-[var(--fail-bg)] text-[var(--fail)]">
                        <Flame className="h-3.5 w-3.5" />
                      </span>
                      <span className="font-mono-tabular text-[10px] uppercase text-[var(--fail)]">
                        {busy === "scenario_tamper_flip" ? "Running..." : "Break ->"}
                      </span>
                    </div>
                    <h3 className="mt-3 text-sm font-semibold">1-Byte Tamper Flip</h3>
                    <p className="mt-1 text-xs text-[var(--muted)]">
                      Corrupts 1 bit in historical WAL frame #3; CRC32C &amp; SHA-256 chain alarm
                      fires instantly.
                    </p>
                  </button>
                </div>
              </section>

              {/* Scenario Result Banner */}
              {scenarioOutput && (
                <section
                  data-testid="scenario-result"
                  className={`rounded-md border p-4 ${
                    scenarioOutput.data.tampered === true
                      ? "border-[var(--fail-border)] bg-[var(--fail-bg)]"
                      : scenarioOutput.ok
                        ? "border-[var(--pass-border)] bg-[var(--pass-bg)]"
                        : "border-[var(--fail-border)] bg-[var(--fail-bg)]"
                  }`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2 text-sm font-semibold">
                      <Terminal className="h-4 w-4" />
                      <span>{scenarioOutput.title}</span>
                    </div>
                    <div className="flex items-center gap-2 font-mono-tabular text-[11px]">
                      <span>WASM wall: {scenarioOutput.elapsedMs.toFixed(2)} ms</span>
                      {scenarioOutput.data.tampered === true && (
                        <button
                          type="button"
                          onClick={() => setTab("xray")}
                          className="rounded border border-[var(--fail-border)] bg-[var(--surface)] px-2 py-0.5 font-sans text-[11px] font-medium text-[var(--fail)]"
                        >
                          Inspect Corrupted Bytes
                        </button>
                      )}
                    </div>
                  </div>
                  <pre className="mt-3 max-h-64 overflow-auto rounded border border-[var(--border)] bg-[var(--surface)] p-3 font-mono-tabular text-[11px] leading-relaxed text-[var(--ink)]">
                    {JSON.stringify(scenarioOutput.data, null, 2)}
                  </pre>
                </section>
              )}

              {/* Accounts + Manual Console */}
              <section className="grid gap-6 lg:grid-cols-[1.35fr_1fr]">
                <div className="editorial-card min-w-0 rounded-md p-5">
                  <div className="flex items-center justify-between border-b border-[var(--border)] pb-3">
                    <h2 className="text-sm font-semibold tracking-tight">
                      Live Multi-Currency Accounts
                    </h2>
                    <span className="font-mono-tabular text-[11px] text-[var(--muted)]">
                      {snapshot?.accounts.length ?? 0} accounts · {snapshot?.wal.byte_len ?? 0} B WAL
                    </span>
                  </div>
                  <div className="mt-3 overflow-x-auto">
                    <table className="w-full min-w-[520px] text-left text-xs">
                      <thead className="border-b border-[var(--border)] font-mono-tabular text-[10px] uppercase text-[var(--muted)]">
                        <tr>
                          <th className="py-2 pr-3">Account</th>
                          <th className="py-2 pr-3">CCY</th>
                          <th className="py-2 pr-3 text-right">Posted</th>
                          <th className="py-2 pr-3 text-right">Pending Out</th>
                          <th className="py-2 text-right">Available</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[var(--border)] font-mono-tabular text-[11px]">
                        {(snapshot?.accounts ?? []).map((acc) => (
                          <tr key={acc.id}>
                            <td className="py-2 pr-3 font-sans font-medium text-[var(--ink)]">
                              <span className="font-mono-tabular text-[10px] text-[var(--muted)]">
                                #{acc.id}
                              </span>{" "}
                              {acc.label}
                              {acc.allow_negative && (
                                <span className="ml-1.5 rounded border border-[var(--border)] bg-[var(--surface-subtle)] px-1 py-0.5 font-mono-tabular text-[9px] text-[var(--muted)]">
                                  CONTRA
                                </span>
                              )}
                            </td>
                            <td className="py-2 pr-3 text-[var(--muted)]">{acc.currency}</td>
                            <td className="py-2 pr-3 text-right">
                              {formatMinor(acc.posted_balance, acc.currency)}
                            </td>
                            <td className="py-2 pr-3 text-right text-[var(--warn)]">
                              {acc.debits_pending !== "0"
                                ? formatMinor(acc.debits_pending, acc.currency)
                                : "—"}
                            </td>
                            <td className="py-2 text-right font-semibold">
                              {formatMinor(acc.available_balance, acc.currency)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>

                  {/* Active Pending Holds */}
                  {(snapshot?.pending_transfers.length ?? 0) > 0 && (
                    <div className="mt-5 border-t border-[var(--border)] pt-4">
                      <div className="mb-2 flex items-center justify-between">
                        <h3 className="text-xs font-semibold text-[var(--warn)]">
                          Active Two-Phase Pending Holds ({snapshot?.pending_transfers.length})
                        </h3>
                        <button
                          type="button"
                          onClick={() => void handleJournalAction("expire_pending", { advance_s: 600 })}
                          className="rounded border border-[var(--warn-border)] bg-[var(--warn-bg)] px-2 py-0.5 text-[11px] font-medium text-[var(--warn)]"
                        >
                          Advance Clock +10m (Expire)
                        </button>
                      </div>
                      <div className="space-y-2">
                        {snapshot?.pending_transfers.map((p) => (
                          <div
                            key={p.id}
                            className="editorial-subtle flex flex-wrap items-center justify-between gap-2 rounded p-2.5 text-xs"
                          >
                            <div className="font-mono-tabular">
                              <span className="font-semibold">#{p.id}</span>{" "}
                              {accountLabel(p.debit_account)} -&gt; {accountLabel(p.credit_account)}{" "}
                              <strong>{formatMinor(p.amount, p.currency)}</strong>
                            </div>
                            <div className="flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() =>
                                  void handleJournalAction("post_pending", { pending_id: p.id })
                                }
                                className="rounded border border-[var(--pass-border)] bg-[var(--pass-bg)] px-2 py-0.5 text-[11px] font-medium text-[var(--pass)]"
                              >
                                Post Full
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  void handleJournalAction("void_pending", { pending_id: p.id })
                                }
                                className="rounded border border-[var(--border)] bg-[var(--surface)] px-2 py-0.5 text-[11px] font-medium text-[var(--muted)] hover:text-[var(--ink)]"
                              >
                                Void
                              </button>
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>

                {/* Manual Transfer & Reversal Console */}
                <form
                  onSubmit={(e) => void handleManualSubmit(e)}
                  className="editorial-card min-w-0 rounded-md p-5"
                >
                  <div className="border-b border-[var(--border)] pb-3">
                    <h2 className="text-sm font-semibold tracking-tight">
                      Manual Transfer Console
                    </h2>
                    <p className="text-xs text-[var(--muted)]">
                      Submit single-phase transfers or two-phase holds with optional idempotency
                      keys.
                    </p>
                  </div>

                  <div className="mt-4 space-y-3 text-xs">
                    <div className="grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        onClick={() => setTxMode("single")}
                        className={`rounded border px-2 py-1.5 font-medium ${
                          txMode === "single"
                            ? "border-[var(--ink)] bg-[var(--ink)] text-[var(--bg)]"
                            : "border-[var(--border)] bg-[var(--surface)] text-[var(--muted)]"
                        }`}
                      >
                        Single-Phase Post
                      </button>
                      <button
                        type="button"
                        onClick={() => setTxMode("pending")}
                        className={`rounded border px-2 py-1.5 font-medium ${
                          txMode === "pending"
                            ? "border-[var(--ink)] bg-[var(--ink)] text-[var(--bg)]"
                            : "border-[var(--border)] bg-[var(--surface)] text-[var(--muted)]"
                        }`}
                      >
                        Two-Phase Hold
                      </button>
                    </div>

                    <div className="grid grid-cols-3 gap-2">
                      <label className="block">
                        <span className="text-[11px] text-[var(--muted)]">Currency</span>
                        <select
                          value={currency}
                          onChange={(e) =>
                            handleCurrencyChange(e.target.value as "USD" | "IDR" | "EUR")
                          }
                          className="mt-1 h-8 w-full rounded border border-[var(--border)] bg-[var(--surface)] px-2 font-mono-tabular"
                        >
                          <option value="USD">USD</option>
                          <option value="IDR">IDR</option>
                          <option value="EUR">EUR</option>
                        </select>
                      </label>
                      <label className="col-span-2 block">
                        <span className="text-[11px] text-[var(--muted)]">Amount</span>
                        <input
                          type="text"
                          value={amountInput}
                          onChange={(e) => setAmountInput(e.target.value)}
                          placeholder="25.00"
                          className="mt-1 h-8 w-full rounded border border-[var(--border)] bg-[var(--surface)] px-2.5 font-mono-tabular"
                        />
                      </label>
                    </div>

                    <div className="grid grid-cols-2 gap-2">
                      <label className="block">
                        <span className="text-[11px] text-[var(--muted)]">Debit (From)</span>
                        <select
                          value={debitId}
                          onChange={(e) => setDebitId(Number(e.target.value))}
                          className="mt-1 h-8 w-full rounded border border-[var(--border)] bg-[var(--surface)] px-2"
                        >
                          {accountsByCurrency.map((a) => (
                            <option key={a.id} value={a.id}>
                              #{a.id} {a.label}
                            </option>
                          ))}
                        </select>
                      </label>
                      <label className="block">
                        <span className="text-[11px] text-[var(--muted)]">Credit (To)</span>
                        <select
                          value={creditId}
                          onChange={(e) => setCreditId(Number(e.target.value))}
                          className="mt-1 h-8 w-full rounded border border-[var(--border)] bg-[var(--surface)] px-2"
                        >
                          {accountsByCurrency.map((a) => (
                            <option key={a.id} value={a.id}>
                              #{a.id} {a.label}
                            </option>
                          ))}
                        </select>
                      </label>
                    </div>

                    <div className="grid grid-cols-2 gap-2">
                      <label className="block">
                        <span className="text-[11px] text-[var(--muted)]">
                          Idempotency Key (optional)
                        </span>
                        <input
                          type="text"
                          value={idemKey}
                          onChange={(e) => setIdemKey(e.target.value)}
                          placeholder="order-123"
                          className="mt-1 h-8 w-full rounded border border-[var(--border)] bg-[var(--surface)] px-2.5 font-mono-tabular"
                        />
                      </label>
                      {txMode === "pending" ? (
                        <label className="block">
                          <span className="text-[11px] text-[var(--muted)]">TTL (seconds)</span>
                          <input
                            type="number"
                            min={1}
                            value={ttlSeconds}
                            onChange={(e) => setTtlSeconds(Number(e.target.value) || 60)}
                            className="mt-1 h-8 w-full rounded border border-[var(--border)] bg-[var(--surface)] px-2.5 font-mono-tabular"
                          />
                        </label>
                      ) : (
                        <label className="block">
                          <span className="text-[11px] text-[var(--muted)]">Memo</span>
                          <input
                            type="text"
                            value={memo}
                            onChange={(e) => setMemo(e.target.value)}
                            className="mt-1 h-8 w-full rounded border border-[var(--border)] bg-[var(--surface)] px-2.5"
                          />
                        </label>
                      )}
                    </div>

                    <button
                      type="submit"
                      disabled={busy !== null}
                      className="inline-flex h-9 w-full items-center justify-center rounded border border-[var(--ink)] bg-[var(--ink)] text-xs font-medium text-[var(--bg)] transition-opacity hover:opacity-90 disabled:opacity-50"
                    >
                      {txMode === "pending" ? "Reserve Pending Hold" : "Execute Transfer"}
                    </button>

                    {consoleMsg && (
                      <div
                        className={`rounded border p-2.5 text-[11px] ${
                          consoleMsg.ok
                            ? "border-[var(--pass-border)] bg-[var(--pass-bg)] text-[var(--pass)]"
                            : "border-[var(--fail-border)] bg-[var(--fail-bg)] text-[var(--fail)]"
                        }`}
                      >
                        <p className="font-semibold">{consoleMsg.title}</p>
                        <pre className="mt-1 max-h-36 overflow-auto font-mono-tabular text-[10px] text-[var(--ink)]">
                          {consoleMsg.detail}
                        </pre>
                      </div>
                    )}
                  </div>
                </form>
              </section>

              {/* Immutable Journal Entries */}
              <section className="editorial-card min-w-0 rounded-md p-5">
                <div className="flex items-center justify-between border-b border-[var(--border)] pb-3">
                  <div>
                    <h2 className="text-sm font-semibold tracking-tight">
                      Immutable Double-Entry Journal
                    </h2>
                    <p className="text-xs text-[var(--muted)]">
                      Corrections never mutate existing rows — click Reverse to append a
                      compensating entry.
                    </p>
                  </div>
                  <span className="font-mono-tabular text-[11px] text-[var(--muted)]">
                    {snapshot?.conservation.total_journal_entries ?? 0} entries
                  </span>
                </div>

                <div className="mt-3 overflow-x-auto">
                  <table className="w-full min-w-[700px] text-left text-xs">
                    <thead className="border-b border-[var(--border)] font-mono-tabular text-[10px] uppercase text-[var(--muted)]">
                      <tr>
                        <th className="py-2 pr-3">TX / LSN</th>
                        <th className="py-2 pr-3">Kind</th>
                        <th className="py-2 pr-3">Flow</th>
                        <th className="py-2 pr-3 text-right">Amount</th>
                        <th className="py-2 pr-3">Memo</th>
                        <th className="py-2 text-right">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[var(--border)] font-mono-tabular text-[11px]">
                      {(snapshot?.journal ?? []).map((entry) => (
                        <tr key={`${entry.tx_id}-${entry.lsn}`}>
                          <td className="whitespace-nowrap py-2 pr-3">
                            <span className="font-semibold">#{entry.tx_id}</span>{" "}
                            <span className="text-[var(--muted)]">L{entry.lsn}</span>
                          </td>
                          <td className="whitespace-nowrap py-2 pr-3 font-sans text-[11px]">
                            {entry.kind}
                          </td>
                          <td className="whitespace-nowrap py-2 pr-3 font-sans text-[11px] text-[var(--muted)]">
                            {accountLabel(entry.debit_account)} -&gt;{" "}
                            {accountLabel(entry.credit_account)}
                          </td>
                          <td className="whitespace-nowrap py-2 pr-3 text-right font-semibold">
                            {formatMinor(entry.amount, entry.currency)}
                          </td>
                          <td className="max-w-[180px] truncate py-2 pr-3 font-sans text-[11px] text-[var(--muted)]">
                            {entry.memo}
                          </td>
                          <td className="whitespace-nowrap py-2 text-right">
                            <div className="inline-flex items-center gap-1.5">
                              {entry.kind === "SinglePhaseTransfer" &&
                                entry.status === "posted" &&
                                entry.debit_account !== 1 &&
                                entry.debit_account !== 6 &&
                                entry.debit_account !== 9 && (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      void handleJournalAction("reverse", {
                                        original_tx_id: entry.tx_id,
                                      })
                                    }
                                    className="rounded border border-[var(--border)] bg-[var(--surface)] px-2 py-0.5 font-sans text-[10px] font-medium text-[var(--muted)] hover:border-[var(--border-strong)] hover:text-[var(--ink)]"
                                  >
                                    Reverse
                                  </button>
                                )}
                              <button
                                type="button"
                                onClick={() => {
                                  void inspectLsn(entry.lsn);
                                  setTab("xray");
                                }}
                                className="rounded border border-[var(--border)] bg-[var(--surface-subtle)] px-2 py-0.5 font-sans text-[10px] font-medium text-[var(--ink)] hover:border-[var(--border-strong)]"
                              >
                                Inspect WAL
                              </button>
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </section>
            </div>
          )}

          {tab === "xray" && (
            <ArchitectureXRay
              snapshot={snapshot}
              selectedLsn={selectedLsn}
              inspected={inspected}
              onSelectLsn={(lsn) => void inspectLsn(lsn)}
              onRefreshFrame={() => void inspectLsn(selectedLsn)}
            />
          )}

          {tab === "benchmarks" && <BenchmarksView />}

          {tab === "rigor" && <RigorTab />}
        </div>
      </main>
    </div>
  );
}
