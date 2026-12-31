import type { Prisma } from "@prisma/client";
import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { getAuthedUser } from "@/lib/auth-helper";
import {
  MAX_MANUAL_DISCOVERY_ROUNDS,
  readDiscoveryMeta,
} from "@/lib/outbound/analyzer";
import { ALL_CAMPAIGN_SCOPES } from "@/lib/outbound/scouts";
import { getConfiguredLlmInfo, getLlmStats } from "@/lib/outbound/llm";
import { getUserMailboxes } from "@/lib/outbound/mailer";
import {
  DEFAULT_SEND_GAP_SECONDS,
  MAX_SEND_GAP_SECONDS,
  MIN_SEND_GAP_SECONDS,
  dailySentCountForUser,
  dailySentCountsByMailboxForUser,
  getEffectiveDailyCapForUser,
  getEffectiveSendGapSeconds,
  getNextDailyQuotaResetAt,
  getPortfolioAutopilotSummaryForUser,
  getStartOfDailyQuotaWindow,
  logOutboundEvent,
  syncUserCapsForPlan,
} from "@/lib/outbound/processor";
import { checkDomainOutboundSafety } from "@/lib/outbound/trademark";
import {
  normalizeOutreachStyle,
  sanitizeCustomInstructions,
} from "@/lib/outbound/strategies";
import {
  startOutboundWorker,
  triggerWorkerNow,
  getWorkerStatus,
} from "@/lib/outbound/worker";
import { getVerifierInfo, verifyEmailAddress } from "@/lib/outbound/verifier";
import {
  syncUserMailboxesImap,
  getImapSyncStatusForUser,
  recordBouncedEmail,
} from "@/lib/outbound/imap-sync";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const user = await getAuthedUser();
    if (!user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    startOutboundWorker();

    if (user.plan.id !== "free") {
      const healed = await syncUserCapsForPlan(user.id, user.plan.id, {
        onlyIfOlderThan: user.updatedAt,
      });
      if (healed) {
        triggerWorkerNow();
      }
    }

    const [
      campaigns,
      recentEvents,
      sentToday,
      sentByMailbox,
      portfolioAutopilot,
      mailboxes,
    ] = await Promise.all([
      db.outboundCampaign.findMany({
        where: { userId: user.id },
        orderBy: { createdAt: "desc" },
        take: 40,
        include: {
          jobs: {
            select: {
              id: true,
              domainName: true,
              source: true,
              sourceUrl: true,
              sourceNote: true,
              companyName: true,
              companySummary: true,
              fitScore: true,
              angle: true,
              status: true,
              targetEmail: true,
              emailSource: true,
              emailVerificationStatus: true,
              emailVerificationReason: true,
              emailVerifiedAt: true,
              subject: true,
              body: true,
              error: true,
              sentAt: true,
              followUpAt: true,
              repliedAt: true,
            },
            orderBy: [{ fitScore: "desc" }, { domainName: "asc" }],
          },
        },
      }),
      db.outboundEvent.findMany({
        where: { campaign: { userId: user.id } },
        orderBy: { createdAt: "desc" },
        take: 100,
        select: {
          id: true,
          campaignId: true,
          level: true,
          scope: true,
          message: true,
          createdAt: true,
        },
      }),
      dailySentCountForUser(user.id),
      dailySentCountsByMailboxForUser(user.id),
      getPortfolioAutopilotSummaryForUser(user.id, {
        maxDiscoveryRounds: user.plan.maxDiscoveryRounds,
      }),
      getUserMailboxes(user.id),
    ]);

    const mailboxSummaries = mailboxes.map((m) => ({
      id: m.id,
      fromAddress: m.fromAddress,
      dailyCap: m.dailyCap,
      effectiveDailyCap: Math.min(m.dailyCap, user.plan.maxPerMailboxDailyCap),
      sentToday: sentByMailbox.get(m.id) || 0,
      isActive: m.isActive,
    }));
    const activeMailboxes = mailboxSummaries.filter((m) => m.isActive);
    const activeMailboxCapacityToday = activeMailboxes.reduce(
      (sum, m) => sum + m.effectiveDailyCap,
      0
    );
    const allActiveMailboxesFull =
      activeMailboxes.length > 0 &&
      activeMailboxes.every((m) => m.sentToday >= m.effectiveDailyCap);

    const formattedCampaigns = campaigns.map((camp) => {
      const jobs = camp.jobs || [];
      const meta = readDiscoveryMeta(camp.analysis);
      return {
        id: camp.id,
        name: camp.name,
        sellDomain: camp.sellDomain,
        askingPrice: camp.askingPrice,
        mode: camp.mode,
        phase: camp.phase,
        discoveryRound: meta.round,
        discoveryExhausted: meta.exhausted,
        scopes: camp.scopes,
        analysis: camp.analysis,
        followUpEnabled: camp.followUpEnabled,
        followUpDelayDays: camp.followUpDelayDays,
        minFitScore: camp.minFitScore,
        outreachStyle: normalizeOutreachStyle(camp.outreachStyle),
        customInstructions: camp.customInstructions || null,
        mailboxIds: camp.mailboxIds || [],
        status: camp.status,
        createdAt: camp.createdAt,
        totalJobs: jobs.length,
        pendingCount: jobs.filter(
          (j) => j.status === "pending" || j.status === "enriching"
        ).length,
        draftReadyCount: jobs.filter((j) => j.status === "draft_ready").length,
        queuedCount: jobs.filter(
          (j) => j.status === "queued" || j.status === "sending"
        ).length,
        sentCount: jobs.filter((j) => j.status === "sent").length,
        followedUpCount: jobs.filter((j) => j.status === "followed_up").length,
        repliedCount: jobs.filter((j) => j.status === "replied").length,
        bouncedCount: jobs.filter((j) => j.status === "bounced").length,
        failedCount: jobs.filter((j) => j.status === "failed").length,
        retryableFailedCount: jobs.filter(
          (j) => j.status === "failed" && j.targetEmail && j.targetEmail.length > 0
        ).length,
        skippedCount: jobs.filter((j) => j.status === "skipped").length,
        domains: jobs.map((j) => ({
          id: j.id,
          domainName: j.domainName,
          source: j.source,
          sourceUrl: j.sourceUrl || "",
          sourceNote: j.sourceNote || "",
          companyName: j.companyName || "",
          companySummary: j.companySummary || "",
          fitScore: j.fitScore,
          angle: j.angle || "",
          status: j.status,
          targetEmail: j.targetEmail || "",
          emailSource: j.emailSource || "",
          emailVerificationStatus: j.emailVerificationStatus || "",
          emailVerificationReason: j.emailVerificationReason || "",
          emailVerifiedAt: j.emailVerifiedAt,
          subject: j.subject || "",
          body: j.body || "",
          error: j.error || "",
          sentAt: j.sentAt,
          followUpAt: j.followUpAt,
          repliedAt: j.repliedAt,
        })),
      };
    });

    return NextResponse.json({
      campaigns: formattedCampaigns,
      events: recentEvents.reverse(),
      portfolioAutopilot,
      plan: user.plan,
      system: {
        worker: getWorkerStatus(),
        llm: getConfiguredLlmInfo(),
        llmStats: getLlmStats(),
        mailboxes: mailboxSummaries,
        maxMailboxes: user.plan.maxMailboxes,
        maxPerMailboxDailyCap: user.plan.maxPerMailboxDailyCap,
        activeMailboxCount: activeMailboxes.length,
        activeMailboxCapacityToday,
        allActiveMailboxesFull,
        dailySentToday: sentToday,
        dailyCap: getEffectiveDailyCapForUser(
          user.plan.dailySendCap,
          portfolioAutopilot.config.dailySendCap
        ),
        planDailyCap: user.plan.dailySendCap,
        maxDiscoveryRounds: user.plan.maxDiscoveryRounds,
        maxCampaignsPerDay: user.plan.maxCampaignsPerDay,
        planId: user.plan.id,
        planName: user.plan.name,
        aiEnabled: user.plan.aiEnabled,
        nextQuotaResetAt: getNextDailyQuotaResetAt().toISOString(),
        sendGapSeconds: getEffectiveSendGapSeconds(portfolioAutopilot.config),
        verifier: getVerifierInfo(),
        imapSync: getImapSyncStatusForUser(user.id),
      },
    });
  } catch (error: unknown) {
    console.error("[Campaigns] GET failed:", error);
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Internal error" },
      { status: 500 }
    );
  }
}

export async function POST(req: Request) {
  try {
    const user = await getAuthedUser();
    if (!user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const activeCount = await db.outboundCampaign.count({
      where: { userId: user.id, status: "running" },
    });
    if (activeCount >= user.plan.maxActiveCampaigns) {
      return NextResponse.json(
        {
          error: `Your ${user.plan.name} plan allows up to ${user.plan.maxActiveCampaigns} active campaign(s). Pause/complete one or upgrade your plan.`,
        },
        { status: 403 }
      );
    }

    const startOfDay = getStartOfDailyQuotaWindow();
    const todayKey = startOfDay.toISOString().slice(0, 10);
    const dbCreatedToday = await db.outboundCampaign.count({
      where: { userId: user.id, createdAt: { gte: startOfDay } },
    });
    const storedToday =
      user.campaignsCreatedDayKey === todayKey ? user.campaignsCreatedToday : 0;
    const createdToday = Math.max(dbCreatedToday, storedToday);

    if (
      user.plan.maxCampaignsPerDay !== null &&
      createdToday >= user.plan.maxCampaignsPerDay
    ) {
      return NextResponse.json(
        {
          error: `Your ${user.plan.name} plan allows up to ${user.plan.maxCampaignsPerDay} campaigns per day (deleting a campaign does not reset your daily limit). Upgrade to Starter or Pro for unlimited daily campaigns.`,
        },
        { status: 403 }
      );
    }

    const payload = await req.json();
    const {
      name,
      domains,
      seedDomain,
      askingPrice,
      mode,
      scopes,
      followUpEnabled,
      followUpDelayDays,
      minFitScore,
      outreachStyle,
      customInstructions,
      mailboxIds,
      allowTrademark,
    } = payload || {};

    const cleanSeed =
      typeof seedDomain === "string"
        ? seedDomain
            .trim()
            .toLowerCase()
            .replace(/^(https?:\/\/)?(www\.)?/, "")
            .replace(/\/.*$/, "")
        : "";

    const hasManualDomains =
      Array.isArray(domains) &&
      domains.some((d) => typeof d === "string" && d.trim().includes("."));

    if (!cleanSeed && !hasManualDomains) {
      return NextResponse.json(
        { error: "Please enter a valid domain name or manual target list." },
        { status: 400 }
      );
    }
    if (cleanSeed && !cleanSeed.includes(".")) {
      return NextResponse.json(
        { error: "Please enter a valid domain name (e.g. cloudpulse.com)." },
        { status: 400 }
      );
    }

    if (cleanSeed && allowTrademark !== true) {
      const autopilot = await db.autopilotConfig.findUnique({
        where: { userId: user.id },
      });
      const safety = checkDomainOutboundSafety(cleanSeed, {
        skipTrademarks: autopilot?.skipTrademarks ?? true,
        excludedPatterns: autopilot?.excludedPatterns ?? [],
      });
      if (safety.blocked) {
        return NextResponse.json(
          {
            error: `Blocked by trademark/brand safety guard: "${cleanSeed}" (${safety.reason}).`,
          },
          { status: 400 }
        );
      }
    }

    const campaignMode = mode === "review" ? "review" : "autopilot";
    const finalOutreachStyle = normalizeOutreachStyle(outreachStyle);
    const finalCustomInstructions = user.plan.aiEnabled
      ? sanitizeCustomInstructions(customInstructions)
      : null;
    const rawMailboxIds: string[] = Array.isArray(mailboxIds)
      ? Array.from(
          new Set<string>(
            mailboxIds
              .map((s: unknown) => String(s || "").trim())
              .filter(Boolean)
          )
        )
      : [];
    const finalMailboxIds =
      rawMailboxIds.length > 0
        ? (
            await db.outboundMailbox.findMany({
              where: { userId: user.id, id: { in: rawMailboxIds } },
              select: { id: true },
            })
          ).map((m) => m.id)
        : [];
    const validScopes =
      Array.isArray(scopes) && scopes.length > 0
        ? scopes
            .map((s) => String(s).trim().toLowerCase())
            .filter((s) => (ALL_CAMPAIGN_SCOPES as readonly string[]).includes(s))
        : [...ALL_CAMPAIGN_SCOPES];
    const finalScopes =
      validScopes.length > 0 ? validScopes : [...ALL_CAMPAIGN_SCOPES];

    const parsedPrice =
      askingPrice !== undefined &&
      askingPrice !== null &&
      String(askingPrice).trim() !== ""
        ? Number(askingPrice)
        : null;
    let finalAskingPrice =
      parsedPrice !== null && Number.isFinite(parsedPrice) && parsedPrice > 0
        ? parsedPrice
        : null;

    const cleanFollowUpEnabled =
      typeof followUpEnabled === "boolean" ? followUpEnabled : true;
    const cleanFollowUpDelayDays = Math.max(
      1,
      Math.min(30, Number(followUpDelayDays) || 4)
    );
    const cleanMinFitScore = Math.max(
      0,
      Math.min(
        95,
        Number.isFinite(Number(minFitScore)) ? Number(minFitScore) : 30
      )
    );
    const campaignName =
      typeof name === "string" && name.trim()
        ? name.trim()
        : `Outbound - ${cleanSeed || "Manual List"}`;

    if (cleanSeed) {
      if (finalAskingPrice === null) {
        const pd = await db.portfolioDomain.findUnique({
          where: { userId_name: { userId: user.id, name: cleanSeed } },
          select: { askingPrice: true },
        });
        if (pd?.askingPrice && pd.askingPrice > 0) {
          finalAskingPrice = pd.askingPrice;
        }
      }

      const campaign = await db.outboundCampaign.create({
        data: {
          userId: user.id,
          name: campaignName,
          sellDomain: cleanSeed,
          askingPrice: finalAskingPrice,
          mode: campaignMode,
          scopes: finalScopes,
          phase: "analyzing",
          followUpEnabled: cleanFollowUpEnabled,
          followUpDelayDays: cleanFollowUpDelayDays,
          minFitScore: cleanMinFitScore,
          outreachStyle: finalOutreachStyle,
          customInstructions: finalCustomInstructions,
          mailboxIds: finalMailboxIds,
          status: "running",
        },
      });

      await db.user.update({
        where: { id: user.id },
        data: {
          campaignsCreatedToday: createdToday + 1,
          campaignsCreatedDayKey: todayKey,
        },
      });

      await logOutboundEvent(
        campaign.id,
        "info",
        "campaign",
        `Launched ${campaignMode} agent for "${cleanSeed}" across ${finalScopes.length} scope(s).`
      );
      triggerWorkerNow();

      return NextResponse.json({
        success: true,
        campaignId: campaign.id,
        phase: "analyzing",
      });
    }

    const targetDomains = Array.from(
      new Set(
        (domains as string[])
          .map((d) => d.trim().toLowerCase())
          .filter((d) => d.length > 0 && d.includes("."))
      )
    ).slice(0, user.plan.maxProspectsPerCampaign);

    const campaign = await db.outboundCampaign.create({
      data: {
        userId: user.id,
        name: campaignName,
        sellDomain: null,
        askingPrice: finalAskingPrice,
        mode: campaignMode,
        scopes: finalScopes,
        phase: "processing",
        followUpEnabled: cleanFollowUpEnabled,
        followUpDelayDays: cleanFollowUpDelayDays,
        minFitScore: cleanMinFitScore,
        outreachStyle: finalOutreachStyle,
        customInstructions: finalCustomInstructions,
        mailboxIds: finalMailboxIds,
        status: "running",
      },
    });

    await db.outboundJob.createMany({
      data: targetDomains.map((domain) => ({
        campaignId: campaign.id,
        domainName: domain,
        sellDomain: domain,
        targetEmail: "",
        subject: "",
        body: "",
        source: "manual",
        status: "pending",
        scheduledFor: new Date(),
      })),
      skipDuplicates: true,
    });

    await db.user.update({
      where: { id: user.id },
      data: {
        campaignsCreatedToday: createdToday + 1,
        campaignsCreatedDayKey: todayKey,
      },
    });

    await logOutboundEvent(
      campaign.id,
      "info",
      "campaign",
      `Queued ${targetDomains.length} manual target domain(s) for enrichment & outreach.`
    );
    triggerWorkerNow();

    return NextResponse.json({
      success: true,
      campaignId: campaign.id,
      phase: "processing",
      totalJobs: targetDomains.length,
    });
  } catch (error: unknown) {
    console.error("[Campaigns] POST failed:", error);
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Internal error" },
      { status: 500 }
    );
  }
}

export async function PATCH(req: Request) {
  try {
    const user = await getAuthedUser();
    if (!user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const body = await req.json();
    const {
      campaignId,
      status,
      action,
      jobId,
      subject,
      body: emailBody,
      targetEmail,
    } = body || {};

    if (action === "sync_imap") {
      const result = await syncUserMailboxesImap(user.id, { force: true });
      return NextResponse.json({
        success: true,
        result,
        imapSync: getImapSyncStatusForUser(user.id),
      });
    }

    if (action === "set_send_gap") {
      const raw = Number(body?.sendGapSeconds);
      const sendGapSeconds = Math.max(
        MIN_SEND_GAP_SECONDS,
        Math.min(
          MAX_SEND_GAP_SECONDS,
          Number.isFinite(raw) && raw > 0 ? Math.round(raw) : DEFAULT_SEND_GAP_SECONDS
        )
      );
      await db.autopilotConfig.upsert({
        where: { userId: user.id },
        update: { sendGapSeconds },
        create: {
          userId: user.id,
          enabled: false,
          sendGapSeconds,
        },
      });
      return NextResponse.json({ success: true, sendGapSeconds });
    }

    // Verify ownership for any job-level action
    if (jobId) {
      const job = await db.outboundJob.findFirst({
        where: { id: String(jobId), campaign: { userId: user.id } },
        select: {
          id: true,
          campaignId: true,
          domainName: true,
          targetEmail: true,
        },
      });
      if (!job) {
        return NextResponse.json({ error: "Job not found." }, { status: 404 });
      }

      if (action === "mark_bounced") {
        if (!job.targetEmail) {
          return NextResponse.json(
            { error: "No email address on this job." },
            { status: 400 }
          );
        }
        const res = await recordBouncedEmail(
          job.targetEmail,
          "Marked bounced manually",
          user.id
        );
        return NextResponse.json({
          success: true,
          status: "bounced",
          updatedJobs: res.updatedJobs,
        });
      }

      if (action === "verify_job") {
        const emailToCheck = (
          typeof targetEmail === "string" && targetEmail.trim()
            ? targetEmail.trim()
            : job.targetEmail || ""
        ).toLowerCase();
        if (!emailToCheck) {
          return NextResponse.json(
            { error: "No email address to verify." },
            { status: 400 }
          );
        }
        const verification = await verifyEmailAddress(emailToCheck, {
          forceFresh: true,
        });
        await db.outboundJob.update({
          where: { id: job.id },
          data: {
            targetEmail: emailToCheck,
            emailVerificationStatus: verification.status,
            emailVerificationReason: verification.reason,
            emailVerifiedAt: new Date(),
          },
        });
        await logOutboundEvent(
          job.campaignId,
          verification.deliverable ? "info" : "warning",
          "verifier",
          `Manual verify ${emailToCheck} -> [${verification.status}] ${verification.reason}`
        );
        return NextResponse.json({ success: true, verification });
      }

      if (action === "approve_job") {
        const updateData: Record<string, unknown> = {
          status: "queued",
          scheduledFor: new Date(),
          error: null,
        };
        if (typeof subject === "string" && subject.trim())
          updateData.subject = subject.trim();
        if (typeof emailBody === "string" && emailBody.trim())
          updateData.body = emailBody.trim();
        if (typeof targetEmail === "string" && targetEmail.trim()) {
          const cleanEm = targetEmail.trim().toLowerCase();
          updateData.targetEmail = cleanEm;
          if (cleanEm !== job.targetEmail.toLowerCase()) {
            updateData.emailVerificationStatus = null;
            updateData.emailVerificationReason = null;
            updateData.emailVerifiedAt = null;
          }
        }
        await db.outboundJob.update({
          where: { id: job.id },
          data: updateData,
        });
        triggerWorkerNow();
        return NextResponse.json({ success: true, status: "queued" });
      }

      if (action === "skip_job") {
        await db.outboundJob.update({
          where: { id: job.id },
          data: { status: "skipped", error: "Skipped manually." },
        });
        return NextResponse.json({ success: true, status: "skipped" });
      }

      if (action === "retry_job") {
        await db.outboundJob.update({
          where: { id: job.id },
          data: {
            status: job.targetEmail ? "queued" : "pending",
            scheduledFor: new Date(),
            retryCount: 0,
            error: null,
          },
        });
        triggerWorkerNow();
        return NextResponse.json({ success: true });
      }
    }

    // Campaign-level actions (strictly scoped to user.id)
    if (!campaignId) {
      return NextResponse.json(
        { error: "Missing campaignId or jobId" },
        { status: 400 }
      );
    }
    const camp = await db.outboundCampaign.findFirst({
      where: { id: String(campaignId), userId: user.id },
      select: {
        id: true,
        name: true,
        status: true,
        phase: true,
        sellDomain: true,
        analysis: true,
      },
    });
    if (!camp) {
      return NextResponse.json({ error: "Campaign not found" }, { status: 404 });
    }

    if (action === "discover_more") {
      if (!camp.sellDomain) {
        return NextResponse.json(
          { error: "Manual-list campaigns do not support automated discovery rounds." },
          { status: 400 }
        );
      }
      if (camp.phase === "analyzing" || camp.phase === "discovering") {
        return NextResponse.json(
          { error: "Buyer discovery is already running for this campaign." },
          { status: 409 }
        );
      }
      if (camp.status !== "running") {
        const activeCount = await db.outboundCampaign.count({
          where: { userId: user.id, status: "running" },
        });
        if (activeCount >= user.plan.maxActiveCampaigns) {
          return NextResponse.json(
            {
              error: `Your ${user.plan.name} plan allows up to ${user.plan.maxActiveCampaigns} active campaign(s). Pause/complete one or upgrade your plan.`,
            },
            { status: 403 }
          );
        }
      }
      const meta = readDiscoveryMeta(camp.analysis);
      const maxRounds = Math.min(
        MAX_MANUAL_DISCOVERY_ROUNDS,
        user.plan.maxDiscoveryRounds
      );
      if (meta.round >= maxRounds) {
        return NextResponse.json(
          {
            error:
              user.plan.maxDiscoveryRounds <= 1
                ? "Multi-round Find More discovery is available on Starter and Pro plans. Upgrade under Billing to run up to 5 discovery rounds."
                : `Maximum of ${maxRounds} discovery rounds reached for this campaign.`,
          },
          { status: user.plan.maxDiscoveryRounds <= 1 ? 403 : 400 }
        );
      }
      const nextRound = meta.round + 1;
      const existingObj =
        camp.analysis && typeof camp.analysis === "object"
          ? (camp.analysis as Record<string, unknown>)
          : {};
      await db.outboundCampaign.update({
        where: { id: camp.id },
        data: {
          phase: "analyzing",
          status: "running",
          analysis: {
            ...existingObj,
            discoveryRound: nextRound,
            discoveryExhausted: false,
          } as unknown as Prisma.InputJsonValue,
        },
      });
      await logOutboundEvent(
        camp.id,
        "info",
        "campaign",
        `Triggered Round ${nextRound} buyer discovery (excluding previously found businesses)...`
      );
      triggerWorkerNow();
      return NextResponse.json({ success: true, round: nextRound });
    }

    if (action === "approve_all_drafts") {
      const res = await db.outboundJob.updateMany({
        where: { campaignId: camp.id, status: "draft_ready" },
        data: { status: "queued", scheduledFor: new Date(), error: null },
      });
      if (camp.status !== "running") {
        await db.outboundCampaign.update({
          where: { id: camp.id },
          data: { status: "running", phase: "processing" },
        });
      }
      await logOutboundEvent(
        camp.id,
        "info",
        "campaign",
        `Approved ${res.count} draft(s) and queued for sending.`
      );
      triggerWorkerNow();
      return NextResponse.json({ success: true, approved: res.count });
    }

    if (action === "retry_failed") {
      const res = await db.outboundJob.updateMany({
        where: {
          campaignId: camp.id,
          status: "failed",
          targetEmail: { not: "" },
        },
        data: {
          status: "queued",
          scheduledFor: new Date(),
          retryCount: 0,
          error: null,
        },
      });
      await logOutboundEvent(
        camp.id,
        "info",
        "campaign",
        `Re-queued ${res.count} failed job(s).`
      );
      triggerWorkerNow();
      return NextResponse.json({ success: true, retried: res.count });
    }

    if (status === "running" || status === "paused") {
      if (status === "running" && camp.status !== "running") {
        const activeCount = await db.outboundCampaign.count({
          where: { userId: user.id, status: "running" },
        });
        if (activeCount >= user.plan.maxActiveCampaigns) {
          return NextResponse.json(
            {
              error: `Your ${user.plan.name} plan allows up to ${user.plan.maxActiveCampaigns} active campaign(s).`,
            },
            { status: 403 }
          );
        }
      }
      await db.outboundCampaign.update({
        where: { id: camp.id },
        data: { status },
      });
      await logOutboundEvent(
        camp.id,
        "info",
        "campaign",
        status === "running" ? "Campaign resumed." : "Campaign paused."
      );
      if (status === "running") triggerWorkerNow();
      return NextResponse.json({ success: true, status });
    }

    return NextResponse.json({ error: "Invalid action" }, { status: 400 });
  } catch (error: unknown) {
    console.error("[Campaigns] PATCH failed:", error);
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Internal error" },
      { status: 500 }
    );
  }
}

export async function DELETE(req: Request) {
  try {
    const user = await getAuthedUser();
    if (!user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    const url = new URL(req.url);
    const id = url.searchParams.get("id");
    if (!id) {
      return NextResponse.json({ error: "Missing campaign id" }, { status: 400 });
    }
    const res = await db.outboundCampaign.deleteMany({
      where: { id, userId: user.id },
    });
    if (res.count === 0) {
      return NextResponse.json({ error: "Campaign not found" }, { status: 404 });
    }
    return NextResponse.json({ success: true });
  } catch (error: unknown) {
    console.error("[Campaigns] DELETE failed:", error);
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Internal error" },
      { status: 500 }
    );
  }
}
