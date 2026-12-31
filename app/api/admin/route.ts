import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { getAdminUser } from "@/lib/auth-helper";
import {
  getEffectivePlan,
  isAdminOverrideEmail,
  normalizePlanTier,
  PLANS,
} from "@/lib/plans";
import {
  getNextDailyQuotaResetAt,
  getStartOfDailyQuotaWindow,
  syncUserCapsForPlan,
} from "@/lib/outbound/processor";
import {
  getWorkerStatus,
  pauseOutboundWorker,
  resumeOutboundWorker,
  triggerWorkerNow,
} from "@/lib/outbound/worker";
import { getConfiguredLlmInfo, getLlmStats } from "@/lib/outbound/llm";
import { getVerifierInfo } from "@/lib/outbound/verifier";
import { isBrevoConfigured } from "@/lib/transactional-email";
import { isStripeConfigured, isStripeKeyConfigured } from "@/lib/stripe";
import { isTurnstileEnabled } from "@/lib/turnstile";
import {
  runDueWeeklyDigests,
  sendWeeklyDigestForUser,
} from "@/lib/outbound/weekly-digest";

export const dynamic = "force-dynamic";

export async function GET() {
  const admin = await getAdminUser();
  if (!admin) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  try {
    const now = new Date();
    const startOfDay = getStartOfDailyQuotaWindow(now);

    const [
      users,
      totalDomains,
      totalMailboxes,
      activeMailboxes,
      totalCampaigns,
      runningCampaigns,
      autopilotActiveCount,
      sentTodayTotal,
      allTimeSent,
      allTimeReplied,
      allTimeBounced,
      domainCountsByUser,
      mailboxCountsByUser,
      activeMailboxCountsByUser,
      campaignCountsByUser,
      runningCampaignCountsByUser,
      sentTodayRows,
      allTimeSentRows,
      allTimeRepliedRows,
      allTimeBouncedRows,
      recentEvents,
      optOuts,
      totalOptOuts,
      digestOptedInCount,
      totalSupportTickets,
      openSupportTickets,
      unreadSupportTickets,
    ] = await Promise.all([
      db.user.findMany({
        orderBy: { createdAt: "desc" },
        take: 200,
        select: {
          id: true,
          email: true,
          name: true,
          planTier: true,
          subscriptionStatus: true,
          stripeCustomerId: true,
          stripeSubscriptionId: true,
          currentPeriodEnd: true,
          createdAt: true,
          autopilot: {
            select: { enabled: true, dailySendCap: true, sendGapSeconds: true },
          },
        },
      }),
      db.portfolioDomain.count(),
      db.outboundMailbox.count(),
      db.outboundMailbox.count({ where: { isActive: true } }),
      db.outboundCampaign.count(),
      db.outboundCampaign.count({ where: { status: "running" } }),
      db.autopilotConfig.count({ where: { enabled: true } }),
      db.outboundJob.count({ where: { sentAt: { gte: startOfDay } } }),
      db.outboundJob.count({ where: { sentAt: { not: null } } }),
      db.outboundJob.count({
        where: { OR: [{ status: "replied" }, { repliedAt: { not: null } }] },
      }),
      db.outboundJob.count({ where: { status: "bounced" } }),
      db.portfolioDomain.groupBy({ by: ["userId"], _count: { id: true } }),
      db.outboundMailbox.groupBy({ by: ["userId"], _count: { id: true } }),
      db.outboundMailbox.groupBy({
        by: ["userId"],
        where: { isActive: true },
        _count: { id: true },
      }),
      db.outboundCampaign.groupBy({ by: ["userId"], _count: { id: true } }),
      db.outboundCampaign.groupBy({
        by: ["userId"],
        where: { status: "running" },
        _count: { id: true },
      }),
      db.outboundJob.findMany({
        where: { sentAt: { gte: startOfDay } },
        select: { campaign: { select: { userId: true } } },
      }),
      db.outboundJob.findMany({
        where: { sentAt: { not: null } },
        select: { campaign: { select: { userId: true } } },
      }),
      db.outboundJob.findMany({
        where: { OR: [{ status: "replied" }, { repliedAt: { not: null } }] },
        select: { campaign: { select: { userId: true } } },
      }),
      db.outboundJob.findMany({
        where: { status: "bounced" },
        select: { campaign: { select: { userId: true } } },
      }),
      db.outboundEvent.findMany({
        orderBy: { createdAt: "desc" },
        take: 80,
        select: {
          id: true,
          campaignId: true,
          level: true,
          scope: true,
          message: true,
          createdAt: true,
          campaign: {
            select: {
              sellDomain: true,
              name: true,
              user: { select: { email: true } },
            },
          },
        },
      }),
      db.optOut.findMany({
        orderBy: { createdAt: "desc" },
        take: 50,
        select: {
          id: true,
          email: true,
          reason: true,
          userId: true,
          createdAt: true,
        },
      }),
      db.optOut.count(),
      db.user.count({ where: { weeklyDigestEnabled: true } }),
      db.supportTicket.count().catch(() => 0),
      db.supportTicket
        .count({ where: { status: { in: ["open", "answered"] } } })
        .catch(() => 0),
      db.supportTicket.count({ where: { adminHasUnread: true } }).catch(() => 0),
    ]);

    const toCountMap = (rows: Array<{ userId: string; _count: { id: number } }>) => {
      const m = new Map<string, number>();
      for (const r of rows) m.set(r.userId, r._count.id);
      return m;
    };

    const tallyByCampaignUser = (
      rows: Array<{ campaign: { userId: string } }>
    ) => {
      const m = new Map<string, number>();
      for (const r of rows) {
        const uid = r.campaign.userId;
        m.set(uid, (m.get(uid) || 0) + 1);
      }
      return m;
    };

    const domainsMap = toCountMap(domainCountsByUser);
    const mailboxesMap = toCountMap(mailboxCountsByUser);
    const activeMailboxesMap = toCountMap(activeMailboxCountsByUser);
    const campaignsMap = toCountMap(campaignCountsByUser);
    const runningCampaignsMap = toCountMap(runningCampaignCountsByUser);
    const sentTodayMap = tallyByCampaignUser(sentTodayRows);
    const totalSentMap = tallyByCampaignUser(allTimeSentRows);
    const totalRepliedMap = tallyByCampaignUser(allTimeRepliedRows);
    const totalBouncedMap = tallyByCampaignUser(allTimeBouncedRows);

    const planBreakdown = { free: 0, starter: 0, pro: 0 };
    let estimatedMrr = 0;

    const userRows = users.map((u) => {
      const effectivePlan = getEffectivePlan(u);
      const isAdminRow = isAdminOverrideEmail(u.email);
      planBreakdown[effectivePlan.id] += 1;

      const subActive = ["active", "trialing"].includes(
        (u.subscriptionStatus || "").toLowerCase()
      );
      if (u.stripeSubscriptionId && subActive && !isAdminRow) {
        const storedTier = normalizePlanTier(u.planTier);
        estimatedMrr += PLANS[storedTier].priceMonthly;
      }

      return {
        id: u.id,
        email: u.email,
        name: u.name,
        planTier: u.planTier,
        effectivePlan: effectivePlan.id,
        effectivePlanName: effectivePlan.name,
        isAdmin: isAdminRow,
        subscriptionStatus: u.subscriptionStatus,
        hasStripeCustomer: Boolean(u.stripeCustomerId),
        hasStripeSubscription: Boolean(u.stripeSubscriptionId),
        currentPeriodEnd: u.currentPeriodEnd,
        createdAt: u.createdAt,
        domainsCount: domainsMap.get(u.id) || 0,
        mailboxesCount: mailboxesMap.get(u.id) || 0,
        activeMailboxesCount: activeMailboxesMap.get(u.id) || 0,
        campaignsCount: campaignsMap.get(u.id) || 0,
        runningCampaignsCount: runningCampaignsMap.get(u.id) || 0,
        autopilotEnabled: Boolean(u.autopilot?.enabled),
        sentToday: sentTodayMap.get(u.id) || 0,
        totalSent: totalSentMap.get(u.id) || 0,
        totalReplied: totalRepliedMap.get(u.id) || 0,
        totalBounced: totalBouncedMap.get(u.id) || 0,
      };
    });

    const replyRate =
      allTimeSent > 0 ? Math.round((allTimeReplied / allTimeSent) * 1000) / 10 : 0;
    const bounceRate =
      allTimeSent > 0 ? Math.round((allTimeBounced / allTimeSent) * 1000) / 10 : 0;

    return NextResponse.json({
      kpis: {
        totalUsers: users.length,
        planBreakdown,
        estimatedMrr,
        totalDomains,
        totalMailboxes,
        activeMailboxes,
        totalCampaigns,
        runningCampaigns,
        autopilotActiveCount,
        sentTodayTotal,
        allTimeSent,
        allTimeReplied,
        allTimeBounced,
        replyRate,
        bounceRate,
        totalOptOuts,
        digestOptedInCount,
        totalSupportTickets,
        openSupportTickets,
        unreadSupportTickets,
      },
      health: {
        dbOk: true,
        worker: getWorkerStatus(),
        nextQuotaResetAt: getNextDailyQuotaResetAt(now).toISOString(),
        stripe: {
          keyConfigured: isStripeKeyConfigured(),
          pricesConfigured: isStripeConfigured(),
          webhookConfigured: Boolean(process.env.STRIPE_WEBHOOK_SECRET?.trim()),
        },
        brevoConfigured: isBrevoConfigured(),
        llm: getConfiguredLlmInfo(),
        llmStats: getLlmStats(),
        googleOAuthConfigured: Boolean(
          process.env.GOOGLE_CLIENT_ID?.trim() &&
            process.env.GOOGLE_CLIENT_SECRET?.trim()
        ),
        turnstileEnabled: isTurnstileEnabled(),
        verifier: getVerifierInfo(),
      },
      users: userRows,
      events: recentEvents.map((e) => ({
        id: e.id,
        campaignId: e.campaignId,
        level: e.level,
        scope: e.scope,
        message: e.message,
        createdAt: e.createdAt,
        userEmail: e.campaign.user.email,
        sellDomain: e.campaign.sellDomain || e.campaign.name,
      })),
      optOuts,
    });
  } catch (err: unknown) {
    console.error("[Admin GET] Error:", err);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to load admin data" },
      { status: 500 }
    );
  }
}

export async function POST(req: Request) {
  const admin = await getAdminUser();
  if (!admin) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  try {
    const body = await req.json();
    const action = String(body?.action || "");

    if (action === "worker_trigger") {
      triggerWorkerNow();
      return NextResponse.json({
        success: true,
        message: "Worker tick triggered.",
        worker: getWorkerStatus(),
      });
    }

    if (action === "worker_pause") {
      pauseOutboundWorker();
      return NextResponse.json({
        success: true,
        message: "Worker paused.",
        worker: getWorkerStatus(),
      });
    }

    if (action === "worker_resume") {
      resumeOutboundWorker();
      return NextResponse.json({
        success: true,
        message: "Worker resumed.",
        worker: getWorkerStatus(),
      });
    }

    if (action === "send_test_digest") {
      const res = await sendWeeklyDigestForUser(admin.id, {
        isTest: true,
        force: true,
      });
      if (!res.sent) {
        return NextResponse.json(
          {
            error:
              res.skippedReason === "not_configured"
                ? "Brevo SMTP is not configured in this environment."
                : `Test digest skipped (${res.skippedReason || "unknown"}).`,
          },
          { status: 400 }
        );
      }
      return NextResponse.json({
        success: true,
        message: `Test weekly dispatch sent to ${admin.email}.`,
      });
    }

    if (action === "run_weekly_digest") {
      const res = await runDueWeeklyDigests({ ignoreScheduleWindow: true });
      return NextResponse.json({
        success: true,
        message: `Weekly dispatch complete: ${res.sent} sent, ${res.skipped} skipped, ${res.failed} failed.`,
        result: res,
      });
    }

    if (action === "set_plan") {
      const userId = String(body?.userId || "").trim();
      const rawTier = String(body?.planTier || "").trim().toLowerCase();
      if (!userId || !["free", "starter", "pro"].includes(rawTier)) {
        return NextResponse.json(
          { error: "Valid userId and planTier (free | starter | pro) are required." },
          { status: 400 }
        );
      }
      const planTier = rawTier as "free" | "starter" | "pro";
      await db.user.update({
        where: { id: userId },
        data: {
          planTier,
          subscriptionStatus: planTier === "free" ? null : "active",
        },
      });
      if (planTier !== "free") {
        await syncUserCapsForPlan(userId, planTier);
        triggerWorkerNow();
      }
      return NextResponse.json({
        success: true,
        message: `Updated user plan to ${PLANS[planTier].name}.`,
      });
    }

    if (action === "pause_user") {
      const userId = String(body?.userId || "").trim();
      if (!userId) {
        return NextResponse.json({ error: "Missing userId" }, { status: 400 });
      }
      const [campaignsRes, mailboxesRes] = await Promise.all([
        db.outboundCampaign.updateMany({
          where: { userId, status: "running" },
          data: { status: "paused" },
        }),
        db.outboundMailbox.updateMany({
          where: { userId, isActive: true },
          data: { isActive: false },
        }),
        db.autopilotConfig.updateMany({
          where: { userId },
          data: { enabled: false },
        }),
      ]);
      return NextResponse.json({
        success: true,
        message: `Paused ${campaignsRes.count} campaign(s), ${mailboxesRes.count} mailbox(es), and disabled Autopilot.`,
      });
    }

    if (action === "delete_user") {
      const userId = String(body?.userId || "").trim();
      if (!userId) {
        return NextResponse.json({ error: "Missing userId" }, { status: 400 });
      }
      if (userId === admin.id) {
        return NextResponse.json(
          { error: "You cannot delete your own admin account." },
          { status: 400 }
        );
      }
      await db.user.delete({ where: { id: userId } });
      return NextResponse.json({
        success: true,
        message: "User deleted.",
      });
    }

    if (action === "add_global_optout") {
      const email = String(body?.email || "").trim().toLowerCase();
      const reason = String(body?.reason || "Global admin suppression")
        .trim()
        .slice(0, 180);
      if (!email || !email.includes("@")) {
        return NextResponse.json(
          { error: "Please enter a valid email address." },
          { status: 400 }
        );
      }
      await db.optOut.upsert({
        where: { email },
        update: { reason, userId: null },
        create: { email, reason, userId: null },
      });
      return NextResponse.json({
        success: true,
        message: `Added ${email} to global suppression list.`,
      });
    }

    if (action === "remove_optout") {
      const id = String(body?.id || "").trim();
      if (!id) {
        return NextResponse.json({ error: "Missing opt-out id" }, { status: 400 });
      }
      await db.optOut.delete({ where: { id } });
      return NextResponse.json({
        success: true,
        message: "Removed from suppression list.",
      });
    }

    return NextResponse.json({ error: "Unknown action" }, { status: 400 });
  } catch (err: unknown) {
    console.error("[Admin POST] Error:", err);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Admin action failed" },
      { status: 500 }
    );
  }
}
