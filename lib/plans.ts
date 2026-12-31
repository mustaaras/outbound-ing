export type PlanTier = "free" | "starter" | "pro";

export const HIGH_VOLUME_DAILY_CAP_THRESHOLD = 80;

export interface PlanLimits {
  id: PlanTier;
  name: string;
  priceMonthly: number;
  maxMailboxes: number;
  maxPerMailboxDailyCap: number;
  maxDomains: number | null;
  maxActiveCampaigns: number;
  maxCampaignsPerDay: number | null;
  maxProspectsPerCampaign: number;
  maxDiscoveryRounds: number;
  dailySendCap: number;
  autopilotEnabled: boolean;
  aiEnabled: boolean;
  marketplaceSyncEnabled: boolean;
  description: string;
  features: string[];
}

export const PLANS: Record<PlanTier, PlanLimits> = {
  free: {
    id: "free",
    name: "Free",
    priceMonthly: 0,
    maxMailboxes: 1,
    maxPerMailboxDailyCap: 20,
    maxDomains: null,
    maxActiveCampaigns: 1,
    maxCampaignsPerDay: 3,
    maxProspectsPerCampaign: 50,
    maxDiscoveryRounds: 1,
    dailySendCap: 20,
    autopilotEnabled: true,
    aiEnabled: false,
    marketplaceSyncEnabled: false,
    description:
      "Run smart buyer discovery & 24/7 Autopilot on your portfolio for free.",
    features: [
      "1 sending mailbox (SMTP/IMAP)",
      "Unlimited portfolio domains (manual / CSV)",
      "24/7 Portfolio Autopilot (Round 1)",
      "20 emails sent / day",
      "8-scope smart picking (up to 50 prospects / domain)",
      "Email verification & draft review",
    ],
  },
  starter: {
    id: "starter",
    name: "Starter",
    priceMonthly: 5,
    maxMailboxes: 2,
    maxPerMailboxDailyCap: 50,
    maxDomains: null,
    maxActiveCampaigns: 5,
    maxCampaignsPerDay: null,
    maxProspectsPerCampaign: 180,
    maxDiscoveryRounds: 5,
    dailySendCap: 100,
    autopilotEnabled: true,
    aiEnabled: true,
    marketplaceSyncEnabled: true,
    description: "For active investors running steady end-user outreach.",
    features: [
      "Up to 2 sending mailboxes (max 50/day each)",
      "Unlimited portfolio domains",
      "5 active campaigns at a time",
      "Up to 100 emails sent / day",
      "AI buyer analysis, 1-to-1 AI pitches & custom instructions",
      "24/7 Autopilot & up to 180 prospects/round (5 rounds)",
      "Afternic & Spaceship SellerHub API sync",
    ],
  },
  pro: {
    id: "pro",
    name: "Pro",
    priceMonthly: 12,
    maxMailboxes: 5,
    maxPerMailboxDailyCap: 120,
    maxDomains: null,
    maxActiveCampaigns: 25,
    maxCampaignsPerDay: null,
    maxProspectsPerCampaign: 180,
    maxDiscoveryRounds: 5,
    dailySendCap: 360,
    autopilotEnabled: true,
    aiEnabled: true,
    marketplaceSyncEnabled: true,
    description: "High-volume outbound for serious portfolios & brokers.",
    features: [
      "Up to 5 sending mailboxes (max 120/day each)",
      "Unlimited portfolio domains",
      "25 active campaigns at a time",
      "Up to 360 emails sent / day",
      "AI buyer analysis, 1-to-1 AI pitches & custom instructions",
      "24/7 Autopilot & up to 180 prospects/round (5 rounds)",
      "Afternic & Spaceship SellerHub API sync",
    ],
  },
};

const DEFAULT_ADMIN_EMAILS = ["get.found.gg@gmail.com"];

export function getAdminEmails(): string[] {
  const raw = process.env.ADMIN_EMAILS || "";
  const set = new Set<string>(DEFAULT_ADMIN_EMAILS);
  for (const s of raw.split(",")) {
    const clean = s.trim().toLowerCase();
    if (clean) set.add(clean);
  }
  return Array.from(set);
}

export function isAdminOverrideEmail(email: string | null | undefined): boolean {
  if (!email) return false;
  const normalized = email.trim().toLowerCase();
  if (!normalized) return false;
  return getAdminEmails().includes(normalized);
}

export const isAdminEmail = isAdminOverrideEmail;

export function normalizePlanTier(tier: string | null | undefined): PlanTier {
  if (tier === "pro" || tier === "starter" || tier === "free") return tier;
  return "free";
}

export function getEffectivePlan(user: {
  email?: string | null;
  planTier?: string | null;
  subscriptionStatus?: string | null;
}): PlanLimits {
  if (isAdminOverrideEmail(user.email)) {
    return PLANS.pro;
  }
  const tier = normalizePlanTier(user.planTier);
  if (tier === "free") return PLANS.free;
  const status = (user.subscriptionStatus || "").toLowerCase();
  if (!status || status === "active" || status === "trialing") {
    return PLANS[tier];
  }
  return PLANS.free;
}
