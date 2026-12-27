"use client";

import { AlertTriangle, Check, CheckCircle2, Copy, RefreshCw } from "lucide-react";
import { useState } from "react";
import { useLocale } from "@/components/lab/LocaleProvider";
import type { InspectedFrame, SettleCoreSnapshot } from "@/lib/types";

interface WalInspectorProps {
  snapshot: SettleCoreSnapshot | null;
  selectedLsn: number;
  inspected: InspectedFrame | null;
  onSelectLsn: (lsn: number) => void;
  onRefresh: () => void;
}

const SEGMENT_COLORS: Record<string, { fg: string; bg: string }> = {
  MAGIC: { fg: "var(--seg-magic)", bg: "var(--seg-magic-bg)" },
  VERSION: { fg: "var(--seg-version)", bg: "var(--seg-version-bg)" },
  FLAGS: { fg: "var(--seg-flags)", bg: "var(--seg-flags-bg)" },
  LSN: { fg: "var(--seg-lsn)", bg: "var(--seg-lsn-bg)" },
  PAYLOAD_LEN: { fg: "var(--seg-len)", bg: "var(--seg-len-bg)" },
  PREV_HASH: { fg: "var(--seg-prev)", bg: "var(--seg-prev-bg)" },
  FRAME_HASH: { fg: "var(--seg-frame)", bg: "var(--seg-frame-bg)" },
  PAYLOAD: { fg: "var(--seg-payload)", bg: "var(--seg-payload-bg)" },
  CRC32C: { fg: "var(--seg-crc)", bg: "var(--seg-crc-bg)" },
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
  const { t } = useLocale();
  const x = t.xray;
  const frames = snapshot?.wal.recent_frames ?? [];
  const [activeSeg, setActiveSeg] = useState<string | null>(null);
  const [copiedPayload, setCopiedPayload] = useState(false);

  const formattedPayload = (() => {
    if (!inspected) return "";
    try {
      return JSON.stringify(JSON.parse(inspected.payload_json), null, 2);
    } catch {
      return inspected.payload_json;
    }
  })();

  const copyPayload = async () => {
    try {
      await navigator.clipboard.writeText(formattedPayload);
      setCopiedPayload(true);
      setTimeout(() => setCopiedPayload(false), 1600);
    } catch {
      // Clipboard may be unavailable.
    }
  };

  const activeSegDesc = activeSeg ? x.segments[activeSeg] : null;
  const isFrameOk = inspected ? inspected.crc_valid && inspected.hash_valid : true;

  return (
    <div className="instrument-frame min-w-0 overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--color-rule)] bg-[var(--color-paper-2)] px-4 py-3">
        <div>
          <h3 className="font-display text-sm font-semibold tracking-[-0.015em] text-[var(--color-ink)]">
            {x.walTitle}
          </h3>
          <p className="mt-0.5 text-xs text-[var(--color-muted)]">{x.walSub}</p>
        </div>

        <div className="flex items-center gap-2">
          <label
            htmlFor="wal-lsn-select"
            className="font-mono-tabular text-[11px] text-[var(--color-muted)]"
          >
            LSN
          </label>
          <select
            id="wal-lsn-select"
            value={selectedLsn}
            onChange={(e) => onSelectLsn(Number(e.target.value))}
            className="h-9 rounded-[6px] border border-[var(--color-rule-2)] bg-[var(--color-paper)] px-2.5 font-mono-tabular text-xs text-[var(--color-ink)]"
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
            className="inline-flex h-9 items-center gap-1.5 whitespace-nowrap rounded-[6px] border border-[var(--color-rule)] bg-[var(--color-paper)] px-3 text-xs font-medium text-[var(--color-ink-2)] transition-colors hover:border-[var(--color-rule-2)] hover:text-[var(--color-ink)]"
          >
            <RefreshCw className="h-3 w-3 shrink-0" />
            {x.readBtn}
          </button>
        </div>
      </div>

      {!inspected ? (
        <p className="py-10 text-center text-xs text-[var(--color-muted)]">{x.emptyFrame}</p>
      ) : (
        <div className="space-y-5 p-4 sm:p-5">
          <div className="grid divide-y divide-[var(--color-rule)] overflow-hidden rounded-[6px] border border-[var(--color-rule)] sm:grid-cols-2 sm:divide-y-0 lg:grid-cols-4 lg:divide-x">
            <div className="min-w-0 bg-[var(--color-paper-2)] px-3 py-2.5 sm:border-b sm:border-r sm:border-[var(--color-rule)] lg:border-b-0 lg:border-r-0">
              <span className="block font-mono-tabular text-[10px] uppercase tracking-[0.06em] text-[var(--color-muted)]">
                {x.metaMagic}
              </span>
              <p className="mt-0.5 font-mono-tabular text-xs font-semibold text-[var(--color-ink)]">
                {inspected.magic} · v{inspected.version}
              </p>
            </div>
            <div className="min-w-0 bg-[var(--color-paper-2)] px-3 py-2.5 sm:border-b sm:border-[var(--color-rule)] lg:border-b-0">
              <span className="block font-mono-tabular text-[10px] uppercase tracking-[0.06em] text-[var(--color-muted)]">
                {x.metaLsn}
              </span>
              <p className="mt-0.5 font-mono-tabular text-xs font-semibold text-[var(--color-ink)]">
                #{inspected.lsn} · 0x{inspected.flags.toString(16).padStart(2, "0")}
              </p>
            </div>
            <div className="min-w-0 bg-[var(--color-paper-2)] px-3 py-2.5 sm:border-r sm:border-[var(--color-rule)] lg:border-r-0">
              <span className="block font-mono-tabular text-[10px] uppercase tracking-[0.06em] text-[var(--color-muted)]">
                {x.metaSize}
              </span>
              <p className="mt-0.5 font-mono-tabular text-xs font-semibold text-[var(--color-ink)]">
                {inspected.total_len} B · @{inspected.byte_offset}
              </p>
            </div>
            <div
              className={`min-w-0 px-3 py-2.5 ${
                isFrameOk
                  ? "bg-[var(--color-pass-soft)] text-[var(--color-pass)]"
                  : "bg-[var(--color-fail-soft)] text-[var(--color-fail)]"
              }`}
            >
              <span className="block font-mono-tabular text-[10px] uppercase tracking-[0.06em] opacity-85">
                {x.metaIntegrity}
              </span>
              <p className="mt-0.5 inline-flex items-center gap-1 font-mono-tabular text-xs font-semibold">
                {isFrameOk ? (
                  <>
                    <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
                    {x.integrityOk}
                  </>
                ) : (
                  <>
                    <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                    {x.integrityTampered}
                  </>
                )}
              </p>
            </div>
          </div>

          <div className="space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="font-mono-tabular text-[10px] font-medium uppercase tracking-[0.08em] text-[var(--color-muted)]">
                {x.byteMapTitle}
              </p>
              {activeSeg && (
                <button
                  type="button"
                  onClick={() => setActiveSeg(null)}
                  className="font-mono-tabular text-[10px] text-[var(--color-accent)] hover:underline"
                >
                  {x.clearFilter(activeSeg)}
                </button>
              )}
            </div>
            <div className="flex flex-wrap gap-1">
              {inspected.segments.map((seg) => {
                const tok = SEGMENT_COLORS[seg.name] ?? {
                  fg: "var(--color-ink)",
                  bg: "var(--color-paper-2)",
                };
                const isActive = activeSeg === seg.name;
                return (
                  <button
                    key={`map-${seg.name}-${seg.offset}`}
                    type="button"
                    onClick={() => setActiveSeg(isActive ? null : seg.name)}
                    onMouseEnter={() => setActiveSeg(seg.name)}
                    style={{
                      flexGrow: Math.max(1, Math.round(Math.log2(seg.len + 1))),
                      color: tok.fg,
                      backgroundColor: tok.bg,
                      borderColor: isActive ? "var(--color-accent)" : "var(--color-rule)",
                    }}
                    className="min-w-[64px] rounded-[5px] border px-2 py-1.5 text-left font-mono-tabular transition-colors"
                  >
                    <span className="block truncate text-[10px] font-semibold">{seg.name}</span>
                    <span className="block text-[9px] opacity-80">{seg.len}B</span>
                  </button>
                );
              })}
            </div>
            <p className="min-h-[1.25rem] font-mono-tabular text-[11px] text-[var(--color-muted)]">
              {activeSeg && activeSegDesc ? `${activeSeg}: ${activeSegDesc}` : x.byteMapIdle}
            </p>
          </div>

          <div className="max-h-72 overflow-x-auto overflow-y-auto rounded-[6px] border border-[var(--color-rule)]">
            <table className="w-full min-w-[560px] text-left text-xs">
              <thead className="sticky top-0 border-b border-[var(--color-rule)] bg-[var(--color-paper-2)] font-mono-tabular text-[10px] uppercase tracking-[0.06em] text-[var(--color-muted)]">
                <tr>
                  <th className="px-3 py-2">{x.tableHeaders.field}</th>
                  <th className="px-3 py-2">{x.tableHeaders.offset}</th>
                  <th className="px-3 py-2">{x.tableHeaders.len}</th>
                  <th className="px-3 py-2">{x.tableHeaders.rawHex}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--color-rule)] font-mono-tabular text-[11px]">
                {inspected.segments.map((seg) => {
                  const tok = SEGMENT_COLORS[seg.name] ?? {
                    fg: "var(--color-ink)",
                    bg: "var(--color-paper-2)",
                  };
                  const highlighted = activeSeg === seg.name;
                  return (
                    <tr
                      key={`${seg.name}-${seg.offset}`}
                      onClick={() => setActiveSeg(highlighted ? null : seg.name)}
                      className={`cursor-pointer transition-colors ${
                        highlighted
                          ? "bg-[var(--color-accent-soft)]"
                          : "hover:bg-[var(--color-paper-2)]"
                      }`}
                    >
                      <td className="whitespace-nowrap px-3 py-2">
                        <span
                          style={{ color: tok.fg, backgroundColor: tok.bg }}
                          className="inline-block rounded-[4px] border border-[var(--color-rule)] px-1.5 py-0.5 text-[10px] font-medium"
                        >
                          {seg.name}
                        </span>
                      </td>
                      <td className="whitespace-nowrap px-3 py-2 text-[var(--color-muted)]">
                        {seg.offset}
                      </td>
                      <td className="whitespace-nowrap px-3 py-2 text-[var(--color-muted)]">
                        {seg.len}B
                      </td>
                      <td className="break-all px-3 py-2 text-[var(--color-ink)]">
                        {groupHex(seg.hex.length > 160 ? `${seg.hex.slice(0, 160)}...` : seg.hex)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          <div className="graphite-panel overflow-hidden">
            <div className="flex items-center justify-between gap-2 border-b border-[var(--color-graphite-rule)] bg-[var(--color-graphite-2)] px-4 py-2">
              <span className="font-mono-tabular text-[10px] uppercase tracking-[0.08em] text-[var(--color-graphite-muted)]">
                {x.decodedTitle(inspected.lsn)}
              </span>
              <button
                type="button"
                onClick={() => void copyPayload()}
                className="inline-flex h-7 items-center gap-1 whitespace-nowrap rounded-[5px] border border-[var(--color-graphite-rule)] bg-[var(--color-graphite)] px-2 font-mono-tabular text-[10px] text-[var(--color-graphite-ink)] transition-colors hover:border-[var(--color-graphite-accent)]"
              >
                {copiedPayload ? (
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
            <pre className="overflow-x-auto px-4 py-3 font-mono-tabular text-[11px] leading-relaxed text-[var(--color-graphite-ink)]">
              {formattedPayload}
            </pre>
          </div>
        </div>
      )}
    </div>
  );
}
