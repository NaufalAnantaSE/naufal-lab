"use client";

import { AlertTriangle, CheckCircle2, RefreshCw } from "lucide-react";
import type { InspectedFrame, SettleCoreSnapshot } from "@/lib/types";

interface WalInspectorProps {
  snapshot: SettleCoreSnapshot | null;
  selectedLsn: number;
  inspected: InspectedFrame | null;
  onSelectLsn: (lsn: number) => void;
  onRefresh: () => void;
}

const SEGMENT_STYLES: Record<string, string> = {
  MAGIC: "border-[#0f766e]/40 bg-[#0f766e]/10 text-[var(--pass)]",
  VERSION: "border-[#1e3a5f]/40 bg-[#1e3a5f]/10 text-[var(--accent)]",
  FLAGS: "border-[#b45309]/40 bg-[#b45309]/10 text-[var(--warn)]",
  LSN: "border-[var(--border-strong)] bg-[var(--surface-subtle)] text-[var(--ink)]",
  PAYLOAD_LEN: "border-[var(--border-strong)] bg-[var(--surface-subtle)] text-[var(--muted)]",
  PREV_HASH: "border-[#1e3a5f]/30 bg-[#1e3a5f]/5 text-[var(--accent)]",
  FRAME_HASH: "border-[#0f766e]/30 bg-[#0f766e]/5 text-[var(--pass)]",
  PAYLOAD: "border-[var(--border)] bg-[var(--surface)] text-[var(--ink)]",
  CRC32C: "border-[#b45309]/40 bg-[#b45309]/10 text-[var(--warn)]",
};

function groupHex(hex: string): string {
  const pairs = hex.match(/.{1,2}/g);
  return pairs ? pairs.join(" ") : hex;
}

export function WalInspector({
  snapshot,
  selectedLsn,
  inspected,
  onSelectLsn,
  onRefresh,
}: WalInspectorProps) {
  const frames = snapshot?.wal.recent_frames ?? [];

  return (
    <div className="editorial-card min-w-0 rounded-md p-5">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--border)] pb-4">
        <div>
          <h3 className="text-sm font-semibold tracking-tight">
            Live Binary WAL Frame Inspector
          </h3>
          <p className="mt-0.5 text-xs text-[var(--muted)]">
            Inspect raw little-endian bytes for any committed frame (offset, CRC32C, SHA-256 chain).
          </p>
        </div>

        <div className="flex items-center gap-2">
          <label htmlFor="wal-lsn-select" className="text-xs text-[var(--muted)]">
            LSN
          </label>
          <select
            id="wal-lsn-select"
            value={selectedLsn}
            onChange={(e) => onSelectLsn(Number(e.target.value))}
            className="h-8 rounded border border-[var(--border)] bg-[var(--surface)] px-2 font-mono-tabular text-xs text-[var(--ink)]"
          >
            {frames.map((f) => (
              <option key={f.lsn} value={f.lsn}>
                #{f.lsn} (offset {f.byte_offset})
              </option>
            ))}
          </select>
          <button
            type="button"
            onClick={onRefresh}
            className="inline-flex h-8 items-center gap-1 rounded border border-[var(--border)] bg-[var(--surface)] px-2.5 text-xs font-medium text-[var(--muted)] hover:border-[var(--border-strong)] hover:text-[var(--ink)]"
          >
            <RefreshCw className="h-3 w-3" />
            Read
          </button>
        </div>
      </div>

      {!inspected ? (
        <p className="py-8 text-center text-xs text-[var(--muted)]">
          Select an LSN frame to decode its binary envelope.
        </p>
      ) : (
        <div className="mt-4 space-y-4">
          <div className="grid grid-cols-2 gap-2.5 text-xs sm:grid-cols-4">
            <div className="editorial-subtle rounded p-2.5">
              <span className="text-[10px] uppercase tracking-wider text-[var(--muted)]">
                Magic / Ver
              </span>
              <p className="mt-0.5 font-mono-tabular font-semibold">
                {inspected.magic} · v{inspected.version}
              </p>
            </div>
            <div className="editorial-subtle rounded p-2.5">
              <span className="text-[10px] uppercase tracking-wider text-[var(--muted)]">
                LSN / Flags
              </span>
              <p className="mt-0.5 font-mono-tabular font-semibold">
                #{inspected.lsn} · 0x{inspected.flags.toString(16).padStart(2, "0")}
              </p>
            </div>
            <div className="editorial-subtle rounded p-2.5">
              <span className="text-[10px] uppercase tracking-wider text-[var(--muted)]">
                Size / Offset
              </span>
              <p className="mt-0.5 font-mono-tabular font-semibold">
                {inspected.total_len} B · @{inspected.byte_offset}
              </p>
            </div>
            <div
              className={`rounded border p-2.5 ${
                inspected.crc_valid && inspected.hash_valid
                  ? "border-[var(--pass-border)] bg-[var(--pass-bg)] text-[var(--pass)]"
                  : "border-[var(--fail-border)] bg-[var(--fail-bg)] text-[var(--fail)]"
              }`}
            >
              <span className="block text-[10px] uppercase tracking-wider opacity-80">Integrity</span>
              <p className="mt-0.5 inline-flex items-center gap-1 font-mono-tabular font-semibold">
                {inspected.crc_valid && inspected.hash_valid ? (
                  <>
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    CRC + SHA OK
                  </>
                ) : (
                  <>
                    <AlertTriangle className="h-3.5 w-3.5" />
                    TAMPERED
                  </>
                )}
              </p>
            </div>
          </div>

          <div className="space-y-2">
            <p className="font-mono-tabular text-[11px] font-medium uppercase tracking-wider text-[var(--muted)]">
              Binary Segments (Little-Endian)
            </p>
            <div className="max-h-72 overflow-y-auto overflow-x-auto rounded border border-[var(--border)]">
              <table className="w-full min-w-[560px] text-left text-xs">
                <thead className="sticky top-0 border-b border-[var(--border)] bg-[var(--surface-subtle)] font-mono-tabular text-[10px] uppercase text-[var(--muted)]">
                  <tr>
                    <th className="px-3 py-2">Field</th>
                    <th className="px-3 py-2">Offset</th>
                    <th className="px-3 py-2">Len</th>
                    <th className="px-3 py-2">Raw Hex Bytes</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border)] font-mono-tabular text-[11px]">
                  {inspected.segments.map((seg) => (
                    <tr key={`${seg.name}-${seg.offset}`}>
                      <td className="whitespace-nowrap px-3 py-2">
                        <span
                          className={`inline-block rounded border px-1.5 py-0.5 text-[10px] font-medium ${
                            SEGMENT_STYLES[seg.name] ?? "border-[var(--border)]"
                          }`}
                        >
                          {seg.name}
                        </span>
                      </td>
                      <td className="whitespace-nowrap px-3 py-2 text-[var(--muted)]">
                        {seg.offset}
                      </td>
                      <td className="whitespace-nowrap px-3 py-2 text-[var(--muted)]">
                        {seg.len}B
                      </td>
                      <td className="break-all px-3 py-2 text-[var(--ink)]">
                        {groupHex(seg.hex.length > 160 ? `${seg.hex.slice(0, 160)}...` : seg.hex)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          <div>
            <p className="font-mono-tabular text-[11px] font-medium uppercase tracking-wider text-[var(--muted)]">
              Decoded Canonical Payload
            </p>
            <pre className="mt-1.5 overflow-x-auto rounded border border-[var(--border)] bg-[var(--surface-subtle)] p-3 font-mono-tabular text-[11px] leading-relaxed text-[var(--ink)]">
              {(() => {
                try {
                  return JSON.stringify(JSON.parse(inspected.payload_json), null, 2);
                } catch {
                  return inspected.payload_json;
                }
              })()}
            </pre>
          </div>
        </div>
      )}
    </div>
  );
}
