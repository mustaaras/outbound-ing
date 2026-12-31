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

        <div className="mt-8 space-y-7 text-sm leading-relaxed text-zinc-600 dark:text-zinc-300">
          <section>
            <h2 className="text-base font-semibold text-zinc-900 dark:text-white">
              1. Acceptance of Terms &amp; Eligibility
            </h2>
            <p className="mt-2">
              These Terms of Service (&ldquo;Terms&rdquo;) govern your access to and use of outbound.ing (the &ldquo;Service&rdquo;), operated by HttpsLabs LLC, 30 N Gould St Ste R, Sheridan, WY 82801, USA (&ldquo;we&rdquo;, &ldquo;us&rdquo;, &ldquo;our&rdquo;). By creating an account or using the Service, you agree to be bound by these Terms and our{" "}
              <Link
                href="/privacy"
                className="text-emerald-600 hover:underline dark:text-emerald-400"
              >
                Privacy Policy
              </Link>
              . You must be at least 18 years old and authorized to act on behalf of yourself or the business portfolio you represent.
            </p>
          </section>

          <section>
            <h2 className="text-base font-semibold text-zinc-900 dark:text-white">
              2. The Service &amp; Not a Broker
            </h2>
            <p className="mt-2">
              outbound.ing provides software tools to help domain owners import or sync portfolios, discover potential end-user buyers, verify contact addresses, prepare personalized 1-to-1 outreach drafts, and send paced emails from their own connected mailboxes. We charge flat subscription fees (or $0/mo on Free) and take 0% commission on domain sales.
            </p>
            <p className="mt-3">
              HttpsLabs LLC is a software provider only &mdash; we are not a domain broker, escrow service, registrar, or legal advisor. You negotiate directly with prospective buyers from your own mailbox, and HttpsLabs LLC is not a party to any offer, negotiation, domain transfer, escrow arrangement, or payment dispute between you and any buyer.
            </p>
          </section>

          <section>
            <h2 className="text-base font-semibold text-zinc-900 dark:text-white">
              3. Account Security &amp; Credentials
            </h2>
            <p className="mt-2">
              You are responsible for maintaining the confidentiality of your account password, SMTP/IMAP App Passwords, and third-party API keys (such as Spaceship SellerHub and Afternic), as well as all activity that occurs under your account. We encrypt stored mailbox and marketplace credentials at rest using AES-256-GCM. Please notify us promptly at{" "}
              <a
                href="mailto:support@outbound.ing"
                className="text-emerald-600 hover:underline dark:text-emerald-400"
              >
                support@outbound.ing
              </a>{" "}
              if you suspect unauthorized access to your account.
            </p>
          </section>

          <section>
            <h2 className="text-base font-semibold text-zinc-900 dark:text-white">
              4. Acceptable Outbound Use, Trademarks &amp; Prohibited Conduct
            </h2>
            <p className="mt-2">
              You are solely responsible for complying with all applicable anti-spam, marketing, and privacy laws (including CAN-SPAM, GDPR, CASL, and local equivalents), honoring opt-out and unsubscribe requests immediately (including maintaining your suppression list), and only contacting prospects regarding domain names you legitimately own or are expressly authorized to represent.
            </p>
            <p className="mt-3">You agree not to use the Service to:</p>
            <ul className="mt-2 list-disc space-y-1.5 pl-5">
              <li>
                Engage in cybersquatting, typosquatting, trademark infringement, or trademark extortion (including violations of UDRP or ACPA).
              </li>
              <li>
                Send phishing, malware, deceptive, harassing, fraudulent, or unsolicited bulk messages unrelated to legitimate domain sales outreach.
              </li>
              <li>
                Impersonate another person or organization, falsify email headers, or pitch domains you do not own or represent.
              </li>
              <li>
                Scrape, export, or resell discovered prospect contact data as a standalone lead database or competing service.
              </li>
              <li>
                Bypass, disable, or attempt to circumvent send-pacing safeguards, daily caps, rate limits, security controls, or billing limits.
              </li>
            </ul>
          </section>

          <section>
            <h2 className="text-base font-semibold text-zinc-900 dark:text-white">
              5. Send Pacing, Mailboxes, High-Volume Override &amp; Deliverability
            </h2>
            <p className="mt-2">
              To help protect your connected mailbox and sending domain, outbound.ing intentionally spaces out outgoing emails per mailbox with a mandatory minimum delay between sends (at least 10 minutes, plus 30&ndash;120 seconds of randomized jitter) rather than sending in rapid bursts. This human-like pacing is designed to lower the risk of email provider rate limits, temporary account restrictions, and automated bulk-sending spam triggers.
            </p>
            <p className="mt-3">
              Each campaign targets one domain. Running multiple active campaigns at once allows discovery, email verification, and draft generation to run in parallel, while outgoing sends are paced per mailbox and governed by both your plan&apos;s daily cap and each connected mailbox&apos;s individual daily cap: Free (1 mailbox, up to 20/day, Smart Drafting &amp; Round 1 Autopilot), Starter (up to 2 mailboxes, max 50/day each, up to 100/day total, AI Drafting), and Pro (up to 5 mailboxes, max 120/day each, up to 360/day total, AI Drafting). Higher totals are designed to be distributed across multiple connected mailboxes; if you connect only one mailbox, actual daily output is limited by that mailbox&apos;s cap and your email provider&apos;s sending limits.
            </p>
            <p className="mt-3">
              <strong>High-volume override (over 80 emails/day):</strong> Pro users may choose to configure a mailbox or Autopilot daily cap above 80 emails/day (up to 120/day per mailbox) only after acknowledging the elevated risk in the dashboard. Sending higher daily volumes increases the likelihood of provider throttling, spam-folder placement, domain or IP blocklisting, and temporary or permanent mailbox suspension. If you choose to exceed 80 emails/day on a mailbox, you do so solely at your own risk.
            </p>
            <p className="mt-3">
              We cannot guarantee whether any sent email will land in the recipient&apos;s inbox or be routed to spam/junk folders (or blocked by the recipient&apos;s mail server). Deliverability and inbox placement depend largely on factors outside outbound.ing&apos;s control, including your mailbox and domain&apos;s past sending history and reputation (account age, prior bounce rates, spam complaints, warm-up state, and any prior blocklist history), your DNS authentication setup (SPF, DKIM, and DMARC), your email provider&apos;s sending policies, your message content, and each recipient&apos;s individual spam filters.
            </p>
          </section>

          <section>
            <h2 className="text-base font-semibold text-zinc-900 dark:text-white">
              6. AI-Generated Content &amp; 24/7 Portfolio Autopilot
            </h2>
            <p className="mt-2">
              The Service lets you choose between <strong>Review Drafts First</strong> (manual inspection and approval before any email sends) and <strong>Auto-Send / Portfolio Autopilot</strong> (continuous hands-free discovery, drafting, and sending). AI-generated pitches and automated prospect matches are produced probabilistically and may occasionally contain inaccuracies, awkward phrasing, or misinterpret a prospect&apos;s website or business.
            </p>
            <p className="mt-3">
              You are solely responsible for reviewing your playbook, custom instructions, excluded patterns, trademark-risk filters, asking prices, and (when using Review Drafts First) each outgoing email before sending. Enabling Auto-Send or 24/7 Portfolio Autopilot means you accept responsibility for the outreach sent on your behalf.
            </p>
          </section>

          <section>
            <h2 className="text-base font-semibold text-zinc-900 dark:text-white">
              7. Plans, Billing, Renewals &amp; Refunds
            </h2>
            <p className="mt-2">
              Free accounts include unlimited manual portfolio domains, Round 1 Portfolio Autopilot with Smart Drafting &amp; Picking, and are limited to 20 emails/day (1 active campaign, 1 mailbox). Paid plans &mdash; Starter ($5/month) and Pro ($12/month) &mdash; add AI-personalized 1-to-1 pitches, custom AI instructions, marketplace API sync, and higher limits, billed monthly in advance via Stripe and automatically renewing each billing cycle until canceled through the Billing Portal in your dashboard.
            </p>
            <p className="mt-3">
              Plan upgrades apply immediately with prorated billing for the remainder of the current cycle. Downgrades and cancellations take effect at the end of your current paid billing period, and you retain access until that date. Except where required by law or in the case of a duplicate or erroneous charge reported to{" "}
              <a
                href="mailto:support@outbound.ing"
                className="text-emerald-600 hover:underline dark:text-emerald-400"
              >
                support@outbound.ing
              </a>
              , subscription fees are non-refundable and we do not issue partial-month credits for unused time. If we change subscription pricing in the future, we will provide at least 30 days&apos; advance notice before the new rate applies to your renewal.
            </p>
          </section>

          <section>
            <h2 className="text-base font-semibold text-zinc-900 dark:text-white">
              8. Third-Party Services &amp; Integrations
            </h2>
            <p className="mt-2">
              outbound.ing interoperates with independent third-party services, including your SMTP/IMAP mail provider (such as Gmail, Outlook, Spacemail, or Namecheap), Afternic, Spaceship SellerHub, Stripe, Brevo, Cloudflare Turnstile, AI model providers, and public discovery sources (such as crt.sh, GitHub, Hacker News, app stores, and web search). We do not control these third parties and are not responsible for their availability, API changes, rate limits, data accuracy, pricing, or actions taken against your email or marketplace accounts.
            </p>
          </section>

          <section>
            <h2 className="text-base font-semibold text-zinc-900 dark:text-white">
              9. Intellectual Property &amp; User Data Ownership
            </h2>
            <p className="mt-2">
              You retain 100% ownership of your portfolio domain lists, asking prices, suppression lists, and custom outreach copy. You grant HttpsLabs LLC a limited, non-exclusive license to process and store this data solely as necessary to provide, maintain, and secure the Service for you. All software, algorithms, interface designs, icons, documentation, and brand marks associated with outbound.ing remain the exclusive property of HttpsLabs LLC.
            </p>
          </section>

          <section>
            <h2 className="text-base font-semibold text-zinc-900 dark:text-white">
              10. Disclaimer, Limitation of Liability &amp; Indemnification
            </h2>
            <p className="mt-2">
              <strong>Disclaimer:</strong> To the maximum extent permitted by law, outbound.ing is provided by HttpsLabs LLC &ldquo;as is&rdquo; and &ldquo;as available&rdquo; without warranties of any kind, whether express or implied, including merchantability, fitness for a particular purpose, guaranteed domain sales, email deliverability rates, or uninterrupted third-party API availability.
            </p>
            <p className="mt-3">
              <strong>Limitation of liability:</strong> To the maximum extent permitted by law, HttpsLabs LLC and its members, employees, and contractors will not be liable for any indirect, incidental, special, consequential, or punitive damages, including lost profits, lost domain sales, reputational harm, or suspended email or marketplace accounts. Our total aggregate liability for any claim arising out of or relating to the Service or these Terms will not exceed the greater of the total fees you paid to us in the 12 months preceding the claim or $100 USD.
            </p>
            <p className="mt-3">
              <strong>Indemnification:</strong> You agree to defend, indemnify, and hold harmless HttpsLabs LLC from and against any third-party claims, damages, fines, liabilities, and reasonable legal fees arising out of your use of the Service, the emails you send (or authorize Autopilot to send), your violation of these Terms or applicable anti-spam/privacy laws, or any trademark, UDRP, ACPA, or domain ownership dispute.
            </p>
          </section>

          <section>
            <h2 className="text-base font-semibold text-zinc-900 dark:text-white">
              11. Suspension, Termination &amp; Changes to Terms
            </h2>
            <p className="mt-2">
              You may disconnect mailboxes, remove API keys, cancel paid subscriptions, or stop using the Service at any time. We reserve the right to suspend or terminate accounts that violate these Terms, trigger abusive sending complaints, initiate fraudulent chargebacks, or create legal or security risk for the platform or other users.
            </p>
            <p className="mt-3">
              We may update these Terms from time to time to reflect new features, plan updates, or legal requirements. When we do, we will revise the &ldquo;Last updated&rdquo; date above. Continuing to use outbound.ing after updated Terms are posted constitutes your acceptance of the revised Terms.
            </p>
          </section>

          <section>
            <h2 className="text-base font-semibold text-zinc-900 dark:text-white">
              12. Governing Law, Disputes &amp; Contact
            </h2>
            <p className="mt-2">
              These Terms are governed by the laws of the State of Wyoming, USA, without regard to conflict-of-law principles. Before initiating any formal legal claim, please contact us at{" "}
              <a
                href="mailto:support@outbound.ing"
                className="text-emerald-600 hover:underline dark:text-emerald-400"
              >
                support@outbound.ing
              </a>{" "}
              so we can try to resolve the issue informally in good faith.
            </p>
            <p className="mt-3">
              HttpsLabs LLC<br />
              30 N Gould St Ste R<br />
              Sheridan, WY 82801, USA<br />
              Email:{" "}
              <a
                href="mailto:support@outbound.ing"
                className="text-emerald-600 hover:underline dark:text-emerald-400"
              >
                support@outbound.ing
              </a>
            </p>
          </section>
        </div>
      </main>
    </div>
  );
}
