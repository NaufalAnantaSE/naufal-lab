import type { Metadata } from "next";
import { SettleCoreWorkbench } from "@/components/settlecore/SettleCoreWorkbench";

const PAGE_URL = "https://naufalananta.org/systems/settlecore/";
const AUTHOR_URL = "https://www.naufalananta.software";

export const metadata: Metadata = {
  title: {
    absolute: "SettleCore — Rust Core Banking Engine | Naufal Ananta",
  },
  description:
    "Interactive Rust/WASM double-entry ledger sandbox, Binary WAL hex inspector, native 9-configuration benchmarks, ADRs, and AI-assisted review log.",
  alternates: {
    canonical: "/systems/settlecore/",
  },
  openGraph: {
    type: "article",
    url: PAGE_URL,
    title: "SettleCore — Rust Double-Entry Core Banking Engine | Naufal Systems Lab",
    description:
      "Deterministic Rust/WASM core banking ledger with fixed-point i128 accounting, 48-byte binary batch WAL (SCFB), gRPC/REST/SSE server, and live browser sandbox.",
  },
};

const settleCoreJsonLd = {
  "@context": "https://schema.org",
  "@graph": [
    {
      "@type": "SoftwareApplication",
      "@id": `${PAGE_URL}#software`,
      name: "SettleCore v2",
      url: PAGE_URL,
      applicationCategory: "DeveloperApplication",
      operatingSystem: "Web, Linux",
      description:
        "Deterministic Rust & WebAssembly double-entry core banking engine with fixed-point i128 accounting, two-phase holds, idempotency fingerprints, and 48B fixed-size binary batch WAL.",
      author: { "@id": `${AUTHOR_URL}/#person` },
      isPartOf: { "@id": "https://naufalananta.org/#website" },
      sameAs: ["https://github.com/NaufalAnantaSE/naufal-lab"],
    },
    {
      "@type": "SoftwareSourceCode",
      "@id": `${PAGE_URL}#source`,
      name: "SettleCore Rust Workspace",
      codeRepository: "https://github.com/NaufalAnantaSE/naufal-lab",
      programmingLanguage: ["Rust", "TypeScript", "WebAssembly"],
      runtimePlatform: "WebAssembly, Linux x86_64",
      author: { "@id": `${AUTHOR_URL}/#person` },
    },
    {
      "@type": "BreadcrumbList",
      itemListElement: [
        {
          "@type": "ListItem",
          position: 1,
          name: "Naufal Systems Lab",
          item: "https://naufalananta.org/",
        },
        {
          "@type": "ListItem",
          position: 2,
          name: "SettleCore",
          item: PAGE_URL,
        },
      ],
    },
  ],
};

export default function SettleCorePage() {
  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: JSON.stringify(settleCoreJsonLd).replace(/</g, "\\u003c"),
        }}
      />
      <SettleCoreWorkbench />
    </>
  );
}
