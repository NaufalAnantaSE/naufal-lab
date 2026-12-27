"use client";

import { ArrowUpRight, Search } from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { CommandPalette } from "./CommandPalette";
import { useLocale } from "./LocaleProvider";
import { ThemeToggle } from "./ThemeToggle";

interface LabHeaderProps {
  current?: "index" | "settlecore";
}

export function LabHeader({ current = "index" }: LabHeaderProps) {
  const { locale, toggleLocale, t } = useLocale();
  const [paletteOpen, setPaletteOpen] = useState(false);

  const closePalette = useCallback(() => setPaletteOpen(false), []);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setPaletteOpen((prev) => !prev);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  return (
    <>
      <header className="sticky top-0 z-[300] h-14 border-b border-[var(--color-rule)] bg-[var(--color-paper)]/92 backdrop-blur-sm">
        <div className="mx-auto flex h-full max-w-6xl items-center justify-between gap-2 px-3 sm:gap-4 sm:px-6">
          <div className="flex h-full min-w-0 items-center gap-3 sm:gap-5">
            <Link
              href="/"
              className="inline-flex min-w-0 items-center gap-1.5 whitespace-nowrap font-display text-sm font-semibold tracking-[-0.02em] text-[var(--color-ink)] sm:gap-2"
            >
              <span
                aria-hidden="true"
                className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-[5px] border border-[var(--color-accent-rule)] bg-[var(--color-accent-soft)] font-mono-tabular text-[10px] font-semibold text-[var(--color-accent)]"
              >
                NL
              </span>
              <span className="truncate">naufalananta.org</span>
            </Link>

            <nav
              aria-label={t.header.navLabel}
              className="hidden h-full items-center gap-4 sm:flex"
            >
              <Link
                href="/"
                className={`inline-flex h-full items-center whitespace-nowrap border-b-2 text-xs font-medium transition-colors ${
                  current === "index"
                    ? "border-[var(--color-accent)] text-[var(--color-ink)]"
                    : "border-transparent text-[var(--color-muted)] hover:text-[var(--color-ink)]"
                }`}
              >
                {t.header.index}
              </Link>
              <Link
                href="/systems/settlecore/"
                className={`inline-flex h-full items-center whitespace-nowrap border-b-2 text-xs font-medium transition-colors ${
                  current === "settlecore"
                    ? "border-[var(--color-accent)] text-[var(--color-ink)]"
                    : "border-transparent text-[var(--color-muted)] hover:text-[var(--color-ink)]"
                }`}
              >
                {t.header.settleCore}
              </Link>
            </nav>
          </div>

          <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
            <button
              type="button"
              onClick={() => setPaletteOpen(true)}
              aria-label={t.header.openPaletteAria}
              className="inline-flex h-9 items-center gap-2 whitespace-nowrap rounded-[6px] border border-[var(--color-rule)] bg-[var(--color-paper-2)] px-2 text-xs text-[var(--color-muted)] transition-colors hover:border-[var(--color-rule-2)] hover:text-[var(--color-ink)] active:translate-y-px sm:w-44 sm:justify-between sm:px-2.5 md:w-52"
            >
              <span className="inline-flex items-center gap-1.5">
                <Search className="h-3.5 w-3.5 shrink-0" />
                <span className="hidden sm:inline">{t.header.jumpPlaceholder}</span>
              </span>
              <kbd className="hidden rounded-[4px] border border-[var(--color-rule)] bg-[var(--color-paper)] px-1.5 py-0.5 font-mono-tabular text-[10px] leading-none text-[var(--color-muted)] sm:inline">
                ⌘K
              </kbd>
            </button>

            <a
              href="https://github.com/NaufalAnantaSE/naufal-lab"
              target="_blank"
              rel="noopener noreferrer"
              className="hidden h-9 items-center gap-1 whitespace-nowrap rounded-[6px] border border-[var(--color-rule)] bg-[var(--color-paper)] px-2.5 text-xs font-medium text-[var(--color-ink-2)] transition-colors hover:border-[var(--color-rule-2)] hover:text-[var(--color-ink)] lg:inline-flex"
            >
              GitHub
              <ArrowUpRight className="h-3 w-3 shrink-0" />
            </a>

            <button
              type="button"
              data-testid="locale-toggle"
              onClick={toggleLocale}
              aria-label={t.header.langAria}
              title={locale === "en" ? "Switch to Bahasa Indonesia" : "Ganti ke English"}
              className="inline-flex h-9 shrink-0 items-center justify-center whitespace-nowrap rounded-[6px] border border-[var(--color-rule)] bg-[var(--color-paper)] px-2 font-mono-tabular text-[11px] font-semibold text-[var(--color-ink-2)] transition-colors hover:border-[var(--color-accent-rule)] hover:text-[var(--color-accent)] active:translate-y-px"
            >
              {locale === "en" ? "EN" : "ID"}
            </button>

            <ThemeToggle />

            {current === "index" && (
              <Link
                href="/systems/settlecore/"
                className="hidden h-9 items-center whitespace-nowrap rounded-[6px] bg-[var(--color-accent)] px-3 text-xs font-medium text-[var(--color-accent-ink)] transition-colors hover:bg-[var(--color-accent-hover)] active:translate-y-px md:inline-flex"
              >
                {t.header.openSandbox}
              </Link>
            )}
          </div>
        </div>
      </header>

      <CommandPalette open={paletteOpen} onClose={closePalette} current={current} />
    </>
  );
}
