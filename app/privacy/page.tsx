import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { BrandLogo } from "@/components/brand-logo";
import { DynamicBackground } from "@/components/dynamic-background";
import { ThemeToggle } from "@/components/theme-toggle";

export const metadata: Metadata = {
  title: "Privacy Policy",
  description:
    "Privacy Policy for outbound.ing, operated by HttpsLabs LLC — data collection, AES-256-GCM encryption, read-only IMAP access, and deletion requests.",
  alternates: {
    canonical: "/privacy",
  },
};

export default function PrivacyPage() {
  return (
    <div className="relative isolate min-h-screen bg-zinc-50 text-zinc-900 dark:bg-[#09090b] dark:text-zinc-100">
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
          Privacy Policy
        </h1>
        <p className="mt-2 text-xs text-zinc-500">Last updated: December 2026</p>

        <div className="mt-8 space-y-6 text-sm leading-relaxed text-zinc-600 dark:text-zinc-300">
          <section>
            <h2 className="text-base font-semibold text-zinc-900 dark:text-white">
              1. Information We Collect
            </h2>
            <p className="mt-2">
              This Privacy Policy describes how HttpsLabs LLC (&ldquo;we&rdquo;, &ldquo;us&rdquo;, &ldquo;our&rdquo;), operator of outbound.ing, collects and handles your information. We collect your account name, email address, authentication data (or Google OAuth profile email/name), portfolio domains you add or sync, campaign settings, and suppression lists.
            </p>
          </section>
          <section>
            <h2 className="text-base font-semibold text-zinc-900 dark:text-white">
              2. Encrypted Credentials & IMAP Access
            </h2>
            <p className="mt-2">
              SMTP/IMAP passwords and Afternic/Spaceship API keys are encrypted at rest using AES-256-GCM. Our IMAP bounce and reply sync operates strictly in read-only mode (<code>EXAMINE</code> + <code>BODY.PEEK</code>) and never modifies, deletes, or marks your emails as read.
            </p>
          </section>
          <section>
            <h2 className="text-base font-semibold text-zinc-900 dark:text-white">
              3. Third-Party Services
            </h2>
            <p className="mt-2">
              We use Brevo for transactional emails (welcome, password reset, billing, reply alerts, and optional weekly campaign dispatches), Stripe for subscription billing, Cloudflare Turnstile for bot protection, Cloudflare Web Analytics for privacy-first, cookieless traffic measurement, and configured LLM providers to generate outreach drafts. We never sell your personal data or domain portfolio.
            </p>
          </section>
          <section>
            <h2 className="text-base font-semibold text-zinc-900 dark:text-white">
              4. Cookies &amp; Analytics
            </h2>
            <p className="mt-2">
              outbound.ing uses only strictly necessary cookies and local browser storage required to operate the service: authentication session and CSRF protection cookies, Cloudflare Turnstile bot protection, and your light/dark theme preference. For traffic measurement, we use Cloudflare Web Analytics, which operates without cookies or cross-site tracking to provide aggregated visit statistics. We do not use advertising pixels, cross-site tracking cookies, or third-party analytics cookies.
            </p>
          </section>
          <section>
            <h2 className="text-base font-semibold text-zinc-900 dark:text-white">
              5. Data Deletion &amp; Contact
            </h2>
            <p className="mt-2">
              You may disconnect mailboxes, remove API keys, or delete campaigns at any time inside your dashboard. To request full account deletion or exercise privacy rights, contact HttpsLabs LLC at{" "}
              <a
                href="mailto:support@outbound.ing"
                className="text-emerald-600 hover:underline dark:text-emerald-400"
              >
                support@outbound.ing
              </a>
              . For acceptable use, billing, and legal terms, see our{" "}
              <Link
                href="/terms"
                className="text-emerald-600 hover:underline dark:text-emerald-400"
              >
                Terms of Service
              </Link>
              .
            </p>
            <p className="mt-3">
              HttpsLabs LLC<br />
              30 N Gould St Ste R<br />
              Sheridan, WY 82801, USA
            </p>
          </section>
        </div>
      </main>
    </div>
  );
}
