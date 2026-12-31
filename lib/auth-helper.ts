import { auth } from "@/auth";
import { db } from "@/lib/db";
import {
  getEffectivePlan,
  isAdminOverrideEmail,
  type PlanLimits,
} from "@/lib/plans";

export interface AuthedUser {
  id: string;
  email: string;
  name: string | null;
  senderName: string | null;
  planTier: string;
  subscriptionStatus: string | null;
  stripeCustomerId: string | null;
  stripeSubscriptionId: string | null;
  currentPeriodEnd: Date | null;
  campaignsCreatedToday: number;
  campaignsCreatedDayKey: string | null;
  updatedAt: Date;
  isAdmin: boolean;
  plan: PlanLimits;
}

export async function getAuthedUser(): Promise<AuthedUser | null> {
  const session = await auth();
  const email = session?.user?.email?.trim().toLowerCase();
  if (!email) return null;

  const user = await db.user.findUnique({
    where: { email },
    select: {
      id: true,
      email: true,
      name: true,
      senderName: true,
      planTier: true,
      subscriptionStatus: true,
      stripeCustomerId: true,
      stripeSubscriptionId: true,
      currentPeriodEnd: true,
      campaignsCreatedToday: true,
      campaignsCreatedDayKey: true,
      updatedAt: true,
    },
  });
  if (!user) return null;

  return {
    ...user,
    isAdmin: isAdminOverrideEmail(user.email),
    plan: getEffectivePlan(user),
  };
}

export async function getAdminUser(): Promise<AuthedUser | null> {
  const user = await getAuthedUser();
  if (!user || !user.isAdmin) return null;
  return user;
}
