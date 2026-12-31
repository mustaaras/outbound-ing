import { CHANGELOG_ENTRIES } from "@/lib/changelog";
import { FAQ_CATEGORIES, FEATURED_FAQ_ITEMS } from "@/lib/faq";
import { PLANS } from "@/lib/plans";

function resolveSiteUrl(): string {
  const raw = process.env.NEXT_PUBLIC_APP_URL?.trim();
  if (raw && !raw.includes("localhost") && !raw.includes("127.0.0.1")) {
    return raw.replace(/\/+$/, "");
  }
  return "https://outbound.ing";
}

export const SITE_URL = resolveSiteUrl();
export const SITE_NAME = "outbound.ing";
export const COMPANY_NAME = "HttpsLabs LLC";
export const SUPPORT_EMAIL = "support@outbound.ing";

export const SITE_DESCRIPTION =
  "Autonomous domain outbound software operated by HttpsLabs LLC. Import or sync domains from Afternic and Spaceship SellerHub, discover real end-user buyers across 8 live sources, verify emails, and send paced 1-to-1 outreach from your own mailbox with 0% sales commission.";

export const DISCOVERY_SCOPES = [
  "Exact TLD & Domain Variants",
  "SSL & Live Web Scans",
  "Developer & Package Registries",
  "Startup Launches & Funded Cohorts",
  "App Store & Podcast Directories",
  "Software & Extension Marketplaces",
  "Local Businesses & Funding Filings",
  "Web Search & Corporate Registries",
];

export const PIPELINE_STEPS = [
  {
    name: "Sync Portfolio",
    detail:
      "Bulk paste CSV/TXT or pull active listings straight from Afternic v3 and Spaceship SellerHub with asking prices.",
  },
  {
    name: "8-Scope Discovery",
    detail:
      "Scans 20+ live sources across 8 discovery scopes: exact TLD and domain variants, SSL and live web scans, developer and package registries, startup launches and funded cohorts, app store and podcast directories, software and extension marketplaces, local businesses and funding filings, and web search and corporate registries.",
  },
  {
    name: "Verify Emails",
    detail:
      "Runs syntax, disposable, trap, and MX validation with automatic candidate fallback before queueing sends.",
  },
  {
    name: "AI Personalization",
    detail:
      "Writes plain-text 1-to-1 owner pitches tailored to each prospect's live website and product in your chosen playbook.",
  },
  {
    name: "Send & Track Replies",
    detail:
      "Sends from your own AES-256-GCM encrypted SMTP mailbox with 3+ minute randomized pacing and read-only IMAP reply/bounce detection.",
  },
];

/**
 * Safely serialize JSON-LD for embedding inside a <script> tag.
 */
export function safeJsonLd(data: unknown): string {
  return JSON.stringify(data).replace(/</g, "\\u003c");
}

function faqEntities(items: { question: string; answer: string[] }[]) {
  return items.map((item) => ({
    "@type": "Question",
    name: item.question,
    acceptedAnswer: {
      "@type": "Answer",
      text: item.answer.join(" "),
    },
  }));
}

export function buildHomeJsonLd() {
  const organizationId = `${SITE_URL}/#organization`;
  const websiteId = `${SITE_URL}/#website`;

  return {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "Organization",
        "@id": organizationId,
        name: COMPANY_NAME,
        alternateName: SITE_NAME,
        url: SITE_URL,
        logo: `${SITE_URL}/logo.png`,
        email: SUPPORT_EMAIL,
      },
      {
        "@type": "WebSite",
        "@id": websiteId,
        name: SITE_NAME,
        url: SITE_URL,
        description: SITE_DESCRIPTION,
        publisher: { "@id": organizationId },
      },
      {
        "@type": "SoftwareApplication",
        "@id": `${SITE_URL}/#app`,
        name: SITE_NAME,
        url: SITE_URL,
        applicationCategory: "BusinessApplication",
        operatingSystem: "Web",
        description: SITE_DESCRIPTION,
        publisher: { "@id": organizationId },
        featureList: [
          "Unlimited portfolio domains on every plan",
          "Afternic v3 & Spaceship SellerHub API portfolio sync",
          "8-scope live end-user buyer discovery",
          "MX, disposable, trap & fallback email verification",
          "Personalized plain-text 1-to-1 AI outreach pitches",
          "24/7 Portfolio Autopilot with queue priority rules",
          "Per-mailbox pacing (10-minute minimum gap + randomized jitter)",
          "Read-only IMAP reply & bounce detection",
          "AES-256-GCM encrypted credentials",
          "Weekly Campaign Dispatch report",
          "0% commission on domain sales",
        ],
        offers: Object.values(PLANS).map((plan) => ({
          "@type": "Offer",
          name: `${SITE_NAME} ${plan.name}`,
          description: plan.description,
          price: String(plan.priceMonthly),
          priceCurrency: "USD",
          url: `${SITE_URL}/#pricing`,
          ...(plan.priceMonthly > 0
            ? {
                priceSpecification: {
                  "@type": "UnitPriceSpecification",
                  price: String(plan.priceMonthly),
                  priceCurrency: "USD",
                  billingDuration: 1,
                  unitCode: "MON",
                },
              }
            : {}),
        })),
      },
      {
        "@type": "FAQPage",
        "@id": `${SITE_URL}/#faq`,
        mainEntity: faqEntities(FEATURED_FAQ_ITEMS),
      },
    ],
  };
}

export function buildFaqJsonLd() {
  const allItems = FAQ_CATEGORIES.flatMap((cat) => cat.items);

  return {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "BreadcrumbList",
        itemListElement: [
          {
            "@type": "ListItem",
            position: 1,
            name: "Home",
            item: SITE_URL,
          },
          {
            "@type": "ListItem",
            position: 2,
            name: "FAQ",
            item: `${SITE_URL}/faq`,
          },
        ],
      },
      {
        "@type": "FAQPage",
        mainEntity: faqEntities(allItems),
      },
    ],
  };
}

export function buildChangelogJsonLd() {
  return {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "BreadcrumbList",
        itemListElement: [
          {
            "@type": "ListItem",
            position: 1,
            name: "Home",
            item: SITE_URL,
          },
          {
            "@type": "ListItem",
            position: 2,
            name: "Changelog",
            item: `${SITE_URL}/changelog`,
          },
        ],
      },
      {
        "@type": "CollectionPage",
        name: `${SITE_NAME} Changelog`,
        description:
          "Product updates, improvements, and release notes for outbound.ing.",
        url: `${SITE_URL}/changelog`,
        isPartOf: {
          "@type": "WebSite",
          name: SITE_NAME,
          url: SITE_URL,
        },
      },
    ],
  };
}

function buildPricingMarkdownTable(): string {
  const header =
    "| Plan | Price | Mailboxes | Max per Mailbox | Total Daily Cap | Active Campaigns | Prospects / Round | Portfolio Domains | Drafting & Autopilot | API Sync |";
  const divider =
    "| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |";
  const rows = Object.values(PLANS).map((plan) => {
    const price = plan.priceMonthly === 0 ? "$0/mo" : `$${plan.priceMonthly}/mo`;
    const domains = plan.maxDomains === null ? "Unlimited" : String(plan.maxDomains);
    const prospects =
      plan.maxDiscoveryRounds > 1
        ? `${plan.maxProspectsPerCampaign} × ${plan.maxDiscoveryRounds} rounds`
        : `${plan.maxProspectsPerCampaign} (R1)`;
    const drafting = plan.aiEnabled
      ? `AI + Autopilot (R1–${plan.maxDiscoveryRounds})`
      : `Smart + Autopilot (R${plan.maxDiscoveryRounds})`;
    const sync = plan.marketplaceSyncEnabled
      ? "Afternic & Spaceship"
      : "Manual / CSV";
    return `| ${plan.name} | ${price} | ${plan.maxMailboxes} | ${plan.maxPerMailboxDailyCap}/day | ${plan.dailySendCap}/day | ${plan.maxActiveCampaigns} | ${prospects} | ${domains} | ${drafting} | ${sync} |`;
  });
  return [header, divider, ...rows].join("\n");
}

export function buildLlmsTxt(): string {
  const pipelineLines = PIPELINE_STEPS.map(
    (step) => `- **${step.name}:** ${step.detail}`
  ).join("\n");
  const scopeLines = DISCOVERY_SCOPES.map((s) => `- ${s}`).join("\n");

  return `# ${SITE_NAME}

> Autonomous domain outbound software operated by ${COMPANY_NAME}. Helps domain investors and brokers discover qualified end-user buyers, verify emails, generate tailored 1-to-1 pitches, and send safely paced outreach from their own connected mailboxes — with 0% sales commission.

## Core Pipeline
${pipelineLines}

## 8 Live Discovery Scopes
${scopeLines}

## Pricing & Limits (0% Commission on Sales)
${buildPricingMarkdownTable()}

## Security & Deliverability
- **Credential Encryption:** SMTP/IMAP passwords and Afternic/Spaceship API keys are encrypted at rest with AES-256-GCM.
- **Read-Only IMAP Sync:** Reply and bounce detection uses strictly read-only IMAP (\`EXAMINE\` + \`BODY.PEEK\`).
- **Human-Like Send Pacing:** Mandatory 10-minute minimum delay per mailbox plus 30–120 seconds of randomized jitter (configurable up to 60 minutes).
- **High-Volume Warning:** Setting a mailbox or Autopilot cap above 80 emails/day requires explicit risk acknowledgment.
- **Deliverability Transparency:** Inbox vs. spam placement depends on sender reputation, DNS authentication (SPF, DKIM, DMARC), provider rules, and recipient filters.

## Key Links
- [Home & Pricing](${SITE_URL}/): Overview, pipeline, features, and pricing plans.
- [Full Knowledge Base (llms-full.txt)](${SITE_URL}/llms-full.txt): Detailed plans, every FAQ answer, and release changelog in Markdown.
- [FAQ](${SITE_URL}/faq): Detailed answers on discovery, Autopilot, marketplace sync, pacing, deliverability, and billing.
- [Changelog](${SITE_URL}/changelog): Public product release notes and updates.
- [Terms of Service](${SITE_URL}/terms): Acceptable use, send pacing, deliverability disclaimer, and operator info (${COMPANY_NAME}).
- [Privacy Policy](${SITE_URL}/privacy): Data handling, AES-256-GCM encryption, and deletion requests.
- Contact: ${SUPPORT_EMAIL}
`;
}

export function buildLlmsFullTxt(): string {
  const planDetails = Object.values(PLANS)
    .map((plan) => {
      const price = plan.priceMonthly === 0 ? "$0/mo" : `$${plan.priceMonthly}/mo`;
      const features = plan.features.map((f) => `- ${f}`).join("\n");
      return `### ${plan.name} (${price})\n${plan.description}\n${features}`;
    })
    .join("\n\n");

  const faqMarkdown = FAQ_CATEGORIES.map((cat) => {
    const qa = cat.items
      .map((item) => `#### ${item.question}\n${item.answer.join("\n\n")}`)
      .join("\n\n");
    return `### ${cat.title}\n${cat.description}\n\n${qa}`;
  }).join("\n\n");

  const changelogMarkdown = CHANGELOG_ENTRIES.map((entry) => {
    const changes = entry.changes
      .map((c) => `- **[${c.tag}]** ${c.text}`)
      .join("\n");
    return `### ${entry.version} — ${entry.title} (${entry.date})\n${entry.summary}\n${changes}`;
  }).join("\n\n");

  return `${buildLlmsTxt()}

---

## Detailed Plan Features

${planDetails}

---

## Complete FAQ

${faqMarkdown}

---

## Public Changelog

${changelogMarkdown}
`;
}
