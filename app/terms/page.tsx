import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { BrandLogo } from "@/components/brand-logo";
import { DynamicBackground } from "@/components/dynamic-background";
import { ThemeToggle } from "@/components/theme-toggle";

export const metadata: Metadata = {
  title: "Terms of Service",
  description:
    "Terms of Service for outbound.ing, operated by HttpsLabs LLC — acceptable outbound use, send pacing, deliverability, and billing.",
  alternates: {
    canonical: "/terms",
  },
};

export default function TermsPage() {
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
          Terms of Service
        </h1>
        <p className="mt-2 text-xs text-zinc-500">Last updated: December 2026</p>

        <div className="mt-8 space-y-6 text-sm leading-relaxed text-zinc-600 dark:text-zinc-300">
          <section>
            <h2 className="text-base font-semibold text-zinc-900 dark:text-white">
              1. Acceptable Outbound Use
            </h2>
            <p className="mt-2">
              outbound.ing is operated by HttpsLabs LLC (&ldquo;we&rdquo;, &ldquo;us&rdquo;, &ldquo;our&rdquo;) and provides software to help domain owners discover potential end-user buyers and send relevant 1-to-1 outreach from their own connected mailboxes. You are responsible for complying with applicable anti-spam laws (including CAN-SPAM, GDPR, and CASL), honoring opt-out requests immediately, and only contacting prospects about domains you legitimately own or represent.
            </p>
          </section>
          <section>
            <h2 className="text-base font-semibold text-zinc-900 dark:text-white">
              2. Account & Credentials
            </h2>
            <p className="mt-2">
              You are responsible for maintaining the confidentiality of your account password, SMTP/IMAP App Passwords, and third-party API keys (such as Spaceship and Afternic). We encrypt stored mailbox and marketplace credentials using AES-256-GCM.
            </p>
          </section>
          <section>
            <h2 className="text-base font-semibold text-zinc-900 dark:text-white">
              3. Plans, Limits & Billing
            </h2>
            <p className="mt-2">
              Free accounts include unlimited manual portfolio domains and are limited to 10 emails/day (1 active campaign, 1 mailbox). Paid plans (Starter and Pro) bill monthly via Stripe and can be cancelled anytime through the Billing Portal. We reserve the right to suspend accounts that engage in abusive sending, phishing, or trademark extortion.
            </p>
          </section>
          <section>
            <h2 className="text-base font-semibold text-zinc-900 dark:text-white">
              4. Send Pacing, Mailboxes &amp; Email Deliverability
            </h2>
            <p className="mt-2">
              To help protect your connected mailbox and sending domain, outbound.ing intentionally spaces out outgoing emails per mailbox with a mandatory minimum delay between sends (at least 3 minutes, plus 15&ndash;60 seconds of randomized jitter) rather than sending in rapid bursts. This human-like pacing is designed to lower the risk of email provider rate limits, temporary account restrictions, and automated bulk-sending spam triggers.
            </p>
            <p className="mt-3">
              Each campaign targets one domain. Running multiple active campaigns at once allows discovery, email verification, and AI draft generation to run in parallel, while outgoing sends are paced per mailbox and governed by both your plan&apos;s daily cap and each connected mailbox&apos;s individual daily cap: Free (1 mailbox, up to 10/day), Starter (up to 2 mailboxes, max 50/day each, up to 100/day total), and Pro (up to 5 mailboxes, max 120/day each, up to 360/day total). Higher totals are designed to be distributed across multiple connected mailboxes; if you connect only one mailbox, actual daily output is limited by that mailbox&apos;s cap and your email provider&apos;s sending limits.
            </p>
            <p className="mt-3">
              We cannot guarantee whether any sent email will land in the recipient&apos;s inbox or be routed to spam/junk folders (or blocked by the recipient&apos;s mail server). Deliverability and inbox placement depend largely on factors outside outbound.ing&apos;s control, including your mailbox and domain&apos;s past sending history and reputation (account age, prior bounce rates, spam complaints, warm-up state, and any prior blocklist history), your DNS authentication setup (SPF, DKIM, and DMARC), your email provider&apos;s sending policies, your message content, and each recipient&apos;s individual spam filters.
            </p>
          </section>
          <section>
            <h2 className="text-base font-semibold text-zinc-900 dark:text-white">
              5. Disclaimer
            </h2>
            <p className="mt-2">
              outbound.ing is provided by HttpsLabs LLC &ldquo;as is&rdquo; without warranties of guaranteed domain sales, email deliverability rates, or uninterrupted third-party API availability.
            </p>
          </section>
          <section>
            <h2 className="text-base font-semibold text-zinc-900 dark:text-white">
              6. Contact
            </h2>
            <p className="mt-2">
              Questions about these terms? Contact HttpsLabs LLC at{" "}
              <a
                href="mailto:support@outbound.ing"
                className="text-emerald-600 hover:underline dark:text-emerald-400"
              >
                support@outbound.ing
              </a>
              .
            </p>
          </section>
        </div>
      </main>
    </div>
  );
}
