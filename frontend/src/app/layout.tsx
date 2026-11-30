import type { Metadata, Viewport } from "next";
import Link from "next/link";
import { Bricolage_Grotesque, Inter } from "next/font/google";
import Script from "next/script";
import "./globals.css";
import { AuthProvider } from "@/lib/auth";
import { ThemeProvider } from "@/lib/theme";
import { THEME_BOOTSTRAP_SCRIPT } from "@/lib/themeBootstrap";
import Nav from "@/components/Nav";
import MobileBottomNav from "@/components/MobileBottomNav";
import MusicDock from "@/components/MusicDock";
import PwaRegister from "@/components/PwaRegister";
import PolicyConsent from "@/components/PolicyConsent";
import TaggingChoiceBanner from "@/components/TaggingChoiceBanner";
import MentionPopup from "@/components/MentionPopup";
import PwaExtras from "@/components/PwaExtras";
import CopyGuard from "@/components/CopyGuard";
import { Analytics } from "@vercel/analytics/next";
import VisitCounter from "@/components/VisitCounter";
import VisitorStrip from "@/components/VisitorStrip";
import PhotoWash from "@/components/PhotoWash";
import WelcomeNote from "@/components/WelcomeNote";
import { OutboundClickListener } from "@/components/CountOutboundLink";
import { CardTilt } from "@/components/CardTilt";
import { SITE_URL, SITE_NAME, SITE_TAGLINE, SITE_DESCRIPTION, SITE_KEYWORDS } from "@/lib/seo";

// Type pairing (self-hosted by next/font at build time, no runtime request to Google):
//  - Bricolage Grotesque: characterful display face for headings, with a warm,
//    slightly quirky voice that suits the site's humour.
//  - Inter: calm, very legible UI/body face with tabular numerals and the widest
//    African-orthography coverage of the readable free text faces we tested
//    (Yoruba ẹ ọ ṣ + tone marks, Hausa ɓ ɗ ƙ, Ewe/Akan/Lingala ɛ ɔ ŋ, ǀ ǁ ǂ ǃ clicks,
//    Nguni/Sotho/Shona diacritics, ₦ ₵). Atkinson Hyperlegible Next was rejected
//    because it lacks all of those; Bricolage lacks only ṣ and the hooked/click
//    letters, which fall through to Inter (see the font stack in globals.css).
const display = Bricolage_Grotesque({
  subsets: ["latin", "latin-ext", "vietnamese"],
  variable: "--font-display",
  // optional, and not preloaded: a preloaded file was holding the hero text.
  display: "optional",
  preload: false,
});
const text = Inter({
  subsets: ["latin", "latin-ext", "vietnamese"],
  variable: "--font-text",
  display: "optional",
  preload: false,
});

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: {
    default: `${SITE_NAME} — ${SITE_TAGLINE}`,
    template: `%s · ${SITE_NAME}`,
  },
  description: SITE_DESCRIPTION,
  keywords: SITE_KEYWORDS,
  applicationName: SITE_NAME,
  manifest: "/manifest.webmanifest",
  alternates: { canonical: "/" },
  category: "employment",
  icons: {
    icon: "/icons/icon-192.png",
    apple: "/icons/apple-touch-icon.png",
  },
  appleWebApp: {
    capable: true,
    title: SITE_NAME,
    statusBarStyle: "default",
  },
  openGraph: {
    type: "website",
    url: SITE_URL,
    siteName: SITE_NAME,
    title: `${SITE_NAME} — ${SITE_TAGLINE}`,
    description: SITE_DESCRIPTION,
    locale: "en_ZA",
    images: [
      {
        url: "/og-image.png",
        width: 1200,
        height: 630,
        alt: "Sospana Sonke — born in SADC, built for the world",
      },
    ],
  },
  twitter: {
    card: "summary_large_image",
    title: `${SITE_NAME} — ${SITE_TAGLINE}`,
    description: SITE_DESCRIPTION,
    images: ["/og-image.png"],
  },
  robots: {
    index: true,
    follow: true,
    googleBot: {
      index: true,
      follow: true,
      "max-image-preview": "large",
      "max-snippet": -1,
      "max-video-preview": -1,
    },
  },
  // Opt-out signals for AI training / image datasets (ignored by search engines' indexing).
  other: { robots: "noai, noimageai", copyright: "© 2026 Sospana Sonke. All rights reserved." },
  verification: {
    google: "MyvgoPaRTncHGCuCDG_i2ibqlRPZ02uCdjVLOsrzbcg",
  },
};

export const viewport: Viewport = {
  themeColor: "#067589",
  width: "device-width",
  initialScale: 1,
};

const jsonLd = {
  "@context": "https://schema.org",
  "@graph": [
    {
      "@type": "Organization",
      "@id": `${SITE_URL}/#organization`,
      name: SITE_NAME,
      url: SITE_URL,
      logo: `${SITE_URL}/logo-full.png`,
      description: SITE_DESCRIPTION,
      areaServed: "Africa, Oceania, Europe, South America, North America and Asia. First made for the SADC region.",
    },
    {
      // SearchAction points at /jobs, which is public. /companies still requires
      // sign-in, so it is not the target.
      "@type": "WebSite",
      "@id": `${SITE_URL}/#website`,
      name: SITE_NAME,
      url: SITE_URL,
      description: SITE_DESCRIPTION,
      publisher: { "@id": `${SITE_URL}/#organization` },
      inLanguage: "en",
      potentialAction: {
        "@type": "SearchAction",
        target: {
          "@type": "EntryPoint",
          urlTemplate: `${SITE_URL}/jobs?q={search_term_string}`,
        },
        "query-input": "required name=search_term_string",
      },
    },
  ],
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${display.variable} ${text.variable}`}>
      <head>
        <Script id="ss-theme-bootstrap" strategy="beforeInteractive">
          {THEME_BOOTSTRAP_SCRIPT}
        </Script>
      </head>
      <body>
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }}
        />
        <PwaRegister />
        <CopyGuard />
        <OutboundClickListener />
        <CardTilt />
        <VisitCounter />
        <Analytics />
        <a
          href="#main-content"
          className="sr-only focus-visible:not-sr-only focus-visible:fixed focus-visible:left-4 focus-visible:top-4 focus-visible:z-50 focus-visible:rounded-md focus-visible:bg-navy focus-visible:px-4 focus-visible:py-2 focus-visible:text-white"
        >
          Skip to main content
        </a>
        <ThemeProvider>
          <AuthProvider>
            <VisitorStrip />
            <Nav />
            <MusicDock />
            <main id="main-content" className="relative z-0 mx-auto max-w-6xl px-4 py-6 pb-24 md:pb-6">
              <PhotoWash />
              {children}
              <WelcomeNote />
            </main>
            <footer className="mx-auto max-w-6xl px-4 pb-28 pt-8 md:pb-12">
              <div
                className="mx-auto max-w-2xl rounded-2xl border border-ss-tech/30 bg-ss-surface/60 px-5 py-4 text-center backdrop-blur-sm"
                style={{ boxShadow: "0 0 34px var(--ss-tech-glow)" }}
              >
                <p className="text-sm font-semibold leading-relaxed sm:text-base">
                  <span className="text-xl align-middle">🐢💨</span>{" "}
                  <span className="animate-gradient-text bg-gradient-to-r from-[#05606F] via-[#6b4700] to-[#5b3fd6] bg-clip-text font-extrabold text-transparent dark:from-[#22d3ee] dark:via-[#FCC033] dark:to-[#a78bfa]">
                    Our server rides the free tier
                  </span>{" "}
                  — so it can be a little slow to wake up, and we&apos;re actively speeding it up. We keep Sospana Sonke{" "}
                  <span className="font-extrabold text-ss-primary" style={{ textShadow: "0 0 18px var(--ss-primary-glow)" }}>free for everyone</span>, always. 💛
                </p>
              </div>
              <p className="mx-auto mt-4 max-w-2xl text-center text-xs leading-relaxed text-ss-muted">
                Organisation names and logos belong to their owners; listing them does not imply
                partnership or endorsement.{" "}
                <a href="/opportunities-today" className="underline hover:text-ss-text">Opportunities today</a>
                {" · "}
                <a href="/reviews" className="underline hover:text-ss-text">Reviews</a>
                {" · "}
                <a href="/recent-posts" className="underline hover:text-ss-text">Recently posted</a>
                {" · "}
                <a href="/data" className="underline hover:text-ss-text">Labour data</a>
                {" · "}
                <a href="/feed.xml" className="underline hover:text-ss-text">New roles feed</a>
                {" · "}
                <a href="/for-organisations" className="underline hover:text-ss-text">For organisations</a>
                {" · "}
                <a href="/ranking" className="underline hover:text-ss-text">Ranking</a>
                {" · "}
                <a href="/status" className="underline hover:text-ss-text">Status</a>
                {" · "}
                <Link href="/music" className="underline hover:text-ss-text">Music</Link>
                {" · "}
                <a href="/game/play.html" className="underline hover:text-ss-text">🎮 Play game</a>
                {" · "}
                <a href="/hustle-run" className="underline hover:text-ss-text">Get the game on Android</a>
                {" · "}
                <a href="https://whatsapp.com/channel/0029VbDRxdBFy72Keo1GCv11" target="_blank" rel="noopener noreferrer" className="underline hover:text-ss-text">WhatsApp channel</a>
                {" · "}
                <a href="/privacy" className="underline hover:text-ss-text">Privacy</a>
                {" · "}
                <a href="/terms" className="underline hover:text-ss-text">Terms</a>
              </p>
              <div className="mx-auto mt-6 flex max-w-2xl flex-col items-center gap-3 text-center">
                <a
                  href="https://whatsapp.com/channel/0029VbDRxdBFy72Keo1GCv11"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-2 rounded-full bg-[#25D366] px-5 py-2.5 text-sm font-bold text-[#1F2328] shadow-md transition-colors hover:bg-[#1EBE5A] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1F2328] motion-reduce:transition-none"
                >
                  <span aria-hidden="true">💬</span> Join our WhatsApp channel
                </a>
                <p className="text-sm font-bold uppercase tracking-[0.12em] text-[#7A5200]">
                  Informed citizens. Transparent development. A stronger South Africa.
                </p>
              </div>
              <p className="mx-auto mt-3 max-w-2xl text-center text-xs leading-relaxed text-ss-muted">
                © 2026 Sospana Sonke. All rights reserved. Directory compilation protected under the Copyright Act 98 of 1978
                (South Africa). Sospana Sonke™
              </p>
            </footer>
            <PwaExtras />
            <MobileBottomNav />
            <PolicyConsent />
            <TaggingChoiceBanner />
            <MentionPopup />
          </AuthProvider>
        </ThemeProvider>
      </body>
    </html>
  );
}
