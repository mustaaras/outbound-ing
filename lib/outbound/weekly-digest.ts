import crypto from "crypto";
import { db } from "@/lib/db";
import { getEffectivePlan } from "@/lib/plans";
import { getPortfolioAutopilotSummaryForUser } from "@/lib/outbound/processor";
import {
  isBrevoConfigured,
  sendWeeklyDigestEmail,
  type WeeklyDigestDomainRow,
  type WeeklyDigestPayload,
} from "@/lib/transactional-email";

const WEEK_MS = 7 * 24 * 60 * 60 * 1000;
const MIN_DAYS_BETWEEN_DIGESTS_MS = 6 * 24 * 60 * 60 * 1000;
const CHECK_THROTTLE_MS = 60 * 60 * 1000; // check at most once/hour inside worker

const globalForDigest = globalThis as unknown as {
  __outboundingLastDigestCheckAt?: number;
  __outboundingDigestRunning?: boolean;
};

function getSigningSecret(): string {
  return (
    process.env.AUTH_SECRET?.trim() ||
    process.env.ENCRYPTION_KEY?.trim() ||
    "outbound-ing-digest-fallback-secret"
  );
}

function getAppUrl(): string {
  return (
    process.env.NEXT_PUBLIC_APP_URL ||
    process.env.AUTH_URL ||
    "https://outbound.ing"
  ).replace(/\/+$/, "");
}

export function createDigestUnsubscribeToken(userId: string): string {
  return crypto
    .createHmac("sha256", getSigningSecret())
    .update(`weekly-digest:${userId}`)
    .digest("hex");
}

export function verifyDigestUnsubscribeToken(
  userId: string,
  token: string
): boolean {
  if (!userId || !token) return false;
  const expected = createDigestUnsubscribeToken(userId);
  const a = Buffer.from(expected, "utf8");
  const b = Buffer.from(token.trim(), "utf8");
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

function formatShortDateRange(start: Date, end: Date): string {
  const fmt = new Intl.DateTimeFormat("en-US", {
    month: "short",
    day: "numeric",
    timeZone: "UTC",
  });
  return `${fmt.format(start)}–${fmt.format(end)}`;
}

export async function buildWeeklyDigestForUser(
  userId: string,
  now = new Date()
): Promise<{
  payload: WeeklyDigestPayload;
  hasActivityOrPortfolio: boolean;
} | null> {
  const user = await db.user.findUnique({
    where: { id: userId },
    select: {
      id: true,
      email: true,
      name: true,
      senderName: true,
      planTier: true,
      subscriptionStatus: true,
    },
  });
  if (!user) return null;

  const since = new Date(now.getTime() - WEEK_MS);
  const plan = getEffectivePlan(user);

  const [
    sent7d,
    followUps7d,
    replied7d,
    bounced7d,
    discovered7d,
    draftsAwaitingReview,
    mailboxErrors,
    activeDomains,
    campaigns,
    autopilotSummary,
  ] = await Promise.all([
    db.outboundJob.count({
      where: {
        sentAt: { gte: since },
        campaign: { userId },
      },
    }),
    db.outboundJob.count({
      where: {
        status: "followed_up",
        updatedAt: { gte: since },
        campaign: { userId },
      },
    }),
    db.outboundJob.count({
      where: {
        OR: [
          { repliedAt: { gte: since } },
          { status: "replied", updatedAt: { gte: since } },
        ],
        campaign: { userId },
      },
    }),
    db.outboundJob.count({
      where: {
        status: "bounced",
        updatedAt: { gte: since },
        campaign: { userId },
      },
    }),
    db.outboundJob.count({
      where: {
        createdAt: { gte: since },
        campaign: { userId },
      },
    }),
    db.outboundJob.count({
      where: {
        status: "draft_ready",
        campaign: { userId, status: "running" },
      },
    }),
    db.outboundMailbox.count({
      where: {
        userId,
        isActive: true,
        lastError: { not: null },
      },
    }),
    db.portfolioDomain.count({
      where: {
        userId,
        status: { notIn: ["sold", "delisted"] },
      },
    }),
    db.outboundCampaign.findMany({
      where: { userId },
      orderBy: { updatedAt: "desc" },
      take: 12,
      select: {
        id: true,
        sellDomain: true,
        name: true,
        status: true,
        jobs: {
          select: {
            status: true,
            sentAt: true,
            repliedAt: true,
            updatedAt: true,
          },
        },
      },
    }),
    getPortfolioAutopilotSummaryForUser(userId),
  ]);

  const topDomains: WeeklyDigestDomainRow[] = campaigns
    .map((c) => {
      const s7 = c.jobs.filter((j) => j.sentAt && j.sentAt >= since).length;
      const r7 = c.jobs.filter(
        (j) =>
          (j.repliedAt && j.repliedAt >= since) ||
          (j.status === "replied" && j.updatedAt >= since)
      ).length;
      const q = c.jobs.filter(
        (j) => j.status === "queued" || j.status === "sending"
      ).length;
      return {
        domain: c.sellDomain || c.name,
        sent7d: s7,
        replied7d: r7,
        queued: q,
        status: c.status,
      };
    })
    .filter((r) => r.sent7d > 0 || r.replied7d > 0 || r.queued > 0 || r.status === "running")
    .sort((a, b) => b.sent7d - a.sent7d || b.replied7d - a.replied7d || b.queued - a.queued)
    .slice(0, 6);

  const replyRate = sent7d > 0 ? Math.round((replied7d / sent7d) * 1000) / 10 : 0;
  const bounceRate = sent7d > 0 ? Math.round((bounced7d / sent7d) * 1000) / 10 : 0;
  const token = createDigestUnsubscribeToken(user.id);
  const unsubscribeUrl = `${getAppUrl()}/api/digest/unsubscribe?uid=${encodeURIComponent(
    user.id
  )}&t=${encodeURIComponent(token)}`;

  const hasActivityOrPortfolio =
    sent7d > 0 ||
    replied7d > 0 ||
    discovered7d > 0 ||
    draftsAwaitingReview > 0 ||
    activeDomains > 0 ||
    campaigns.length > 0;

  return {
    hasActivityOrPortfolio,
    payload: {
      to: user.email,
      name: user.name || user.senderName || user.email.split("@")[0],
      periodLabel: formatShortDateRange(since, now),
      planName: plan.name,
      sent7d,
      followUps7d,
      replied7d,
      bounced7d,
      discovered7d,
      replyRate,
      bounceRate,
      draftsAwaitingReview,
      mailboxErrors,
      activeDomains,
      autopilotEnabled: Boolean(autopilotSummary.config.enabled),
      autopilotRemaining: autopilotSummary.remainingCount,
      nextDomainName: autopilotSummary.nextDomain?.name || null,
      topDomains,
      unsubscribeUrl,
    },
  };
}

export async function sendWeeklyDigestForUser(
  userId: string,
  opts?: { isTest?: boolean; force?: boolean; now?: Date }
): Promise<{ sent: boolean; skippedReason?: string }> {
  const now = opts?.now ?? new Date();
  const built = await buildWeeklyDigestForUser(userId, now);
  if (!built) return { sent: false, skippedReason: "user_not_found" };

  if (!opts?.isTest && !opts?.force && !built.hasActivityOrPortfolio) {
    return { sent: false, skippedReason: "no_activity" };
  }

  const res = await sendWeeklyDigestEmail({
    ...built.payload,
    isTest: Boolean(opts?.isTest),
  });

  if (res.sent && !opts?.isTest) {
    await db.user.update({
      where: { id: userId },
      data: { lastWeeklyDigestAt: now },
    });
  }

  return res;
}

export async function runDueWeeklyDigests(opts?: {
  ignoreScheduleWindow?: boolean;
  now?: Date;
}): Promise<{
  checked: number;
  sent: number;
  skipped: number;
  failed: number;
  skippedWindow?: boolean;
}> {
  const now = opts?.now ?? new Date();

  if (!opts?.ignoreScheduleWindow) {
    const day = now.getUTCDay(); // 1 = Monday
    const hour = now.getUTCHours();
    if (day !== 1 || hour < 7 || hour > 12) {
      return { checked: 0, sent: 0, skipped: 0, failed: 0, skippedWindow: true };
    }
  }

  if (!isBrevoConfigured()) {
    return { checked: 0, sent: 0, skipped: 0, failed: 0 };
  }

  const cutoff = new Date(now.getTime() - MIN_DAYS_BETWEEN_DIGESTS_MS);
  const dueUsers = await db.user.findMany({
    where: {
      weeklyDigestEnabled: true,
      OR: [
        { lastWeeklyDigestAt: null },
        { lastWeeklyDigestAt: { lte: cutoff } },
      ],
    },
    select: { id: true, email: true },
    take: 500,
  });

  let sent = 0;
  let skipped = 0;
  let failed = 0;

  for (const u of dueUsers) {
    try {
      const res = await sendWeeklyDigestForUser(u.id, { now });
      if (res.sent) sent++;
      else skipped++;
    } catch (err) {
      failed++;
      console.error(`[Weekly Digest] Failed for ${u.email}:`, err);
    }
  }

  return { checked: dueUsers.length, sent, skipped, failed };
}

export async function maybeRunWeeklyDigests(): Promise<void> {
  if (globalForDigest.__outboundingDigestRunning) return;
  const nowMs = Date.now();
  const lastCheck = globalForDigest.__outboundingLastDigestCheckAt || 0;
  if (nowMs - lastCheck < CHECK_THROTTLE_MS) return;

  globalForDigest.__outboundingLastDigestCheckAt = nowMs;
  globalForDigest.__outboundingDigestRunning = true;
  try {
    const res = await runDueWeeklyDigests({ ignoreScheduleWindow: false });
    if (res.sent > 0 || res.failed > 0) {
      console.log(
        `[Weekly Digest] Sent ${res.sent}, skipped ${res.skipped}, failed ${res.failed}.`
      );
    }
  } finally {
    globalForDigest.__outboundingDigestRunning = false;
  }
}
