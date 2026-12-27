import {
  Activity,
  ArrowRight,
  Clock,
  Cpu,
  Database,
  FileCode2,
  GitBranch,
  QrCode,
  ShieldCheck,
} from "lucide-react";
import Link from "next/link";
import { LabHeader } from "@/components/lab/LabHeader";
import benchData from "@/data/benchmarks.json";

const orderedUniform = benchData.results.find(
  (r) => r.id === "ordered_locks" && r.workload === "uniform"
);
const fixedBatchZipf = benchData.results.find(
  (r) => r.id === "wal_fixed_batch_256" && r.workload === "zipf_hot"
);
const walGroupZipf = benchData.results.find(
  (r) => r.id === "wal_group_commit" && r.workload === "zipf_hot"
);
const durableZipf = fixedBatchZipf ?? walGroupZipf;
const sqliteZipf = benchData.results.find(
  (r) => r.id === "sqlite_acid_wal" && r.workload === "zipf_hot"
);

const ROADMAP = [
  {
    id: "chronos",
    name: "Chronos",
    tag: "Planned · System #02",
    summary:
      "Transparent MCP & LLM record-replay proxy backed by Merkle DAG execution traces and a sub-millisecond Rust/WASM blast-radius policy firewall.",
    stack: ["Rust/WASM", "FastAPI", "PostgreSQL", "Redis Streams"],
    icon: GitBranch,
  },
  {
    id: "qris-workbench",
    name: "EMVCo QRIS Workbench",
    tag: "Planned · System #03",
    summary:
      "Client-side static-to-dynamic QRIS transformer with live byte-by-byte TLV inspector, Tag 01/54 injection, and CRC16-CCITT recalculation.",
    stack: ["TypeScript", "EMVCo TLV", "CRC16-CCITT"],
    icon: QrCode,
  },
  {
    id: "rest-vs-grpc",
    name: "REST vs gRPC IEEE Replay",
    tag: "Planned · System #04",
    summary:
      "Interactive latency, throughput, and wire-payload explorer built directly on reproducible k6 traces from IEEE Xplore publication #11804203.",
    stack: ["gRPC", "HTTP/2", "Protobuf", "k6 Traces"],
    icon: Activity,
  },
];

export default function LabIndexPage() {
  return (
    <div className="min-h-screen bg-[var(--bg)] text-[var(--ink)]">
      <LabHeader current="index" />

      <main className="mx-auto max-w-6xl px-4 py-12 sm:px-6 sm:py-16">
        <section className="max-w-3xl border-b border-[var(--border)] pb-10">
          <p className="font-mono-tabular text-xs font-medium uppercase tracking-widest text-[var(--muted)]">
            Naufal Ananta — Systems Engineering Lab
          </p>
          <h1 className="mt-3 text-3xl font-semibold tracking-tight text-[var(--ink)] sm:text-5xl sm:leading-[1.1]">
            Systems built to be inspected, stress-tested, and broken in your browser.
          </h1>
          <p className="mt-4 max-w-2xl text-base leading-relaxed text-[var(--muted)]">
            Every flagship system here ships as real executable logic compiled to WebAssembly
            alongside reproducible native benchmarks, Architecture Decision Records, and honest
            defect reviews caught during AI-assisted engineering.
          </p>
          <div className="mt-6 flex flex-wrap items-center gap-3">
            <Link
              href="/systems/settlecore/"
              className="inline-flex items-center gap-2 rounded border border-[var(--ink)] bg-[var(--ink)] px-4 py-2 text-sm font-medium text-[var(--bg)] transition-opacity hover:opacity-90"
            >
              Launch SettleCore Sandbox
              <ArrowRight className="h-4 w-4" />
            </Link>
            <a
              href="https://www.naufalananta.software"
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-2 rounded border border-[var(--border)] bg-[var(--surface)] px-4 py-2 text-sm font-medium text-[var(--ink)] transition-colors hover:border-[var(--border-strong)]"
            >
              Main Portfolio
            </a>
          </div>
        </section>

        <section className="mt-10" aria-labelledby="featured-heading">
          <div className="mb-4 flex items-center justify-between">
            <h2
              id="featured-heading"
              className="font-mono-tabular text-xs font-medium uppercase tracking-widest text-[var(--muted)]"
            >
              Live Flagship · System #01
            </h2>
            <span className="inline-flex items-center gap-1.5 rounded border border-[var(--pass-border)] bg-[var(--pass-bg)] px-2 py-0.5 font-mono-tabular text-[11px] font-medium text-[var(--pass)]">
              <ShieldCheck className="h-3.5 w-3.5" />
              Proptest Verified
            </span>
          </div>

          <article className="editorial-card rounded-md p-6 sm:p-8">
            <div className="grid gap-8 lg:grid-cols-[1.45fr_1fr]">
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="rounded border border-[var(--border)] bg-[var(--surface-subtle)] px-2 py-0.5 font-mono-tabular text-[11px] text-[var(--muted)]">
                    Rust + WASM
                  </span>
                  <span className="rounded border border-[var(--border)] bg-[var(--surface-subtle)] px-2 py-0.5 font-mono-tabular text-[11px] text-[var(--muted)]">
                    #!forbid(unsafe_code)
                  </span>
                  <span className="rounded border border-[var(--border)] bg-[var(--surface-subtle)] px-2 py-0.5 font-mono-tabular text-[11px] text-[var(--muted)]">
                    Binary WAL · CRC32C · SHA-256
                  </span>
                </div>

                <h3 className="mt-4 text-2xl font-semibold tracking-tight sm:text-3xl">
                  SettleCore
                </h3>
                <p className="mt-1 text-sm font-medium text-[var(--muted)]">
                  Crash-Safe Deterministic Double-Entry Core Banking Engine
                </p>
                <p className="mt-4 max-w-xl text-sm leading-relaxed text-[var(--muted)]">
                  Fixed-point <code className="font-mono-tabular text-[var(--ink)]">i128</code>{" "}
                  accounting, two-phase authorization holds (partial capture, void, TTL expiry),
                  payload-fingerprinted idempotency (<code className="font-mono-tabular">409</code>{" "}
                  on mutation), immutable reversals, and a byte-level Binary WAL with torn-tail
                  recovery and tamper-evident SHA-256 hash chaining.
                </p>

                <div className="mt-6 grid grid-cols-2 gap-3 text-xs sm:grid-cols-3">
                  <div className="editorial-subtle rounded p-3">
                    <div className="flex items-center gap-1.5 text-[var(--muted)]">
                      <Cpu className="h-3.5 w-3.5" />
                      <span>6-Core Lock-Ordered</span>
                    </div>
                    <p className="mt-1 font-mono-tabular text-base font-semibold text-[var(--ink)]">
                      {orderedUniform ? `${orderedUniform.ops_per_sec.toLocaleString()} TPS` : "—"}
                    </p>
                    <p className="font-mono-tabular text-[11px] text-[var(--muted)]">
                      p99 {orderedUniform ? `${orderedUniform.p99_us} us` : "—"} (RAM)
                    </p>
                  </div>
                  <div className="editorial-subtle rounded p-3">
                    <div className="flex items-center gap-1.5 text-[var(--muted)]">
                      <Database className="h-3.5 w-3.5" />
                      <span>{fixedBatchZipf ? "Fixed Batch WAL" : "WAL Group Commit"}</span>
                    </div>
                    <p className="mt-1 font-mono-tabular text-base font-semibold text-[var(--ink)]">
                      {durableZipf ? `${durableZipf.ops_per_sec.toLocaleString()} TPS` : "—"}
                    </p>
                    <p className="font-mono-tabular text-[11px] text-[var(--muted)]">
                      Zipf 80/20 · disk fsync
                    </p>
                  </div>
                  <div className="editorial-subtle col-span-2 rounded p-3 sm:col-span-1">
                    <div className="flex items-center gap-1.5 text-[var(--muted)]">
                      <FileCode2 className="h-3.5 w-3.5" />
                      <span>vs SQLite ACID FULL</span>
                    </div>
                    <p className="mt-1 font-mono-tabular text-base font-semibold text-[var(--ink)]">
                      {durableZipf && sqliteZipf
                        ? `${(durableZipf.ops_per_sec / sqliteZipf.ops_per_sec).toFixed(1)}x`
                        : "—"}
                    </p>
                    <p className="font-mono-tabular text-[11px] text-[var(--muted)]">
                      SQLite {sqliteZipf ? `${sqliteZipf.ops_per_sec.toLocaleString()} TPS` : "—"}
                    </p>
                  </div>
                </div>

                <div className="mt-6 flex flex-wrap items-center gap-3">
                  <Link
                    href="/systems/settlecore/"
                    className="inline-flex items-center gap-2 rounded border border-[var(--ink)] bg-[var(--ink)] px-4 py-2 text-sm font-medium text-[var(--bg)] transition-opacity hover:opacity-90"
                  >
                    Open Interactive Workbench
                    <ArrowRight className="h-4 w-4" />
                  </Link>
                  <Link
                    href="/systems/settlecore/?tab=rigor"
                    className="inline-flex items-center gap-1.5 rounded border border-[var(--border)] bg-[var(--surface)] px-3.5 py-2 text-xs font-medium text-[var(--ink)] transition-colors hover:border-[var(--border-strong)]"
                  >
                    Read ADRs &amp; AI Review Log
                  </Link>
                </div>
              </div>

              <div className="editorial-subtle flex flex-col justify-between rounded p-5">
                <div>
                  <p className="font-mono-tabular text-[11px] font-medium uppercase tracking-wider text-[var(--muted)]">
                    Interactive Proof Scenarios
                  </p>
                  <ul className="mt-3 divide-y divide-[var(--border)] text-sm">
                    {[
                      ["Burst Load (1k / 10k / 50k)", "Uniform & Zipf 80/20 hot account"],
                      ["Double-Spend Race", "100 attempts -> 1 committed, 99 rejected"],
                      ["Two-Phase Holds", "Partial capture, void, & TTL expiry"],
                      ["Idempotency Conflict", "Exact replay vs 409 payload mutation"],
                      ["Torn-WAL Recovery", "EOF truncation -> bit-exact state hash"],
                      ["1-Byte Tamper Flip", "Instant CRC32C & SHA-256 chain alarm"],
                    ].map(([title, desc]) => (
                      <li key={title} className="py-2.5">
                        <p className="font-medium text-[var(--ink)]">{title}</p>
                        <p className="text-xs text-[var(--muted)]">{desc}</p>
                      </li>
                    ))}
                  </ul>
                </div>
                <p className="mt-4 border-t border-[var(--border)] pt-3 font-mono-tabular text-[11px] text-[var(--muted)]">
                  Bench host: {benchData.hardware.cpu_model} · {benchData.hardware.logical_cores}{" "}
                  threads · {benchData.hardware.os}
                </p>
              </div>
            </div>
          </article>
        </section>

        <section className="mt-14" aria-labelledby="roadmap-heading">
          <div className="mb-4 flex items-center justify-between">
            <h2
              id="roadmap-heading"
              className="font-mono-tabular text-xs font-medium uppercase tracking-widest text-[var(--muted)]"
            >
              Systems Pipeline
            </h2>
            <span className="inline-flex items-center gap-1 font-mono-tabular text-[11px] text-[var(--muted)]">
              <Clock className="h-3.5 w-3.5" />
              Next Modules
            </span>
          </div>

          <div className="grid gap-4 md:grid-cols-3">
            {ROADMAP.map((item) => {
              const Icon = item.icon;
              return (
                <article
                  key={item.id}
                  className="editorial-card flex flex-col justify-between rounded-md p-5"
                >
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="inline-flex h-8 w-8 items-center justify-center rounded border border-[var(--border)] bg-[var(--surface-subtle)] text-[var(--muted)]">
                        <Icon className="h-4 w-4" />
                      </span>
                      <span className="font-mono-tabular text-[11px] text-[var(--muted)]">
                        {item.tag}
                      </span>
                    </div>
                    <h3 className="mt-4 text-base font-semibold tracking-tight">{item.name}</h3>
                    <p className="mt-2 text-xs leading-relaxed text-[var(--muted)]">
                      {item.summary}
                    </p>
                  </div>
                  <div className="mt-4 flex flex-wrap gap-1.5 border-t border-[var(--border)] pt-3">
                    {item.stack.map((tech) => (
                      <span
                        key={tech}
                        className="rounded border border-[var(--border)] bg-[var(--surface-subtle)] px-1.5 py-0.5 font-mono-tabular text-[10px] text-[var(--muted)]"
                      >
                        {tech}
                      </span>
                    ))}
                  </div>
                </article>
              );
            })}
          </div>
        </section>

        <footer className="mt-16 flex flex-col justify-between gap-3 border-t border-[var(--border)] pt-6 text-xs text-[var(--muted)] sm:flex-row sm:items-center">
          <p className="font-mono-tabular">
            Naufal Ananta · S.Kom. · naufalananta.org
          </p>
          <div className="flex flex-wrap items-center gap-4">
            <a
              href="https://www.naufalananta.software"
              target="_blank"
              rel="noopener noreferrer"
              className="hover:text-[var(--ink)]"
            >
              naufalananta.software
            </a>
            <a
              href="https://naufalananta.cv"
              target="_blank"
              rel="noopener noreferrer"
              className="hover:text-[var(--ink)]"
            >
              naufalananta.cv
            </a>
            <a
              href="https://github.com/NaufalAnantaSE"
              target="_blank"
              rel="noopener noreferrer"
              className="hover:text-[var(--ink)]"
            >
              GitHub
            </a>
          </div>
        </footer>
      </main>
    </div>
  );
}
