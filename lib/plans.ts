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
    maxPerMailboxDailyCap: 10,
    maxDomains: null,
    maxActiveCampaigns: 1,
    maxCampaignsPerDay: 3,
    maxProspectsPerCampaign: 15,
    maxDiscoveryRounds: 1,
    dailySendCap: 10,
    autopilotEnabled: false,
    marketplaceSyncEnabled: false,
    description: "Test the discovery & pitch engine on your top domains.",
    features: [
      "1 sending mailbox (SMTP/IMAP)",
      "Unlimited portfolio domains (manual / CSV)",
      "1 active campaign at a time (up to 3/day)",
      "10 emails sent / day",
      "8-scope buyer discovery + AI pitches",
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
    marketplaceSyncEnabled: true,
    description: "For active investors running steady end-user outreach.",
    features: [
      "Up to 2 sending mailboxes (max 50/day each)",
      "Unlimited portfolio domains",
      "5 active campaigns at a time",
      "Up to 100 emails sent / day",
      "Afternic & Spaceship SellerHub API sync",
      "24/7 Portfolio Autopilot + IMAP sync",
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
    marketplaceSyncEnabled: true,
    description: "High-volume outbound for serious portfolios & brokers.",
    features: [
      "Up to 5 sending mailboxes (max 120/day each)",
      "Unlimited portfolio domains",
      "25 active campaigns at a time",
      "Up to 360 emails sent / day",
      "Afternic & Spaceship SellerHub API sync",
      "24/7 Portfolio Autopilot + priority throughput",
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
