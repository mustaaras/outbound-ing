import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { BrandLogo } from "@/components/brand-logo";
import { DynamicBackground } from "@/components/dynamic-background";
import { ThemeToggle } from "@/components/theme-toggle";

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
              outbound.ing provides software to help domain owners discover potential end-user buyers and send relevant 1-to-1 outreach from their own connected mailboxes. You are responsible for complying with applicable anti-spam laws (including CAN-SPAM, GDPR, and CASL), honoring opt-out requests immediately, and only contacting prospects about domains you legitimately own or represent.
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
              Free accounts are limited to 5 manual domains and 10 emails/day. Paid plans (Starter and Pro) bill monthly via Stripe and can be cancelled anytime through the Billing Portal. We reserve the right to suspend accounts that engage in abusive sending, phishing, or trademark extortion.
            </p>
          </section>
          <section>
            <h2 className="text-base font-semibold text-zinc-900 dark:text-white">
              4. Disclaimer
            </h2>
            <p className="mt-2">
              outbound.ing is provided &ldquo;as is&rdquo; without warranties of guaranteed domain sales, email deliverability rates, or uninterrupted third-party API availability.
            </p>
          </section>
          <section>
            <h2 className="text-base font-semibold text-zinc-900 dark:text-white">
              5. Contact
            </h2>
            <p className="mt-2">
              Questions about these terms? Email{" "}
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
