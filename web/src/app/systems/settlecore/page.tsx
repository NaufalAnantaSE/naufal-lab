import type { Metadata } from "next";
import { SettleCoreWorkbench } from "@/components/settlecore/SettleCoreWorkbench";

export const metadata: Metadata = {
  title: "SettleCore — Rust Double-Entry Core Banking Engine | naufalananta.org",
  description:
    "Interactive Rust/WASM double-entry ledger sandbox, Binary WAL hex inspector, native 6-configuration benchmarks, ADRs, and AI-assisted review log.",
};

export default function SettleCorePage() {
  return <SettleCoreWorkbench />;
}
