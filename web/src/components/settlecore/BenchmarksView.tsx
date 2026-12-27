"use client";

import { Check, CheckCircle2, Copy, Cpu, HardDrive } from "lucide-react";
import { useState } from "react";
import { useLocale } from "@/components/lab/LocaleProvider";
import benchData from "@/data/benchmarks.json";

type Workload = "uniform" | "zipf_hot";
type ScaleMode = "log" | "linear";
type LayerFilter = "all" | "memory" | "disk" | "network";

function getLayer(durability: string): "memory" | "disk" | "network" {
  const lower = durability.toLowerCase();
  if (lower.includes("network")) return "network";
  if (lower.includes("disk")) return "disk";
  return "memory";
}

export function BenchmarksView() {
  const { t } = useLocale();
  const b = t.benchmarks;

  const [workload, setWorkload] = useState<Workload>("uniform");
  const [scale, setScale] = useState<ScaleMode>("log");
  const [layerFilter, setLayerFilter] = useState<LayerFilter>("all");
  const [copied, setCopied] = useState(false);

  const allRows = benchData.results.filter((r) => r.workload === workload);
  const rows = allRows.filter(
    (r) => layerFilter === "all" || getLayer(r.durability) === layerFilter
  );

  const sqliteBase = allRows.find((r) => r.id === "sqlite_acid_wal")?.ops_per_sec ?? 1;
  const peakMem = allRows.find((r) => r.id === "ordered_locks");
  const peakDisk = allRows.find((r) => r.id === "wal_fixed_batch_256");
  const peakNet = allRows.find((r) => r.id === "grpc_batch_256");

  const maxTps = Math.max(...allRows.map((r) => r.ops_per_sec), 1);
  const ticks =
    scale === "log"
      ? [
          { label: "1K", pct: (Math.log10(1000) / Math.log10(maxTps + 1)) * 100 },
          { label: "10K", pct: (Math.log10(10000) / Math.log10(maxTps + 1)) * 100 },
          { label: "100K", pct: (Math.log10(100000) / Math.log10(maxTps + 1)) * 100 },
          { label: "1M", pct: (Math.log10(1000000) / Math.log10(maxTps + 1)) * 100 },
        ].filter((tk) => tk.pct <= 100)
      : [
          { label: "0", pct: 0 },
          { label: "500K", pct: (500000 / maxTps) * 100 },
          { label: "1M", pct: (1000000 / maxTps) * 100 },
          { label: "1.5M", pct: (1500000 / maxTps) * 100 },
          { label: "2M", pct: (2000000 / maxTps) * 100 },
        ].filter((tk) => tk.pct <= 100);

  const copyCmd = async () => {
    try {
      await navigator.clipboard.writeText(benchData.reproduce_cmd);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // Clipboard may be unavailable.
    }
  };

  return (
    <div className="min-w-0 space-y-6">
      {/* 3-Cell Headline Summary Strip */}
      <section className="instrument-frame grid divide-y divide-[var(--color-rule)] overflow-hidden sm:grid-cols-3 sm:divide-x sm:divide-y-0">
        <div className="min-w-0 p-4 sm:p-5">
          <p className="font-mono-tabular text-[10px] font-medium uppercase tracking-[0.08em] text-[var(--color-pass)]">
            {b.peakMem}
          </p>
          <p className="mt-1.5 font-mono-tabular text-2xl font-semibold tracking-tight text-[var(--color-ink)]">
            {peakMem ? peakMem.ops_per_sec.toLocaleString() : "—"}
            <span className="ml-1 text-xs font-normal text-[var(--color-muted)]">TPS</span>
          </p>
          <p className="mt-1 font-mono-tabular text-[11px] text-[var(--color-muted)]">
            p99 {peakMem ? `${peakMem.p99_us.toLocaleString()} us` : "—"} ·{" "}
            {peakMem ? `${(peakMem.ops_per_sec / sqliteBase).toFixed(0)}x` : "—"} {b.vsSqliteFull}
          </p>
        </div>
        <div className="min-w-0 p-4 sm:p-5">
          <p className="font-mono-tabular text-[10px] font-medium uppercase tracking-[0.08em] text-[var(--color-warn)]">
            {b.peakDisk}
          </p>
          <p className="mt-1.5 font-mono-tabular text-2xl font-semibold tracking-tight text-[var(--color-ink)]">
            {peakDisk ? peakDisk.ops_per_sec.toLocaleString() : "—"}
            <span className="ml-1 text-xs font-normal text-[var(--color-muted)]">TPS</span>
          </p>
          <p className="mt-1 font-mono-tabular text-[11px] text-[var(--color-muted)]">
            {b.batchP99Prefix} {peakDisk ? `${peakDisk.p99_us.toLocaleString()} us` : "—"} ·{" "}
            {peakDisk ? `${(peakDisk.ops_per_sec / sqliteBase).toFixed(1)}x` : "—"} {b.vsSqliteFull}
          </p>
        </div>
        <div className="min-w-0 p-4 sm:p-5">
          <p className="font-mono-tabular text-[10px] font-medium uppercase tracking-[0.08em] text-[var(--color-accent)]">
            {b.peakNet}
          </p>
          <p className="mt-1.5 font-mono-tabular text-2xl font-semibold tracking-tight text-[var(--color-ink)]">
            {peakNet ? peakNet.ops_per_sec.toLocaleString() : "—"}
            <span className="ml-1 text-xs font-normal text-[var(--color-muted)]">TPS</span>
          </p>
          <p className="mt-1 font-mono-tabular text-[11px] text-[var(--color-muted)]">
            {b.rpcP99Prefix} {peakNet ? `${peakNet.p99_us.toLocaleString()} us` : "—"} ·{" "}
            {b.rpcSubSuffix}
          </p>
        </div>
      </section>

      {/* Unified Interactive Benchmark Matrix */}
      <section className="instrument-frame min-w-0 overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--color-rule)] bg-[var(--color-paper-2)] px-4 py-3 sm:px-5">
          <div>
            <h3 className="font-display text-sm font-semibold tracking-[-0.015em] text-[var(--color-ink)]">
              {b.matrixTitle}
            </h3>
            <p className="mt-0.5 text-xs text-[var(--color-muted)]">
              {b.matrixSubPrefix} <code className="font-mono-tabular">settlecore-bench</code>{" "}
              {b.matrixSubMid} <code className="font-mono-tabular">hdrhistogram</code>{" "}
              {b.matrixSubOn} {benchData.hardware.cpu_model}.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex rounded-[6px] border border-[var(--color-rule)] bg-[var(--color-paper)] p-0.5">
              <button
                type="button"
                onClick={() => setWorkload("uniform")}
                className={`whitespace-nowrap rounded-[4px] px-2.5 py-1 text-xs font-medium transition-colors ${
                  workload === "uniform"
                    ? "bg-[var(--color-accent)] text-[var(--color-accent-ink)]"
                    : "text-[var(--color-muted)] hover:text-[var(--color-ink)]"
                }`}
              >
                {b.uniformLabel}
              </button>
              <button
                type="button"
                onClick={() => setWorkload("zipf_hot")}
                className={`whitespace-nowrap rounded-[4px] px-2.5 py-1 text-xs font-medium transition-colors ${
                  workload === "zipf_hot"
                    ? "bg-[var(--color-accent)] text-[var(--color-accent-ink)]"
                    : "text-[var(--color-muted)] hover:text-[var(--color-ink)]"
                }`}
              >
                {b.zipfLabel}
              </button>
            </div>

            <div className="inline-flex rounded-[6px] border border-[var(--color-rule)] bg-[var(--color-paper)] p-0.5">
              <button
                type="button"
                onClick={() => setScale("log")}
                className={`whitespace-nowrap rounded-[4px] px-2 py-1 font-mono-tabular text-[11px] font-medium transition-colors ${
                  scale === "log"
                    ? "bg-[var(--color-paper-3)] text-[var(--color-ink)]"
                    : "text-[var(--color-muted)] hover:text-[var(--color-ink)]"
                }`}
              >
                {b.logLabel}
              </button>
              <button
                type="button"
                onClick={() => setScale("linear")}
                className={`whitespace-nowrap rounded-[4px] px-2 py-1 font-mono-tabular text-[11px] font-medium transition-colors ${
                  scale === "linear"
                    ? "bg-[var(--color-paper-3)] text-[var(--color-ink)]"
                    : "text-[var(--color-muted)] hover:text-[var(--color-ink)]"
                }`}
              >
                {b.linearLabel}
              </button>
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--color-rule)] px-4 py-2.5 sm:px-5">
          <div className="flex flex-wrap items-center gap-1.5">
            {(
              [
                { id: "all", label: b.filters.all },
                { id: "memory", label: b.filters.memory },
                { id: "disk", label: b.filters.disk },
                { id: "network", label: b.filters.network },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setLayerFilter(opt.id)}
                className={`whitespace-nowrap rounded-[5px] border px-2 py-1 font-mono-tabular text-[10px] font-medium transition-colors ${
                  layerFilter === opt.id
                    ? "border-[var(--color-accent-rule)] bg-[var(--color-accent-soft)] text-[var(--color-accent)]"
                    : "border-[var(--color-rule)] bg-[var(--color-paper)] text-[var(--color-muted)] hover:text-[var(--color-ink)]"
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-3 font-mono-tabular text-[10px] text-[var(--color-muted)]">
            <span className="inline-flex items-center gap-1">
              <span aria-hidden="true" className="h-2 w-2 rounded-[1px] bg-[var(--color-pass)]" />
              {b.legendMem}
            </span>
            <span className="inline-flex items-center gap-1">
              <span aria-hidden="true" className="h-2 w-2 rounded-[1px] bg-[var(--color-warn)]" />
              {b.legendDisk}
            </span>
            <span className="inline-flex items-center gap-1">
              <span aria-hidden="true" className="h-2 w-2 rounded-[1px] bg-[var(--color-accent)]" />
              {b.legendNet}
            </span>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full min-w-[820px] text-left text-xs">
            <thead className="border-b border-[var(--color-rule)] bg-[var(--color-paper-2)] font-mono-tabular text-[10px] uppercase tracking-[0.06em] text-[var(--color-muted)]">
              <tr>
                <th className="w-[230px] px-4 py-2.5">{b.headers.engine}</th>
                <th className="min-w-[200px] px-2 py-2.5">
                  <div className="relative h-4 w-full">
                    {ticks.map((tk) => (
                      <span
                        key={tk.label}
                        className="absolute top-0 -translate-x-1/2 text-[9px] font-medium"
                        style={{ left: `${Math.min(96, Math.max(4, tk.pct))}%` }}
                      >
                        {tk.label}
                      </span>
                    ))}
                  </div>
                </th>
                <th className="px-2 py-2.5 text-right">{b.headers.tps}</th>
                <th className="px-2 py-2.5 text-right">{b.headers.p50}</th>
                <th className="px-2 py-2.5 text-right">{b.headers.p99}</th>
                <th className="px-2 py-2.5 text-right">{b.headers.p999}</th>
                <th className="px-2 py-2.5 text-right">{b.headers.vsSqlite}</th>
                <th className="px-4 py-2.5 text-center">{b.headers.check}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--color-rule)] font-mono-tabular text-[11px]">
              {rows.map((r) => {
                const layer = getLayer(r.durability);
                const barClass =
                  layer === "network"
                    ? "bg-[var(--color-accent)]"
                    : layer === "disk"
                      ? "bg-[var(--color-warn)]"
                      : "bg-[var(--color-pass)]";
                const pct =
                  scale === "log"
                    ? Math.max(2, (Math.log10(r.ops_per_sec + 1) / Math.log10(maxTps + 1)) * 100)
                    : Math.max(1.5, (r.ops_per_sec / maxTps) * 100);
                const ratio = (r.ops_per_sec / sqliteBase).toFixed(1);
                return (
                  <tr key={r.id} className="transition-colors hover:bg-[var(--color-paper-2)]/70">
                    <td className="px-4 py-3 font-sans">
                      <p className="font-semibold text-[var(--color-ink)]">{r.label}</p>
                      <p className="mt-0.5 font-mono-tabular text-[10px] text-[var(--color-muted)]">
                        {r.durability} · {r.threads}T
                      </p>
                    </td>
                    <td className="px-2 py-3">
                      <div className="relative h-3 w-full overflow-hidden rounded-[3px] bg-[var(--color-paper-3)]">
                        {ticks.map((tk) => (
                          <span
                            key={`g-${r.id}-${tk.label}`}
                            aria-hidden="true"
                            className="absolute inset-y-0 w-px bg-[var(--color-rule-2)]/60"
                            style={{ left: `${tk.pct}%` }}
                          />
                        ))}
                        <div
                          className={`relative h-full transition-[width] duration-300 ${barClass}`}
                          style={{ width: `${Math.min(100, pct)}%` }}
                        />
                      </div>
                    </td>
                    <td className="whitespace-nowrap px-2 py-3 text-right font-semibold text-[var(--color-ink)]">
                      {r.ops_per_sec.toLocaleString()}
                    </td>
                    <td className="whitespace-nowrap px-2 py-3 text-right text-[var(--color-ink-2)]">
                      {r.p50_us.toLocaleString()}us
                    </td>
                    <td className="whitespace-nowrap px-2 py-3 text-right text-[var(--color-ink-2)]">
                      {r.p99_us.toLocaleString()}us
                    </td>
                    <td className="whitespace-nowrap px-2 py-3 text-right text-[var(--color-muted)]">
                      {r.p999_us.toLocaleString()}us
                    </td>
                    <td className="whitespace-nowrap px-2 py-3 text-right text-[var(--color-muted)]">
                      {r.id === "sqlite_acid_wal" ? "1.0x" : `${ratio}x`}
                    </td>
                    <td className="px-4 py-3 text-center">
                      {r.conservation_ok ? (
                        <CheckCircle2 className="mx-auto h-3.5 w-3.5 text-[var(--color-pass)]" />
                      ) : (
                        <span className="text-[var(--color-fail)]">FAIL</span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        <p className="border-t border-[var(--color-rule)] bg-[var(--color-paper-2)] px-4 py-2 font-mono-tabular text-[10px] text-[var(--color-muted)] sm:px-5">
          {b.footnote}
        </p>
      </section>

      <section className="grid gap-6 md:grid-cols-2">
        <article className="instrument-frame p-5">
          <div className="flex items-center gap-2 font-display text-sm font-semibold text-[var(--color-ink)]">
            <HardDrive className="h-4 w-4 text-[var(--color-warn)]" />
            <span>{b.physicsTitle}</span>
          </div>
          <p className="mt-2.5 max-w-[65ch] text-xs leading-[1.65] text-[var(--color-ink-2)]">
            {b.physicsBody.p1} <code className="font-mono-tabular">fdatasync()</code>{" "}
            {b.physicsBody.p2} <strong className="text-[var(--color-ink)]">Group Commit</strong>{" "}
            {b.physicsBody.p3}{" "}
            <span className="font-mono-tabular text-[var(--color-ink)]">~8.5K TPS</span>
            {b.physicsBody.p4}{" "}
            <strong className="text-[var(--color-ink)]">SCFB Fixed Binary Batch WAL</strong>{" "}
            {b.physicsBody.p5}{" "}
            <span className="font-mono-tabular text-[var(--color-ink)]">241,334–264,617 TPS</span>{" "}
            {b.physicsBody.p6} <strong className="text-[var(--color-ink)]">gRPC batching</strong>{" "}
            {b.physicsBody.p7}{" "}
            <span className="font-mono-tabular text-[var(--color-ink)]">91.8K–108.4K TPS</span>{" "}
            {b.physicsBody.p8}
          </p>
        </article>

        <article className="instrument-frame p-5">
          <div className="flex items-center gap-2 font-display text-sm font-semibold text-[var(--color-ink)]">
            <Cpu className="h-4 w-4 text-[var(--color-pass)]" />
            <span>{b.hardwareTitle}</span>
          </div>
          <dl className="mt-3 grid grid-cols-2 gap-y-2 text-xs">
            <dt className="text-[var(--color-muted)]">CPU</dt>
            <dd className="font-mono-tabular text-[var(--color-ink)]">
              {benchData.hardware.cpu_model}
            </dd>
            <dt className="text-[var(--color-muted)]">{b.hardwareThreads}</dt>
            <dd className="font-mono-tabular text-[var(--color-ink)]">
              {benchData.hardware.logical_cores} · {benchData.hardware.memory_gib}
            </dd>
            <dt className="text-[var(--color-muted)]">{b.hardwareOs}</dt>
            <dd className="font-mono-tabular text-[var(--color-ink)]">
              {benchData.hardware.os} · {benchData.hardware.rustc.split(" ").slice(0, 2).join(" ")}
            </dd>
          </dl>
          <div className="mt-4 flex items-center justify-between gap-2 rounded-[6px] border border-[var(--color-rule)] bg-[var(--color-paper-2)] px-3 py-2">
            <code className="truncate font-mono-tabular text-[11px] text-[var(--color-ink)]">
              {benchData.reproduce_cmd}
            </code>
            <button
              type="button"
              onClick={() => void copyCmd()}
              className="inline-flex h-7 shrink-0 items-center gap-1 whitespace-nowrap rounded-[5px] border border-[var(--color-rule-2)] bg-[var(--color-paper)] px-2.5 text-[11px] font-medium text-[var(--color-ink-2)] transition-colors hover:text-[var(--color-ink)]"
            >
              {copied ? (
                <Check className="h-3 w-3 text-[var(--color-pass)]" />
              ) : (
                <Copy className="h-3 w-3" />
              )}
              {copied ? b.copied : b.copy}
            </button>
          </div>
        </article>
      </section>
    </div>
  );
}
