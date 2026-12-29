export type PlanTier = "free" | "starter" | "pro";

export interface PlanLimits {
  id: PlanTier;
  name: string;
  priceMonthly: number;
  maxMailboxes: number;
  maxDomains: number;
  maxActiveCampaigns: number;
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
    maxDomains: 5,
    maxActiveCampaigns: 1,
    dailySendCap: 10,
    autopilotEnabled: false,
    marketplaceSyncEnabled: false,
    description: "Test the discovery & pitch engine on your top domains.",
    features: [
      "1 sending mailbox (SMTP/IMAP)",
      "Up to 5 portfolio domains (manual add)",
      "1 active campaign",
      "10 emails sent / day",
      "8-scope buyer discovery + AI pitches",
      "Email verification & draft review",
    ],
  },
  starter: {
    id: "starter",
    name: "Starter",
    priceMonthly: 5,
    maxMailboxes: 3,
    maxDomains: 500,
    maxActiveCampaigns: 5,
    dailySendCap: 120,
    autopilotEnabled: true,
    marketplaceSyncEnabled: true,
    description: "For active investors running steady end-user outreach.",
    features: [
      "3 sending mailboxes with rotation",
      "Up to 500 portfolio domains",
      "5 concurrent campaigns",
      "120 emails sent / day",
      "Afternic & Spaceship SellerHub API sync",
      "24/7 Portfolio Autopilot + IMAP sync",
    ],
  },
  pro: {
    id: "pro",
    name: "Pro",
    priceMonthly: 12,
    maxMailboxes: 15,
    maxDomains: 10000,
    maxActiveCampaigns: 25,
    dailySendCap: 500,
    autopilotEnabled: true,
    marketplaceSyncEnabled: true,
    description: "High-volume outbound for serious portfolios & brokers.",
    features: [
      "15 sending mailboxes with rotation",
      "Up to 10,000 portfolio domains",
      "25 concurrent campaigns",
      "500 emails sent / day",
      "Afternic & Spaceship SellerHub API sync",
      "24/7 Portfolio Autopilot + priority throughput",
    ],
  },
};

export function isAdminOverrideEmail(email: string | null | undefined): boolean {
  if (!email) return false;
  const raw = process.env.ADMIN_EMAILS || "";
  if (!raw.trim()) return false;
  const set = new Set(
    raw
      .split(",")
      .map((s) => s.trim().toLowerCase())
      .filter(Boolean)
  );
  return set.has(email.trim().toLowerCase());
}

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
