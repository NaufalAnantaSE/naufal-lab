"use client";

import type { InspectedFrame, SettleCoreSnapshot } from "@/lib/types";
import { WalInspector } from "./WalInspector";

interface ArchitectureXRayProps {
  snapshot: SettleCoreSnapshot | null;
  selectedLsn: number;
  inspected: InspectedFrame | null;
  onSelectLsn: (lsn: number) => void;
  onRefreshFrame: () => void;
}

const STAGES = [
  { id: "api", title: "Command API", sub: "Validated i128 string", x: 16 },
  { id: "idempotency", title: "Idempotency", sub: "SHA-256 fingerprint", x: 174 },
  { id: "concurrency", title: "Concurrency", sub: "Ordered / Actor shard", x: 332 },
  { id: "core", title: "Double-Entry", sub: "sum(D) == sum(C)", x: 490 },
  { id: "wal", title: "Binary WAL", sub: "CRC32C + SHA-256", x: 648 },
];

export function ArchitectureXRay({
  snapshot,
  selectedLsn,
  inspected,
  onSelectLsn,
  onRefreshFrame,
}: ArchitectureXRayProps) {
  const lastStage = snapshot?.last_stage ?? "ready";
  const isTampered = snapshot ? !snapshot.wal.chain_valid : false;

  return (
    <div className="min-w-0 space-y-6">
      <section className="editorial-card min-w-0 rounded-md p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-semibold tracking-tight">Execution Pipeline X-Ray</h3>
            <p className="mt-0.5 text-xs text-[var(--muted)]">
              Every state mutation passes five deterministic stages before acknowledgment.
            </p>
          </div>
          <span className="font-mono-tabular text-[11px] text-[var(--muted)]">
            Last active stage: <strong className="text-[var(--ink)]">{lastStage}</strong>
          </span>
        </div>

        <div className="mt-4 overflow-x-auto pb-2">
          <svg
            viewBox="0 0 806 112"
            className="h-auto w-full min-w-[680px]"
            role="img"
            aria-label="SettleCore 5-stage deterministic execution pipeline"
          >
            {STAGES.map((stage, idx) => {
              const active =
                lastStage === stage.id ||
                (lastStage === "tamper" && stage.id === "wal") ||
                (lastStage === "ready" && stage.id === "wal");
              const danger = isTampered && stage.id === "wal";
              const stroke = danger
                ? "var(--fail)"
                : active
                  ? "var(--pass)"
                  : "var(--border-strong)";
              const fill = danger
                ? "var(--fail-bg)"
                : active
                  ? "var(--pass-bg)"
                  : "var(--surface)";

              return (
                <g key={stage.id}>
                  <rect
                    x={stage.x}
                    y={18}
                    width={142}
                    height={74}
                    rx={4}
                    fill={fill}
                    stroke={stroke}
                    strokeWidth={active || danger ? 1.5 : 1}
                  />
                  <text
                    x={stage.x + 12}
                    y={38}
                    fontSize={10}
                    fill="var(--muted)"
                    fontFamily="var(--font-mono), monospace"
                  >
                    0{idx + 1}
                  </text>
                  <text
                    x={stage.x + 12}
                    y={58}
                    fontSize={12.5}
                    fontWeight={600}
                    fill="var(--ink)"
                    fontFamily="var(--font-sans), sans-serif"
                  >
                    {stage.title}
                  </text>
                  <text
                    x={stage.x + 12}
                    y={76}
                    fontSize={10}
                    fill="var(--muted)"
                    fontFamily="var(--font-mono), monospace"
                  >
                    {stage.sub}
                  </text>
                  {idx < STAGES.length - 1 && (
                    <g>
                      <line
                        x1={stage.x + 142}
                        y1={55}
                        x2={stage.x + 158}
                        y2={55}
                        stroke="var(--border-strong)"
                        strokeWidth={1.2}
                      />
                      <polygon
                        points={`${stage.x + 158},55 ${stage.x + 152},51 ${stage.x + 152},59`}
                        fill="var(--border-strong)"
                      />
                    </g>
                  )}
                </g>
              );
            })}
          </svg>
        </div>
      </section>

      <WalInspector
        snapshot={snapshot}
        selectedLsn={selectedLsn}
        inspected={inspected}
        onSelectLsn={onSelectLsn}
        onRefresh={onRefreshFrame}
      />

      <section className="grid gap-4 md:grid-cols-3">
        {[
          {
            title: "Global Mutex<Ledger>",
            mode: "Single Lock",
            pros: "Trivial serializability and atomic snapshots.",
            cons: "Every core stalls on one mutex; cache-line ping-pong spikes p99 latency under multi-core bursts.",
          },
          {
            title: "Ordered Account Locks",
            mode: "min(id) -> max(id)",
            pros: "Deadlock-free by total order. Zero-alloc array indexing hits 1.8M+ TPS on uniform & hot skew in RAM.",
            cons: "Heavy Zipf traffic to one merchant account still serializes threads touching that single row.",
          },
          {
            title: "Partitioned Single-Writer",
            mode: "6 Shard Actors",
            pros: "No shared mutable memory; intra-shard ops execute lock-free. Scales naturally across nodes/machines.",
            cons: "Synchronous 1-op cross-shard 2PC adds 3 channel hops — slower than direct locks on a single host unless batched.",
          },
        ].map((card) => (
          <article key={card.title} className="editorial-card rounded-md p-4">
            <div className="flex items-center justify-between gap-2">
              <h4 className="text-sm font-semibold">{card.title}</h4>
              <span className="rounded border border-[var(--border)] bg-[var(--surface-subtle)] px-1.5 py-0.5 font-mono-tabular text-[10px] text-[var(--muted)]">
                {card.mode}
              </span>
            </div>
            <p className="mt-3 text-xs leading-relaxed text-[var(--muted)]">
              <strong className="text-[var(--pass)]">Strength:</strong> {card.pros}
            </p>
            <p className="mt-2 text-xs leading-relaxed text-[var(--muted)]">
              <strong className="text-[var(--warn)]">Tradeoff:</strong> {card.cons}
            </p>
          </article>
        ))}
      </section>
    </div>
  );
}
