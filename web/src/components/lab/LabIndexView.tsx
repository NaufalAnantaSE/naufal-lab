"use client";

import { ArrowRight, ArrowUpRight } from "lucide-react";
import Link from "next/link";
import benchData from "@/data/benchmarks.json";
import { LabHeader } from "./LabHeader";
import { useLocale } from "./LocaleProvider";

const orderedUniform = benchData.results.find(
  (r) => r.id === "ordered_locks" && r.workload === "uniform"
);
const fixedBatchZipf = benchData.results.find(
  (r) => r.id === "wal_fixed_batch_256" && r.workload === "zipf_hot"
);
const grpcUniform = benchData.results.find(
  (r) => r.id === "grpc_batch_256" && r.workload === "uniform"
);
const sqliteZipf = benchData.results.find(
  (r) => r.id === "sqlite_acid_wal" && r.workload === "zipf_hot"
);

const sqliteMultiple =
  fixedBatchZipf && sqliteZipf
    ? (fixedBatchZipf.ops_per_sec / sqliteZipf.ops_per_sec).toFixed(1)
    : "—";

const SCENARIO_KEYS = [
  { num: "01", action: "run_burst", danger: false },
  { num: "02", action: "scenario_double_spend", danger: false },
  { num: "03", action: "scenario_two_phase", danger: false },
  { num: "04", action: "scenario_idempotency", danger: false },
  { num: "05", action: "scenario_torn_wal", danger: false },
  { num: "06", action: "scenario_tamper_flip", danger: true },
] as const;

export function LabIndexView() {
  const { t } = useLocale();

  const workspaceRows = [
    {
      id: "01",
      name: "settlecore-core",
      href: "/systems/settlecore/",
      responsibility: t.index.workspaceCrates.core,
      runtime: "#![forbid(unsafe_code)] · proptest 256",
    },
    {
      id: "02",
      name: "settlecore-wal",
      href: "/systems/settlecore/?tab=xray",
      responsibility: t.index.workspaceCrates.wal,
      runtime: "SCWL + SCFB 48B · 5/5 PASS",
    },
    {
      id: "03",
      name: "settlecore-engine",
      href: "/systems/settlecore/?tab=benchmarks",
      responsibility: t.index.workspaceCrates.engine,
      runtime: "6-core RAM + fsync · 5/5 PASS",
    },
    {
      id: "04",
      name: "settlecore-server",
      href: "/systems/settlecore/?tab=xray",
      responsibility: t.index.workspaceCrates.server,
      runtime: "REST · gRPC · SSE · E2E PASS",
    },
    {
      id: "05",
      name: "settlecore-bench",
      href: "/systems/settlecore/?tab=benchmarks",
      responsibility: t.index.workspaceCrates.bench,
      runtime: "hdrhistogram · 18/18 runs",
    },
    {
      id: "06",
      name: "settlecore-wasm",
      href: "/systems/settlecore/",
      responsibility: t.index.workspaceCrates.wasm,
      runtime: "wasm32 · 355.6 KB release",
    },
  ];

  return (
    <div className="min-h-screen bg-[var(--color-paper)] text-[var(--color-ink-2)]">
      <LabHeader current="index" />

      <main>
        {/* H2 Split Diptych Hero — sized cleanly to fit 1280x800 fold */}
        <section className="mx-auto max-w-6xl px-4 pb-16 pt-10 sm:px-6 sm:pb-24 sm:pt-14">
          <div className="grid items-center gap-10 lg:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)] lg:gap-12">
            <div className="min-w-0">
              <p className="inline-flex items-center gap-2 font-mono-tabular text-[11px] font-medium uppercase tracking-[0.08em] text-[var(--color-muted)]">
                <span
                  aria-hidden="true"
                  className="inline-block h-1.5 w-1.5 rounded-[1px] bg-[var(--color-accent)]"
                />
                {t.index.eyebrow}
              </p>

              <h1 className="mt-4 min-w-0 font-display text-[clamp(2.25rem,4.4vw,3.6rem)] font-semibold leading-[1.06] tracking-[-0.03em] text-[var(--color-ink)] [overflow-wrap:anywhere]">
                {t.index.heroTitle}
              </h1>

              <p className="mt-4 max-w-[54ch] text-base leading-[1.6] text-[var(--color-ink-2)]">
                {t.index.heroLede}
              </p>

              <div className="mt-7 flex flex-wrap items-center gap-4">
                <Link
                  href="/systems/settlecore/"
                  className="inline-flex h-11 items-center gap-2 whitespace-nowrap rounded-[6px] bg-[var(--color-accent)] px-5 text-sm font-medium text-[var(--color-accent-ink)] transition-colors hover:bg-[var(--color-accent-hover)] active:translate-y-px"
                >
                  {t.index.ctaPrimary}
                  <ArrowRight className="h-4 w-4 shrink-0" />
                </Link>

                <Link
                  href="/systems/settlecore/?tab=benchmarks"
                  className="inline-flex h-11 items-center whitespace-nowrap border-b border-[var(--color-rule-2)] px-1 text-sm font-medium text-[var(--color-ink)] transition-colors hover:border-[var(--color-accent)] hover:text-[var(--color-accent)]"
                >
                  {t.index.ctaSecondary}
                </Link>

                <a
                  href="https://www.naufalananta.software"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex h-11 items-center gap-1 whitespace-nowrap px-1 text-sm font-medium text-[var(--color-muted)] transition-colors hover:text-[var(--color-ink)]"
                >
                  {t.index.ctaPortfolio}
                  <ArrowUpRight className="h-3.5 w-3.5 shrink-0" />
                </a>
              </div>
            </div>

            {/* Dark Graphite Live Wire Exchange Panel */}
            <figure
              className="graphite-panel min-w-0 overflow-hidden"
              aria-label={t.index.wireAria}
            >
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--color-graphite-rule)] bg-[var(--color-graphite-2)] px-4 py-2.5 font-mono-tabular text-[11px]">
                <span className="text-[var(--color-graphite-muted)]">
                  settlecore-server · :8080 / :50051
                </span>
                <span className="font-medium text-[var(--color-graphite-accent)]">
                  {t.index.wireStatus}
                </span>
              </div>

              <pre className="overflow-x-auto px-4 py-4 font-mono-tabular text-[12px] leading-[1.65] text-[var(--color-graphite-ink)]">
                <code>
                  <span className="text-[var(--color-graphite-accent)]">POST</span>
                  {" /v1/transfers HTTP/1.1\n"}
                  <span className="text-[var(--color-graphite-muted)]">Idempotency-Key:</span>
                  {" pay-2026-091\n\n"}
                  {"{\n"}
                  {"  "}
                  <span className="text-[var(--color-graphite-accent)]">&quot;debit_account&quot;</span>
                  {": 2,\n"}
                  {"  "}
                  <span className="text-[var(--color-graphite-accent)]">&quot;credit_account&quot;</span>
                  {": 3,\n"}
                  {"  "}
                  <span className="text-[var(--color-graphite-accent)]">&quot;amount_minor&quot;</span>
                  {": "}
                  <span className="text-[var(--color-graphite-pass)]">&quot;25000&quot;</span>
                  {",\n"}
                  {"  "}
                  <span className="text-[var(--color-graphite-accent)]">&quot;wal_frame&quot;</span>
                  {": "}
                  <span className="text-[var(--color-graphite-pass)]">&quot;SCFB 48B&quot;</span>
                  {",\n"}
                  {"  "}
                  <span className="text-[var(--color-graphite-accent)]">&quot;conservation&quot;</span>
                  {": "}
                  <span className="text-[var(--color-graphite-pass)]">&quot;sum(D) == sum(C)&quot;</span>
                  {"\n}"}
                </code>
              </pre>

              <figcaption className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 border-t border-[var(--color-graphite-rule)] px-4 py-2.5 font-mono-tabular text-[10px] uppercase tracking-[0.06em] text-[var(--color-graphite-muted)]">
                <span>{t.index.wireCaptionLeft}</span>
                <span>#!forbid(unsafe_code)</span>
                <span>355.6 KB WASM</span>
              </figcaption>
            </figure>
          </div>
        </section>

        {/* T4 Hairline Stat Strip */}
        <section
          aria-label={t.index.statsAria}
          className="border-y border-[var(--color-rule)] bg-[var(--color-paper)]"
        >
          <div className="mx-auto grid max-w-6xl divide-y divide-[var(--color-rule)] sm:grid-cols-2 sm:divide-y-0 lg:grid-cols-4 lg:divide-x">
            <div className="min-w-0 px-4 py-6 sm:border-b sm:border-r sm:border-[var(--color-rule)] sm:px-6 lg:border-b-0 lg:border-r-0">
              <p className="font-mono-tabular text-[10px] font-medium uppercase tracking-[0.08em] text-[var(--color-muted)]">
                {t.index.stats.orderedLabel}
              </p>
              <p className="mt-2 font-mono-tabular text-2xl font-semibold tracking-tight text-[var(--color-ink)]">
                {orderedUniform ? orderedUniform.ops_per_sec.toLocaleString() : "—"}
                <span className="ml-1.5 text-xs font-normal text-[var(--color-muted)]">TPS</span>
              </p>
              <p className="mt-1 font-mono-tabular text-[11px] text-[var(--color-muted)]">
                {t.index.stats.orderedSub} {orderedUniform ? `${orderedUniform.p99_us} us` : "—"}
              </p>
            </div>

            <div className="min-w-0 px-4 py-6 sm:border-b sm:border-[var(--color-rule)] sm:px-6 lg:border-b-0">
              <p className="font-mono-tabular text-[10px] font-medium uppercase tracking-[0.08em] text-[var(--color-muted)]">
                {t.index.stats.scfbLabel}
              </p>
              <p className="mt-2 font-mono-tabular text-2xl font-semibold tracking-tight text-[var(--color-ink)]">
                {fixedBatchZipf ? fixedBatchZipf.ops_per_sec.toLocaleString() : "—"}
                <span className="ml-1.5 text-xs font-normal text-[var(--color-muted)]">TPS</span>
              </p>
              <p className="mt-1 font-mono-tabular text-[11px] text-[var(--color-muted)]">
                {t.index.stats.scfbSub}
              </p>
            </div>

            <div className="min-w-0 px-4 py-6 sm:border-r sm:border-[var(--color-rule)] sm:px-6 lg:border-r-0">
              <p className="font-mono-tabular text-[10px] font-medium uppercase tracking-[0.08em] text-[var(--color-muted)]">
                {t.index.stats.grpcLabel}
              </p>
              <p className="mt-2 font-mono-tabular text-2xl font-semibold tracking-tight text-[var(--color-ink)]">
                {grpcUniform ? grpcUniform.ops_per_sec.toLocaleString() : "—"}
                <span className="ml-1.5 text-xs font-normal text-[var(--color-muted)]">TPS</span>
              </p>
              <p className="mt-1 font-mono-tabular text-[11px] text-[var(--color-muted)]">
                {t.index.stats.grpcSub}
              </p>
            </div>

            <div className="min-w-0 px-4 py-6 sm:px-6">
              <p className="font-mono-tabular text-[10px] font-medium uppercase tracking-[0.08em] text-[var(--color-muted)]">
                {t.index.stats.sqliteLabel}
              </p>
              <p className="mt-2 font-mono-tabular text-2xl font-semibold tracking-tight text-[var(--color-accent)]">
                {sqliteMultiple}×
                <span className="ml-1.5 text-xs font-normal text-[var(--color-muted)]">
                  {t.index.stats.sqliteUnit}
                </span>
              </p>
              <p className="mt-1 font-mono-tabular text-[11px] text-[var(--color-muted)]">
                {t.index.stats.sqliteSubPrefix}{" "}
                {sqliteZipf ? `${sqliteZipf.ops_per_sec.toLocaleString()} TPS` : "—"}{" "}
                {t.index.stats.sqliteSubSuffix}
              </p>
            </div>
          </div>
        </section>

        {/* Full-Bleed Dark Graphite Flagship Band */}
        <section
          aria-labelledby="flagship-heading"
          className="border-b border-[var(--color-graphite-rule)] bg-[var(--color-graphite)] text-[var(--color-graphite-ink)]"
        >
          <div className="mx-auto grid max-w-6xl gap-10 px-4 py-14 sm:px-6 sm:py-20 lg:grid-cols-[minmax(0,0.9fr)_minmax(0,1.3fr)] lg:gap-12">
            <div className="min-w-0">
              <p className="font-mono-tabular text-[11px] font-medium uppercase tracking-[0.08em] text-[var(--color-graphite-accent)]">
                {t.index.flagshipEyebrow}
              </p>
              <h2
                id="flagship-heading"
                className="mt-3 font-display text-3xl font-semibold leading-[1.1] tracking-[-0.03em] text-[var(--color-graphite-ink)] sm:text-4xl [overflow-wrap:anywhere]"
              >
                SettleCore
              </h2>
              <p className="mt-3 max-w-[46ch] text-sm leading-[1.65] text-[var(--color-graphite-muted)]">
                {t.index.flagshipPitch.prefix}{" "}
                <code className="font-mono-tabular text-[var(--color-graphite-ink)]">i128</code>{" "}
                {t.index.flagshipPitch.mid1}{" "}
                <code className="font-mono-tabular text-[var(--color-graphite-ink)]">409</code>{" "}
                {t.index.flagshipPitch.mid2}{" "}
                <code className="font-mono-tabular text-[var(--color-graphite-ink)]">SCWL</code>{" "}
                {t.index.flagshipPitch.mid3}{" "}
                <code className="font-mono-tabular text-[var(--color-graphite-ink)]">SCFB</code>{" "}
                {t.index.flagshipPitch.suffix}
              </p>

              <p className="mt-6 border-t border-[var(--color-graphite-rule)] pt-4 font-mono-tabular text-[11px] leading-relaxed text-[var(--color-graphite-muted)]">
                {t.index.benchHostLabel}: {benchData.hardware.cpu_model} ·{" "}
                {benchData.hardware.logical_cores} threads · {benchData.hardware.os}
              </p>

              <div className="mt-6">
                <Link
                  href="/systems/settlecore/"
                  className="inline-flex h-11 items-center gap-2 whitespace-nowrap rounded-[6px] bg-[var(--color-accent)] px-5 text-sm font-medium text-[var(--color-accent-ink)] transition-colors hover:bg-[var(--color-accent-hover)] active:translate-y-px"
                >
                  {t.index.launchWorkbench}
                  <ArrowRight className="h-4 w-4 shrink-0" />
                </Link>
              </div>
            </div>

            <div className="min-w-0 divide-y divide-[var(--color-graphite-rule)] border-y border-[var(--color-graphite-rule)]">
              {SCENARIO_KEYS.map((item) => {
                const copy = t.index.scenarios[item.action];
                return (
                  <Link
                    key={item.action}
                    href={`/systems/settlecore/?scenario=${item.action}`}
                    className="group flex items-center justify-between gap-4 py-3.5 transition-colors hover:bg-[var(--color-graphite-2)] sm:px-3"
                  >
                    <div className="flex min-w-0 items-baseline gap-3">
                      <span
                        className={`shrink-0 font-mono-tabular text-[11px] font-medium ${
                          item.danger
                            ? "text-[var(--color-graphite-fail)]"
                            : "text-[var(--color-graphite-accent)]"
                        }`}
                      >
                        {item.num}
                      </span>
                      <div className="min-w-0">
                        <p className="text-sm font-medium text-[var(--color-graphite-ink)]">
                          {copy.title}
                        </p>
                        <p className="mt-0.5 text-xs text-[var(--color-graphite-muted)]">
                          {copy.detail}
                        </p>
                      </div>
                    </div>
                    <span
                      className={`shrink-0 whitespace-nowrap font-mono-tabular text-[11px] font-medium transition-colors ${
                        item.danger
                          ? "text-[var(--color-graphite-fail)]"
                          : "text-[var(--color-graphite-muted)] group-hover:text-[var(--color-graphite-accent)]"
                      }`}
                    >
                      {t.index.runVerb}
                    </span>
                  </Link>
                );
              })}
            </div>
          </div>
        </section>

        {/* F3 Tabular Spec Sheet — Real 6-Crate Rust Workspace */}
        <section
          aria-labelledby="workspace-heading"
          className="mx-auto max-w-6xl px-4 py-14 sm:px-6 sm:py-20"
        >
          <div className="mb-6">
            <p className="font-mono-tabular text-[11px] font-medium uppercase tracking-[0.08em] text-[var(--color-muted)]">
              {t.index.workspaceEyebrow}
            </p>
            <h2
              id="workspace-heading"
              className="mt-2 font-display text-2xl font-semibold tracking-[-0.025em] text-[var(--color-ink)] sm:text-3xl"
            >
              {t.index.workspaceTitle}
            </h2>
          </div>

          <div className="overflow-x-auto border-y border-[var(--color-rule)]">
            <table className="w-full min-w-[680px] text-left text-xs">
              <thead className="border-b border-[var(--color-rule)] font-mono-tabular text-[10px] uppercase tracking-[0.08em] text-[var(--color-muted)]">
                <tr>
                  <th className="py-3 pr-4">{t.index.workspaceHeaders.crate}</th>
                  <th className="py-3 pr-4">{t.index.workspaceHeaders.responsibility}</th>
                  <th className="py-3 pr-4">{t.index.workspaceHeaders.runtime}</th>
                  <th className="py-3 pr-4">{t.index.workspaceHeaders.status}</th>
                  <th className="py-3 text-right">{t.index.workspaceHeaders.action}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--color-rule)]">
                {workspaceRows.map((row) => (
                  <tr key={row.id} className="align-top">
                    <td className="whitespace-nowrap py-4 pr-4">
                      <span className="font-mono-tabular text-[11px] text-[var(--color-muted)]">
                        {row.id}
                      </span>{" "}
                      <span className="font-mono-tabular text-xs font-semibold text-[var(--color-ink)]">
                        {row.name}
                      </span>
                    </td>
                    <td className="max-w-[38ch] py-4 pr-4 text-xs leading-relaxed text-[var(--color-ink-2)]">
                      {row.responsibility}
                    </td>
                    <td className="whitespace-nowrap py-4 pr-4 font-mono-tabular text-[11px] text-[var(--color-muted)]">
                      {row.runtime}
                    </td>
                    <td className="whitespace-nowrap py-4 pr-4">
                      <span className="inline-flex items-center rounded-[4px] border border-[var(--color-pass-rule)] bg-[var(--color-pass-soft)] px-2 py-0.5 font-mono-tabular text-[10px] font-medium text-[var(--color-pass)]">
                        {t.index.statusVerified}
                      </span>
                    </td>
                    <td className="whitespace-nowrap py-4 text-right">
                      <Link
                        href={row.href}
                        className="inline-flex items-center gap-1 whitespace-nowrap font-mono-tabular text-[11px] font-medium text-[var(--color-accent)] hover:underline"
                      >
                        {t.index.actionInspect}
                        <ArrowRight className="h-3 w-3 shrink-0" />
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      </main>

      {/* Ft2 Inline-rule single line footer */}
      <footer className="border-t border-[var(--color-rule)]">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-x-6 gap-y-2 px-4 py-6 text-xs text-[var(--color-muted)] sm:px-6">
          <p className="font-mono-tabular">{t.footer.indexCredit}</p>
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
              href="https://github.com/NaufalAnantaSE"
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
