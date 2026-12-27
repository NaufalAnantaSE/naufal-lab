# Design — Naufal Systems Lab (`naufalananta.org`)

A locked multi-page design system for Naufal Systems Lab and SettleCore. Every route reads from this specification; do not invent competing palettes, fonts, or button voices per page.

## Genre

`modern-minimal` — infrastructure instrument panel. Cool engineered paper, ruler-drawn 1px hairlines, one electric cobalt signal accent, dark graphite showcase surfaces, and tabular telemetry.

## Macrostructure Family

- **Lab Index (`/`)**: **H2 Split Diptych** (7/5 hero fitting `1280x800` fold) + **T4 Hairline Stat Strip** + **Full-Bleed Dark Graphite Proof Band** + **F3 Tabular Spec Sheet** (pipeline index).
- **Workbench (`/systems/settlecore/`)**: **Instrument Workbench** with unified sticky tab and invariant bar docked beneath the top nav (`md:sticky md:top-14`, `z-[200]`), hairline-divided command dock, structured visual proofs, interactive WAL byte-map, unified benchmark matrix, and master-detail ADR reader.
- **Navigation**: **N13 Inline `⌘K` search pill** — bordered `56px` bar (`z-[300]`) with a working keyboard-navigable command palette (`⌘K` / `Ctrl+K`, `ArrowUp`/`ArrowDown`, `Enter`, `Escape`).
- **Footer**: **Ft2 Inline-rule single line**.

## Theme (`cobalt`)

Light mode anchors on cool engineered near-white (`hue ~250–260`). Dark mode keeps the same hue anchor, lifting elevated surfaces by lightness rather than switching hue. No pure `#000000` or `#ffffff`.

- `--color-paper`: `oklch(98.5% 0.004 250)` (light) / `oklch(14.5% 0.015 260)` (dark)
- `--color-paper-2`: `oklch(95.8% 0.006 252)` (light) / `oklch(18.5% 0.016 260)` (dark)
- `--color-paper-3`: `oklch(92.8% 0.008 254)` (light) / `oklch(22.5% 0.017 260)` (dark)
- `--color-rule`: `oklch(89% 0.009 254)` (light) / `oklch(29% 0.016 260)` (dark)
- `--color-rule-2`: `oklch(79% 0.013 255)` (light) / `oklch(38% 0.018 258)` (dark)
- `--color-ink`: `oklch(21% 0.02 258)` (light) / `oklch(94% 0.006 250)` (dark)
- `--color-ink-2`: `oklch(34% 0.018 257)` (light) / `oklch(83% 0.01 252)` (dark)
- `--color-muted`: `oklch(46% 0.015 256)` (light) / `oklch(69% 0.014 254)` (dark)
- `--color-accent`: `oklch(52% 0.21 258)` (light) / `oklch(68% 0.175 256)` (dark) — strictly `< 5%` of viewport area
- `--color-accent-ink`: `oklch(98.5% 0.004 250)` (light) / `oklch(14.5% 0.015 260)` (dark)
- `--color-focus`: `oklch(52% 0.21 258)` (light) / `oklch(72% 0.17 256)` (dark)
- `--color-graphite`: `oklch(18.5% 0.018 260)` (shared dark showcase band & code/wire panels)

Semantic status tokens (`--color-pass`, `--color-fail`, `--color-warn` with `-soft` and `-rule` variants) and binary WAL segment tokens (`--seg-*`) live exclusively in `web/src/app/globals.css`.

## Typography (2+1 Rule)

- **Display**: `Space Grotesk` (weights 500, 600, 700), tight tracking `-0.03em`, roman only (no italic headings).
- **Body**: `IBM Plex Sans` (weights 400, 500, 600), comfortable `1.55–1.6` line-height, `45–75ch` prose measure.
- **Mono**: `JetBrains Mono` (weights 400, 500, 600), `font-variant-numeric: tabular-nums`, code snippets, hex dumps, uppercase tracked (`0.06em–0.08em`) machine labels.

## Layout, Motion & Controls

- Spacing follows a strict 4-pt scale (`gap-1`..`gap-12`, `p-3`..`p-8`).
- Radii: `6px` on buttons/inputs/badges, `8px` on instrument frames, `10px` on dark graphite wire/code panels.
- Zero `transition-all`: animate only explicit properties (`border-color`, `background-color`, `color`, `opacity`, `transform`).
- Motion stays composed: subtle account-row flash on mutation, gated behind `@media (prefers-reduced-motion: no-preference)`.
- Form inputs, selects, and adjacent submit buttons share unified `44px` (`h-11`) height with 1px borders and instant `2px` `:focus-visible` outline.
- `overflow-x: clip` on both `html` and `body` to preserve `position: sticky` while guaranteeing zero horizontal scroll from `320px` to `1920px`.
- Zero fake browser chrome (no macOS traffic-light dots), zero nested bordered cards, zero emoji.

## CTA Voice

- **Primary CTA**: Solid cobalt (`bg-[var(--color-accent)] text-[var(--color-accent-ink)]`), `6px` radius, `whitespace-nowrap`, imperative verb naming the destination (`Open SettleCore`, `Launch Full Workbench`, `Execute Transfer`).
- **Secondary CTA**: Typographic underlined link or hairline-bordered button (`border-[var(--color-rule)]`), never pill-shaped.
