import { auth } from "@/auth";
import { db } from "@/lib/db";
import { getEffectivePlan, type PlanLimits } from "@/lib/plans";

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
    },
  });
  if (!user) return null;

  return {
    ...user,
    plan: getEffectivePlan(user),
  };
}
