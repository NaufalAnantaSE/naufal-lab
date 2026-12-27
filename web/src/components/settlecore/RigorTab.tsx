"use client";

import { ChevronDown, ChevronRight, ShieldCheck } from "lucide-react";
import { useState } from "react";
import { ADRS } from "@/data/adrs";
import { AI_REVIEW_LOG } from "@/data/ai-review-log";

const PROOF_MATRIX = [
  ["Memory safety", "#![forbid(unsafe_code)] in core, wal, and engine crates", "PASS"],
  ["Static lints", "cargo clippy --workspace --all-targets -- -D warnings", "0 warnings"],
  ["Property testing", "proptest: 256 random multi-step command sequences (transfers, holds, voids, expiry, reversals, replay)", "PASS"],
  ["Fault injection", "i128::MAX overflow, frozen, currency mismatch, double-spend 100x, double-reversal, idempotency 409", "5/5 PASS"],
  ["Crash & tamper", "SCWL JSON + SCFB 48-byte fixed batch WAL EOF torn-tail, 1-bit mid-log flip, snapshot replay", "5/5 PASS"],
  ["Concurrency", "Multi-threaded Mutex, Ordered Locks (AB/BA), 6-shard Actor (80% Zipf), WAL Group Commit, BatchWal 10k replay", "5/5 PASS"],
  ["Network E2E", "settlecore-server REST (201/200/409 Idempotency-Key), SSE /v1/events, gRPC Protobuf TransferBatch (256 tx)", "PASS"],
  ["WASM contract", "All JSON actions & scenarios verified via cargo test -p settlecore-wasm (release build)", "PASS"],
];

export function RigorTab() {
  const [openAdr, setOpenAdr] = useState<string>("ADR-001");

  return (
    <div className="min-w-0 space-y-6">
      <section className="editorial-card min-w-0 rounded-md p-5">
        <div className="flex items-center gap-2 border-b border-[var(--border)] pb-3">
          <ShieldCheck className="h-4 w-4 text-[var(--pass)]" />
          <h3 className="text-sm font-semibold tracking-tight">Correctness Proof Matrix</h3>
        </div>
        <div className="mt-3 overflow-x-auto">
          <table className="w-full min-w-[560px] text-left text-xs">
            <thead className="border-b border-[var(--border)] font-mono-tabular text-[10px] uppercase text-[var(--muted)]">
              <tr>
                <th className="py-2 pr-4">Layer</th>
                <th className="py-2 pr-4">Verification Scope</th>
                <th className="py-2 text-right">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border)]">
              {PROOF_MATRIX.map(([layer, scope, status]) => (
                <tr key={layer}>
                  <td className="whitespace-nowrap py-2.5 pr-4 font-medium text-[var(--ink)]">
                    {layer}
                  </td>
                  <td className="py-2.5 pr-4 text-[var(--muted)]">{scope}</td>
                  <td className="whitespace-nowrap py-2.5 text-right font-mono-tabular text-[11px] font-medium text-[var(--pass)]">
                    {status}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section className="editorial-card rounded-md p-5">
        <div className="border-b border-[var(--border)] pb-3">
          <h3 className="text-sm font-semibold tracking-tight">
            AI-Assisted Engineering Review Log
          </h3>
          <p className="mt-0.5 text-xs text-[var(--muted)]">
            SettleCore was built with AI coding agents under human architectural ownership. Below
            are real defects and performance tradeoffs caught via compiler strictness, tests, and
            profiling — never fabricated stories.
          </p>
        </div>

        <div className="mt-4 space-y-3">
          {AI_REVIEW_LOG.map((entry) => (
            <article key={entry.id} className="editorial-subtle rounded p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span className="font-mono-tabular text-[11px] font-semibold text-[var(--accent)]">
                    {entry.id}
                  </span>
                  <h4 className="text-sm font-semibold text-[var(--ink)]">{entry.title}</h4>
                </div>
                <span className="rounded border border-[var(--border)] bg-[var(--surface)] px-2 py-0.5 font-mono-tabular text-[10px] text-[var(--muted)]">
                  {entry.category}
                </span>
              </div>
              <dl className="mt-3 grid gap-2 text-xs sm:grid-cols-2">
                <div>
                  <dt className="font-mono-tabular text-[10px] uppercase tracking-wider text-[var(--muted)]">
                    Initial Draft
                  </dt>
                  <dd className="mt-0.5 leading-relaxed text-[var(--muted)]">
                    {entry.initialDraft}
                  </dd>
                </div>
                <div>
                  <dt className="font-mono-tabular text-[10px] uppercase tracking-wider text-[var(--fail)]">
                    Defect / Reality Caught
                  </dt>
                  <dd className="mt-0.5 leading-relaxed text-[var(--ink)]">
                    {entry.defectCaught}
                  </dd>
                </div>
                <div className="sm:col-span-2 border-t border-[var(--border)] pt-2">
                  <dt className="font-mono-tabular text-[10px] uppercase tracking-wider text-[var(--pass)]">
                    Fix &amp; Verified Proof
                  </dt>
                  <dd className="mt-0.5 leading-relaxed text-[var(--ink)]">
                    {entry.fixAndProof}
                  </dd>
                </div>
              </dl>
            </article>
          ))}
        </div>
      </section>

      <section className="editorial-card rounded-md p-5">
        <div className="border-b border-[var(--border)] pb-3">
          <h3 className="text-sm font-semibold tracking-tight">
            Architecture Decision Records (ADRs)
          </h3>
        </div>
        <div className="mt-3 divide-y divide-[var(--border)]">
          {ADRS.map((adr) => {
            const open = openAdr === adr.id;
            return (
              <div key={adr.id} className="py-3">
                <button
                  type="button"
                  onClick={() => setOpenAdr(open ? "" : adr.id)}
                  className="flex w-full items-center justify-between gap-3 text-left"
                >
                  <div className="flex items-center gap-2.5">
                    {open ? (
                      <ChevronDown className="h-4 w-4 text-[var(--muted)]" />
                    ) : (
                      <ChevronRight className="h-4 w-4 text-[var(--muted)]" />
                    )}
                    <span className="font-mono-tabular text-xs font-semibold text-[var(--accent)]">
                      {adr.id}
                    </span>
                    <span className="text-sm font-medium text-[var(--ink)]">{adr.title}</span>
                  </div>
                  <span className="hidden font-mono-tabular text-[10px] text-[var(--muted)] sm:inline">
                    {adr.scope}
                  </span>
                </button>
                {open && (
                  <div className="mt-3 space-y-2.5 pl-6 text-xs leading-relaxed text-[var(--muted)]">
                    <p>
                      <strong className="text-[var(--ink)]">Context:</strong> {adr.context}
                    </p>
                    <div>
                      <strong className="text-[var(--ink)]">Decision:</strong>
                      <ul className="mt-1 list-disc space-y-1 pl-4">
                        {adr.decision.map((d) => (
                          <li key={d}>{d}</li>
                        ))}
                      </ul>
                    </div>
                    <div>
                      <strong className="text-[var(--ink)]">Consequences:</strong>
                      <ul className="mt-1 list-disc space-y-1 pl-4">
                        {adr.consequences.map((c) => (
                          <li key={c}>{c}</li>
                        ))}
                      </ul>
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
}
