"use client";

import { ArrowUpRight, Layers } from "lucide-react";
import Link from "next/link";
import { ThemeToggle } from "./ThemeToggle";

interface LabHeaderProps {
  current?: "index" | "settlecore";
}

export function LabHeader({ current = "index" }: LabHeaderProps) {
  return (
    <header className="sticky top-0 z-30 border-b border-[var(--border)] bg-[var(--bg)]/95 backdrop-blur-sm">
      <div className="mx-auto flex h-14 max-w-6xl items-center justify-between gap-4 px-4 sm:px-6">
        <div className="flex min-w-0 items-center gap-3">
          <Link
            href="/"
            className="inline-flex items-center gap-2 text-sm font-semibold tracking-tight text-[var(--ink)]"
          >
            <span className="inline-flex h-6 w-6 items-center justify-center rounded border border-[var(--border-strong)] bg-[var(--surface)]">
              <Layers className="h-3.5 w-3.5" />
            </span>
            <span className="truncate font-mono-tabular">naufalananta.org</span>
          </Link>
          <span className="hidden h-4 w-px bg-[var(--border)] sm:inline-block" />
          <nav aria-label="Systems navigation" className="hidden items-center gap-1 sm:flex">
            <Link
              href="/"
              className={`rounded px-2.5 py-1 text-xs font-medium transition-colors ${
                current === "index"
                  ? "bg-[var(--surface-subtle)] text-[var(--ink)]"
                  : "text-[var(--muted)] hover:text-[var(--ink)]"
              }`}
            >
              Lab Index
            </Link>
            <Link
              href="/systems/settlecore/"
              className={`rounded px-2.5 py-1 text-xs font-medium transition-colors ${
                current === "settlecore"
                  ? "bg-[var(--surface-subtle)] text-[var(--ink)]"
                  : "text-[var(--muted)] hover:text-[var(--ink)]"
              }`}
            >
              SettleCore
            </Link>
          </nav>
        </div>

        <div className="flex items-center gap-2">
          <a
            href="https://www.naufalananta.software"
            target="_blank"
            rel="noopener noreferrer"
            className="hidden items-center gap-1 rounded px-2 py-1 text-xs font-medium text-[var(--muted)] transition-colors hover:text-[var(--ink)] md:inline-flex"
          >
            Portfolio
            <ArrowUpRight className="h-3 w-3" />
          </a>
          <a
            href="https://naufalananta.cv"
            target="_blank"
            rel="noopener noreferrer"
            className="hidden items-center gap-1 rounded px-2 py-1 text-xs font-medium text-[var(--muted)] transition-colors hover:text-[var(--ink)] md:inline-flex"
          >
            CV
            <ArrowUpRight className="h-3 w-3" />
          </a>
          <a
            href="https://github.com/NaufalAnantaSE/naufal-lab"
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 rounded border border-[var(--border)] bg-[var(--surface)] px-2.5 py-1 text-xs font-medium text-[var(--ink)] transition-colors hover:border-[var(--border-strong)]"
          >
            GitHub
            <ArrowUpRight className="h-3 w-3" />
          </a>
          <ThemeToggle />
        </div>
      </div>
    </header>
  );
}
