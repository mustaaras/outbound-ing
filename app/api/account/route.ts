import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { getAuthedUser } from "@/lib/auth-helper";
import { PLANS } from "@/lib/plans";
import { isStripeConfigured } from "@/lib/stripe";
import { dailySentCountForUser } from "@/lib/outbound/processor";

export const dynamic = "force-dynamic";

export async function GET() {
  const user = await getAuthedUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const [domainCount, mailboxCount, activeCampaignCount, sentToday, prefs] =
    await Promise.all([
      db.portfolioDomain.count({ where: { userId: user.id } }),
      db.outboundMailbox.count({ where: { userId: user.id } }),
      db.outboundCampaign.count({
        where: { userId: user.id, status: "running" },
      }),
      dailySentCountForUser(user.id),
      db.user.findUnique({
        where: { id: user.id },
        select: { weeklyDigestEnabled: true, lastWeeklyDigestAt: true },
      }),
    ]);

  return NextResponse.json({
    user: {
      id: user.id,
      email: user.email,
      name: user.name,
      senderName: user.senderName,
      planTier: user.plan.id,
      subscriptionStatus: user.subscriptionStatus,
      currentPeriodEnd: user.currentPeriodEnd,
      weeklyDigestEnabled: prefs?.weeklyDigestEnabled ?? true,
      lastWeeklyDigestAt: prefs?.lastWeeklyDigestAt ?? null,
      hasStripeCustomer: Boolean(user.stripeCustomerId),
      hasActiveSubscription: Boolean(
        user.stripeSubscriptionId &&
          ["active", "trialing", "past_due"].includes(
            (user.subscriptionStatus || "").toLowerCase()
          )
      ),
    },
    usage: {
      domains: domainCount,
      mailboxes: mailboxCount,
      activeCampaigns: activeCampaignCount,
      sentToday,
    },
    plan: user.plan,
    plans: Object.values(PLANS),
    stripeConfigured: isStripeConfigured(),
  });
}

export async function PATCH(req: Request) {
  const user = await getAuthedUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const body = await req.json();
  const data: Record<string, unknown> = {};
  if (typeof body?.name === "string") {
    data.name = body.name.trim().slice(0, 80) || null;
  }
  if (typeof body?.senderName === "string") {
    data.senderName = body.senderName.trim().slice(0, 80) || null;
  }
  if (typeof body?.weeklyDigestEnabled === "boolean") {
    data.weeklyDigestEnabled = body.weeklyDigestEnabled;
  }

  const updated = await db.user.update({
    where: { id: user.id },
    data,
    select: { id: true, name: true, senderName: true, email: true },
  });

  return NextResponse.json({ success: true, user: updated });
}
