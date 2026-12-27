"use client";

import { Check, CheckCircle2, Copy, Cpu, HardDrive } from "lucide-react";
import { useState } from "react";
import benchData from "@/data/benchmarks.json";

export function BenchmarksView() {
  const [workload, setWorkload] = useState<"uniform" | "zipf_hot">("uniform");
  const [copied, setCopied] = useState(false);

  const rows = benchData.results.filter((r) => r.workload === workload);
  const maxTps = Math.max(...rows.map((r) => r.ops_per_sec), 1);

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
      <section className="editorial-card min-w-0 rounded-md p-5">
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[var(--border)] pb-4">
          <div>
            <h3 className="text-sm font-semibold tracking-tight">
              Native 9-Configuration Benchmark (AMD Ryzen 5 4600H)
            </h3>
            <p className="mt-0.5 text-xs text-[var(--muted)]">
              Measured natively via <code className="font-mono-tabular">cargo run --release -p settlecore-bench</code>{" "}
              and <code className="font-mono-tabular">hdrhistogram</code> across RAM, disk fsync, and loopback REST/gRPC.
            </p>
          </div>
          <div className="inline-flex rounded border border-[var(--border)] bg-[var(--surface-subtle)] p-0.5">
            <button
              type="button"
              onClick={() => setWorkload("uniform")}
              className={`rounded px-3 py-1 text-xs font-medium transition-colors ${
                workload === "uniform"
                  ? "bg-[var(--surface)] text-[var(--ink)]"
                  : "text-[var(--muted)] hover:text-[var(--ink)]"
              }`}
            >
              Uniform (1k accts)
            </button>
            <button
              type="button"
              onClick={() => setWorkload("zipf_hot")}
              className={`rounded px-3 py-1 text-xs font-medium transition-colors ${
                workload === "zipf_hot"
                  ? "bg-[var(--surface)] text-[var(--ink)]"
                  : "text-[var(--muted)] hover:text-[var(--ink)]"
              }`}
            >
              Zipf 80/20 Hot Account
            </button>
          </div>
        </div>

        <div className="mt-5 space-y-4">
          {rows.map((r) => {
            const pct = Math.max(2, Math.round((Math.log10(r.ops_per_sec + 1) / Math.log10(maxTps + 1)) * 100));
            const lowerDur = r.durability.toLowerCase();
            const isNet = lowerDur.includes("network");
            const isDisk = lowerDur.includes("disk");
            const barClass = isNet
              ? "bg-[var(--accent)]"
              : isDisk
                ? "bg-[var(--warn)]"
                : "bg-[var(--pass)]";
            return (
              <div key={r.id} className="space-y-1.5">
                <div className="flex flex-wrap items-baseline justify-between gap-2 text-xs">
                  <div className="flex items-center gap-2">
                    <span className="font-semibold text-[var(--ink)]">{r.label}</span>
                    <span className="rounded border border-[var(--border)] bg-[var(--surface-subtle)] px-1.5 py-0.5 font-mono-tabular text-[10px] text-[var(--muted)]">
                      {r.durability}
                    </span>
                  </div>
                  <div className="flex items-center gap-3 font-mono-tabular">
                    <span className="font-semibold text-[var(--ink)]">
                      {r.ops_per_sec.toLocaleString()} TPS
                    </span>
                    <span className="text-[11px] text-[var(--muted)]">
                      p50 {r.p50_us.toLocaleString()}us · p99 {r.p99_us.toLocaleString()}us
                    </span>
                  </div>
                </div>
                <div className="h-2.5 w-full overflow-hidden rounded-sm bg-[var(--surface-subtle)]">
                  <div
                    className={`h-full transition-all duration-300 ${barClass}`}
                    style={{ width: `${pct}%` }}
                  />
                </div>
              </div>
            );
          })}
          <p className="font-mono-tabular text-[10px] text-[var(--muted)]">
            Bar width uses log10(TPS). Color key: emerald = in-memory RAM, amber = local disk fsync, blue = loopback HTTP/REST or gRPC. Batch latencies reflect per-batch commit/RPC time.
          </p>
        </div>

        <div className="mt-6 overflow-x-auto rounded border border-[var(--border)]">
          <table className="w-full min-w-[640px] text-left text-xs">
            <thead className="border-b border-[var(--border)] bg-[var(--surface-subtle)] font-mono-tabular text-[10px] uppercase text-[var(--muted)]">
              <tr>
                <th className="px-3 py-2">Engine</th>
                <th className="px-3 py-2">Threads</th>
                <th className="px-3 py-2 text-right">Ops</th>
                <th className="px-3 py-2 text-right">TPS</th>
                <th className="px-3 py-2 text-right">p50</th>
                <th className="px-3 py-2 text-right">p95</th>
                <th className="px-3 py-2 text-right">p99</th>
                <th className="px-3 py-2 text-right">p99.9</th>
                <th className="px-3 py-2 text-center">Invariant</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border)] font-mono-tabular text-[11px]">
              {rows.map((r) => (
                <tr key={`tbl-${r.id}`}>
                  <td className="px-3 py-2 font-sans font-medium text-[var(--ink)]">{r.label}</td>
                  <td className="px-3 py-2 text-[var(--muted)]">{r.threads}</td>
                  <td className="px-3 py-2 text-right text-[var(--muted)]">
                    {r.total_ops.toLocaleString()}
                  </td>
                  <td className="px-3 py-2 text-right font-semibold text-[var(--ink)]">
                    {r.ops_per_sec.toLocaleString()}
                  </td>
                  <td className="px-3 py-2 text-right">{r.p50_us.toLocaleString()}us</td>
                  <td className="px-3 py-2 text-right">{r.p95_us.toLocaleString()}us</td>
                  <td className="px-3 py-2 text-right">{r.p99_us.toLocaleString()}us</td>
                  <td className="px-3 py-2 text-right">{r.p999_us.toLocaleString()}us</td>
                  <td className="px-3 py-2 text-center">
                    {r.conservation_ok ? (
                      <CheckCircle2 className="mx-auto h-3.5 w-3.5 text-[var(--pass)]" />
                    ) : (
                      <span className="text-[var(--fail)]">FAIL</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section className="grid gap-4 md:grid-cols-2">
        <article className="editorial-card rounded-md p-5">
          <div className="flex items-center gap-2 text-sm font-semibold">
            <HardDrive className="h-4 w-4 text-[var(--warn)]" />
            <span>The Physics of fsync Durability</span>
          </div>
          <p className="mt-2.5 text-xs leading-relaxed text-[var(--muted)]">
            A single NVMe <code className="font-mono-tabular">fdatasync()</code> barrier on this
            laptop costs ~0.9 ms, capping single-threaded durable commits near ~1,020 TPS
            regardless of CPU speed. Amortizing that barrier via JSON{" "}
            <strong className="text-[var(--ink)]">Group Commit</strong> lifts throughput to{" "}
            <span className="font-mono-tabular text-[var(--ink)]">~8.5K TPS</span>, and switching
            to the 48-byte <strong className="text-[var(--ink)]">SCFB Fixed Binary Batch WAL</strong>{" "}
            (256 transfers per flush) reaches{" "}
            <span className="font-mono-tabular text-[var(--ink)]">241,334–264,617 TPS</span>{" "}
            (durable before ACK). Loopback <strong className="text-[var(--ink)]">gRPC batching</strong>{" "}
            sustains <span className="font-mono-tabular text-[var(--ink)]">91.8K–108.4K TPS</span>{" "}
            with disk fsync, while single-tx REST HTTP/JSON runs at ~6.1K–6.3K TPS (in-memory, no per-tx fsync).
          </p>
        </article>

        <article className="editorial-card rounded-md p-5">
          <div className="flex items-center gap-2 text-sm font-semibold">
            <Cpu className="h-4 w-4 text-[var(--pass)]" />
            <span>Host Hardware &amp; Reproduction</span>
          </div>
          <dl className="mt-2.5 grid grid-cols-2 gap-y-1.5 text-xs">
            <dt className="text-[var(--muted)]">CPU</dt>
            <dd className="font-mono-tabular text-[var(--ink)]">{benchData.hardware.cpu_model}</dd>
            <dt className="text-[var(--muted)]">Threads / RAM</dt>
            <dd className="font-mono-tabular text-[var(--ink)]">
              {benchData.hardware.logical_cores} · {benchData.hardware.memory_gib}
            </dd>
            <dt className="text-[var(--muted)]">OS / Compiler</dt>
            <dd className="font-mono-tabular text-[var(--ink)]">
              {benchData.hardware.os} · {benchData.hardware.rustc.split(" ").slice(0, 2).join(" ")}
            </dd>
          </dl>
          <div className="mt-3 flex items-center justify-between gap-2 rounded border border-[var(--border)] bg-[var(--surface-subtle)] px-3 py-2">
            <code className="truncate font-mono-tabular text-[11px] text-[var(--ink)]">
              {benchData.reproduce_cmd}
            </code>
            <button
              type="button"
              onClick={copyCmd}
              className="inline-flex shrink-0 items-center gap-1 rounded border border-[var(--border)] bg-[var(--surface)] px-2 py-1 text-[11px] font-medium text-[var(--muted)] hover:text-[var(--ink)]"
            >
              {copied ? <Check className="h-3 w-3 text-[var(--pass)]" /> : <Copy className="h-3 w-3" />}
              {copied ? "Copied" : "Copy"}
            </button>
          </div>
        </article>
      </section>
    </div>
  );
}
