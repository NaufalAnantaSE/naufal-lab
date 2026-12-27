"use client";

import { ShieldCheck } from "lucide-react";
import { useState } from "react";
import { useLocale } from "@/components/lab/LocaleProvider";
import { getAdrs } from "@/data/adrs";
import { getReviewLog, type ReviewLogEntry } from "@/data/ai-review-log";

type RevFilter = "All" | ReviewLogEntry["category"];

export function RigorTab() {
  const { locale, t } = useLocale();
  const r = t.rigor;
  const adrs = getAdrs(locale);
  const reviewLog = getReviewLog(locale);

  const [revFilter, setRevFilter] = useState<RevFilter>("All");
  const [selectedAdrId, setSelectedAdrId] = useState<string>("ADR-001");

  const visibleLogs =
    revFilter === "All" ? reviewLog : reviewLog.filter((entry) => entry.category === revFilter);

  const selectedAdr = adrs.find((a) => a.id === selectedAdrId) ?? adrs[0]!;

  return (
    <div className="min-w-0 space-y-6">
      {/* Correctness Proof Matrix */}
      <section className="instrument-frame min-w-0 overflow-hidden">
        <div className="flex items-center gap-2 border-b border-[var(--color-rule)] bg-[var(--color-paper-2)] px-4 py-3">
          <ShieldCheck className="h-4 w-4 text-[var(--color-pass)]" />
          <h3 className="font-display text-sm font-semibold tracking-[-0.015em] text-[var(--color-ink)]">
            {r.matrixTitle}
          </h3>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[560px] text-left text-xs">
            <thead className="border-b border-[var(--color-rule)] font-mono-tabular text-[10px] uppercase tracking-[0.06em] text-[var(--color-muted)]">
              <tr>
                <th className="px-4 py-2.5">{r.matrixHeaders.layer}</th>
                <th className="px-3 py-2.5">{r.matrixHeaders.scope}</th>
                <th className="px-4 py-2.5 text-right">{r.matrixHeaders.status}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--color-rule)]">
              {r.proofRows.map(([layer, scope, status]) => (
                <tr key={layer}>
                  <td className="whitespace-nowrap px-4 py-2.5 font-medium text-[var(--color-ink)]">
                    {layer}
                  </td>
                  <td className="px-3 py-2.5 text-[var(--color-ink-2)]">{scope}</td>
                  <td className="whitespace-nowrap px-4 py-2.5 text-right font-mono-tabular text-[11px] font-semibold text-[var(--color-pass)]">
                    {status}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* AI-Assisted Engineering Review Log */}
      <section className="instrument-frame min-w-0 overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--color-rule)] bg-[var(--color-paper-2)] px-4 py-3">
          <div>
            <h3 className="font-display text-sm font-semibold tracking-[-0.015em] text-[var(--color-ink)]">
              {r.reviewTitle}
            </h3>
            <p className="mt-0.5 max-w-[65ch] text-xs text-[var(--color-muted)]">{r.reviewSub}</p>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {(["All", "Correctness", "Durability", "Performance", "WASM/Boundary"] as const).map(
              (cat) => (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setRevFilter(cat)}
                  className={`whitespace-nowrap rounded-[5px] border px-2 py-1 font-mono-tabular text-[10px] font-medium transition-colors ${
                    revFilter === cat
                      ? "border-[var(--color-accent-rule)] bg-[var(--color-accent-soft)] text-[var(--color-accent)]"
                      : "border-[var(--color-rule)] bg-[var(--color-paper)] text-[var(--color-muted)] hover:text-[var(--color-ink)]"
                  }`}
                >
                  {r.categoryLabels[cat] ?? cat}
                </button>
              )
            )}
          </div>
        </div>

        <div className="divide-y divide-[var(--color-rule)]">
          {visibleLogs.map((entry) => (
            <article key={entry.id} className="p-4 sm:p-5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex min-w-0 items-center gap-2.5">
                  <span className="shrink-0 font-mono-tabular text-[11px] font-semibold text-[var(--color-accent)]">
                    {entry.id}
                  </span>
                  <h4 className="font-display text-sm font-semibold text-[var(--color-ink)]">
                    {entry.title}
                  </h4>
                </div>
                <span className="shrink-0 rounded-[4px] border border-[var(--color-rule)] bg-[var(--color-paper-2)] px-2 py-0.5 font-mono-tabular text-[10px] text-[var(--color-muted)]">
                  {r.categoryLabels[entry.category] ?? entry.category}
                </span>
              </div>
              <dl className="mt-3 grid gap-4 text-xs md:grid-cols-3">
                <div className="min-w-0">
                  <dt className="font-mono-tabular text-[10px] uppercase tracking-[0.06em] text-[var(--color-muted)]">
                    {r.fieldDraft}
                  </dt>
                  <dd className="mt-1 leading-[1.6] text-[var(--color-muted)]">
                    {entry.initialDraft}
                  </dd>
                </div>
                <div className="min-w-0">
                  <dt className="font-mono-tabular text-[10px] uppercase tracking-[0.06em] text-[var(--color-fail)]">
                    {r.fieldDefect}
                  </dt>
                  <dd className="mt-1 leading-[1.6] text-[var(--color-ink)]">
                    {entry.defectCaught}
                  </dd>
                </div>
                <div className="min-w-0">
                  <dt className="font-mono-tabular text-[10px] uppercase tracking-[0.06em] text-[var(--color-pass)]">
                    {r.fieldFix}
                  </dt>
                  <dd className="mt-1 leading-[1.6] text-[var(--color-ink)]">
                    {entry.fixAndProof}
                  </dd>
                </div>
              </dl>
            </article>
          ))}
        </div>
      </section>

      {/* Master-Detail ADR Reader */}
      <section className="instrument-frame min-w-0 overflow-hidden">
        <div className="border-b border-[var(--color-rule)] bg-[var(--color-paper-2)] px-4 py-3">
          <h3 className="font-display text-sm font-semibold tracking-[-0.015em] text-[var(--color-ink)]">
            {r.adrTitle}
          </h3>
        </div>

        <div className="grid divide-y divide-[var(--color-rule)] lg:grid-cols-[280px_minmax(0,1fr)] lg:divide-x lg:divide-y-0">
          <div className="divide-y divide-[var(--color-rule)]" role="listbox" aria-label={r.adrListAria}>
            {adrs.map((adr) => {
              const active = selectedAdr.id === adr.id;
              return (
                <button
                  key={adr.id}
                  type="button"
                  role="option"
                  aria-selected={active}
                  onClick={() => setSelectedAdrId(adr.id)}
                  className={`flex w-full flex-col items-start px-4 py-3 text-left transition-colors ${
                    active
                      ? "bg-[var(--color-accent-soft)]"
                      : "bg-[var(--color-paper)] hover:bg-[var(--color-paper-2)]"
                  }`}
                >
                  <div className="flex w-full items-center justify-between gap-2">
                    <span
                      className={`font-mono-tabular text-[11px] font-semibold ${
                        active ? "text-[var(--color-accent)]" : "text-[var(--color-muted)]"
                      }`}
                    >
                      {adr.id}
                    </span>
                    <span className="font-mono-tabular text-[10px] text-[var(--color-pass)]">
                      {r.adrStatusAccepted}
                    </span>
                  </div>
                  <span className="mt-1 font-display text-xs font-semibold leading-snug text-[var(--color-ink)]">
                    {adr.title}
                  </span>
                </button>
              );
            })}
          </div>

          <article className="min-w-0 p-5 sm:p-6">
            <div className="max-w-[65ch] space-y-4">
              <div>
                <p className="font-mono-tabular text-[11px] text-[var(--color-accent)]">
                  {selectedAdr.id} · {selectedAdr.scope}
                </p>
                <h4 className="mt-1 font-display text-xl font-semibold tracking-[-0.02em] text-[var(--color-ink)]">
                  {selectedAdr.title}
                </h4>
              </div>

              <div>
                <h5 className="font-mono-tabular text-[10px] font-medium uppercase tracking-[0.08em] text-[var(--color-muted)]">
                  {r.adrContext}
                </h5>
                <p className="mt-1.5 text-sm leading-[1.6] text-[var(--color-ink-2)]">
                  {selectedAdr.context}
                </p>
              </div>

              <div>
                <h5 className="font-mono-tabular text-[10px] font-medium uppercase tracking-[0.08em] text-[var(--color-muted)]">
                  {r.adrDecision}
                </h5>
                <ul className="mt-1.5 list-disc space-y-1.5 pl-4 text-sm leading-[1.6] text-[var(--color-ink-2)]">
                  {selectedAdr.decision.map((item) => (
                    <li key={item}>{item}</li>
                  ))}
                </ul>
              </div>

              <div className="border-t border-[var(--color-rule)] pt-4">
                <h5 className="font-mono-tabular text-[10px] font-medium uppercase tracking-[0.08em] text-[var(--color-pass)]">
                  {r.adrConsequences}
                </h5>
                <ul className="mt-1.5 list-disc space-y-1.5 pl-4 text-sm leading-[1.6] text-[var(--color-ink-2)]">
                  {selectedAdr.consequences.map((item) => (
                    <li key={item}>{item}</li>
                  ))}
                </ul>
              </div>
            </div>
          </article>
        </div>
      </section>
    </div>
  );
}
