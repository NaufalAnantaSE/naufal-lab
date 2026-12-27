"use client";

import { ArrowRight, Check, Copy } from "lucide-react";
import { useState } from "react";
import { useLocale } from "@/components/lab/LocaleProvider";
import benchData from "@/data/benchmarks.json";
import type { InspectedFrame, SettleCoreSnapshot } from "@/lib/types";
import { WalInspector } from "./WalInspector";

interface ArchitectureXRayProps {
  snapshot: SettleCoreSnapshot | null;
  selectedLsn: number;
  inspected: InspectedFrame | null;
  onSelectLsn: (lsn: number) => void;
  onRefreshFrame: () => void;
}

const CLI_CODE = {
  start: `# Start REST (:8080) + gRPC (:50051) + SSE (/v1/events) with Fixed Binary WAL
WAL_PATH=/tmp/settlecore.scfb cargo run --release -p settlecore-server`,
  rest: `# Submit an idempotent transfer via REST
curl -s -X POST http://127.0.0.1:8080/v1/transfers \\
  -H 'Content-Type: application/json' -H 'Idempotency-Key: order-901' \\
  -d '{"debit_account":2,"credit_account":3,"currency":"USD","amount_minor":"2500"}'`,
  sse: `# Stream live committed entries over Server-Sent Events
curl -N http://127.0.0.1:8080/v1/events`,
} as const;

type SnippetKey = keyof typeof CLI_CODE;

export function ArchitectureXRay({
  snapshot,
  selectedLsn,
  inspected,
  onSelectLsn,
  onRefreshFrame,
}: ArchitectureXRayProps) {
  const { t } = useLocale();
  const x = t.xray;

  const stages = [
    { id: "api", num: "01", crate: "settlecore-server / settlecore-wasm", ...x.stages.api },
    { id: "idempotency", num: "02", crate: "crates/settlecore-core", ...x.stages.idempotency },
    { id: "concurrency", num: "03", crate: "crates/settlecore-engine", ...x.stages.concurrency },
    { id: "core", num: "04", crate: "crates/settlecore-core", ...x.stages.core },
    { id: "wal", num: "05", crate: "crates/settlecore-wal", ...x.stages.wal },
  ];

  const lastStage = snapshot?.last_stage ?? "ready";
  const isTampered = snapshot ? !snapshot.wal.chain_valid : false;
  const [selectedStageId, setSelectedStageId] = useState<string>("wal");
  const [snippetTab, setSnippetTab] = useState<SnippetKey>("start");
  const [copiedCli, setCopiedCli] = useState(false);

  const activeStage = stages.find((s) => s.id === selectedStageId) ?? stages[4]!;

  const mutexZipf = benchData.results.find(
    (r) => r.id === "global_mutex" && r.workload === "zipf_hot"
  );
  const orderedZipf = benchData.results.find(
    (r) => r.id === "ordered_locks" && r.workload === "zipf_hot"
  );
  const actorZipf = benchData.results.find(
    (r) => r.id === "partitioned_actor_mem" && r.workload === "zipf_hot"
  );

  const copyCli = async () => {
    try {
      await navigator.clipboard.writeText(CLI_CODE[snippetTab]);
      setCopiedCli(true);
      setTimeout(() => setCopiedCli(false), 1600);
    } catch {
      // Clipboard may be unavailable.
    }
  };

  return (
    <div className="min-w-0 space-y-6">
      {/* Interactive 5-Stage Pipeline Rail */}
      <section className="instrument-frame min-w-0 overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--color-rule)] bg-[var(--color-paper-2)] px-4 py-3">
          <div>
            <h3 className="font-display text-sm font-semibold tracking-[-0.015em] text-[var(--color-ink)]">
              {x.pipelineTitle}
            </h3>
            <p className="mt-0.5 text-xs text-[var(--color-muted)]">{x.pipelineSub}</p>
          </div>
          <span className="font-mono-tabular text-[11px] text-[var(--color-muted)]">
            {x.lastStageLabel} <strong className="text-[var(--color-ink)]">{lastStage}</strong>
          </span>
        </div>

        <div className="p-4 sm:p-5">
          <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-5">
            {stages.map((stage, idx) => {
              const isLast =
                lastStage === stage.id ||
                (lastStage === "tamper" && stage.id === "wal") ||
                (lastStage === "ready" && stage.id === "wal");
              const danger = isTampered && stage.id === "wal";
              const selected = selectedStageId === stage.id;
              return (
                <div key={stage.id} className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setSelectedStageId(stage.id)}
                    className={`flex h-full w-full flex-col items-start rounded-[6px] border p-3 text-left transition-colors ${
                      danger
                        ? "border-[var(--color-fail-rule)] bg-[var(--color-fail-soft)]"
                        : selected
                          ? "border-[var(--color-accent)] bg-[var(--color-accent-soft)]"
                          : isLast
                            ? "border-[var(--color-pass-rule)] bg-[var(--color-pass-soft)]"
                            : "border-[var(--color-rule)] bg-[var(--color-paper)] hover:bg-[var(--color-paper-2)]"
                    }`}
                  >
                    <div className="flex w-full items-center justify-between gap-2 font-mono-tabular text-[10px]">
                      <span
                        className={
                          danger
                            ? "font-semibold text-[var(--color-fail)]"
                            : selected
                              ? "font-semibold text-[var(--color-accent)]"
                              : "text-[var(--color-muted)]"
                        }
                      >
                        {stage.num}
                      </span>
                      {isLast && (
                        <span
                          className={`rounded-[3px] px-1 py-0.5 text-[9px] font-medium uppercase ${
                            danger
                              ? "bg-[var(--color-paper)] text-[var(--color-fail)]"
                              : "bg-[var(--color-paper)] text-[var(--color-pass)]"
                          }`}
                        >
                          {danger ? x.badgeAlarm : x.badgeActive}
                        </span>
                      )}
                    </div>
                    <span className="mt-1.5 font-display text-sm font-semibold text-[var(--color-ink)]">
                      {stage.title}
                    </span>
                    <span className="mt-0.5 font-mono-tabular text-[10px] text-[var(--color-muted)]">
                      {stage.sub}
                    </span>
                  </button>
                  {idx < stages.length - 1 && (
                    <ArrowRight
                      aria-hidden="true"
                      className="hidden h-3.5 w-3.5 shrink-0 text-[var(--color-rule-2)] lg:block"
                    />
                  )}
                </div>
              );
            })}
          </div>

          <div className="mt-4 grid gap-3 rounded-[6px] border border-[var(--color-rule)] bg-[var(--color-paper-2)] p-3.5 text-xs md:grid-cols-3">
            <div>
              <span className="block font-mono-tabular text-[10px] uppercase tracking-[0.06em] text-[var(--color-muted)]">
                {x.moduleLabel(activeStage.num)}
              </span>
              <p className="mt-1 font-mono-tabular font-medium text-[var(--color-ink)]">
                {activeStage.crate}
              </p>
            </div>
            <div>
              <span className="block font-mono-tabular text-[10px] uppercase tracking-[0.06em] text-[var(--color-pass)]">
                {x.invariantLabel}
              </span>
              <p className="mt-1 leading-relaxed text-[var(--color-ink-2)]">
                {activeStage.invariant}
              </p>
            </div>
            <div>
              <span className="block font-mono-tabular text-[10px] uppercase tracking-[0.06em] text-[var(--color-fail)]">
                {x.failureLabel}
              </span>
              <p className="mt-1 leading-relaxed text-[var(--color-ink-2)]">
                {activeStage.failure}
              </p>
            </div>
          </div>
        </div>
      </section>

      <WalInspector
        snapshot={snapshot}
        selectedLsn={selectedLsn}
        inspected={inspected}
        onSelectLsn={onSelectLsn}
        onRefresh={onRefreshFrame}
      />

      {/* 3-Layer Production Interface */}
      <section className="graphite-panel min-w-0 overflow-hidden">
        <div className="border-b border-[var(--color-graphite-rule)] bg-[var(--color-graphite-2)] px-4 py-3 sm:px-5">
          <h3 className="font-display text-sm font-semibold tracking-[-0.015em] text-[var(--color-graphite-ink)]">
            {x.serverTitle}
          </h3>
          <p className="mt-0.5 max-w-[65ch] text-xs text-[var(--color-graphite-muted)]">
            {x.serverSub}
          </p>
        </div>

        <div className="grid divide-y divide-[var(--color-graphite-rule)] md:grid-cols-3 md:divide-x md:divide-y-0">
          {[
            { layer: x.layers.l1Title, proto: "REST HTTP/JSON :8080", detail: x.layers.l1Detail },
            { layer: x.layers.l2Title, proto: "gRPC HTTP/2 :50051", detail: x.layers.l2Detail },
            { layer: x.layers.l3Title, proto: "SSE / WatchEvents", detail: x.layers.l3Detail },
          ].map((item) => (
            <div key={item.layer} className="min-w-0 p-4 sm:p-5">
              <p className="font-mono-tabular text-[10px] uppercase tracking-[0.06em] text-[var(--color-graphite-accent)]">
                {item.layer}
              </p>
              <h4 className="mt-1 font-display text-sm font-semibold text-[var(--color-graphite-ink)]">
                {item.proto}
              </h4>
              <p className="mt-1.5 text-xs leading-relaxed text-[var(--color-graphite-muted)]">
                {item.detail}
              </p>
            </div>
          ))}
        </div>

        <div className="border-t border-[var(--color-graphite-rule)]">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--color-graphite-rule)] bg-[var(--color-graphite-2)] px-4 py-2">
            <div className="flex items-center gap-1">
              {(Object.keys(CLI_CODE) as SnippetKey[]).map((key) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => setSnippetTab(key)}
                  className={`whitespace-nowrap rounded-[5px] px-2.5 py-1 font-mono-tabular text-[11px] font-medium transition-colors ${
                    snippetTab === key
                      ? "bg-[var(--color-graphite)] text-[var(--color-graphite-accent)]"
                      : "text-[var(--color-graphite-muted)] hover:text-[var(--color-graphite-ink)]"
                  }`}
                >
                  {x.snippetTabs[key]}
                </button>
              ))}
            </div>
            <button
              type="button"
              onClick={() => void copyCli()}
              className="inline-flex h-7 items-center gap-1 whitespace-nowrap rounded-[5px] border border-[var(--color-graphite-rule)] bg-[var(--color-graphite)] px-2.5 font-mono-tabular text-[10px] text-[var(--color-graphite-ink)] transition-colors hover:border-[var(--color-graphite-accent)]"
            >
              {copiedCli ? (
                <>
                  <Check className="h-3 w-3 text-[var(--color-graphite-pass)]" />
                  {x.copied}
                </>
              ) : (
                <>
                  <Copy className="h-3 w-3" />
                  {x.copy}
                </>
              )}
            </button>
          </div>
          <pre className="overflow-x-auto px-4 py-4 font-mono-tabular text-[11px] leading-relaxed text-[var(--color-graphite-ink)]">
            {CLI_CODE[snippetTab]}
          </pre>
        </div>
      </section>

      {/* F3 Tabular Concurrency Strategy Tradeoffs */}
      <section className="instrument-frame min-w-0 overflow-hidden">
        <div className="border-b border-[var(--color-rule)] bg-[var(--color-paper-2)] px-4 py-3">
          <h3 className="font-display text-sm font-semibold tracking-[-0.015em] text-[var(--color-ink)]">
            {x.concurrencyTitle}
          </h3>
          <p className="mt-0.5 text-xs text-[var(--color-muted)]">{x.concurrencySub}</p>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[680px] text-left text-xs">
            <thead className="border-b border-[var(--color-rule)] font-mono-tabular text-[10px] uppercase tracking-[0.06em] text-[var(--color-muted)]">
              <tr>
                <th className="px-4 py-2.5">{x.concurrencyHeaders.strategy}</th>
                <th className="px-3 py-2.5">{x.concurrencyHeaders.locking}</th>
                <th className="px-3 py-2.5 text-right">{x.concurrencyHeaders.zipfTps}</th>
                <th className="px-3 py-2.5">{x.concurrencyHeaders.strength}</th>
                <th className="px-4 py-2.5">{x.concurrencyHeaders.tradeoff}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--color-rule)] align-top">
              <tr>
                <td className="whitespace-nowrap px-4 py-3 font-display font-semibold text-[var(--color-ink)]">
                  Global Mutex&lt;Ledger&gt;
                </td>
                <td className="whitespace-nowrap px-3 py-3 font-mono-tabular text-[11px] text-[var(--color-muted)]">
                  {x.concurrencyRows.mutex.locking}
                </td>
                <td className="whitespace-nowrap px-3 py-3 text-right font-mono-tabular font-semibold text-[var(--color-ink)]">
                  {mutexZipf ? mutexZipf.ops_per_sec.toLocaleString() : "—"}
                </td>
                <td className="max-w-[26ch] px-3 py-3 leading-relaxed text-[var(--color-ink-2)]">
                  {x.concurrencyRows.mutex.strength}
                </td>
                <td className="max-w-[28ch] px-4 py-3 leading-relaxed text-[var(--color-muted)]">
                  {x.concurrencyRows.mutex.tradeoff}
                </td>
              </tr>
              <tr>
                <td className="whitespace-nowrap px-4 py-3 font-display font-semibold text-[var(--color-ink)]">
                  Ordered Account Locks
                </td>
                <td className="whitespace-nowrap px-3 py-3 font-mono-tabular text-[11px] text-[var(--color-muted)]">
                  {x.concurrencyRows.ordered.locking}
                </td>
                <td className="whitespace-nowrap px-3 py-3 text-right font-mono-tabular font-semibold text-[var(--color-pass)]">
                  {orderedZipf ? orderedZipf.ops_per_sec.toLocaleString() : "—"}
                </td>
                <td className="max-w-[26ch] px-3 py-3 leading-relaxed text-[var(--color-ink-2)]">
                  {x.concurrencyRows.ordered.strength}
                </td>
                <td className="max-w-[28ch] px-4 py-3 leading-relaxed text-[var(--color-muted)]">
                  {x.concurrencyRows.ordered.tradeoff}
                </td>
              </tr>
              <tr>
                <td className="whitespace-nowrap px-4 py-3 font-display font-semibold text-[var(--color-ink)]">
                  Partitioned Single-Writer
                </td>
                <td className="whitespace-nowrap px-3 py-3 font-mono-tabular text-[11px] text-[var(--color-muted)]">
                  {x.concurrencyRows.actor.locking}
                </td>
                <td className="whitespace-nowrap px-3 py-3 text-right font-mono-tabular font-semibold text-[var(--color-ink)]">
                  {actorZipf ? actorZipf.ops_per_sec.toLocaleString() : "—"}
                </td>
                <td className="max-w-[26ch] px-3 py-3 leading-relaxed text-[var(--color-ink-2)]">
                  {x.concurrencyRows.actor.strength}
                </td>
                <td className="max-w-[28ch] px-4 py-3 leading-relaxed text-[var(--color-muted)]">
                  {x.concurrencyRows.actor.tradeoff}
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
