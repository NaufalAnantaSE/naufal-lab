import type { Metadata } from "next";
import { IBM_Plex_Sans, JetBrains_Mono, Space_Grotesk } from "next/font/google";
import { LocaleProvider } from "@/components/lab/LocaleProvider";
import "./globals.css";

const spaceGrotesk = Space_Grotesk({
  subsets: ["latin"],
  weight: ["500", "600", "700"],
  variable: "--font-display",
  display: "swap",
});

const ibmPlexSans = IBM_Plex_Sans({
  subsets: ["latin"],
  weight: ["400", "500", "600"],
  variable: "--font-body",
  display: "swap",
});

const jetbrainsMono = JetBrains_Mono({
  subsets: ["latin"],
  weight: ["400", "500", "600"],
  variable: "--font-mono",
  display: "swap",
});

const SITE_URL = "https://naufalananta.org";
const AUTHOR_URL = "https://www.naufalananta.software";

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: {
    default: "Naufal Ananta — Naufal Systems Lab (Rust & WebAssembly)",
    template: "%s | Naufal Ananta — Systems Lab",
  },
  description:
    "Open-source systems engineered by Naufal Ananta in Rust & WebAssembly to be inspected, stress-tested, and broken directly in your browser.",
  keywords: [
    "Naufal Ananta",
    "Naufal Systems Lab",
    "SettleCore",
    "Rust WebAssembly",
    "Double-Entry Core Banking Engine",
    "Binary WAL",
    "Systems Engineering",
  ],
  authors: [{ name: "Naufal Ananta", url: AUTHOR_URL }],
  creator: "Naufal Ananta",
  publisher: "Naufal Ananta",
  alternates: {
    canonical: "/",
  },
  openGraph: {
    type: "website",
    locale: "en_US",
    alternateLocale: ["id_ID"],
    url: `${SITE_URL}/`,
    siteName: "Naufal Systems Lab",
    title: "Naufal Ananta — Naufal Systems Lab (Rust & WebAssembly)",
    description:
      "Open-source systems engineered by Naufal Ananta in Rust & WebAssembly to be inspected, stress-tested, and broken directly in your browser.",
  },
  twitter: {
    card: "summary_large_image",
    title: "Naufal Ananta — Naufal Systems Lab (Rust & WebAssembly)",
    description:
      "Open-source Rust & WebAssembly systems engineering lab by Naufal Ananta.",
  },
  robots: {
    index: true,
    follow: true,
    googleBot: {
      index: true,
      follow: true,
      "max-image-preview": "large",
      "max-snippet": -1,
    },
  },
};

const labJsonLd = {
  "@context": "https://schema.org",
  "@graph": [
    {
      "@type": "WebSite",
      "@id": `${SITE_URL}/#website`,
      url: `${SITE_URL}/`,
      name: "Naufal Systems Lab",
      description:
        "Open-source systems engineered by Naufal Ananta in Rust & WebAssembly to be inspected, stress-tested, and broken directly in your browser.",
      inLanguage: ["en", "id"],
      author: { "@id": `${AUTHOR_URL}/#person` },
      publisher: { "@id": `${AUTHOR_URL}/#person` },
    },
    {
      "@type": "Person",
      "@id": `${AUTHOR_URL}/#person`,
      name: "Naufal Ananta",
      url: AUTHOR_URL,
      sameAs: [
        "https://github.com/NaufalAnantaSE",
        "https://www.linkedin.com/in/naufal-ananta04/",
        "https://dev.to/naufalananta",
        "https://medium.com/@naufalananta",
        "https://stackoverflow.com/users/29962326/naufal-ananta",
        "https://www.youtube.com/@naufalanantase",
        "https://orcid.org/0009-0003-8824-9344",
        "https://scholar.google.com/citations?user=F_XJhagAAAAJ",
        "https://www.crunchbase.com/person/naufal-ananta",
      ],
    },
  ],
};

const themeInitScript = `
(function() {
  try {
    var saved = localStorage.getItem('naufal-lab-theme');
    if (saved === 'dark') {
      document.documentElement.classList.add('dark');
    } else if (!saved && window.matchMedia('(prefers-color-scheme: dark)').matches) {
      document.documentElement.classList.add('dark');
    }
  } catch (e) {}
})();
`;

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="en"
      suppressHydrationWarning
      className={`${spaceGrotesk.variable} ${ibmPlexSans.variable} ${jetbrainsMono.variable} overflow-x-clip`}
    >
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeInitScript }} />
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{
            __html: JSON.stringify(labJsonLd).replace(/</g, "\\u003c"),
          }}
        />
      </head>
      <body className="min-h-screen overflow-x-clip antialiased">
        <LocaleProvider>{children}</LocaleProvider>
      </body>
    </html>
  );
}
