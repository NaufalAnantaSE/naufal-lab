"use client";

import {
  Activity,
  ArrowUpRight,
  Clock,
  Cpu,
  Database,
  Flame,
  Globe,
  Layers,
  Lock,
  Moon,
  RotateCcw,
  Search,
  ShieldCheck,
  Terminal,
  X,
  Zap,
} from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import { useLocale } from "./LocaleProvider";

export type PaletteCommand = {
  id: string;
  group: string;
  label: string;
  hint: string;
  icon:
    | "layers"
    | "terminal"
    | "cpu"
    | "activity"
    | "shield"
    | "zap"
    | "lock"
    | "clock"
    | "db"
    | "flame"
    | "reset"
    | "theme"
    | "lang"
    | "ext";
  run: () => void;
};

interface CommandPaletteProps {
  open: boolean;
  onClose: () => void;
  current: "index" | "settlecore";
}

function CommandIcon({ name }: { name: PaletteCommand["icon"] }) {
  const cls = "h-3.5 w-3.5 shrink-0 text-[var(--color-muted)]";
  switch (name) {
    case "layers":
      return <Layers className={cls} />;
    case "terminal":
      return <Terminal className={cls} />;
    case "cpu":
      return <Cpu className={cls} />;
    case "activity":
      return <Activity className={cls} />;
    case "shield":
      return <ShieldCheck className={cls} />;
    case "zap":
      return <Zap className={cls} />;
    case "lock":
      return <Lock className={cls} />;
    case "clock":
      return <Clock className={cls} />;
    case "db":
      return <Database className={cls} />;
    case "flame":
      return <Flame className="h-3.5 w-3.5 shrink-0 text-[var(--color-fail)]" />;
    case "reset":
      return <RotateCcw className={cls} />;
    case "theme":
      return <Moon className={cls} />;
    case "lang":
      return <Globe className={cls} />;
    case "ext":
      return <ArrowUpRight className={cls} />;
  }
}

export function CommandPalette({ open, onClose, current }: CommandPaletteProps) {
  const router = useRouter();
  const { locale, toggleLocale, t } = useLocale();
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [query, setQuery] = useState("");
  const [selectedIdx, setSelectedIdx] = useState(0);

  const commands = useMemo<PaletteCommand[]>(() => {
    const goTab = (tab: "sandbox" | "xray" | "benchmarks" | "rigor") => {
      if (current === "settlecore") {
        window.dispatchEvent(
          new CustomEvent("settlecore:command", { detail: { type: "tab", tab } })
        );
      } else {
        router.push(`/systems/settlecore/?tab=${tab}`);
      }
      onClose();
    };

    const runProof = (action: string) => {
      if (current === "settlecore") {
        window.dispatchEvent(
          new CustomEvent("settlecore:command", { detail: { type: "scenario", action } })
        );
      } else {
        router.push(`/systems/settlecore/?scenario=${action}`);
      }
      onClose();
    };

    const toggleTheme = () => {
      const next = !document.documentElement.classList.contains("dark");
      document.documentElement.classList.toggle("dark", next);
      try {
        localStorage.setItem("naufal-lab-theme", next ? "dark" : "light");
      } catch {
        // Storage may be unavailable.
      }
      onClose();
    };

    const g = t.palette.groups;
    const c = t.palette.commands;

    return [
      {
        id: "nav-index",
        group: g.navigation,
        label: c.navIndex,
        hint: "/",
        icon: "layers",
        run: () => {
          router.push("/");
          onClose();
        },
      },
      {
        id: "nav-sandbox",
        group: g.navigation,
        label: c.navSandbox,
        hint: "WASM",
        icon: "terminal",
        run: () => goTab("sandbox"),
      },
      {
        id: "nav-xray",
        group: g.navigation,
        label: c.navXray,
        hint: "Hex",
        icon: "cpu",
        run: () => goTab("xray"),
      },
      {
        id: "nav-bench",
        group: g.navigation,
        label: c.navBench,
        hint: "TPS",
        icon: "activity",
        run: () => goTab("benchmarks"),
      },
      {
        id: "nav-rigor",
        group: g.navigation,
        label: c.navRigor,
        hint: "ADR-005",
        icon: "shield",
        run: () => goTab("rigor"),
      },
      {
        id: "proof-burst",
        group: g.proofs,
        label: c.proofBurst,
        hint: "run_burst",
        icon: "zap",
        run: () => runProof("run_burst"),
      },
      {
        id: "proof-double",
        group: g.proofs,
        label: c.proofDouble,
        hint: "1 / 99",
        icon: "lock",
        run: () => runProof("scenario_double_spend"),
      },
      {
        id: "proof-two-phase",
        group: g.proofs,
        label: c.proofTwoPhase,
        hint: "capture/void",
        icon: "clock",
        run: () => runProof("scenario_two_phase"),
      },
      {
        id: "proof-idem",
        group: g.proofs,
        label: c.proofIdem,
        hint: "SHA-256",
        icon: "shield",
        run: () => runProof("scenario_idempotency"),
      },
      {
        id: "proof-torn",
        group: g.proofs,
        label: c.proofTorn,
        hint: "EOF",
        icon: "db",
        run: () => runProof("scenario_torn_wal"),
      },
      {
        id: "proof-tamper",
        group: g.proofs,
        label: c.proofTamper,
        hint: "BREAK",
        icon: "flame",
        run: () => runProof("scenario_tamper_flip"),
      },
      {
        id: "proof-reset",
        group: g.proofs,
        label: c.proofReset,
        hint: "reset",
        icon: "reset",
        run: () => {
          if (current === "settlecore") {
            window.dispatchEvent(
              new CustomEvent("settlecore:command", { detail: { type: "reset" } })
            );
          } else {
            router.push("/systems/settlecore/");
          }
          onClose();
        },
      },
      {
        id: "sys-lang",
        group: g.system,
        label: c.sysLang,
        hint: locale === "en" ? "EN → ID" : "ID → EN",
        icon: "lang",
        run: () => {
          toggleLocale();
          onClose();
        },
      },
      {
        id: "sys-theme",
        group: g.system,
        label: c.sysTheme,
        hint: "theme",
        icon: "theme",
        run: toggleTheme,
      },
      {
        id: "sys-github",
        group: g.system,
        label: c.sysGithub,
        hint: "external",
        icon: "ext",
        run: () => {
          window.open("https://github.com/NaufalAnantaSE/naufal-lab", "_blank", "noopener,noreferrer");
          onClose();
        },
      },
      {
        id: "sys-portfolio",
        group: g.system,
        label: c.sysPortfolio,
        hint: "naufalananta.software",
        icon: "ext",
        run: () => {
          window.open("https://www.naufalananta.software", "_blank", "noopener,noreferrer");
          onClose();
        },
      },
      {
        id: "sys-cv",
        group: g.system,
        label: c.sysCv,
        hint: "naufalananta.cv",
        icon: "ext",
        run: () => {
          window.open("https://naufalananta.cv", "_blank", "noopener,noreferrer");
          onClose();
        },
      },
    ];
  }, [current, locale, onClose, router, t, toggleLocale]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return commands;
    return commands.filter(
      (c) =>
        c.label.toLowerCase().includes(q) ||
        c.group.toLowerCase().includes(q) ||
        c.hint.toLowerCase().includes(q)
    );
  }, [commands, query]);

  const clampedIdx = filtered.length === 0 ? 0 : Math.min(selectedIdx, filtered.length - 1);

  useEffect(() => {
    if (!open) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const raf = requestAnimationFrame(() => inputRef.current?.focus());

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        onClose();
        return;
      }
      if (e.key === "ArrowDown") {
        e.preventDefault();
        setSelectedIdx((idx) => (filtered.length ? (idx + 1) % filtered.length : 0));
        return;
      }
      if (e.key === "ArrowUp") {
        e.preventDefault();
        setSelectedIdx((idx) =>
          filtered.length ? (idx - 1 + filtered.length) % filtered.length : 0
        );
        return;
      }
      if (e.key === "Enter") {
        const target = filtered[clampedIdx];
        if (target) {
          e.preventDefault();
          target.run();
        }
      }
    };

    window.addEventListener("keydown", onKeyDown);
    return () => {
      cancelAnimationFrame(raf);
      document.body.style.overflow = prevOverflow;
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [open, onClose, filtered, clampedIdx]);

  if (!open) return null;

  const groups = [t.palette.groups.navigation, t.palette.groups.proofs, t.palette.groups.system];

  return (
    <div
      className="fixed inset-0 z-[500] flex items-start justify-center px-4 pt-[12vh]"
      role="dialog"
      aria-modal="true"
      aria-label={t.palette.dialogAria}
    >
      <div
        className="absolute inset-0 bg-[var(--color-graphite)]/65 backdrop-blur-[2px]"
        onClick={onClose}
        aria-hidden="true"
      />
      <div className="relative w-full max-w-[560px] overflow-hidden rounded-[10px] border border-[var(--color-rule-2)] bg-[var(--color-paper)]">
        <div className="flex items-center gap-2.5 border-b border-[var(--color-rule)] px-3.5 py-2.5">
          <Search className="h-4 w-4 shrink-0 text-[var(--color-muted)]" />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setSelectedIdx(0);
            }}
            placeholder={t.palette.filterPlaceholder}
            aria-label={t.palette.filterAria}
            className="h-8 w-full bg-transparent text-sm text-[var(--color-ink)] placeholder:text-[var(--color-muted)] focus-visible:outline-none"
          />
          <button
            type="button"
            onClick={onClose}
            aria-label={t.palette.closeAria}
            className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-[6px] border border-[var(--color-rule)] text-[var(--color-muted)] transition-colors hover:border-[var(--color-rule-2)] hover:text-[var(--color-ink)]"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>

        <div className="max-h-[55vh] overflow-y-auto p-2">
          {filtered.length === 0 ? (
            <p className="py-8 text-center text-xs text-[var(--color-muted)]">
              {t.palette.emptyPrefix} &ldquo;{query}&rdquo;.
            </p>
          ) : (
            groups.map((group) => {
              const items = filtered
                .map((cmd, flatIndex) => ({ cmd, flatIndex }))
                .filter((x) => x.cmd.group === group);
              if (items.length === 0) return null;
              return (
                <div key={group} className="mb-2 last:mb-0">
                  <p className="px-2.5 py-1.5 font-mono-tabular text-[10px] font-medium uppercase tracking-[0.08em] text-[var(--color-muted)]">
                    {group}
                  </p>
                  {items.map(({ cmd, flatIndex }) => {
                    const active = flatIndex === clampedIdx;
                    return (
                      <button
                        key={cmd.id}
                        type="button"
                        onMouseEnter={() => setSelectedIdx(flatIndex)}
                        onClick={cmd.run}
                        className={`flex w-full items-center justify-between gap-3 rounded-[6px] px-2.5 py-2 text-left text-xs transition-colors ${
                          active
                            ? "bg-[var(--color-accent-soft)] text-[var(--color-ink)]"
                            : "text-[var(--color-ink-2)] hover:bg-[var(--color-paper-2)]"
                        }`}
                      >
                        <span className="flex min-w-0 items-center gap-2.5 font-medium">
                          <CommandIcon name={cmd.icon} />
                          <span className="truncate">{cmd.label}</span>
                        </span>
                        <span className="shrink-0 font-mono-tabular text-[10px] text-[var(--color-muted)]">
                          {cmd.hint}
                        </span>
                      </button>
                    );
                  })}
                </div>
              );
            })
          )}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--color-rule)] bg-[var(--color-paper-2)] px-3.5 py-2 font-mono-tabular text-[10px] text-[var(--color-muted)]">
          <span>{t.palette.footerHint}</span>
          <span>naufalananta.org</span>
        </div>
      </div>
    </div>
  );
}
