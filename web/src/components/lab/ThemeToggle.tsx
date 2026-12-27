"use client";

import { Moon, Sun } from "lucide-react";
import { useLocale } from "./LocaleProvider";

export function ThemeToggle() {
  const { t } = useLocale();

  const toggle = () => {
    const isDark = document.documentElement.classList.contains("dark");
    const next = !isDark;
    document.documentElement.classList.toggle("dark", next);
    try {
      localStorage.setItem("naufal-lab-theme", next ? "dark" : "light");
    } catch {
      // Storage may be blocked in strict privacy contexts.
    }
  };

  return (
    <button
      type="button"
      onClick={toggle}
      aria-label={t.header.themeAria}
      className="inline-flex h-9 shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-[6px] border border-[var(--color-rule)] bg-[var(--color-paper)] px-2 text-xs font-medium text-[var(--color-muted)] transition-colors hover:border-[var(--color-rule-2)] hover:text-[var(--color-ink)] active:translate-y-px sm:px-2.5"
    >
      <Moon className="h-3.5 w-3.5 dark:hidden" />
      <Sun className="hidden h-3.5 w-3.5 dark:inline" />
      <span className="hidden xl:inline dark:hidden">{t.header.dark}</span>
      <span className="hidden dark:xl:inline">{t.header.light}</span>
    </button>
  );
}
