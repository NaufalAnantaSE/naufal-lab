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

      <section className="editorial-card min-w-0 rounded-md p-5">
        <div className="border-b border-[var(--border)] pb-3">
          <h3 className="text-sm font-semibold tracking-tight">
            3-Layer Production Interface (settlecore-server)
          </h3>
          <p className="mt-0.5 text-xs text-[var(--muted)]">
            External ergonomics, internal hot-path throughput, and real-time read fan-out are
            deliberately decoupled. Redis belongs strictly at the edge (rate limiting, caching,
            Streams fan-out) — never as the authoritative balance store.
          </p>
        </div>

        <div className="mt-4 grid gap-3 md:grid-cols-3">
          {[
            {
              layer: "Layer 1 · External Edge",
              proto: "REST HTTP/JSON",
              detail:
                "POST /v1/transfers with Idempotency-Key (201 Created, 200 Replay, 409 Conflict, 422 Rejected), holds, voids, reversals, and account reads.",
            },
            {
              layer: "Layer 2 · Core Hot-Path",
              proto: "gRPC HTTP/2 Protobuf",
              detail:
                "TransferBatch RPC packs 256+ transfers into one multiplexed frame committed straight into the 48-byte SCFB Fixed Binary Batch WAL.",
            },
            {
              layer: "Layer 3 · Read-Only Push",
              proto: "SSE / gRPC Stream",
              detail:
                "GET /v1/events (SSE) and WatchEvents push live committed entries via bounded tokio::sync::broadcast without blocking debits or credits.",
            },
          ].map((item) => (
            <article key={item.layer} className="editorial-subtle rounded p-3.5">
              <p className="font-mono-tabular text-[10px] uppercase tracking-wider text-[var(--muted)]">
                {item.layer}
              </p>
              <h4 className="mt-1 text-sm font-semibold text-[var(--ink)]">{item.proto}</h4>
              <p className="mt-1.5 text-xs leading-relaxed text-[var(--muted)]">{item.detail}</p>
            </article>
          ))}
        </div>

        <pre className="mt-4 overflow-x-auto rounded border border-[var(--border)] bg-[var(--surface-subtle)] p-3 font-mono-tabular text-[11px] leading-relaxed text-[var(--ink)]">{`# Start REST (:8080) + gRPC (:50051) + SSE (/v1/events) with Fixed Binary WAL
WAL_PATH=/tmp/settlecore.scfb cargo run --release -p settlecore-server

# Submit an idempotent transfer via REST
curl -s -X POST http://127.0.0.1:8080/v1/transfers \\
  -H 'Content-Type: application/json' -H 'Idempotency-Key: order-901' \\
  -d '{"debit_account":2,"credit_account":3,"currency":"USD","amount_minor":"2500"}'

# Stream live committed events (SSE)
curl -N http://127.0.0.1:8080/v1/events`}</pre>
      </section>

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
