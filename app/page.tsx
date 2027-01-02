import type { Metadata } from "next";
import Link from "next/link";
import {
  ArrowRight,
  Check,
  LayoutDashboard,
} from "lucide-react";
import { auth } from "@/auth";
import { BrandLogo } from "@/components/brand-logo";
import { DynamicBackground } from "@/components/dynamic-background";
import { FaqAccordion } from "@/components/faq-accordion";
import { HeroOutboundPreview } from "@/components/hero-outbound-preview";
import {
  AfternicFeedIcon,
  AutopilotOrbIcon,
  DraftPenIcon,
  EncryptedVaultIcon,
  EnvelopeVerifyIcon,
  MailboxGaugeIcon,
  OutboundTrackIcon,
  PacingCadenceIcon,
  ParallelQueueIcon,
  PortfolioSyncIcon,
  RadarScopeIcon,
  SpaceshipLinkIcon,
} from "@/components/icons/outbound-icons";
import { ThemeToggle } from "@/components/theme-toggle";
import { FEATURED_FAQ_ITEMS, TOTAL_FAQ_COUNT } from "@/lib/faq";
import { PLANS } from "@/lib/plans";
import { buildHomeJsonLd, safeJsonLd } from "@/lib/seo";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  alternates: {
    canonical: "/",
  },
};

const PIPELINE = [
  {
    title: "Sync Portfolio",
    desc: "Bulk paste CSV/TXT or pull active listings straight from Afternic v3 & Spaceship SellerHub.",
    icon: PortfolioSyncIcon,
  },
  {
    title: "8-Scope Discovery",
    desc: "Scans 20+ live sources across 8 scopes: TLDs, SSL scans, funded startups, funding filings, apps, directories & web.",
    icon: RadarScopeIcon,
  },
  {
    title: "Verify Emails",
    desc: "MX, disposable, trap & mailbox verification with automatic candidate fallback to stop bounces.",
    icon: EnvelopeVerifyIcon,
  },
  {
    title: "AI Personalization",
    desc: "Writes plain-text 1-to-1 owner pitches tailored to each prospect's live site and product.",
    icon: DraftPenIcon,
  },
  {
    title: "Send & Track Replies",
    desc: "Sends from your own encrypted SMTP mailbox with read-only IMAP reply/bounce detection.",
    icon: OutboundTrackIcon,
  },
];

const SCOPES = [
  "Exact TLD & Domain Variants",
  "SSL & Live Web Scans",
  "Developer & Package Registries",
  "Startup Launches & Funded Cohorts",
  "App Store & Podcast Directories",
  "Software & Extension Marketplaces",
  "Local Businesses & Funding Filings",
  "Web Search & Corporate Registries",
];

export default async function LandingPage() {
  const session = await auth();
  const isSignedIn = Boolean(session?.user?.email);
  const planList = Object.values(PLANS);

  return (
    <div className="relative isolate min-h-screen overflow-x-clip bg-zinc-50 text-zinc-900 dark:bg-[#09090b] dark:text-zinc-100">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: safeJsonLd(buildHomeJsonLd()) }}
      />
      <DynamicBackground variant="hero" />
      {/* Header */}
      <header className="sticky top-0 z-40 border-b border-zinc-200 bg-white/85 backdrop-blur dark:border-white/10 dark:bg-[#09090b]/85">
        <div className="mx-auto flex h-14 max-w-6xl items-center justify-between gap-2 px-3 sm:h-16 sm:px-6">
          <Link href="/" className="origin-left scale-90 sm:scale-100">
            <BrandLogo />
          </Link>
          <nav className="hidden items-center gap-7 text-sm text-zinc-600 md:flex dark:text-zinc-400">
            <a href="#pipeline" className="hover:text-zinc-900 dark:hover:text-white">
              How it works
            </a>
            <a href="#integrations" className="hover:text-zinc-900 dark:hover:text-white">
              Integrations
            </a>
            <a href="#pricing" className="hover:text-zinc-900 dark:hover:text-white">
              Pricing
            </a>
            <a href="#faq" className="hover:text-zinc-900 dark:hover:text-white">
              FAQ
            </a>
          </nav>
          <div className="flex shrink-0 items-center gap-1.5 sm:gap-2.5">
            {isSignedIn ? (
              <Link
                href="/dashboard"
                className="inline-flex items-center gap-1 whitespace-nowrap rounded-lg bg-emerald-500 px-2.5 py-1 text-[11px] font-normal text-zinc-950 transition hover:bg-emerald-400 sm:px-3 sm:py-1.5 sm:text-xs"
              >
                <LayoutDashboard className="h-3 w-3 sm:h-3.5 sm:w-3.5" />
                Dashboard
              </Link>
            ) : (
              <>
                <Link
                  href="/login"
                  className="whitespace-nowrap rounded-lg px-2 py-1 text-[11px] font-normal text-zinc-700 hover:text-zinc-900 sm:px-2.5 sm:py-1.5 sm:text-xs dark:text-zinc-300 dark:hover:text-white"
                >
                  Sign in
                </Link>
                <Link
                  href="/signup"
                  className="inline-flex items-center gap-1 whitespace-nowrap rounded-lg bg-emerald-500 px-2.5 py-1 text-[11px] font-normal text-zinc-950 transition hover:bg-emerald-400 sm:px-3 sm:py-1.5 sm:text-xs"
                >
                  Start free
                  <ArrowRight className="h-3 w-3 sm:h-3.5 sm:w-3.5" />
                </Link>
              </>
            )}
          </div>
        </div>
      </header>

      {/* Hero */}
      <section className="relative z-10 overflow-hidden border-b border-zinc-200 py-10 sm:py-16 lg:py-20 dark:border-white/10">
        <div className="relative mx-auto grid max-w-6xl items-center gap-8 px-4 sm:gap-10 sm:px-6 lg:grid-cols-12 lg:gap-10">
          <div className="min-w-0 text-center lg:col-span-6 lg:text-left">
            <div className="mb-5 inline-block rounded-none border border-zinc-300 bg-white/80 px-3.5 py-1.5 text-xs font-medium tracking-wide text-zinc-700 backdrop-blur-sm dark:border-white/15 dark:bg-zinc-950/75 dark:text-zinc-200">
              Built for domain investors &amp; brokers
            </div>
            <h1 className="text-3xl font-bold leading-[1.1] tracking-tight text-zinc-900 sm:text-5xl lg:text-[3.25rem] dark:text-white">
              Turn your domain portfolio into direct end-user sales on{" "}
              <span className="bg-gradient-to-r from-emerald-500 to-teal-500 bg-clip-text text-transparent dark:from-emerald-400 dark:to-teal-300">
                autopilot
              </span>
            </h1>
            <p className="mx-auto mt-4 max-w-xl text-base text-zinc-700 sm:mt-5 sm:text-lg lg:mx-0 dark:text-zinc-200">
              Bulk upload your domains or sync straight from{" "}
              <strong className="text-zinc-900 dark:text-white">your marketplaces</strong>. Our
              autonomous engine finds qualified buyers, verifies their email, and
              sends human-sounding outreach from your own mailbox.
            </p>
            <div className="mt-7 flex flex-col items-center justify-center gap-3 sm:mt-8 sm:flex-row lg:justify-start">
              <Link
                href={isSignedIn ? "/dashboard" : "/signup"}
                className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-emerald-500 px-6 py-3.5 text-sm font-semibold text-zinc-950 shadow-lg shadow-emerald-500/20 transition hover:bg-emerald-400 sm:w-auto"
              >
                {isSignedIn ? (
                  <>
                    <LayoutDashboard className="h-4 w-4" />
                    Open Dashboard
                  </>
                ) : (
                  <>
                    Launch your first campaign
                    <ArrowRight className="h-4 w-4" />
                  </>
                )}
              </Link>
              <a
                href="#pipeline"
                className="inline-flex w-full items-center justify-center gap-2 rounded-xl border border-zinc-300 bg-white px-6 py-3.5 text-sm font-medium text-zinc-800 backdrop-blur-md transition hover:bg-zinc-100 sm:w-auto dark:border-white/15 dark:bg-zinc-950/70 dark:text-zinc-100 dark:hover:bg-zinc-900/85"
              >
                See how the engine works
              </a>
            </div>
            <div className="mt-7 flex flex-wrap items-center justify-center gap-x-5 gap-y-2 text-xs text-zinc-600 lg:justify-start dark:text-zinc-300">
              <span className="inline-flex items-center gap-1.5">
                <EncryptedVaultIcon className="h-4 w-4" />
                AES-256-GCM encrypted credentials
              </span>
              <span className="inline-flex items-center gap-1.5">
                <PortfolioSyncIcon className="h-4 w-4" />
                Zero marketplace lock-in
              </span>
              <span className="inline-flex items-center gap-1.5">
                <AutopilotOrbIcon className="h-4 w-4" />
                24/7 background autopilot
              </span>
            </div>
          </div>

          <div className="min-w-0 w-full lg:col-span-6">
            <HeroOutboundPreview />
          </div>
        </div>
      </section>

      {/* Pipeline */}
      <section id="pipeline" className="relative z-10 mx-auto max-w-6xl px-4 py-14 sm:px-6 sm:py-20">
        <div className="mb-10 text-center sm:mb-12">
          <h2 className="text-2xl font-bold tracking-tight text-zinc-900 sm:text-3xl dark:text-white">
            Five-stage autonomous outbound pipeline
          </h2>
          <p className="mt-3 text-sm text-zinc-600 sm:text-base dark:text-zinc-300">
            Set your domains once. Let the worker handle discovery, verification,
            pacing, follow-ups, and reply detection.
          </p>
        </div>
        <div className="grid gap-3.5 sm:gap-4 md:grid-cols-5">
          {PIPELINE.map((item) => {
            const Icon = item.icon;
            return (
              <div
                key={item.title}
                className="rounded-2xl border border-zinc-200 bg-white/92 p-4 shadow-xs backdrop-blur-lg sm:p-5 dark:border-white/10 dark:bg-[#0c0c10]/88 dark:shadow-none"
              >
                <div className="mb-4">
                  <span className="inline-flex h-10 w-10 items-center justify-center rounded-xl border border-zinc-200/90 bg-zinc-50 dark:border-white/10 dark:bg-white/[0.04]">
                    <Icon className="h-6 w-6" />
                  </span>
                </div>
                <h3 className="font-semibold text-zinc-900 dark:text-white">
                  {item.title}
                </h3>
                <p className="mt-2 text-xs leading-relaxed text-zinc-600 dark:text-zinc-400">
                  {item.desc}
                </p>
              </div>
            );
          })}
        </div>

        <div className="mt-8 rounded-2xl border border-zinc-200 bg-white/92 p-4 shadow-xs backdrop-blur-lg sm:mt-10 sm:p-6 dark:border-white/10 dark:bg-[#0c0c10]/88 dark:shadow-none">
          <p className="mb-4 text-xs font-semibold uppercase tracking-wider text-emerald-600 dark:text-emerald-400">
            8 live buyer discovery scopes · 20+ data sources
          </p>
          <div className="flex flex-wrap gap-2">
            {SCOPES.map((scope) => (
              <span
                key={scope}
                className="rounded-full border border-zinc-200 bg-zinc-100 px-3 py-1.5 text-xs text-zinc-700 dark:border-white/10 dark:bg-white/5 dark:text-zinc-300"
              >
                {scope}
              </span>
            ))}
          </div>
        </div>

        <div className="mt-4 grid gap-3.5 sm:mt-6 sm:gap-4 md:grid-cols-3">
          <div className="rounded-2xl border border-zinc-200 bg-white/92 p-4 shadow-xs backdrop-blur-lg sm:p-5 dark:border-white/10 dark:bg-[#0c0c10]/88 dark:shadow-none">
            <div className="mb-3 inline-flex h-10 w-10 items-center justify-center rounded-xl border border-zinc-200/90 bg-zinc-50 dark:border-white/10 dark:bg-white/[0.04]">
              <PacingCadenceIcon className="h-6 w-6" />
            </div>
            <h3 className="text-sm font-semibold text-zinc-900 dark:text-white">
              Human-like Send Pacing
            </h3>
            <p className="mt-1.5 text-xs leading-relaxed text-zinc-600 dark:text-zinc-400">
              Outgoing emails wait at least 10 minutes plus 30–120s of randomized
              jitter between sends per mailbox — never bulk-blasted — to protect
              each mailbox and domain reputation from rate limits and spam
              triggers.
            </p>
          </div>
          <div className="rounded-2xl border border-zinc-200 bg-white/92 p-4 shadow-xs backdrop-blur-lg sm:p-5 dark:border-white/10 dark:bg-[#0c0c10]/88 dark:shadow-none">
            <div className="mb-3 inline-flex h-10 w-10 items-center justify-center rounded-xl border border-zinc-200/90 bg-zinc-50 dark:border-white/10 dark:bg-white/[0.04]">
              <ParallelQueueIcon className="h-6 w-6" />
            </div>
            <h3 className="text-sm font-semibold text-zinc-900 dark:text-white">
              Active Campaigns at Once
            </h3>
            <p className="mt-1.5 text-xs leading-relaxed text-zinc-600 dark:text-zinc-400">
              Each campaign targets one domain. Running multiple active
              campaigns discovers buyers, verifies emails, and prepares AI
              drafts in parallel while outgoing sends share your paced queue.
            </p>
          </div>
          <div className="rounded-2xl border border-zinc-200 bg-white/92 p-4 shadow-xs backdrop-blur-lg sm:p-5 dark:border-white/10 dark:bg-[#0c0c10]/88 dark:shadow-none">
            <div className="mb-3 inline-flex h-10 w-10 items-center justify-center rounded-xl border border-zinc-200/90 bg-zinc-50 dark:border-white/10 dark:bg-white/[0.04]">
              <MailboxGaugeIcon className="h-6 w-6" />
            </div>
            <h3 className="text-sm font-semibold text-zinc-900 dark:text-white">
              Mailboxes &amp; Daily Caps
            </h3>
            <p className="mt-1.5 text-xs leading-relaxed text-zinc-600 dark:text-zinc-400">
              Every mailbox enforces its own daily cap alongside your plan limit.
              Starter supports up to 2 mailboxes (max 50/day each, 100/day
              total). Pro supports up to 5 mailboxes (max 120/day each, 360/day
              total) with risk confirmation required above 80/day per mailbox.
              Inbox vs. spam placement also depends on your mailbox/domain
              history and SPF/DKIM/DMARC setup.
            </p>
          </div>
        </div>
      </section>

      {/* Integrations */}
      <section
        id="integrations"
        className="relative z-10 border-y border-zinc-200 bg-zinc-100/55 py-14 backdrop-blur-[2px] sm:py-20 dark:border-white/10 dark:bg-white/[0.015]"
      >
        <div className="mx-auto grid max-w-6xl gap-4 px-4 sm:gap-6 sm:px-6 md:grid-cols-3">
          <div className="rounded-2xl border border-zinc-200 bg-white/92 p-5 shadow-xs backdrop-blur-lg sm:p-6 dark:border-white/10 dark:bg-[#0c0c10]/88 dark:shadow-none">
            <div className="inline-flex h-11 w-11 items-center justify-center rounded-xl border border-zinc-200/90 bg-zinc-50 dark:border-white/10 dark:bg-white/[0.04]">
              <SpaceshipLinkIcon className="h-7 w-7" />
            </div>
            <h3 className="mt-4 text-lg font-semibold text-zinc-900 dark:text-white">
              Spaceship SellerHub API
            </h3>
            <p className="mt-2 text-sm text-zinc-600 dark:text-zinc-400">
              One-click sync imports every active SellerHub listing with BIN
              prices, min offers, and registrar expiry dates. Sold domains
              auto-pause instantly.
            </p>
          </div>
          <div className="rounded-2xl border border-zinc-200 bg-white/92 p-5 shadow-xs backdrop-blur-lg sm:p-6 dark:border-white/10 dark:bg-[#0c0c10]/88 dark:shadow-none">
            <div className="inline-flex h-11 w-11 items-center justify-center rounded-xl border border-zinc-200/90 bg-zinc-50 dark:border-white/10 dark:bg-white/[0.04]">
              <AfternicFeedIcon className="h-7 w-7" />
            </div>
            <h3 className="mt-4 text-lg font-semibold text-zinc-900 dark:text-white">
              Afternic v3 Portfolio Sync
            </h3>
            <p className="mt-2 text-sm text-zinc-600 dark:text-zinc-400">
              Connect your Afternic API credentials to keep prices, active
              status, and outbound queues automatically synchronized — plus bulk
              CSV/TXT upload.
            </p>
          </div>
          <div className="rounded-2xl border border-zinc-200 bg-white/92 p-5 shadow-xs backdrop-blur-lg sm:p-6 dark:border-white/10 dark:bg-[#0c0c10]/88 dark:shadow-none">
            <div className="inline-flex h-11 w-11 items-center justify-center rounded-xl border border-zinc-200/90 bg-zinc-50 dark:border-white/10 dark:bg-white/[0.04]">
              <EncryptedVaultIcon className="h-7 w-7" />
            </div>
            <h3 className="mt-4 text-lg font-semibold text-zinc-900 dark:text-white">
              Your Own Mailboxes
            </h3>
            <p className="mt-2 text-sm text-zinc-600 dark:text-zinc-400">
              Connect Gmail, Google Workspace, Spacemail, Namecheap, Zoho,
              Fastmail, or custom SMTP with AES-256-GCM encryption. Read-only
              IMAP detects bounces and replies without touching your inbox
              state.
            </p>
          </div>
        </div>
      </section>

      {/* Pricing */}
      <section id="pricing" className="relative z-10 mx-auto max-w-6xl px-4 py-14 sm:px-6 sm:py-20">
        <div className="mb-10 text-center sm:mb-12">
          <h2 className="text-2xl font-bold tracking-tight text-zinc-900 sm:text-3xl dark:text-white">
            Simple, flat pricing
          </h2>
          <p className="mt-3 text-sm text-zinc-600 sm:text-base dark:text-zinc-300">
            Zero sales commissions. Keep 100% of every domain deal you close.
          </p>
        </div>
        <div className="grid gap-4 sm:gap-6 md:grid-cols-3">
          {planList.map((plan) => {
            const featured = plan.id === "starter";
            return (
              <div
                key={plan.id}
                className={`flex flex-col rounded-2xl border p-5 backdrop-blur-lg sm:p-7 ${
                  featured
                    ? "border-emerald-500/50 bg-emerald-50/92 dark:bg-emerald-950/70"
                    : "border-zinc-200 bg-white/92 shadow-xs dark:border-white/10 dark:bg-[#0c0c10]/88 dark:shadow-none"
                }`}
              >
                <div className="flex items-center justify-between">
                  <h3 className="text-lg font-semibold text-zinc-900 dark:text-white">
                    {plan.name}
                  </h3>
                  {featured && (
                    <span className="rounded-full bg-emerald-500 px-2.5 py-0.5 text-[11px] font-semibold text-zinc-950">
                      Popular
                    </span>
                  )}
                </div>
                <div className="mt-4 flex items-baseline gap-1">
                  <span className="text-4xl font-bold text-zinc-900 dark:text-white">
                    ${plan.priceMonthly}
                  </span>
                  <span className="text-sm text-zinc-500 dark:text-zinc-400">
                    /month
                  </span>
                </div>
                <p className="mt-3 text-sm text-zinc-600 dark:text-zinc-400">
                  {plan.description}
                </p>
                <ul className="mt-6 flex-1 space-y-2.5 text-sm text-zinc-700 dark:text-zinc-300">
                  {plan.features.map((feat) => (
                    <li key={feat} className="flex items-start gap-2">
                      <Check className="mt-0.5 h-4 w-4 shrink-0 text-emerald-500 dark:text-emerald-400" />
                      <span>{feat}</span>
                    </li>
                  ))}
                </ul>
                <Link
                  href={isSignedIn ? "/dashboard/billing" : "/signup"}
                  className={`mt-8 inline-flex items-center justify-center rounded-xl px-4 py-3 text-sm font-semibold transition ${
                    featured
                      ? "bg-emerald-500 text-zinc-950 hover:bg-emerald-400"
                      : "border border-zinc-300 bg-zinc-100 text-zinc-900 hover:bg-zinc-200 dark:border-white/15 dark:bg-white/5 dark:text-white dark:hover:bg-white/10"
                  }`}
                >
                  {isSignedIn ? "Manage Plan" : "Get started"}
                </Link>
              </div>
            );
          })}
        </div>
      </section>

      {/* FAQ */}
      <section
        id="faq"
        className="relative z-10 mx-auto max-w-4xl px-4 py-14 sm:px-6 sm:py-20"
      >
        <div className="mb-8 text-center sm:mb-10">
          <h2 className="text-2xl font-bold tracking-tight text-zinc-900 sm:text-3xl dark:text-white">
            Frequently asked questions
          </h2>
          <p className="mt-3 text-sm text-zinc-600 sm:text-base dark:text-zinc-300">
            Clear answers on pacing, deliverability, mailbox caps, and how
            campaigns run.
          </p>
        </div>
        <FaqAccordion
          items={FEATURED_FAQ_ITEMS}
          defaultOpenId={FEATURED_FAQ_ITEMS[0]?.id}
        />
        <div className="mt-6 text-center">
          <Link
            href="/faq"
            className="inline-flex items-center gap-1.5 text-sm font-medium text-emerald-600 hover:underline dark:text-emerald-400"
          >
            Read full FAQ (all {TOTAL_FAQ_COUNT} questions)
            <ArrowRight className="h-3.5 w-3.5" />
          </Link>
        </div>
      </section>

      {/* Footer */}
      <footer className="relative z-10 border-t border-zinc-200 py-10 dark:border-white/10">
        <div className="mx-auto flex max-w-6xl flex-col items-center justify-between gap-4 px-4 text-xs text-zinc-500 sm:flex-row sm:px-6">
          <Link href="/">
            <BrandLogo size="sm" />
          </Link>
          <p>© {new Date().getFullYear()} HttpsLabs LLC · outbound.ing</p>
          <div className="flex flex-wrap items-center justify-center gap-x-5 gap-y-2.5">
            <Link href="/faq" className="hover:text-zinc-900 dark:hover:text-zinc-300">
              FAQ
            </Link>
            <Link href="/changelog" className="hover:text-zinc-900 dark:hover:text-zinc-300">
              Changelog
            </Link>
            <Link href="/terms" className="hover:text-zinc-900 dark:hover:text-zinc-300">
              Terms
            </Link>
            <Link href="/privacy" className="hover:text-zinc-900 dark:hover:text-zinc-300">
              Privacy
            </Link>
            {isSignedIn ? (
              <Link href="/dashboard" className="hover:text-zinc-900 dark:hover:text-zinc-300">
                Dashboard
              </Link>
            ) : (
              <>
                <Link href="/login" className="hover:text-zinc-900 dark:hover:text-zinc-300">
                  Sign in
                </Link>
                <Link href="/signup" className="hover:text-zinc-900 dark:hover:text-zinc-300">
                  Create account
                </Link>
              </>
            )}
            <ThemeToggle />
          </div>
        </div>
      </footer>
    </div>
  );
}
