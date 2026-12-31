export type ChangelogTag = "New" | "Improved" | "Fixed";

export interface ChangelogItem {
  tag: ChangelogTag;
  text: string;
}

export interface ChangelogEntry {
  version: string;
  date: string;
  title: string;
  summary: string;
  changes: ChangelogItem[];
}

export const CHANGELOG_ENTRIES: ChangelogEntry[] = [
  {
    version: "v1.6",
    date: "December 31, 2026",
    title: "Unified Campaigns & Bulk Autopilot, Free Autopilot & Mailbox Selection",
    summary:
      "A cleaner Campaigns workspace uniting Single and Bulk Autopilot, 24/7 Autopilot unlocked on the Free plan at 20 emails/day, and per-campaign sending mailbox selection.",
    changes: [
      {
        tag: "New",
        text: "Unified Single & Bulk launcher: run single-domain campaigns or activate 24/7 Bulk Portfolio Autopilot right from the Campaigns page, with Autopilot settings organized in a slide-over drawer.",
      },
      {
        tag: "New",
        text: "Preferred sending mailbox selection: pick one or multiple connected mailboxes for Bulk Autopilot and Single campaigns, or keep All active for automatic rotation.",
      },
      {
        tag: "New",
        text: "Expanded Free plan: includes 24/7 Portfolio Autopilot (Round 1) with Smart Drafting, up to 50 prospects per domain, and a raised limit of 20 emails/day. Starter and Pro unlock up to 180 prospects per round (up to 5 rounds), AI-personalized outreach, custom instructions, and marketplace sync.",
      },
      {
        tag: "Improved",
        text: "Streamlined Campaigns dashboard with a cleaner layout, Active / Completed tabs, Live Activity open by default, and a compact actions menu.",
      },
    ],
  },
  {
    version: "v1.5",
    date: "December 31, 2026",
    title: "Multi-Round Buyer Discovery, Autopilot Cycling & Support Desk",
    summary:
      "Get more unique end-user buyers out of every domain with non-overlapping discovery rounds, broader data coverage across 20+ sources, and an in-dashboard support ticket channel.",
    changes: [
      {
        tag: "New",
        text: "Multi-round fresh buyer discovery: click Find More on any campaign to run additional rounds that search deeper pages, new domain variants, and adjacent buyer angles while automatically excluding every business already found in earlier rounds or prior campaigns for that domain.",
      },
      {
        tag: "New",
        text: "Automatic Autopilot round cycling: once all eligible active domains finish Round 1, Autopilot cycles back through your portfolio for additional non-overlapping discovery rounds while respecting paused domains and trademark guards.",
      },
      {
        tag: "New",
        text: "In-dashboard Support Desk (/dashboard/support) for opening support tickets, tracking threaded replies, and receiving email notifications when our team responds.",
      },
      {
        tag: "Improved",
        text: "Expanded live buyer discovery to 20+ data sources across all 8 scopes — covering funded startup cohorts, funding filings, software & extension marketplaces, app & podcast directories, and broader live web & corporate registries.",
      },
      {
        tag: "Improved",
        text: "Expanded Terms of Service, Privacy Policy, and per-mailbox deliverability safety notices.",
      },
    ],
  },
  {
    version: "v1.4",
    date: "December 30, 2026",
    title: "Weekly Campaign Dispatch, Local Quota Resets & Custom Icons",
    summary:
      "A clean Monday outreach ledger in your inbox, timezone-aware daily quota reset notices, and a bespoke geometric icon system across the product.",
    changes: [
      {
        tag: "New",
        text: "Weekly Campaign Dispatch email sent every Monday with 7-day emails sent, buyer replies, follow-ups, bounces, domain-by-domain activity, and Desk Notes (with a preference toggle in Billing & Settings and 1-click unsubscribe).",
      },
      {
        tag: "New",
        text: "Daily quota full log entry in Live Activity and a dashboard banner displaying the exact time sending will automatically resume in your local timezone.",
      },
      {
        tag: "Improved",
        text: "Replaced generic icons across the landing page and dashboard navigation with a custom geometric duotone icon pool matching the brand mark.",
      },
      {
        tag: "Improved",
        text: "Refined the outbound.ing logo and favicon with a solid curved emerald arrowhead concentric with the O.",
      },
    ],
  },
  {
    version: "v1.3",
    date: "December 30, 2026",
    title: "Full FAQ, Unlimited Portfolio Domains & Per-Mailbox Pacing",
    summary:
      "Clearer documentation, removed domain count caps across every plan, safer per-mailbox sending limits, and hardened Stripe subscription handling.",
    changes: [
      {
        tag: "New",
        text: "Added a comprehensive FAQ (/faq) and featured homepage section covering buyer discovery, Autopilot, Afternic/Spaceship sync benefits, send pacing, deliverability, and pricing.",
      },
      {
        tag: "New",
        text: "Added explicit risk confirmation whenever setting a mailbox or Autopilot daily cap above 80 emails/day, plus inline Edit Cap controls on existing mailboxes.",
      },
      {
        tag: "Improved",
        text: "Removed domain count caps on Free, Starter, and Pro plans (manual, CSV, and API-synced). Updated Starter to 2 mailboxes (max 50/day each, 100/day total) and Pro to 5 mailboxes (max 120/day each, 360/day total).",
      },
      {
        tag: "Improved",
        text: "Switched send pacing to operate independently per mailbox so multiple connected inboxes stay individually protected while scaling daily throughput.",
      },
      {
        tag: "Fixed",
        text: "Made dark-mode dashboard tables, cards, and empty states fully opaque so the background pattern no longer bleeds through content.",
      },
      {
        tag: "Fixed",
        text: "Improved subscription checkout, Billing Portal plan switching, renewal syncing, and post-checkout confirmation banners.",
      },
    ],
  },
  {
    version: "v1.2",
    date: "December 30, 2026",
    title: "Outreach Playbooks, Safer Pacing & Streamlined Mailbox Setup",
    summary:
      "More control over how campaigns pick domains and write emails, stronger anti-burst sending protection, and faster mobile & mailbox workflows.",
    changes: [
      {
        tag: "New",
        text: "Added user-selectable sync & Autopilot queue priority (Soonest Expiring, Highest Price, Lowest Price, or A–Z), outreach playbooks, and optional custom AI instructions.",
      },
      {
        tag: "Improved",
        text: "Enforced a hard 3-minute minimum send gap with 15–60s randomized jitter across all campaigns, and added a step-by-step Gmail App Password guide.",
      },
      {
        tag: "Improved",
        text: "Streamlined mailbox setup with Spacemail, Namecheap Private Email, and a 3-field preset flow.",
      },
      {
        tag: "Improved",
        text: "Overhauled mobile layouts with bottom dashboard navigation, responsive prospect/domain cards, and improved modals.",
      },
    ],
  },
];
