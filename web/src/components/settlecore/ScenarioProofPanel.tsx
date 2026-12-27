"use client";

import {
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  ShieldAlert,
  Terminal,
} from "lucide-react";
import { useState } from "react";
import { useLocale } from "@/components/lab/LocaleProvider";
import { formatMinor } from "@/lib/settlecore-client";

export interface ScenarioOutputState {
  action: string;
  title: string;
  ok: boolean;
  elapsedMs: number;
  data: Record<string, unknown>;
}

interface ScenarioProofPanelProps {
  output: ScenarioOutputState;
  onInspectTampered: () => void;
}

function asNumber(v: unknown): number | null {
  return typeof v === "number" && Number.isFinite(v) ? v : null;
}

function asString(v: unknown): string | null {
  return typeof v === "string" ? v : null;
}

function formatUsdMinor(v: unknown): string {
  if (typeof v === "string" && /^-?\d+$/.test(v)) {
    return formatMinor(v, "USD");
  }
  if (typeof v === "number" && Number.isFinite(v)) {
    return formatMinor(String(Math.round(v)), "USD");
  }
  return "—";
}

function ProofBody({
  output,
  onInspectTampered,
}: {
  output: ScenarioOutputState;
  onInspectTampered: () => void;
}) {
  const { t } = useLocale();
  const p = t.proofs;
  const d = output.data;

  if (output.action === "run_burst") {
    const count = asNumber(d.count);
    const committed = asNumber(d.committed);
    const rejected = asNumber(d.rejected);
    const ops = asNumber(d.wasm_ops_per_sec);
    const dist = asString(d.distribution) ?? "—";
    const pass = d.conservation_pass === true;
    return (
      <div className="grid divide-y divide-[var(--color-rule)] sm:grid-cols-2 sm:divide-y-0 lg:grid-cols-4 lg:divide-x">
        <div className="min-w-0 px-4 py-3 sm:border-b sm:border-r sm:border-[var(--color-rule)] lg:border-b-0 lg:border-r-0">
          <p className="font-mono-tabular text-[10px] uppercase tracking-[0.06em] text-[var(--color-muted)]">
            {p.burstCommitted}
          </p>
          <p className="mt-1 font-mono-tabular text-base font-semibold text-[var(--color-ink)]">
            {committed !== null
              ? committed.toLocaleString()
              : count !== null
                ? count.toLocaleString()
                : "—"}
            {count !== null && committed !== null && (
              <span className="ml-1 text-xs font-normal text-[var(--color-muted)]">
                / {count.toLocaleString()}
              </span>
            )}
          </p>
          {rejected !== null && rejected > 0 && (
            <p className="font-mono-tabular text-[10px] text-[var(--color-muted)]">
              {rejected.toLocaleString()} {p.burstRejectedSuffix}
            </p>
          )}
        </div>
        <div className="min-w-0 px-4 py-3 sm:border-b sm:border-[var(--color-rule)] lg:border-b-0">
          <p className="font-mono-tabular text-[10px] uppercase tracking-[0.06em] text-[var(--color-muted)]">
            {p.burstThroughput}
          </p>
          <p className="mt-1 font-mono-tabular text-base font-semibold text-[var(--color-ink)]">
            {ops !== null ? `${ops.toLocaleString()} ops/s` : "—"}
          </p>
          <p className="font-mono-tabular text-[10px] text-[var(--color-muted)]">
            {p.burstWorkerNote}
          </p>
        </div>
        <div className="min-w-0 px-4 py-3 sm:border-r sm:border-[var(--color-rule)] lg:border-r-0">
          <p className="font-mono-tabular text-[10px] uppercase tracking-[0.06em] text-[var(--color-muted)]">
            {p.burstDist}
          </p>
          <p className="mt-1 font-mono-tabular text-base font-semibold text-[var(--color-ink)]">
            {dist}
          </p>
          <p className="font-mono-tabular text-[10px] text-[var(--color-muted)]">
            {p.burstAccountsNote}
          </p>
        </div>
        <div className="min-w-0 px-4 py-3">
          <p className="font-mono-tabular text-[10px] uppercase tracking-[0.06em] text-[var(--color-muted)]">
            {p.burstConservation}
          </p>
          <p
            className={`mt-1 inline-flex items-center gap-1.5 font-mono-tabular text-sm font-semibold ${
              pass ? "text-[var(--color-pass)]" : "text-[var(--color-fail)]"
            }`}
          >
            {pass ? <CheckCircle2 className="h-4 w-4" /> : <AlertTriangle className="h-4 w-4" />}
            sum(D) == sum(C): {pass ? "PASS" : "FAIL"}
          </p>
        </div>
      </div>
    );
  }

  if (output.action === "scenario_double_spend") {
    const committed = asNumber(d.committed) ?? 1;
    const rejected = asNumber(d.rejected) ?? 99;
    const total = Math.max(committed + rejected, 1);
    const committedPct = Math.max(2, (committed / total) * 100);
    const finalBal = d.final_balance ?? d.remaining_balance ?? "0";
    return (
      <div className="space-y-3 p-4">
        <div className="flex flex-wrap items-baseline justify-between gap-2 text-xs">
          <span className="font-medium text-[var(--color-ink)]">{p.doubleTitle(total)}</span>
          <span className="font-mono-tabular text-[11px] text-[var(--color-muted)]">
            {p.doubleFinalBalance}{" "}
            <strong className="text-[var(--color-ink)]">{formatUsdMinor(finalBal)}</strong>
          </span>
        </div>
        <div className="flex h-3 w-full overflow-hidden rounded-[4px] border border-[var(--color-rule)] bg-[var(--color-paper-2)]">
          <div
            className="h-full bg-[var(--color-pass)]"
            style={{ width: `${committedPct}%` }}
            title={`${committed}`}
          />
          <div
            className="h-full bg-[var(--color-fail)]/75"
            style={{ width: `${100 - committedPct}%` }}
            title={`${rejected}`}
          />
        </div>
        <div className="flex flex-wrap items-center gap-5 font-mono-tabular text-[11px]">
          <span className="inline-flex items-center gap-1.5 text-[var(--color-pass)]">
            <span aria-hidden="true" className="h-2 w-2 rounded-[1px] bg-[var(--color-pass)]" />
            {p.doubleCommitted(committed)}
          </span>
          <span className="inline-flex items-center gap-1.5 text-[var(--color-fail)]">
            <span aria-hidden="true" className="h-2 w-2 rounded-[1px] bg-[var(--color-fail)]" />
            {p.doubleRejected(rejected)}
          </span>
          <span className="text-[var(--color-muted)]">{p.doubleViolations}</span>
        </div>
      </div>
    );
  }

  if (output.action === "scenario_two_phase") {
    const holdAmt = d.hold_amount ?? "25000";
    const capturedAmt = d.captured_amount ?? d.posted_amount ?? "20000";
    const releasedAmt = d.released_amount ?? "5000";
    const pass = d.conservation_pass !== false;
    return (
      <div className="grid divide-y divide-[var(--color-rule)] sm:grid-cols-3 sm:divide-x sm:divide-y-0">
        <div className="min-w-0 p-4">
          <p className="font-mono-tabular text-[10px] uppercase tracking-[0.06em] text-[var(--color-muted)]">
            {p.twoPhase01}
          </p>
          <p className="mt-1 font-mono-tabular text-lg font-semibold text-[var(--color-warn)]">
            {formatUsdMinor(holdAmt)}
          </p>
          <p className="mt-0.5 text-[11px] text-[var(--color-muted)]">{p.twoPhase01Sub}</p>
        </div>
        <div className="min-w-0 p-4">
          <p className="font-mono-tabular text-[10px] uppercase tracking-[0.06em] text-[var(--color-muted)]">
            {p.twoPhase02}
          </p>
          <p className="mt-1 font-mono-tabular text-lg font-semibold text-[var(--color-pass)]">
            {formatUsdMinor(capturedAmt)}
          </p>
          <p className="mt-0.5 text-[11px] text-[var(--color-muted)]">{p.twoPhase02Sub}</p>
        </div>
        <div className="min-w-0 p-4">
          <p className="font-mono-tabular text-[10px] uppercase tracking-[0.06em] text-[var(--color-muted)]">
            {p.twoPhase03}
          </p>
          <p className="mt-1 font-mono-tabular text-lg font-semibold text-[var(--color-ink)]">
            {formatUsdMinor(releasedAmt)}
          </p>
          <p className="mt-0.5 font-mono-tabular text-[11px] text-[var(--color-pass)]">
            {p.twoPhase03Sub} · {pass ? "PASS" : "FAIL"}
          </p>
        </div>
      </div>
    );
  }

  if (output.action === "scenario_idempotency") {
    const httpEq = asNumber(d.http_equivalent) ?? 409;
    const replayed = d.idempotent_replay === true;
    const steps = [
      {
        step: "#1",
        label: p.idemStep1,
        code: "201",
        status: p.idemStep1Status,
        tone: "text-[var(--color-pass)] border-[var(--color-pass-rule)] bg-[var(--color-pass-soft)]",
      },
      {
        step: "#2",
        label: p.idemStep2,
        code: "200",
        status: replayed ? p.idemStep2Replay : p.idemStep2Checked,
        tone: "text-[var(--color-accent)] border-[var(--color-accent-rule)] bg-[var(--color-accent-soft)]",
      },
      {
        step: "#3",
        label: p.idemStep3,
        code: String(httpEq),
        status: p.idemStep3Status,
        tone: "text-[var(--color-fail)] border-[var(--color-fail-rule)] bg-[var(--color-fail-soft)]",
      },
    ];
    return (
      <div className="divide-y divide-[var(--color-rule)]">
        {steps.map((s) => (
          <div
            key={s.step}
            className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 text-xs"
          >
            <div className="flex items-center gap-3">
              <span className="font-mono-tabular text-[11px] text-[var(--color-muted)]">
                {s.step}
              </span>
              <span className="font-medium text-[var(--color-ink)]">{s.label}</span>
            </div>
            <span
              className={`inline-flex items-center gap-1.5 rounded-[4px] border px-2 py-0.5 font-mono-tabular text-[10px] font-medium ${s.tone}`}
            >
              {s.code} · {s.status}
            </span>
          </div>
        ))}
      </div>
    );
  }

  if (output.action === "scenario_torn_wal") {
    const beforeBytes = asNumber(d.bytes_before_recovery);
    const truncated = asNumber(d.truncated_bytes);
    const recoveredFrames = asNumber(d.valid_frames_recovered);
    const expectedHash = asString(d.expected_state_hash_hex) ?? "—";
    const recoveredHash = asString(d.recovered_state_hash_hex) ?? "—";
    const hashMatch = d.hash_match === true;
    return (
      <div className="space-y-3 p-4">
        <div className="grid gap-3 sm:grid-cols-3">
          <div>
            <p className="font-mono-tabular text-[10px] uppercase tracking-[0.06em] text-[var(--color-muted)]">
              {p.tornBefore}
            </p>
            <p className="mt-0.5 font-mono-tabular text-sm font-semibold text-[var(--color-ink)]">
              {beforeBytes !== null ? `${beforeBytes.toLocaleString()} B` : "—"}
            </p>
          </div>
          <div>
            <p className="font-mono-tabular text-[10px] uppercase tracking-[0.06em] text-[var(--color-muted)]">
              {p.tornTruncated}
            </p>
            <p className="mt-0.5 font-mono-tabular text-sm font-semibold text-[var(--color-warn)]">
              {truncated !== null ? `${truncated.toLocaleString()} B ${p.tornTrimmedSuffix}` : "—"}
            </p>
          </div>
          <div>
            <p className="font-mono-tabular text-[10px] uppercase tracking-[0.06em] text-[var(--color-muted)]">
              {p.tornRecovered}
            </p>
            <p className="mt-0.5 font-mono-tabular text-sm font-semibold text-[var(--color-pass)]">
              {recoveredFrames !== null ? `${recoveredFrames} ${p.tornValidFramesSuffix}` : "—"}
            </p>
          </div>
        </div>
        <div className="border-t border-[var(--color-rule)] pt-3 font-mono-tabular text-[11px]">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-[var(--color-muted)]">{p.tornExpectedHash}</span>
            <span className="truncate text-[var(--color-ink)]">{expectedHash.slice(0, 32)}…</span>
          </div>
          <div className="mt-1 flex flex-wrap items-center justify-between gap-2">
            <span className="text-[var(--color-muted)]">{p.tornRecoveredHash}</span>
            <span className="truncate text-[var(--color-ink)]">{recoveredHash.slice(0, 32)}…</span>
          </div>
          <p
            className={`mt-2 inline-flex items-center gap-1.5 text-[11px] font-semibold ${
              hashMatch ? "text-[var(--color-pass)]" : "text-[var(--color-fail)]"
            }`}
          >
            {hashMatch ? (
              <CheckCircle2 className="h-3.5 w-3.5" />
            ) : (
              <AlertTriangle className="h-3.5 w-3.5" />
            )}
            {hashMatch ? p.tornMatch : p.tornMismatch}
          </p>
        </div>
      </div>
    );
  }

  if (output.action === "scenario_tamper_flip") {
    const lsn = asNumber(d.tampered_lsn);
    const offset = asNumber(d.byte_offset) ?? asNumber(d.tampered_offset);
    const reason = asString(d.reason) ?? asString(d.error) ?? p.tamperDefaultReason;
    return (
      <div className="flex flex-wrap items-center justify-between gap-4 p-4">
        <div className="min-w-0 space-y-1">
          <p className="inline-flex items-center gap-1.5 text-sm font-semibold text-[var(--color-fail)]">
            <ShieldAlert className="h-4 w-4 shrink-0" />
            {p.tamperAlarmTitle(lsn, offset)}
          </p>
          <p className="text-xs text-[var(--color-ink-2)]">{reason}</p>
        </div>
        <button
          type="button"
          onClick={onInspectTampered}
          className="inline-flex h-9 shrink-0 items-center whitespace-nowrap rounded-[6px] border border-[var(--color-fail-rule)] bg-[var(--color-paper)] px-3 text-xs font-medium text-[var(--color-fail)] transition-colors hover:bg-[var(--color-fail-soft)] active:translate-y-px"
        >
          {p.inspectCorrupted}
        </button>
      </div>
    );
  }

  return (
    <dl className="grid divide-y divide-[var(--color-rule)] sm:grid-cols-2 sm:divide-x sm:divide-y-0">
      {Object.entries(d).map(([k, v]) => (
        <div key={k} className="min-w-0 px-4 py-2.5 text-xs">
          <dt className="font-mono-tabular text-[10px] uppercase tracking-[0.06em] text-[var(--color-muted)]">
            {k}
          </dt>
          <dd className="mt-0.5 truncate font-mono-tabular text-[var(--color-ink)]">
            {typeof v === "object" ? JSON.stringify(v) : String(v)}
          </dd>
        </div>
      ))}
    </dl>
  );
}

export function ScenarioProofPanel({ output, onInspectTampered }: ScenarioProofPanelProps) {
  const { t } = useLocale();
  const [showRaw, setShowRaw] = useState(false);
  const isTampered = output.data.tampered === true;
  const isFail = isTampered || !output.ok;
  const displayTitle = t.workbench.scenarioTitles[output.action] ?? output.title;

  return (
    <section
      data-testid="scenario-result"
      className={`overflow-hidden rounded-[8px] border bg-[var(--color-paper)] ${
        isFail ? "border-[var(--color-fail-rule)]" : "border-[var(--color-pass-rule)]"
      }`}
    >
      <div
        className={`flex flex-wrap items-center justify-between gap-2 border-b px-4 py-2.5 ${
          isFail
            ? "border-[var(--color-fail-rule)] bg-[var(--color-fail-soft)]"
            : "border-[var(--color-pass-rule)] bg-[var(--color-pass-soft)]"
        }`}
      >
        <div className="flex min-w-0 items-center gap-2">
          <Terminal
            className={`h-3.5 w-3.5 shrink-0 ${
              isFail ? "text-[var(--color-fail)]" : "text-[var(--color-pass)]"
            }`}
          />
          <span className="truncate text-xs font-semibold text-[var(--color-ink)]">
            {displayTitle}
          </span>
          <span
            className={`shrink-0 whitespace-nowrap rounded-[4px] border px-1.5 py-0.5 font-mono-tabular text-[10px] font-medium ${
              isFail
                ? "border-[var(--color-fail-rule)] bg-[var(--color-paper)] text-[var(--color-fail)]"
                : "border-[var(--color-pass-rule)] bg-[var(--color-paper)] text-[var(--color-pass)]"
            }`}
          >
            {isTampered ? t.proofs.statusTamper : output.ok ? t.proofs.statusPass : t.proofs.statusRejected}
          </span>
        </div>

        <div className="flex shrink-0 items-center gap-3">
          <span className="whitespace-nowrap font-mono-tabular text-[11px] text-[var(--color-muted)]">
            {t.proofs.wasmWall} {output.elapsedMs.toFixed(2)} ms
          </span>
          <button
            type="button"
            aria-expanded={showRaw}
            onClick={() => setShowRaw((prev) => !prev)}
            className="inline-flex h-7 items-center gap-1 whitespace-nowrap rounded-[5px] border border-[var(--color-rule-2)] bg-[var(--color-paper)] px-2 text-[11px] font-medium text-[var(--color-ink-2)] transition-colors hover:text-[var(--color-ink)]"
          >
            {showRaw ? <ChevronDown className="h-3 w-3" /> : <ChevronRight className="h-3 w-3" />}
            {t.proofs.rawJson}
          </button>
        </div>
      </div>

      <ProofBody output={output} onInspectTampered={onInspectTampered} />

      {showRaw && (
        <div className="border-t border-[var(--color-rule)] p-3">
          <pre
            data-testid="scenario-raw-json"
            className="graphite-panel max-h-64 overflow-auto p-3 font-mono-tabular text-[11px] leading-relaxed"
          >
            {JSON.stringify(output.data, null, 2)}
          </pre>
        </div>
      )}
    </section>
  );
}
