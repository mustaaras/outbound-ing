import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { getAuthedUser } from "@/lib/auth-helper";
import { HIGH_VOLUME_DAILY_CAP_THRESHOLD } from "@/lib/plans";
import { ALL_CAMPAIGN_SCOPES } from "@/lib/outbound/scouts";
import {
  normalizeOutreachStyle,
  normalizePortfolioPriority,
  sanitizeCustomInstructions,
} from "@/lib/outbound/strategies";
import {
  DEFAULT_SEND_GAP_SECONDS,
  MAX_SEND_GAP_SECONDS,
  MIN_SEND_GAP_SECONDS,
  getPortfolioAutopilotSummaryForUser,
} from "@/lib/outbound/processor";
import { startOutboundWorker, triggerWorkerNow } from "@/lib/outbound/worker";

export const dynamic = "force-dynamic";

export async function GET() {
  const user = await getAuthedUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const summary = await getPortfolioAutopilotSummaryForUser(user.id, {
    maxDiscoveryRounds: user.plan.maxDiscoveryRounds,
  });
  const mailboxCount = await db.outboundMailbox.count({
    where: { userId: user.id, isActive: true },
  });
  return NextResponse.json({
    ...summary,
    plan: user.plan,
    mailboxCount,
  });
}

export async function PUT(req: Request) {
  try {
    const user = await getAuthedUser();
    if (!user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const body = await req.json();
    const wantsEnable = Boolean(body?.enabled);

    if (wantsEnable && !user.plan.autopilotEnabled) {
      return NextResponse.json(
        {
          error:
            "24/7 Portfolio Autopilot requires Starter or Pro plan. Upgrade under Billing to enable.",
        },
        { status: 403 }
      );
    }

    const sendGapSeconds = Math.max(
      MIN_SEND_GAP_SECONDS,
      Math.min(
        MAX_SEND_GAP_SECONDS,
        Number(body?.sendGapSeconds) || DEFAULT_SEND_GAP_SECONDS
      )
    );
    const rawMailboxIds: string[] = Array.isArray(body?.mailboxIds)
      ? Array.from(
          new Set<string>(
            body.mailboxIds
              .map((s: unknown) => String(s || "").trim())
              .filter(Boolean)
          )
        )
      : [];
    const validatedMailboxes =
      rawMailboxIds.length > 0
        ? await db.outboundMailbox.findMany({
            where: { userId: user.id, id: { in: rawMailboxIds } },
            select: { id: true, isActive: true },
          })
        : [];
    const mailboxIds = validatedMailboxes.map((m) => m.id);
    const activeMailboxesCount =
      mailboxIds.length > 0
        ? validatedMailboxes.filter((m) => m.isActive).length
        : await db.outboundMailbox.count({
            where: { userId: user.id, isActive: true },
          });
    const activeMailboxes = Math.max(1, activeMailboxesCount);
    const dailySendCap = Math.max(
      1,
      Math.min(user.plan.dailySendCap, Number(body?.dailySendCap) || user.plan.dailySendCap)
    );
    if (
      dailySendCap > HIGH_VOLUME_DAILY_CAP_THRESHOLD * activeMailboxes &&
      body?.acceptHighVolumeRisk !== true
    ) {
      return NextResponse.json(
        {
          error: `You must accept the high-volume sending risk terms when setting a daily cap above ${HIGH_VOLUME_DAILY_CAP_THRESHOLD}/day per connected mailbox.`,
        },
        { status: 400 }
      );
    }
    const minFitScore = Math.max(
      0,
      Math.min(95, Number(body?.minFitScore) || 70)
    );
    const followUpEnabled =
      typeof body?.followUpEnabled === "boolean" ? body.followUpEnabled : true;
    const followUpDelayDays = Math.max(
      1,
      Math.min(30, Number(body?.followUpDelayDays) || 4)
    );
    const minDomainPrice = Math.max(0, Number(body?.minDomainPrice) || 0);
    const skipTrademarks =
      typeof body?.skipTrademarks === "boolean" ? body.skipTrademarks : true;
    const excludedPatterns: string[] = Array.isArray(body?.excludedPatterns)
      ? Array.from(
          new Set<string>(
            body.excludedPatterns
              .map((s: unknown) => String(s || "").trim().toLowerCase())
              .filter(Boolean)
          )
        ).slice(0, 100)
      : [];
    const scopes =
      Array.isArray(body?.scopes) && body.scopes.length > 0
        ? body.scopes
            .map((s: unknown) => String(s || "").trim().toLowerCase())
            .filter((s: string) =>
              (ALL_CAMPAIGN_SCOPES as readonly string[]).includes(s)
            )
        : [...ALL_CAMPAIGN_SCOPES];
    const queuePriority = normalizePortfolioPriority(body?.queuePriority);
    const outreachStyle = normalizeOutreachStyle(body?.outreachStyle);
    const customInstructions = user.plan.aiEnabled
      ? sanitizeCustomInstructions(body?.customInstructions)
      : null;

    await db.autopilotConfig.upsert({
      where: { userId: user.id },
      update: {
        enabled: wantsEnable,
        sendGapSeconds,
        dailySendCap,
        minFitScore,
        followUpEnabled,
        followUpDelayDays,
        minDomainPrice,
        skipTrademarks,
        excludedPatterns,
        scopes: scopes.length > 0 ? scopes : [...ALL_CAMPAIGN_SCOPES],
        queuePriority,
        outreachStyle,
        customInstructions,
        mailboxIds,
      },
      create: {
        userId: user.id,
        enabled: wantsEnable,
        sendGapSeconds,
        dailySendCap,
        minFitScore,
        followUpEnabled,
        followUpDelayDays,
        minDomainPrice,
        skipTrademarks,
        excludedPatterns,
        scopes: scopes.length > 0 ? scopes : [...ALL_CAMPAIGN_SCOPES],
        queuePriority,
        outreachStyle,
        customInstructions,
        mailboxIds,
      },
    });

    if (wantsEnable) {
      startOutboundWorker();
      triggerWorkerNow();
    }

    const summary = await getPortfolioAutopilotSummaryForUser(user.id, {
      maxDiscoveryRounds: user.plan.maxDiscoveryRounds,
    });
    return NextResponse.json({ success: true, ...summary, plan: user.plan });
  } catch (err: unknown) {
    console.error("[Autopilot] PUT failed:", err);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to save autopilot" },
      { status: 500 }
    );
  }
}
