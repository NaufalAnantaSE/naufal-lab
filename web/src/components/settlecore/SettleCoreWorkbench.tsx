"use client";

import {
  AlertTriangle,
  ArrowRightLeft,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Clock,
  Copy,
  Database,
  Flame,
  Lock,
  RotateCcw,
  ShieldAlert,
  ShieldCheck,
  Zap,
} from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { LabHeader } from "@/components/lab/LabHeader";
import { useLocale } from "@/components/lab/LocaleProvider";
import { formatMinor, SettleCoreClient } from "@/lib/settlecore-client";
import type { InspectedFrame, SettleCoreSnapshot } from "@/lib/types";
import { ArchitectureXRay } from "./ArchitectureXRay";
import { BenchmarksView } from "./BenchmarksView";
import { RigorTab } from "./RigorTab";
import { type ScenarioOutputState, ScenarioProofPanel } from "./ScenarioProofPanel";

type TabId = "sandbox" | "xray" | "benchmarks" | "rigor";

const VALID_SCENARIOS = new Set([
  "run_burst",
  "scenario_double_spend",
  "scenario_two_phase",
  "scenario_idempotency",
  "scenario_torn_wal",
  "scenario_tamper_flip",
]);

function decimalToMinorString(input: string): string | null {
  const cleaned = input.trim().replaceAll(",", "");
  if (!/^\d+(\.\d{1,2})?$/.test(cleaned)) return null;
  const [intPart = "0", fracPart = ""] = cleaned.split(".");
  const padded = fracPart.padEnd(2, "0");
  const combined = `${intPart}${padded}`.replace(/^0+/, "") || "0";
  return combined === "0" ? null : combined;
}

function safePositiveNumber(minorStr: string): number {
  const n = Number(minorStr);
  if (!Number.isFinite(n) || n <= 0) return 0;
  return n;
}

export function SettleCoreWorkbench() {
  const { t } = useLocale();
  const w = t.workbench;

  const clientRef = useRef<SettleCoreClient | null>(null);
  const pendingScenarioRef = useRef<string | null>(null);
  const [tab, setTab] = useState<TabId>("sandbox");
  const [snapshot, setSnapshot] = useState<SettleCoreSnapshot | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [initError, setInitError] = useState<string | null>(null);
  const [copiedHash, setCopiedHash] = useState(false);

  // Scenario controls & result
  const [burstCount, setBurstCount] = useState<1000 | 10000 | 50000>(10000);
  const [burstDist, setBurstDist] = useState<"uniform" | "zipf_hot">("zipf_hot");
  const [lastScenarioAction, setLastScenarioAction] = useState<string | null>(null);
  const [scenarioOutput, setScenarioOutput] = useState<ScenarioOutputState | null>(null);

  // Accounts filter & mutation highlight
  const [ccyFilter, setCcyFilter] = useState<"ALL" | "USD" | "IDR" | "EUR">("ALL");
  const [flashIds, setFlashIds] = useState<number[]>([]);
  const [flashTick, setFlashTick] = useState<number>(0);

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
  const [showReceiptRaw, setShowReceiptRaw] = useState(false);
  const [consoleMsg, setConsoleMsg] = useState<{
    ok: boolean;
    title: string;
    detail: string;
    parsed?: Record<string, unknown>;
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

  const runScenario = useCallback(
    async (action: string, title: string, payload: Record<string, unknown> = {}) => {
      const client = clientRef.current;
      if (!client) return;
      setBusy(action);
      setLastScenarioAction(action);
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
          action,
          title,
          ok: res.ok,
          elapsedMs: res.elapsedMs,
          data,
        });
      } catch (err) {
        setScenarioOutput({
          action,
          title,
          ok: false,
          elapsedMs: 0,
          data: { error: err instanceof Error ? err.message : String(err) },
        });
      } finally {
        setBusy(null);
      }
    },
    [inspectLsn]
  );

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
      setLastScenarioAction(null);
      setConsoleMsg(null);
      setFlashIds([]);

      const queued = pendingScenarioRef.current;
      if (queued && VALID_SCENARIOS.has(queued)) {
        pendingScenarioRef.current = null;
        if (queued === "run_burst") {
          await runScenario("run_burst", "Burst Load (10,000 txs · zipf_hot)", {
            count: 10000,
            distribution: "zipf_hot",
          });
        } else {
          await runScenario(queued, queued);
        }
      }
    } catch (err) {
      setInitError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(null);
    }
  }, [runScenario]);

  useEffect(() => {
    let cancelled = false;
    const params = new URLSearchParams(window.location.search);
    const tabParam = params.get("tab");
    const scenarioParam = params.get("scenario");
    if (scenarioParam && VALID_SCENARIOS.has(scenarioParam)) {
      pendingScenarioRef.current = scenarioParam;
    }
    if (
      tabParam === "xray" ||
      tabParam === "benchmarks" ||
      tabParam === "rigor" ||
      tabParam === "sandbox"
    ) {
      queueMicrotask(() => {
        if (!cancelled) setTab(tabParam);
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

  useEffect(() => {
    const onCommand = (evt: Event) => {
      const detail = (evt as CustomEvent<{ type: string; tab?: TabId; action?: string }>).detail;
      if (!detail) return;
      if (detail.type === "tab" && detail.tab) {
        setTab(detail.tab);
      } else if (detail.type === "reset") {
        void bootstrap();
      } else if (detail.type === "scenario" && detail.action) {
        setTab("sandbox");
        if (detail.action === "run_burst") {
          void runScenario(
            "run_burst",
            `Burst Load (${burstCount.toLocaleString()} · ${burstDist})`,
            { count: burstCount, distribution: burstDist }
          );
        } else {
          const title = w.scenarioTitles[detail.action];
          if (title) void runScenario(detail.action, title);
        }
      }
    };
    window.addEventListener("settlecore:command", onCommand);
    return () => window.removeEventListener("settlecore:command", onCommand);
  }, [bootstrap, burstCount, burstDist, runScenario, w.scenarioTitles]);

  const accountsByCurrency = useMemo(() => {
    return (snapshot?.accounts ?? []).filter((a) => a.currency === currency);
  }, [snapshot, currency]);

  const visibleAccounts = useMemo(() => {
    const all = snapshot?.accounts ?? [];
    return ccyFilter === "ALL" ? all : all.filter((a) => a.currency === ccyFilter);
  }, [snapshot, ccyFilter]);

  const maxAvailableByCcy = useMemo(() => {
    const map: Record<string, number> = { USD: 1, IDR: 1, EUR: 1 };
    for (const acc of snapshot?.accounts ?? []) {
      const v = safePositiveNumber(acc.available_balance);
      if (v > (map[acc.currency] ?? 1)) map[acc.currency] = v;
    }
    return map;
  }, [snapshot]);

  const handleCurrencyChange = (next: "USD" | "IDR" | "EUR") => {
    setCurrency(next);
    const matching = (snapshot?.accounts ?? []).filter(
      (a) => a.currency === next && !a.allow_negative
    );
    if (matching[0]) setDebitId(matching[0].id);
    if (matching[1]) {
      setCreditId(matching[1].id);
    } else {
      const alt = (snapshot?.accounts ?? []).find(
        (a) => a.currency === next && a.id !== matching[0]?.id
      );
      if (alt) setCreditId(alt.id);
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
        title: w.invalidAmountTitle,
        detail: w.invalidAmountDetail,
      });
      return;
    }
    setBusy("manual");
    setShowReceiptRaw(false);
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
        setFlashIds([debitId, creditId]);
        setFlashTick((tk) => tk + 1);
        setConsoleMsg({
          ok: true,
          title:
            res.result?.idempotent_replay === true
              ? w.receiptReplay
              : txMode === "pending"
                ? w.receiptPending
                : w.receiptPosted,
          detail: JSON.stringify(res.result, null, 2),
          parsed: res.result,
        });
      } else {
        setConsoleMsg({
          ok: false,
          title: res.error_code || w.receiptRejected,
          detail: res.error || w.receiptRejected,
        });
      }
    } finally {
      setBusy(null);
    }
  };

  const handleJournalAction = async (
    action: string,
    payload: Record<string, unknown>,
    touched: number[] = []
  ) => {
    const client = clientRef.current;
    if (!client) return;
    setBusy(action);
    setShowReceiptRaw(false);
    try {
      const res = await client.call(action, payload);
      if (res.snapshot) {
        setSnapshot(res.snapshot);
        if (res.snapshot.wal.last_lsn) void inspectLsn(res.snapshot.wal.last_lsn);
      }
      if (res.ok && touched.length > 0) {
        setFlashIds(touched);
        setFlashTick((tk) => tk + 1);
      }
      setConsoleMsg({
        ok: res.ok,
        title: res.ok ? w.receiptCommitted(action) : w.receiptFailed(action),
        detail: res.ok ? JSON.stringify(res.result, null, 2) : res.error || "Error",
        parsed: res.ok ? res.result : undefined,
      });
    } finally {
      setBusy(null);
    }
  };

  const copyStateHash = async () => {
    if (!snapshot) return;
    try {
      await navigator.clipboard.writeText(snapshot.state_hash_hex);
      setCopiedHash(true);
      setTimeout(() => setCopiedHash(false), 1600);
    } catch {
      // Clipboard may be unavailable.
    }
  };

  const accountLabel = (id: number) =>
    snapshot?.accounts.find((a) => a.id === id)?.label ?? `Account #${id}`;

  const conservationOk = snapshot?.conservation.ok ?? true;
  const walValid = snapshot?.wal.chain_valid ?? true;

  const scenarios = [
    {
      num: "01",
      action: "run_burst",
      name: w.scenarios.run_burst.name,
      meta: w.runMeta,
      desc: w.scenarios.run_burst.desc(burstCount.toLocaleString()),
      icon: Zap,
      danger: false,
    },
    {
      num: "02",
      action: "scenario_double_spend",
      name: w.scenarios.scenario_double_spend.name,
      meta: w.runMeta,
      desc: w.scenarios.scenario_double_spend.desc,
      icon: Lock,
      danger: false,
    },
    {
      num: "03",
      action: "scenario_two_phase",
      name: w.scenarios.scenario_two_phase.name,
      meta: w.runMeta,
      desc: w.scenarios.scenario_two_phase.desc,
      icon: Clock,
      danger: false,
    },
    {
      num: "04",
      action: "scenario_idempotency",
      name: w.scenarios.scenario_idempotency.name,
      meta: w.runMeta,
      desc: w.scenarios.scenario_idempotency.desc,
      icon: ArrowRightLeft,
      danger: false,
    },
    {
      num: "05",
      action: "scenario_torn_wal",
      name: w.scenarios.scenario_torn_wal.name,
      meta: w.runMeta,
      desc: w.scenarios.scenario_torn_wal.desc,
      icon: Database,
      danger: false,
    },
    {
      num: "06",
      action: "scenario_tamper_flip",
      name: w.scenarios.scenario_tamper_flip.name,
      meta: w.breakMeta,
      desc: w.scenarios.scenario_tamper_flip.desc,
      icon: Flame,
      danger: true,
    },
  ];

  return (
    <div className="min-h-screen bg-[var(--color-paper)] text-[var(--color-ink-2)]">
      <LabHeader current="settlecore" />

      <main>
        {/* Title Band */}
        <section className="mx-auto max-w-6xl px-4 pb-5 pt-6 sm:px-6 sm:pt-8">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div className="min-w-0">
              <p className="inline-flex items-center gap-2 font-mono-tabular text-[11px] font-medium uppercase tracking-[0.08em] text-[var(--color-muted)]">
                <span
                  aria-hidden="true"
                  className="inline-block h-1.5 w-1.5 rounded-[1px] bg-[var(--color-accent)]"
                />
                {w.eyebrow}
              </p>
              <h1 className="mt-1.5 font-display text-2xl font-semibold tracking-[-0.03em] text-[var(--color-ink)] sm:text-4xl [overflow-wrap:anywhere]">
                SettleCore
              </h1>
              <p className="mt-1 max-w-[65ch] text-sm text-[var(--color-muted)]">
                {w.subtitlePrefix}{" "}
                <code className="font-mono-tabular text-[var(--color-ink-2)]">i128</code>
                {w.subtitleSuffix}
              </p>
            </div>

            {snapshot && (
              <button
                type="button"
                onClick={() => void copyStateHash()}
                title={w.stateHashTitle}
                className="inline-flex items-center gap-2.5 rounded-[6px] border border-[var(--color-rule)] bg-[var(--color-paper-2)] px-3 py-2 text-left transition-colors hover:border-[var(--color-rule-2)] active:translate-y-px"
              >
                <div>
                  <span className="block font-mono-tabular text-[10px] uppercase tracking-[0.06em] text-[var(--color-muted)]">
                    {w.stateHashLabel}
                  </span>
                  <span className="font-mono-tabular text-[11px] font-medium text-[var(--color-ink)]">
                    {snapshot.state_hash_hex.slice(0, 18)}…
                  </span>
                </div>
                {copiedHash ? (
                  <Check className="h-3.5 w-3.5 shrink-0 text-[var(--color-pass)]" />
                ) : (
                  <Copy className="h-3.5 w-3.5 shrink-0 text-[var(--color-muted)]" />
                )}
              </button>
            )}
          </div>
        </section>

        {/* Unified Sticky Tab + Telemetry Bar */}
        <div className="z-[200] border-y border-[var(--color-rule)] bg-[var(--color-paper)]/95 backdrop-blur-sm md:sticky md:top-14">
          <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-2 px-4 sm:px-6">
            <div
              role="tablist"
              aria-label={w.tabsAria}
              className="flex min-w-0 items-center overflow-x-auto"
            >
              {[
                { id: "sandbox", label: w.tabs.sandbox },
                { id: "xray", label: w.tabs.xray },
                { id: "benchmarks", label: w.tabs.benchmarks },
                { id: "rigor", label: w.tabs.rigor },
              ].map((item) => {
                const active = tab === item.id;
                return (
                  <button
                    key={item.id}
                    role="tab"
                    type="button"
                    aria-selected={active}
                    onClick={() => setTab(item.id as TabId)}
                    className={`whitespace-nowrap border-b-2 px-3 py-3 text-xs font-medium transition-colors sm:px-3.5 ${
                      active
                        ? "border-[var(--color-accent)] text-[var(--color-ink)]"
                        : "border-transparent text-[var(--color-muted)] hover:text-[var(--color-ink)]"
                    }`}
                  >
                    {item.label}
                  </button>
                );
              })}
            </div>

            <div className="flex flex-wrap items-center gap-2 py-2 font-mono-tabular text-[11px] md:py-0">
              <span
                data-testid="conservation-badge"
                className={`inline-flex items-center gap-1 whitespace-nowrap rounded-[4px] border px-2 py-0.5 font-medium ${
                  conservationOk
                    ? "border-[var(--color-pass-rule)] bg-[var(--color-pass-soft)] text-[var(--color-pass)]"
                    : "border-[var(--color-fail-rule)] bg-[var(--color-fail-soft)] text-[var(--color-fail)]"
                }`}
              >
                {conservationOk ? (
                  <CheckCircle2 className="h-3 w-3 shrink-0" />
                ) : (
                  <AlertTriangle className="h-3 w-3 shrink-0" />
                )}
                {w.conservationPrefix} {conservationOk ? "PASS" : "FAIL"}
              </span>

              <span
                data-testid="wal-badge"
                className={`inline-flex items-center gap-1 whitespace-nowrap rounded-[4px] border px-2 py-0.5 font-medium ${
                  walValid
                    ? "border-[var(--color-pass-rule)] bg-[var(--color-pass-soft)] text-[var(--color-pass)]"
                    : "border-[var(--color-fail-rule)] bg-[var(--color-fail-soft)] text-[var(--color-fail)]"
                }`}
              >
                {walValid ? (
                  <ShieldCheck className="h-3 w-3 shrink-0" />
                ) : (
                  <ShieldAlert className="h-3 w-3 shrink-0" />
                )}
                WAL LSN #{snapshot?.wal.last_lsn ?? 0} · {walValid ? w.walValid : w.walTampered}
              </span>

              <button
                type="button"
                onClick={() => void bootstrap()}
                disabled={busy !== null}
                className="inline-flex h-7 items-center gap-1.5 whitespace-nowrap rounded-[6px] border border-[var(--color-rule)] bg-[var(--color-paper)] px-2.5 font-sans text-[11px] font-medium text-[var(--color-ink-2)] transition-colors hover:border-[var(--color-rule-2)] hover:text-[var(--color-ink)] active:translate-y-px disabled:cursor-not-allowed disabled:opacity-50"
              >
                <RotateCcw className="h-3 w-3 shrink-0" />
                {w.resetLedger}
              </button>
            </div>
          </div>
        </div>

        {/* Active View Content */}
        <div className="mx-auto max-w-6xl px-4 py-6 sm:px-6 sm:py-8">
          {initError && (
            <div className="mb-6 rounded-[6px] border border-[var(--color-fail-rule)] bg-[var(--color-fail-soft)] p-4 text-xs text-[var(--color-fail)]">
              {w.wasmInitError} {initError}
            </div>
          )}

          {tab === "sandbox" && (
            <div className="min-w-0 space-y-6">
              {/* Hairline-Divided 6-Scenario Command Dock */}
              <section className="instrument-frame min-w-0 overflow-hidden">
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--color-rule)] bg-[var(--color-paper-2)] px-4 py-3">
                  <div>
                    <h2 className="font-display text-sm font-semibold tracking-[-0.015em] text-[var(--color-ink)]">
                      {w.dockTitle}
                    </h2>
                    <p className="text-xs text-[var(--color-muted)]">{w.dockSub}</p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <select
                      aria-label={w.burstCountAria}
                      value={burstCount}
                      onChange={(e) =>
                        setBurstCount(Number(e.target.value) as 1000 | 10000 | 50000)
                      }
                      className="h-8 rounded-[6px] border border-[var(--color-rule-2)] bg-[var(--color-paper)] px-2 font-mono-tabular text-[11px] text-[var(--color-ink)]"
                    >
                      <option value={1000}>1,000 {w.txSuffix}</option>
                      <option value={10000}>10,000 {w.txSuffix}</option>
                      <option value={50000}>50,000 {w.txSuffix}</option>
                    </select>
                    <select
                      aria-label={w.burstDistAria}
                      value={burstDist}
                      onChange={(e) => setBurstDist(e.target.value as "uniform" | "zipf_hot")}
                      className="h-8 rounded-[6px] border border-[var(--color-rule-2)] bg-[var(--color-paper)] px-2 font-mono-tabular text-[11px] text-[var(--color-ink)]"
                    >
                      <option value="uniform">{w.distUniform}</option>
                      <option value="zipf_hot">{w.distZipf}</option>
                    </select>
                  </div>
                </div>

                <div className="grid gap-px bg-[var(--color-rule)] sm:grid-cols-2 lg:grid-cols-3">
                  {scenarios.map((s) => {
                    const Icon = s.icon;
                    const isSelected = lastScenarioAction === s.action;
                    const isRunning = busy === s.action;
                    return (
                      <button
                        key={s.action}
                        type="button"
                        disabled={busy !== null}
                        onClick={() => {
                          if (s.action === "run_burst") {
                            void runScenario(
                              "run_burst",
                              `Burst Load (${burstCount.toLocaleString()} · ${burstDist})`,
                              { count: burstCount, distribution: burstDist }
                            );
                          } else {
                            const title = w.scenarioTitles[s.action];
                            if (title) void runScenario(s.action, title);
                          }
                        }}
                        className={`flex min-w-0 flex-col items-start p-4 text-left transition-colors disabled:cursor-not-allowed disabled:opacity-55 ${
                          isSelected
                            ? s.danger
                              ? "bg-[var(--color-fail-soft)]"
                              : "bg-[var(--color-accent-soft)]"
                            : "bg-[var(--color-paper)] hover:bg-[var(--color-paper-2)]"
                        }`}
                      >
                        <div className="flex w-full items-center justify-between gap-2">
                          <span
                            className={`inline-flex items-center gap-1.5 font-mono-tabular text-[10px] font-medium uppercase tracking-[0.06em] ${
                              s.danger ? "text-[var(--color-fail)]" : "text-[var(--color-muted)]"
                            }`}
                          >
                            <Icon className="h-3.5 w-3.5 shrink-0" />
                            {s.num}
                          </span>
                          <span
                            className={`whitespace-nowrap font-mono-tabular text-[10px] font-medium uppercase ${
                              s.danger
                                ? "text-[var(--color-fail)]"
                                : isSelected
                                  ? "text-[var(--color-accent)]"
                                  : "text-[var(--color-muted)]"
                            }`}
                          >
                            {isRunning ? w.running : s.meta}
                          </span>
                        </div>
                        <h3 className="mt-2.5 font-display text-sm font-semibold text-[var(--color-ink)]">
                          {s.name}
                        </h3>
                        <p className="mt-1 text-xs leading-relaxed text-[var(--color-muted)]">
                          {s.desc}
                        </p>
                      </button>
                    );
                  })}
                </div>
              </section>

              {/* Structured Scenario Result */}
              {scenarioOutput ? (
                <ScenarioProofPanel
                  output={scenarioOutput}
                  onInspectTampered={() => setTab("xray")}
                />
              ) : (
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-[6px] border border-[var(--color-rule)] bg-[var(--color-paper-2)] px-4 py-2.5 text-xs text-[var(--color-muted)]">
                  <span>{w.idlePrompt}</span>
                  <span className="font-mono-tabular text-[11px]">
                    {w.idleHintPrefix}{" "}
                    <kbd className="rounded-[4px] border border-[var(--color-rule-2)] bg-[var(--color-paper)] px-1.5 py-0.5 text-[10px]">
                      ⌘K
                    </kbd>{" "}
                    {w.idleHintSuffix}
                  </span>
                </div>
              )}

              {/* Accounts + Manual Transfer Console */}
              <section className="grid gap-6 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
                <div className="instrument-frame min-w-0 overflow-hidden">
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--color-rule)] bg-[var(--color-paper-2)] px-4 py-3">
                    <div>
                      <h2 className="font-display text-sm font-semibold tracking-[-0.015em] text-[var(--color-ink)]">
                        {w.accountsTitle}
                      </h2>
                      <p className="font-mono-tabular text-[11px] text-[var(--color-muted)]">
                        {w.accountsMeta(visibleAccounts.length, snapshot?.wal.byte_len ?? 0)}
                      </p>
                    </div>
                    <div className="inline-flex rounded-[6px] border border-[var(--color-rule)] bg-[var(--color-paper)] p-0.5">
                      {(["ALL", "USD", "IDR", "EUR"] as const).map((code) => (
                        <button
                          key={code}
                          type="button"
                          onClick={() => setCcyFilter(code)}
                          className={`whitespace-nowrap rounded-[4px] px-2 py-1 font-mono-tabular text-[10px] font-medium transition-colors ${
                            ccyFilter === code
                              ? "bg-[var(--color-accent)] text-[var(--color-accent-ink)]"
                              : "text-[var(--color-muted)] hover:text-[var(--color-ink)]"
                          }`}
                        >
                          {code === "ALL" ? w.filterAll : code}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="overflow-x-auto">
                    <table className="w-full min-w-[520px] text-left text-xs">
                      <thead className="border-b border-[var(--color-rule)] font-mono-tabular text-[10px] uppercase tracking-[0.06em] text-[var(--color-muted)]">
                        <tr>
                          <th className="px-4 py-2.5">{w.accountHeaders.account}</th>
                          <th className="px-2 py-2.5">{w.accountHeaders.ccy}</th>
                          <th className="px-2 py-2.5 text-right">{w.accountHeaders.posted}</th>
                          <th className="px-2 py-2.5 text-right">{w.accountHeaders.pendingOut}</th>
                          <th className="px-4 py-2.5 text-right">{w.accountHeaders.available}</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[var(--color-rule)] font-mono-tabular text-[11px]">
                        {visibleAccounts.map((acc) => {
                          const isFlashed = flashIds.includes(acc.id);
                          const maxCcy = maxAvailableByCcy[acc.currency] ?? 1;
                          const ratio =
                            maxCcy > 0 && !acc.allow_negative
                              ? Math.min(
                                  100,
                                  Math.round(
                                    (safePositiveNumber(acc.available_balance) / maxCcy) * 100
                                  )
                                )
                              : 0;
                          return (
                            <tr
                              key={`${acc.id}-${isFlashed ? flashTick : 0}`}
                              className={isFlashed ? "animate-account-flash" : ""}
                            >
                              <td className="px-4 py-2.5 font-sans font-medium text-[var(--color-ink)]">
                                <span className="font-mono-tabular text-[10px] text-[var(--color-muted)]">
                                  #{acc.id}
                                </span>{" "}
                                {acc.label}
                                {acc.allow_negative && (
                                  <span className="ml-1.5 rounded-[4px] border border-[var(--color-rule)] bg-[var(--color-paper-2)] px-1 py-0.5 font-mono-tabular text-[9px] text-[var(--color-muted)]">
                                    CONTRA
                                  </span>
                                )}
                              </td>
                              <td className="px-2 py-2.5 text-[var(--color-muted)]">
                                {acc.currency}
                              </td>
                              <td className="px-2 py-2.5 text-right text-[var(--color-ink-2)]">
                                {formatMinor(acc.posted_balance, acc.currency)}
                              </td>
                              <td className="px-2 py-2.5 text-right text-[var(--color-warn)]">
                                {acc.debits_pending !== "0"
                                  ? formatMinor(acc.debits_pending, acc.currency)
                                  : "—"}
                              </td>
                              <td className="px-4 py-2.5 text-right">
                                <span className="font-semibold text-[var(--color-ink)]">
                                  {formatMinor(acc.available_balance, acc.currency)}
                                </span>
                                {!acc.allow_negative && (
                                  <div className="ml-auto mt-1 h-1 w-20 overflow-hidden rounded-[2px] bg-[var(--color-paper-3)]">
                                    <div
                                      className="h-full bg-[var(--color-accent)] transition-[width] duration-300"
                                      style={{ width: `${ratio}%` }}
                                    />
                                  </div>
                                )}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>

                  {(snapshot?.pending_transfers.length ?? 0) > 0 && (
                    <div className="border-t border-[var(--color-rule)] bg-[var(--color-warn-soft)]/50 px-4 py-3">
                      <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                        <h3 className="text-xs font-semibold text-[var(--color-warn)]">
                          {w.pendingTitle(snapshot?.pending_transfers.length ?? 0)}
                        </h3>
                        <button
                          type="button"
                          onClick={() =>
                            void handleJournalAction("expire_pending", { advance_s: 600 })
                          }
                          className="whitespace-nowrap rounded-[6px] border border-[var(--color-warn-rule)] bg-[var(--color-paper)] px-2.5 py-1 text-[11px] font-medium text-[var(--color-warn)] transition-colors hover:bg-[var(--color-warn-soft)]"
                        >
                          {w.advanceClock}
                        </button>
                      </div>
                      <div className="divide-y divide-[var(--color-warn-rule)]">
                        {snapshot?.pending_transfers.map((p) => (
                          <div
                            key={p.id}
                            className="flex flex-wrap items-center justify-between gap-2 py-2 text-xs"
                          >
                            <div className="font-mono-tabular text-[var(--color-ink)]">
                              <span className="font-semibold">#{p.id}</span>{" "}
                              {accountLabel(p.debit_account)} → {accountLabel(p.credit_account)}{" "}
                              <strong>{formatMinor(p.amount, p.currency)}</strong>
                            </div>
                            <div className="flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() =>
                                  void handleJournalAction(
                                    "post_pending",
                                    { pending_id: p.id },
                                    [p.debit_account, p.credit_account]
                                  )
                                }
                                className="whitespace-nowrap rounded-[6px] border border-[var(--color-pass-rule)] bg-[var(--color-pass-soft)] px-2.5 py-1 text-[11px] font-medium text-[var(--color-pass)]"
                              >
                                {w.postFull}
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  void handleJournalAction(
                                    "void_pending",
                                    { pending_id: p.id },
                                    [p.debit_account]
                                  )
                                }
                                className="whitespace-nowrap rounded-[6px] border border-[var(--color-rule)] bg-[var(--color-paper)] px-2.5 py-1 text-[11px] font-medium text-[var(--color-muted)] hover:text-[var(--color-ink)]"
                              >
                                {w.voidHold}
                              </button>
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>

                {/* Manual Transfer Console */}
                <form
                  onSubmit={(e) => void handleManualSubmit(e)}
                  className="instrument-frame min-w-0 overflow-hidden"
                >
                  <div className="border-b border-[var(--color-rule)] bg-[var(--color-paper-2)] px-4 py-3">
                    <h2 className="font-display text-sm font-semibold tracking-[-0.015em] text-[var(--color-ink)]">
                      {w.consoleTitle}
                    </h2>
                    <p className="text-xs text-[var(--color-muted)]">{w.consoleSub}</p>
                  </div>

                  <div className="space-y-3.5 p-4 text-xs">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono-tabular text-[10px] uppercase tracking-[0.06em] text-[var(--color-muted)]">
                        {w.presetsLabel}
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          setCurrency("USD");
                          setDebitId(2);
                          setCreditId(3);
                          setAmountInput("25.00");
                          setMemo("Alice to Bob $25");
                          setTxMode("single");
                        }}
                        className="whitespace-nowrap rounded-[5px] border border-[var(--color-rule)] bg-[var(--color-paper-2)] px-2 py-1 text-[11px] font-medium text-[var(--color-ink-2)] transition-colors hover:border-[var(--color-rule-2)] hover:text-[var(--color-ink)]"
                      >
                        {w.presetAliceBob}
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          if (!idemKey.trim()) setIdemKey("retry-demo-1");
                          setTxMode("single");
                        }}
                        className="whitespace-nowrap rounded-[5px] border border-[var(--color-rule)] bg-[var(--color-paper-2)] px-2 py-1 text-[11px] font-medium text-[var(--color-ink-2)] transition-colors hover:border-[var(--color-rule-2)] hover:text-[var(--color-ink)]"
                      >
                        {w.presetRetry}
                      </button>
                    </div>

                    <div className="grid grid-cols-2 rounded-[6px] border border-[var(--color-rule)] bg-[var(--color-paper-2)] p-0.5">
                      <button
                        type="button"
                        onClick={() => setTxMode("single")}
                        className={`h-9 whitespace-nowrap rounded-[5px] px-2 font-medium transition-colors ${
                          txMode === "single"
                            ? "bg-[var(--color-paper)] text-[var(--color-ink)]"
                            : "text-[var(--color-muted)] hover:text-[var(--color-ink)]"
                        }`}
                      >
                        {w.modeSingle}
                      </button>
                      <button
                        type="button"
                        onClick={() => setTxMode("pending")}
                        className={`h-9 whitespace-nowrap rounded-[5px] px-2 font-medium transition-colors ${
                          txMode === "pending"
                            ? "bg-[var(--color-paper)] text-[var(--color-ink)]"
                            : "text-[var(--color-muted)] hover:text-[var(--color-ink)]"
                        }`}
                      >
                        {w.modePending}
                      </button>
                    </div>

                    <div className="grid grid-cols-3 gap-2.5">
                      <label className="block min-w-0">
                        <span className="text-[11px] font-medium text-[var(--color-muted)]">
                          {w.labelCurrency}
                        </span>
                        <select
                          value={currency}
                          onChange={(e) =>
                            handleCurrencyChange(e.target.value as "USD" | "IDR" | "EUR")
                          }
                          className="mt-1 h-11 w-full rounded-[6px] border border-[var(--color-rule-2)] bg-[var(--color-paper)] px-2.5 font-mono-tabular text-[var(--color-ink)] transition-colors hover:border-[var(--color-ink-2)]"
                        >
                          <option value="USD">USD</option>
                          <option value="IDR">IDR</option>
                          <option value="EUR">EUR</option>
                        </select>
                      </label>
                      <label className="col-span-2 block min-w-0">
                        <span className="text-[11px] font-medium text-[var(--color-muted)]">
                          {w.labelAmount}
                        </span>
                        <input
                          type="text"
                          value={amountInput}
                          onChange={(e) => setAmountInput(e.target.value)}
                          placeholder="25.00"
                          className="mt-1 h-11 w-full rounded-[6px] border border-[var(--color-rule-2)] bg-[var(--color-paper)] px-3 font-mono-tabular text-[var(--color-ink)] transition-colors hover:border-[var(--color-ink-2)]"
                        />
                      </label>
                    </div>

                    <div className="grid grid-cols-2 gap-2.5">
                      <label className="block min-w-0">
                        <span className="text-[11px] font-medium text-[var(--color-muted)]">
                          {w.labelDebit}
                        </span>
                        <select
                          value={debitId}
                          onChange={(e) => setDebitId(Number(e.target.value))}
                          className="mt-1 h-11 w-full rounded-[6px] border border-[var(--color-rule-2)] bg-[var(--color-paper)] px-2.5 text-[var(--color-ink)] transition-colors hover:border-[var(--color-ink-2)]"
                        >
                          {accountsByCurrency.map((a) => (
                            <option key={a.id} value={a.id}>
                              #{a.id} {a.label}
                            </option>
                          ))}
                        </select>
                      </label>
                      <label className="block min-w-0">
                        <span className="text-[11px] font-medium text-[var(--color-muted)]">
                          {w.labelCredit}
                        </span>
                        <select
                          value={creditId}
                          onChange={(e) => setCreditId(Number(e.target.value))}
                          className="mt-1 h-11 w-full rounded-[6px] border border-[var(--color-rule-2)] bg-[var(--color-paper)] px-2.5 text-[var(--color-ink)] transition-colors hover:border-[var(--color-ink-2)]"
                        >
                          {accountsByCurrency.map((a) => (
                            <option key={a.id} value={a.id}>
                              #{a.id} {a.label}
                            </option>
                          ))}
                        </select>
                      </label>
                    </div>

                    <div className="grid grid-cols-2 gap-2.5">
                      <label className="block min-w-0">
                        <span className="text-[11px] font-medium text-[var(--color-muted)]">
                          {w.labelIdem}
                        </span>
                        <input
                          type="text"
                          value={idemKey}
                          onChange={(e) => setIdemKey(e.target.value)}
                          placeholder="order-123"
                          className="mt-1 h-11 w-full rounded-[6px] border border-[var(--color-rule-2)] bg-[var(--color-paper)] px-3 font-mono-tabular text-[var(--color-ink)] transition-colors hover:border-[var(--color-ink-2)]"
                        />
                      </label>
                      {txMode === "pending" ? (
                        <label className="block min-w-0">
                          <span className="text-[11px] font-medium text-[var(--color-muted)]">
                            {w.labelTtl}
                          </span>
                          <input
                            type="number"
                            min={1}
                            value={ttlSeconds}
                            onChange={(e) => setTtlSeconds(Number(e.target.value) || 60)}
                            className="mt-1 h-11 w-full rounded-[6px] border border-[var(--color-rule-2)] bg-[var(--color-paper)] px-3 font-mono-tabular text-[var(--color-ink)] transition-colors hover:border-[var(--color-ink-2)]"
                          />
                        </label>
                      ) : (
                        <label className="block min-w-0">
                          <span className="text-[11px] font-medium text-[var(--color-muted)]">
                            {w.labelMemo}
                          </span>
                          <input
                            type="text"
                            value={memo}
                            onChange={(e) => setMemo(e.target.value)}
                            className="mt-1 h-11 w-full rounded-[6px] border border-[var(--color-rule-2)] bg-[var(--color-paper)] px-3 text-[var(--color-ink)] transition-colors hover:border-[var(--color-ink-2)]"
                          />
                        </label>
                      )}
                    </div>

                    <button
                      type="submit"
                      disabled={busy !== null}
                      className="inline-flex h-11 w-full items-center justify-center whitespace-nowrap rounded-[6px] bg-[var(--color-accent)] text-sm font-medium text-[var(--color-accent-ink)] transition-colors hover:bg-[var(--color-accent-hover)] active:translate-y-px disabled:cursor-not-allowed disabled:opacity-50"
                    >
                      {txMode === "pending" ? w.submitPending : w.submitSingle}
                    </button>

                    {consoleMsg && (
                      <div
                        className={`overflow-hidden rounded-[6px] border text-[11px] ${
                          consoleMsg.ok
                            ? "border-[var(--color-pass-rule)] bg-[var(--color-pass-soft)]"
                            : "border-[var(--color-fail-rule)] bg-[var(--color-fail-soft)]"
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2 px-3 py-2">
                          <span
                            className={`font-semibold ${
                              consoleMsg.ok
                                ? "text-[var(--color-pass)]"
                                : "text-[var(--color-fail)]"
                            }`}
                          >
                            {consoleMsg.title}
                          </span>
                          {consoleMsg.parsed && (
                            <button
                              type="button"
                              onClick={() => setShowReceiptRaw((p) => !p)}
                              className="inline-flex items-center gap-0.5 whitespace-nowrap font-mono-tabular text-[10px] text-[var(--color-muted)] hover:text-[var(--color-ink)]"
                            >
                              {showReceiptRaw ? (
                                <ChevronDown className="h-3 w-3" />
                              ) : (
                                <ChevronRight className="h-3 w-3" />
                              )}
                              JSON
                            </button>
                          )}
                        </div>
                        {consoleMsg.parsed ? (
                          <div className="grid grid-cols-3 divide-x divide-[var(--color-rule)] border-t border-[var(--color-rule)] bg-[var(--color-paper)] font-mono-tabular">
                            <div className="px-2.5 py-2">
                              <span className="block text-[9px] uppercase text-[var(--color-muted)]">
                                {w.receiptTxId}
                              </span>
                              <span className="font-semibold text-[var(--color-ink)]">
                                #
                                {String(
                                  consoleMsg.parsed.tx_id ?? consoleMsg.parsed.pending_id ?? "—"
                                )}
                              </span>
                            </div>
                            <div className="px-2.5 py-2">
                              <span className="block text-[9px] uppercase text-[var(--color-muted)]">
                                LSN
                              </span>
                              <span className="font-semibold text-[var(--color-ink)]">
                                {String(consoleMsg.parsed.lsn ?? "—")}
                              </span>
                            </div>
                            <div className="px-2.5 py-2">
                              <span className="block text-[9px] uppercase text-[var(--color-muted)]">
                                {w.receiptStatus}
                              </span>
                              <span className="font-semibold text-[var(--color-pass)]">
                                {String(consoleMsg.parsed.status ?? "ok")}
                              </span>
                            </div>
                          </div>
                        ) : (
                          <p className="border-t border-[var(--color-fail-rule)] bg-[var(--color-paper)] px-3 py-2 text-[var(--color-fail)]">
                            {consoleMsg.detail}
                          </p>
                        )}
                        {showReceiptRaw && consoleMsg.parsed && (
                          <pre className="graphite-panel m-2 max-h-36 overflow-auto p-2.5 font-mono-tabular text-[10px]">
                            {consoleMsg.detail}
                          </pre>
                        )}
                      </div>
                    )}
                  </div>
                </form>
              </section>

              {/* Immutable Double-Entry Journal */}
              <section className="instrument-frame min-w-0 overflow-hidden">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--color-rule)] bg-[var(--color-paper-2)] px-4 py-3">
                  <div>
                    <h2 className="font-display text-sm font-semibold tracking-[-0.015em] text-[var(--color-ink)]">
                      {w.journalTitle}
                    </h2>
                    <p className="text-xs text-[var(--color-muted)]">{w.journalSub}</p>
                  </div>
                  <span className="font-mono-tabular text-[11px] text-[var(--color-muted)]">
                    {w.journalEntries(snapshot?.conservation.total_journal_entries ?? 0)}
                  </span>
                </div>

                <div className="overflow-x-auto">
                  <table className="w-full min-w-[720px] text-left text-xs">
                    <thead className="border-b border-[var(--color-rule)] font-mono-tabular text-[10px] uppercase tracking-[0.06em] text-[var(--color-muted)]">
                      <tr>
                        <th className="px-4 py-2.5">{w.journalHeaders.txLsn}</th>
                        <th className="px-2 py-2.5">{w.journalHeaders.kind}</th>
                        <th className="px-2 py-2.5">{w.journalHeaders.flow}</th>
                        <th className="px-2 py-2.5 text-right">{w.journalHeaders.amount}</th>
                        <th className="px-2 py-2.5">{w.journalHeaders.memo}</th>
                        <th className="px-4 py-2.5 text-right">{w.journalHeaders.actions}</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[var(--color-rule)] font-mono-tabular text-[11px]">
                      {(snapshot?.journal ?? []).map((entry) => {
                        const isRev = entry.kind.toLowerCase().includes("revers");
                        return (
                          <tr key={`${entry.tx_id}-${entry.lsn}`}>
                            <td className="whitespace-nowrap px-4 py-2.5">
                              <span className="font-semibold text-[var(--color-ink)]">
                                #{entry.tx_id}
                              </span>{" "}
                              <span className="text-[var(--color-muted)]">L{entry.lsn}</span>
                            </td>
                            <td className="whitespace-nowrap px-2 py-2.5">
                              <span
                                className={`inline-block rounded-[4px] border px-1.5 py-0.5 text-[10px] font-medium ${
                                  isRev
                                    ? "border-[var(--color-warn-rule)] bg-[var(--color-warn-soft)] text-[var(--color-warn)]"
                                    : "border-[var(--color-rule)] bg-[var(--color-paper-2)] text-[var(--color-ink-2)]"
                                }`}
                              >
                                {entry.kind}
                              </span>
                            </td>
                            <td className="whitespace-nowrap px-2 py-2.5 font-sans text-[11px] text-[var(--color-muted)]">
                              {accountLabel(entry.debit_account)} →{" "}
                              {accountLabel(entry.credit_account)}
                            </td>
                            <td className="whitespace-nowrap px-2 py-2.5 text-right font-semibold text-[var(--color-ink)]">
                              {formatMinor(entry.amount, entry.currency)}
                            </td>
                            <td className="max-w-[180px] truncate px-2 py-2.5 font-sans text-[11px] text-[var(--color-muted)]">
                              {entry.memo}
                            </td>
                            <td className="whitespace-nowrap px-4 py-2.5 text-right">
                              <div className="inline-flex items-center gap-1.5">
                                {entry.kind === "SinglePhaseTransfer" &&
                                  entry.status === "posted" &&
                                  entry.debit_account !== 1 &&
                                  entry.debit_account !== 6 &&
                                  entry.debit_account !== 9 && (
                                    <button
                                      type="button"
                                      onClick={() =>
                                        void handleJournalAction(
                                          "reverse",
                                          { original_tx_id: entry.tx_id },
                                          [entry.debit_account, entry.credit_account]
                                        )
                                      }
                                      className="whitespace-nowrap rounded-[5px] border border-[var(--color-rule)] bg-[var(--color-paper)] px-2 py-1 font-sans text-[10px] font-medium text-[var(--color-muted)] transition-colors hover:border-[var(--color-rule-2)] hover:text-[var(--color-ink)]"
                                    >
                                      {w.actionReverse}
                                    </button>
                                  )}
                                <button
                                  type="button"
                                  onClick={() => {
                                    void inspectLsn(entry.lsn);
                                    setTab("xray");
                                  }}
                                  className="whitespace-nowrap rounded-[5px] border border-[var(--color-rule)] bg-[var(--color-paper-2)] px-2 py-1 font-sans text-[10px] font-medium text-[var(--color-ink)] transition-colors hover:border-[var(--color-accent-rule)] hover:text-[var(--color-accent)]"
                                >
                                  {w.actionInspectWal}
                                </button>
                              </div>
                            </td>
                          </tr>
                        );
                      })}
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

      {/* Ft2 Inline-rule single line footer */}
      <footer className="mt-8 border-t border-[var(--color-rule)]">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-x-6 gap-y-2 px-4 py-6 text-xs text-[var(--color-muted)] sm:px-6">
          <p className="font-mono-tabular">{t.footer.workbenchCredit}</p>
          <div className="flex flex-wrap items-center gap-5">
            <a
              href="https://www.naufalananta.software"
              target="_blank"
              rel="noopener noreferrer"
              className="whitespace-nowrap transition-colors hover:text-[var(--color-ink)]"
            >
              naufalananta.software
            </a>
            <a
              href="https://naufalananta.cv"
              target="_blank"
              rel="noopener noreferrer"
              className="whitespace-nowrap transition-colors hover:text-[var(--color-ink)]"
            >
              naufalananta.cv
            </a>
            <a
              href="https://github.com/NaufalAnantaSE/naufal-lab"
              target="_blank"
              rel="noopener noreferrer"
              className="whitespace-nowrap transition-colors hover:text-[var(--color-ink)]"
            >
              GitHub
            </a>
          </div>
        </div>
      </footer>
    </div>
  );
}
