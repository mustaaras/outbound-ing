import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft, Mail } from "lucide-react";
import { BrandLogo } from "@/components/brand-logo";
import { DynamicBackground } from "@/components/dynamic-background";
import { FaqAccordion } from "@/components/faq-accordion";
import { ThemeToggle } from "@/components/theme-toggle";
import { FAQ_CATEGORIES } from "@/lib/faq";
import { buildFaqJsonLd, safeJsonLd } from "@/lib/seo";

export const metadata: Metadata = {
  title: "FAQ — Domain Outbound, Autopilot & Deliverability",
  description:
    "Answers to common questions about outbound.ing buyer discovery, 24/7 Portfolio Autopilot, Afternic & Spaceship SellerHub sync, per-mailbox send pacing, deliverability, security, and pricing.",
  alternates: {
    canonical: "/faq",
  },
  openGraph: {
    title: "FAQ — Domain Outbound, Autopilot & Deliverability | outbound.ing",
    description:
      "Answers to common questions about outbound.ing buyer discovery, 24/7 Portfolio Autopilot, Afternic & Spaceship SellerHub sync, per-mailbox send pacing, deliverability, security, and pricing.",
    url: "/faq",
  },
};

export default function FaqPage() {
  return (
    <div className="relative isolate min-h-screen bg-zinc-50 text-zinc-900 dark:bg-[#09090b] dark:text-zinc-100">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: safeJsonLd(buildFaqJsonLd()) }}
      />
      <DynamicBackground variant="subtle" />
      <header className="sticky top-0 z-30 border-b border-zinc-200 bg-white/85 backdrop-blur dark:border-white/10 dark:bg-[#09090b]/85">
        <div className="mx-auto flex h-16 max-w-4xl items-center justify-between px-4 sm:px-6">
          <Link href="/">
            <BrandLogo size="sm" />
          </Link>
          <ThemeToggle />
        </div>
      </header>

      <main className="relative z-10 mx-auto max-w-3xl px-4 py-12 sm:px-6">
        <Link
          href="/"
          className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-600 hover:underline dark:text-emerald-400"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Back to home
        </Link>

        <h1 className="mt-6 text-3xl font-bold tracking-tight text-zinc-900 dark:text-white">
          Frequently Asked Questions
        </h1>
        <p className="mt-2 text-sm text-zinc-600 dark:text-zinc-400">
          Everything you need to know about how buyer discovery, per-mailbox send
          pacing, daily caps, deliverability, and billing work on outbound.ing.
        </p>

        <nav
          aria-label="FAQ categories"
          className="mt-6 flex flex-wrap gap-2"
        >
          {FAQ_CATEGORIES.map((cat) => (
            <a
              key={cat.id}
              href={`#${cat.id}`}
              className="rounded-full border border-zinc-200 bg-white px-3.5 py-1.5 text-xs font-medium text-zinc-700 transition hover:border-emerald-500/40 hover:text-emerald-600 dark:border-white/10 dark:bg-[#111115] dark:text-zinc-300 dark:hover:text-emerald-400"
            >
              {cat.title}
            </a>
          ))}
        </nav>

        <div className="mt-10 space-y-10">
          {FAQ_CATEGORIES.map((cat) => (
            <section key={cat.id} id={cat.id} className="scroll-mt-24">
              <h2 className="text-lg font-semibold text-zinc-900 dark:text-white">
                {cat.title}
              </h2>
              <p className="mt-1 text-xs text-zinc-500 dark:text-zinc-400">
                {cat.description}
              </p>
              <div className="mt-4">
                <FaqAccordion
                  items={cat.items}
                  defaultOpenId={
                    cat.id === "how-it-works" ? cat.items[0]?.id : undefined
                  }
                />
              </div>
            </section>
          ))}
        </div>

        <div className="mt-12 rounded-2xl border border-zinc-200 bg-white p-6 dark:border-white/10 dark:bg-[#111115]">
          <div className="flex flex-col items-start justify-between gap-4 sm:flex-row sm:items-center">
            <div>
              <h3 className="text-sm font-semibold text-zinc-900 dark:text-white">
                Still have a question?
              </h3>
              <p className="mt-1 text-xs text-zinc-600 dark:text-zinc-400">
                Read our{" "}
                <Link
                  href="/terms"
                  className="text-emerald-600 hover:underline dark:text-emerald-400"
                >
                  Terms of Service
                </Link>{" "}
                or reach out directly.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <a
                href="mailto:support@outbound.ing"
                className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-200 bg-zinc-50 px-3.5 py-2 text-xs font-medium text-zinc-700 hover:bg-zinc-100 dark:border-white/10 dark:bg-white/5 dark:text-zinc-200 dark:hover:bg-white/10"
              >
                <Mail className="h-3.5 w-3.5" />
                support@outbound.ing
              </a>
              <Link
                href="/signup"
                className="inline-flex items-center rounded-lg bg-emerald-500 px-3.5 py-2 text-xs font-semibold text-zinc-950 hover:bg-emerald-400"
              >
                Get started free
              </Link>
            </div>
          </div>
        </div>
      </main>
    </div>
  );
}
