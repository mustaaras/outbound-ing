export interface FaqItem {
  id: string;
  question: string;
  answer: string[];
  featured?: boolean;
}

export interface FaqCategory {
  id: string;
  title: string;
  description: string;
  items: FaqItem[];
}

export const FAQ_CATEGORIES: FaqCategory[] = [
  {
    id: "how-it-works",
    title: "How outbound.ing Works",
    description:
      "End-to-end buyer discovery, pitch generation, and campaign controls.",
    items: [
      {
        id: "discovery-and-verification",
        question: "How does outbound.ing find buyers and verify their emails?",
        featured: true,
        answer: [
          "For every domain you launch, the engine scans 20+ live data sources across 8 discovery scopes: exact TLD and domain variants, SSL and live web scans, developer and package registries, startup launches and funded cohorts, app store and podcast directories, software and extension marketplaces, local businesses and funding filings, and web search and corporate registries.",
          "Each discovered contact goes through syntax, disposable-domain, trap, and MX validation (with optional SMTP/API checks and multi-candidate fallback) before anything is queued to send — blocking dead or risky addresses up front to protect your sender reputation.",
        ],
      },
      {
        id: "discovery-range-by-plan",
        question:
          "How many buyers does outbound.ing find per domain on Free vs. Starter & Pro?",
        featured: true,
        answer: [
          "Every plan searches across all 8 live discovery scopes, while paid plans unlock much wider discovery range, deeper rounds, and AI buyer intelligence:",
          "Free ($0/mo): Finds and ranks up to 50 prospect domains per campaign in Round 1 using Smart Picking & Smart Templates (with 24/7 Autopilot and up to 20 emails/day).",
          "Starter ($5/mo) & Pro ($12/mo): Expand discovery range to up to 180 prospects per round across up to 5 non-overlapping discovery rounds (via Find More or automatic Autopilot cycling), plus AI buyer persona analysis, AI relevance filtering, 1-to-1 AI-personalized pitches, and custom AI instructions.",
        ],
      },
      {
        id: "active-campaigns",
        question: "What does \"active campaigns at a time\" mean?",
        featured: true,
        answer: [
          "Each campaign targets one domain. Free allows 1 active campaign at a time, Starter allows 5, and Pro allows 25.",
          "Only campaigns in running status count toward that limit. Paused, completed, or deleted campaigns do not count — so you can run unlimited campaigns over time, just at most 1, 5, or 25 simultaneously. Running multiple active campaigns discovers buyers, verifies emails, and prepares AI drafts in parallel while outgoing sends respect each mailbox's pacing gap and daily cap.",
        ],
      },
      {
        id: "review-vs-autopilot",
        question:
          "Can I review emails before they send, or let them send automatically?",
        answer: [
          "Both. When launching a campaign you can choose Review Drafts First to inspect, edit, skip, or approve every generated email individually (or click Approve All), or choose Auto-send (no review) to queue qualified prospects automatically.",
          "You can also pick an outreach style/playbook on every plan. Starter and Pro unlock AI-personalized 1-to-1 pitches and optional custom AI instructions per campaign or globally inside Autopilot.",
        ],
      },
      {
        id: "portfolio-autopilot",
        question:
          "How does 24/7 Portfolio Autopilot work, and what is the advantage?",
        featured: true,
        answer: [
          "You just push one button and let the ongoing magic run across your portfolio. Once you turn Autopilot on (included on Free, Starter & Pro right from the Campaigns page), outbound.ing continuously works through your active domains hands-free, 24/7 — no need to start a new campaign every morning.",
          "Behind the scenes, Autopilot automatically picks the next eligible domain using your chosen priority order (Soonest Expiring First, Highest Price First, Lowest Price First, or Alphabetical), skips trademark-risk names, custom excluded patterns, and domains below your minimum asking price, runs 8-scope buyer discovery, filters by minimum fit score, verifies emails, writes pitches (Smart Templates on Free, or tailored 1-to-1 AI pitches on Starter & Pro), sends safely paced across your connected mailboxes, follows up if there is no reply, and automatically moves on to the next domain.",
          "The big advantage is consistency at scale: instead of leaving domains sitting idle waiting for manual research and outreach, your whole portfolio gets steady, thoughtful daily outbound — so you only need to step in when interested buyers reply to negotiate and close.",
        ],
      },
    ],
  },
  {
    id: "pacing-deliverability",
    title: "Send Pacing, Mailboxes & Deliverability",
    description:
      "Why emails are spaced out, how daily caps work per mailbox, and what affects inbox placement.",
    items: [
      {
        id: "why-time-gap",
        question: "Why is there a time delay between outgoing emails?",
        featured: true,
        answer: [
          "Every connected mailbox enforces a mandatory minimum gap of 10 minutes between outgoing emails, plus 30–120 seconds of randomized jitter (configurable up to 60 minutes).",
          "Burst-sending dozens of cold emails in seconds triggers provider rate limits, spam filters, and account suspensions. Human-like pacing with randomized intervals keeps each mailbox behaving like a real person sending 1-to-1 emails.",
        ],
      },
      {
        id: "inbox-vs-spam",
        question:
          "Can outbound.ing guarantee my emails land in the inbox instead of spam/junk?",
        featured: true,
        answer: [
          "No. Neither outbound.ing nor any outbound tool can guarantee inbox placement. Whether an email reaches the primary inbox, lands in spam/junk, or is blocked depends heavily on factors outside our control.",
          "The biggest drivers are your mailbox and domain's past sending history and reputation (account age, warm-up state, previous bounce rates, spam complaints, and blocklists), proper DNS authentication (SPF, DKIM, and DMARC), your email provider's policies, your message wording, and each recipient's own spam filters.",
        ],
      },
      {
        id: "plan-mailbox-caps",
        question:
          "How do mailbox counts and daily send limits work on each plan?",
        featured: true,
        answer: [
          "Every plan enforces both a per-mailbox daily cap and an account-wide daily cap, and pacing runs independently per mailbox:",
          "Free ($0/mo): 1 mailbox, max 20 emails/day per mailbox (20/day total, Round 1 Autopilot with Smart Drafting & Picking). Starter ($5/mo): up to 2 mailboxes, max 50/day each (up to 100/day total, AI Drafting & Rounds 1–5). Pro ($12/mo): up to 5 mailboxes, max 120/day each (up to 360/day total, AI Drafting & Rounds 1–5).",
          "When you connect multiple mailboxes, the worker automatically rotates across them and paces each inbox independently — so connecting more warmed mailboxes increases daily volume safely without overloading a single address.",
        ],
      },
      {
        id: "over-80-risk",
        question:
          "What happens if a Pro user sets a daily limit above 80 emails/day per mailbox?",
        featured: true,
        answer: [
          "Free is capped at 20/day and Starter is capped at 50/day per mailbox — both inside safe cold-outreach limits. On Pro, you can raise an individual mailbox cap up to 120/day (or set an Autopilot daily cap averaging above 80/day per active mailbox).",
          "Whenever you select more than 80 emails/day per mailbox (when adding a mailbox, editing an existing mailbox's cap, or saving Autopilot settings), we show a high-volume risk warning and require you to explicitly accept the Terms of Service first. Overriding the recommended 80/day threshold is strictly at your own risk due to heightened chances of spam filtering, rate limits, suspension, and domain reputation damage.",
        ],
      },
      {
        id: "supported-mailboxes",
        question:
          "Which email providers work, and does IMAP sync touch my inbox?",
        answer: [
          "You can connect Gmail, Google Workspace, Outlook/Microsoft 365, Zoho, Fastmail, Spacemail, Namecheap Private Email, or any custom SMTP/IMAP server. For Gmail/Workspace, use a 16-character App Password.",
          "When IMAP sync is enabled, outbound.ing connects strictly in read-only mode (EXAMINE + BODY.PEEK) to detect buyer replies, hard bounces, and opt-outs. It never marks emails as read, moves, edits, or deletes anything in your inbox.",
        ],
      },
    ],
  },
  {
    id: "domains-integrations",
    title: "Domains, Portfolio & Integrations",
    description:
      "Importing your portfolio, marketplace sync, follow-ups, and suppression safeguards.",
    items: [
      {
        id: "marketplace-sync-benefits",
        question:
          "What are the benefits of syncing domains from Afternic or Spaceship SellerHub?",
        featured: true,
        answer: [
          "Live BIN prices ready for outreach on demand: Syncing imports your Buy-It-Now asking prices (and minimum offer prices) straight from Afternic v3 and Spaceship SellerHub, so AI-generated outreach emails can reference accurate asking prices on demand and Autopilot can filter by your minimum domain price — with zero spreadsheet upkeep.",
          "Expiry-aware prioritization: We also pull domain expiration dates, so Autopilot's Soonest Expiring First mode can target domains closest to renewal before you pay renewal fees — or switch to Highest Price First or Lowest Price First anytime.",
          "Automatic sold & delisted protection: When a listing sells or is removed from Afternic or Spaceship SellerHub, syncing automatically marks it delisted and pauses any active campaign so you never accidentally pitch a domain you no longer own.",
          "Zero CSV busywork: New listings and price updates stay synchronized across unlimited portfolio domains in one click.",
        ],
      },
      {
        id: "domain-limits",
        question: "Is there a limit on how many domains I can add?",
        answer: [
          "No. There is no domain count limit on Free, Starter, or Pro — you can add and organize unlimited portfolio domains manually or via CSV/TXT upload.",
          "Afternic v3 and Spaceship SellerHub API sync are unlocked on Starter and Pro plans, also with no domain count cap.",
        ],
      },
      {
        id: "sold-delisted",
        question:
          "What happens if a domain sells or gets delisted while a campaign is running?",
        answer: [
          "On Starter and Pro with Afternic or Spaceship SellerHub connected, marketplace sync marks sold or delisted domains automatically and pauses their active campaigns so you do not keep pitching a domain you no longer own.",
        ],
      },
      {
        id: "followups-optouts",
        question:
          "How do follow-ups, bounces, opt-outs, and cooldowns work?",
        answer: [
          "If a buyer does not reply, outbound.ing can send 1 polite follow-up after your configured delay (default 4 days, from the same mailbox whenever it is under cap and past its send gap). As soon as IMAP detects a reply, follow-ups stop automatically.",
          "Hard bounces and opt-out replies are added to your suppression list so those addresses are never emailed again, and a 30-day cooldown prevents repeatedly emailing the same contact across campaigns.",
        ],
      },
    ],
  },
  {
    id: "security-billing",
    title: "Security, Billing & Commissions",
    description:
      "Zero commission pricing, credential encryption, and subscription management.",
    items: [
      {
        id: "commissions",
        question: "Do you take any commission on domain sales?",
        answer: [
          "Never. outbound.ing charges a flat monthly subscription (or $0/mo on Free). You negotiate directly with buyers from your own mailbox and keep 100% of every domain deal you close.",
        ],
      },
      {
        id: "encryption",
        question: "How are my SMTP passwords and marketplace API keys stored?",
        answer: [
          "Every mailbox password, App Password, and marketplace API key/secret (Spaceship and Afternic) is encrypted at rest using AES-256-GCM before being stored in PostgreSQL and is never exposed back to the browser.",
        ],
      },
      {
        id: "billing-cancel",
        question: "Can I cancel or change my plan anytime?",
        answer: [
          "Yes. Paid plans (Starter at $5/mo and Pro at $12/mo) bill monthly through Stripe and can be upgraded, downgraded, or cancelled anytime from Billing & Settings in your dashboard.",
        ],
      },
    ],
  },
];

export const FEATURED_FAQ_ITEMS: FaqItem[] = FAQ_CATEGORIES.flatMap((cat) =>
  cat.items.filter((item) => item.featured)
);

export const TOTAL_FAQ_COUNT = FAQ_CATEGORIES.reduce(
  (sum, cat) => sum + cat.items.length,
  0
);
