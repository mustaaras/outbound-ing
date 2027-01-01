import type { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import {
  getEffectivePlan,
  HIGH_VOLUME_DAILY_CAP_THRESHOLD,
  PLANS,
  type PlanLimits,
  type PlanTier,
} from "@/lib/plans";
import {
  analyzeDomain,
  expandDiscoveryForRound,
  MAX_AUTOPILOT_DISCOVERY_ROUNDS,
  readDiscoveryMeta,
  type DomainAnalysis,
} from "@/lib/outbound/analyzer";
import { ALL_CAMPAIGN_SCOPES, runDiscoveryScouts } from "@/lib/outbound/scouts";
import { checkDomainOutboundSafety } from "@/lib/outbound/trademark";
import {
  enrichProspectDomain,
  calculateFitScore,
  hasMxRecord,
} from "@/lib/outbound/scraper";
import { generatePersonalizedPitch } from "@/lib/outbound/ai";
import { normalizeSubjectKey, pickPoolSubject } from "@/lib/outbound/subjects";
import {
  normalizeOutreachStyle,
  normalizePortfolioPriority,
  prismaOrderByForPriority,
  sanitizeCustomInstructions,
  type OutreachStyle,
  type PortfolioPriority,
} from "@/lib/outbound/strategies";
import {
  formatSmtpAuthHint,
  getDecryptedUserMailboxes,
  invalidateMailboxTransporter,
  isPermanentSmtpAuthError,
  sendOutboundEmail,
  type DecryptedMailbox,
} from "@/lib/outbound/mailer";
import {
  verifyEmailAddress,
  verifyCandidateList,
  getVerifierInfo,
} from "@/lib/outbound/verifier";
import { syncAllActiveUsersImap } from "@/lib/outbound/imap-sync";

export const MIN_SEND_GAP_SECONDS = 600; // Hard 10-minute floor across all plans
export const DEFAULT_SEND_GAP_SECONDS = 600; // Safe 10-minute default
export const MAX_SEND_GAP_SECONDS = 3600; // 60-minute max
export const DEFAULT_AUTOPILOT_SCOPES = [...ALL_CAMPAIGN_SCOPES];
export const DAILY_SEND_CAP = Math.max(
  1,
  Number(process.env.OUTBOUND_DAILY_CAP) || 150
);
export const COOLDOWN_DAYS = Math.max(
  1,
  Number(process.env.OUTBOUND_COOLDOWN_DAYS) || 30
);
export const MAX_SEND_RETRIES = 5;
export const RETRY_BACKOFF_MS = 5 * 60 * 1000;
export const TICK_BUDGET_MS = Math.max(
  15000,
  Number(process.env.OUTBOUND_TICK_BUDGET_MS) || 80000
);
export const GENERATE_RESERVE_MS = 20000;
export const STUCK_MS = 3 * 60 * 1000;
export const STUCK_DISCOVERY_MS = 15 * 60 * 1000;
export const ENRICH_BATCH_SIZE = Math.max(
  1,
  Number(process.env.OUTBOUND_ENRICH_BATCH_SIZE) || 12
);
export const PHASE2_CONCURRENCY = Math.max(
  1,
  Number(process.env.OUTBOUND_PHASE2_CONCURRENCY) || 12
);
export const MAX_READY_DRAFT_BUFFER = Math.max(
  5,
  Number(process.env.OUTBOUND_DRAFT_BUFFER) || 25
);

const IN_FLIGHT_STATUSES = [
  "pending",
  "enriching",
  "queued",
  "sending",
  "draft_ready",
];

const globalForProcessor = globalThis as unknown as {
  __outboundingTickActive?: boolean;
};

const lastSentByMailbox = new Map<string, Date>();
const nextSendAllowedByMailbox = new Map<string, Date>();
const mailboxRotateByUser = new Map<string, number>();
const quotaLoggedDayByUser = new Map<string, string>();

async function mapWithConcurrency<T, R>(
  items: T[],
  concurrency: number,
  fn: (item: T) => Promise<R>
): Promise<R[]> {
  const results: R[] = new Array(items.length);
  let index = 0;

  async function next() {
    const i = index++;
    if (i >= items.length) return;
    results[i] = await fn(items[i]);
    await next();
  }

  const workers = Array.from(
    { length: Math.min(concurrency, items.length) },
    next
  );
  await Promise.all(workers);
  return results;
}

export interface OutboundAction {
  action: string;
  userId?: string;
  campaignId?: string;
  domain?: string;
  targetEmail?: string;
  reason?: string;
  error?: string;
  attempt?: number;
  campaignName?: string;
  fitScore?: number;
  isFollowUp?: boolean;
  prospectsCount?: number;
}

export async function logOutboundEvent(
  campaignId: string,
  level: "info" | "success" | "warning" | "error",
  scope: string | null,
  message: string
): Promise<void> {
  try {
    await db.outboundEvent.create({
      data: {
        campaignId,
        level,
        scope: scope || undefined,
        message: message.slice(0, 600),
      },
    });
  } catch (err) {
    console.error("[Outbound Event] Failed to persist log event:", err);
  }
}

async function batchCheckOptOut(emails: string[]): Promise<Set<string>> {
  if (emails.length === 0) return new Set();
  const rows = await db.optOut.findMany({
    where: { email: { in: emails.map((e) => e.toLowerCase()) } },
    select: { email: true },
  });
  return new Set(rows.map((r) => r.email.toLowerCase()));
}

export function getStartOfDailyQuotaWindow(now = new Date()): Date {
  const startOfDay = new Date(now);
  startOfDay.setHours(0, 0, 0, 0);
  return startOfDay;
}

export function getNextDailyQuotaResetAt(now = new Date()): Date {
  const start = getStartOfDailyQuotaWindow(now);
  return new Date(start.getTime() + 24 * 60 * 60 * 1000);
}

async function logDailyQuotaReachedOnce(params: {
  userId: string;
  campaignId: string;
  kind: "plan" | "mailbox";
  sentToday: number;
  effectiveDailyCap: number;
  planName: string;
  now: Date;
  maxPerMailboxDailyCap?: number;
  activeMailboxCount?: number;
  maxMailboxes?: number;
  planDailyCap?: number;
}): Promise<void> {
  const startOfDay = getStartOfDailyQuotaWindow(params.now);
  const nextResetAt = getNextDailyQuotaResetAt(params.now);
  const dayKey = startOfDay.toISOString();
  const memKey = `${params.userId}:${params.kind}`;
  if (quotaLoggedDayByUser.get(memKey) === dayKey) return;

  const scope = params.kind === "plan" ? "quota" : "mailbox-quota";
  const existing = await db.outboundEvent.findFirst({
    where: {
      scope,
      createdAt: { gte: startOfDay },
      campaign: { userId: params.userId },
    },
    select: { id: true },
  });
  if (existing) {
    quotaLoggedDayByUser.set(memKey, dayKey);
    return;
  }

  quotaLoggedDayByUser.set(memKey, dayKey);
  const token = `[[ts:${nextResetAt.toISOString()}]]`;
  const canAddMailbox =
    params.kind === "mailbox" &&
    Boolean(params.maxMailboxes) &&
    params.activeMailboxCount !== undefined &&
    params.activeMailboxCount < (params.maxMailboxes as number) &&
    Boolean(params.maxPerMailboxDailyCap);

  const message =
    params.kind === "plan"
      ? `Daily quota limit reached (${params.sentToday}/${params.effectiveDailyCap} emails sent today on ${params.planName} plan). Sending is paused and will automatically resume ${token}.`
      : canAddMailbox
        ? `All connected mailboxes reached their daily limit (${params.sentToday} sent today). The ${params.maxPerMailboxDailyCap}/day per-mailbox limit is enforced for sender safety — add a ${params.activeMailboxCount === 1 ? "second" : "new"} mailbox (up to ${params.maxMailboxes} on ${params.planName}, up to ${params.planDailyCap ?? params.effectiveDailyCap}/day total) to increase your daily sending rate, or sending will automatically resume ${token}.`
        : `All connected mailboxes reached their daily send limit (${params.sentToday}/${params.effectiveDailyCap} today). Sending will automatically resume ${token}.`;

  await logOutboundEvent(params.campaignId, "warning", scope, message);
}

export async function dailySentCountsByMailboxForUser(
  userId: string,
  mailboxIds?: string[],
  now = new Date()
): Promise<Map<string, number>> {
  const startOfDay = getStartOfDailyQuotaWindow(now);
  const rows = await db.outboundJob.groupBy({
    by: ["senderMailboxId"],
    where: {
      sentAt: { gte: startOfDay },
      campaign: { userId },
      senderMailboxId:
        mailboxIds && mailboxIds.length > 0
          ? { in: mailboxIds }
          : { not: null },
    },
    _count: { id: true },
  });
  const map = new Map<string, number>();
  for (const row of rows) {
    if (row.senderMailboxId) {
      map.set(row.senderMailboxId, row._count.id);
    }
  }
  return map;
}

export async function dailySentCountForUser(
  userId: string,
  now = new Date()
): Promise<number> {
  const startOfDay = getStartOfDailyQuotaWindow(now);
  return db.outboundJob.count({
    where: {
      sentAt: { gte: startOfDay },
      campaign: { userId },
    },
  });
}

export function getEffectiveSendGapSeconds(
  autopilot?: { enabled?: boolean; sendGapSeconds?: number } | null
): number {
  const configured = Number(autopilot?.sendGapSeconds);
  if (Number.isFinite(configured) && configured > 0) {
    return Math.max(
      MIN_SEND_GAP_SECONDS,
      Math.min(MAX_SEND_GAP_SECONDS, Math.round(configured))
    );
  }
  return DEFAULT_SEND_GAP_SECONDS;
}

export function getEffectiveDailyCapForUser(
  planDailyCap: number,
  autopilotDailyCap?: number | null
): number {
  if (
    autopilotDailyCap &&
    Number.isFinite(autopilotDailyCap) &&
    autopilotDailyCap > 0
  ) {
    return Math.max(1, Math.min(planDailyCap, Math.round(autopilotDailyCap)));
  }
  return planDailyCap;
}

export async function syncUserCapsForPlan(
  userId: string,
  planTier: PlanTier,
  opts?: { onlyIfOlderThan?: Date }
): Promise<boolean> {
  if (planTier === "free") return false;

  const targetPlan = PLANS[planTier];
  const defaultPaidMailboxCap = Math.min(
    HIGH_VOLUME_DAILY_CAP_THRESHOLD,
    targetPlan.maxPerMailboxDailyCap
  );
  const defaultPaidAutopilotCap = Math.min(
    HIGH_VOLUME_DAILY_CAP_THRESHOLD,
    targetPlan.dailySendCap
  );
  const mailboxCapCeiling = opts?.onlyIfOlderThan
    ? PLANS.free.maxPerMailboxDailyCap
    : Math.min(40, defaultPaidMailboxCap - 1);
  const timeFilter = opts?.onlyIfOlderThan
    ? { updatedAt: { lt: opts.onlyIfOlderThan } }
    : {};
  const now = new Date();

  const [mbRes, apRes] = await Promise.all([
    db.outboundMailbox.updateMany({
      where: {
        userId,
        dailyCap: { lte: mailboxCapCeiling },
        ...timeFilter,
      },
      data: { dailyCap: defaultPaidMailboxCap, updatedAt: now },
    }),
    db.autopilotConfig.updateMany({
      where: {
        userId,
        dailySendCap: { lte: PLANS.free.dailySendCap },
        ...timeFilter,
      },
      data: { dailySendCap: defaultPaidAutopilotCap, updatedAt: now },
    }),
  ]);

  const changed = mbRes.count > 0 || apRes.count > 0;
  if (changed) {
    quotaLoggedDayByUser.delete(userId);
  }
  return changed;
}

function getMailboxNextAllowedAt(
  mailboxId: string,
  sendGapSeconds: number,
  dbLastSent: Date | undefined
): Date | null {
  const cachedLast = lastSentByMailbox.get(mailboxId);
  let latestSent: Date | null = null;
  if (dbLastSent && (!cachedLast || dbLastSent > cachedLast)) {
    lastSentByMailbox.set(mailboxId, dbLastSent);
    latestSent = dbLastSent;
  } else if (cachedLast) {
    latestSent = cachedLast;
  }

  const memNext = nextSendAllowedByMailbox.get(mailboxId) ?? null;
  const computedNext = latestSent
    ? new Date(latestSent.getTime() + sendGapSeconds * 1000)
    : null;

  if (memNext && computedNext) {
    return memNext > computedNext ? memNext : computedNext;
  }
  return memNext ?? computedNext;
}

function pickFromMailboxPool(
  userId: string,
  pool: DecryptedMailbox[],
  now: Date,
  sendGapSeconds: number,
  maxPerMailboxDailyCap: number,
  sentById: Map<string, number>,
  lastSentById: Map<string, Date>,
  preferredMailboxId?: string | null
): {
  mailbox: DecryptedMailbox | null;
  earliestNextAllowed: Date | null;
  anyUnderCap: boolean;
  remainingPoolCapacityExcludingPicked: number;
} {
  if (pool.length === 0) {
    return {
      mailbox: null,
      earliestNextAllowed: null,
      anyUnderCap: false,
      remainingPoolCapacityExcludingPicked: 0,
    };
  }

  const computeRemaining = (pickedId: string) =>
    pool.reduce((sum, other) => {
      if (other.id === pickedId) return sum;
      const otherUsed = sentById.get(other.id) || 0;
      const otherCap = Math.min(other.dailyCap, maxPerMailboxDailyCap);
      return sum + Math.max(0, otherCap - otherUsed);
    }, 0);

  if (preferredMailboxId) {
    const preferred = pool.find((m) => m.id === preferredMailboxId);
    if (preferred) {
      const used = sentById.get(preferred.id) || 0;
      const cap = Math.min(preferred.dailyCap, maxPerMailboxDailyCap);
      if (used < cap) {
        const nextAllowed = getMailboxNextAllowedAt(
          preferred.id,
          sendGapSeconds,
          lastSentById.get(preferred.id)
        );
        if (!nextAllowed || now >= nextAllowed) {
          return {
            mailbox: preferred,
            earliestNextAllowed: null,
            anyUnderCap: true,
            remainingPoolCapacityExcludingPicked: computeRemaining(preferred.id),
          };
        }
      }
    }
  }

  let earliestNextAllowed: Date | null = null;
  let anyUnderCap = false;
  const startIdx = (mailboxRotateByUser.get(userId) || 0) % pool.length;
  for (let i = 0; i < pool.length; i++) {
    const idx = (startIdx + i) % pool.length;
    const mb = pool[idx];
    const used = sentById.get(mb.id) || 0;
    const effectiveMbCap = Math.min(mb.dailyCap, maxPerMailboxDailyCap);
    if (used >= effectiveMbCap) continue;
    anyUnderCap = true;

    const nextAllowed = getMailboxNextAllowedAt(
      mb.id,
      sendGapSeconds,
      lastSentById.get(mb.id)
    );
    if (nextAllowed && now < nextAllowed) {
      if (!earliestNextAllowed || nextAllowed < earliestNextAllowed) {
        earliestNextAllowed = nextAllowed;
      }
      continue;
    }

    mailboxRotateByUser.set(userId, idx + 1);
    return {
      mailbox: mb,
      earliestNextAllowed: null,
      anyUnderCap: true,
      remainingPoolCapacityExcludingPicked: computeRemaining(mb.id),
    };
  }

  return {
    mailbox: null,
    earliestNextAllowed,
    anyUnderCap,
    remainingPoolCapacityExcludingPicked: 0,
  };
}

export interface AutopilotConfigData {
  enabled: boolean;
  sendGapSeconds: number;
  dailySendCap: number;
  minFitScore: number;
  followUpEnabled: boolean;
  followUpDelayDays: number;
  minDomainPrice: number;
  skipTrademarks: boolean;
  excludedPatterns: string[];
  scopes: string[];
  queuePriority: PortfolioPriority;
  outreachStyle: OutreachStyle;
  customInstructions: string | null;
  mailboxIds: string[];
}

export interface PortfolioAutopilotSummary {
  config: AutopilotConfigData;
  totalAvailable: number;
  processedCount: number;
  skippedTrademarkCount: number;
  remainingCount: number;
  nextDomain: {
    name: string;
    price: number | null;
    expiresAt: string | null;
    nextRound?: number;
  } | null;
}

export function getDefaultAutopilotConfig(): AutopilotConfigData {
  return {
    enabled: false,
    sendGapSeconds: DEFAULT_SEND_GAP_SECONDS,
    dailySendCap: HIGH_VOLUME_DAILY_CAP_THRESHOLD,
    minFitScore: 70,
    followUpEnabled: true,
    followUpDelayDays: 4,
    minDomainPrice: 0,
    skipTrademarks: true,
    excludedPatterns: [],
    scopes: [...DEFAULT_AUTOPILOT_SCOPES],
    queuePriority: "soonest_expiring",
    outreachStyle: "direct_owner",
    customInstructions: null,
    mailboxIds: [],
  };
}

export async function getPortfolioAutopilotSummaryForUser(
  userId: string,
  opts?: { maxDiscoveryRounds?: number }
): Promise<PortfolioAutopilotSummary> {
  const [row, userRow] = await Promise.all([
    db.autopilotConfig.findUnique({ where: { userId } }),
    opts?.maxDiscoveryRounds !== undefined
      ? Promise.resolve(null)
      : db.user.findUnique({
          where: { id: userId },
          select: { email: true, planTier: true, subscriptionStatus: true },
        }),
  ]);
  const maxDiscoveryRounds =
    opts?.maxDiscoveryRounds ??
    (userRow ? getEffectivePlan(userRow).maxDiscoveryRounds : PLANS.free.maxDiscoveryRounds);
  const effectiveMaxAutopilotRounds = Math.min(
    MAX_AUTOPILOT_DISCOVERY_ROUNDS,
    Math.max(1, maxDiscoveryRounds)
  );
  const config: AutopilotConfigData = row
    ? {
        enabled: row.enabled,
        sendGapSeconds: row.sendGapSeconds,
        dailySendCap: row.dailySendCap,
        minFitScore: row.minFitScore,
        followUpEnabled: row.followUpEnabled,
        followUpDelayDays: row.followUpDelayDays,
        minDomainPrice: row.minDomainPrice,
        skipTrademarks: row.skipTrademarks,
        excludedPatterns: row.excludedPatterns,
        scopes: row.scopes,
        queuePriority: normalizePortfolioPriority(row.queuePriority),
        outreachStyle: normalizeOutreachStyle(row.outreachStyle),
        customInstructions: sanitizeCustomInstructions(row.customInstructions),
        mailboxIds: row.mailboxIds || [],
      }
    : getDefaultAutopilotConfig();

  const now = new Date();
  const minPrice = Math.max(0, config.minDomainPrice || 0);

  const [activeDomains, existingCampaigns] = await Promise.all([
    db.portfolioDomain.findMany({
      where: {
        userId,
        status: "active",
        AND: [
          { OR: [{ expiresAt: null }, { expiresAt: { gt: now } }] },
          ...(minPrice > 0 ? [{ askingPrice: { gte: minPrice } }] : []),
        ],
      },
      select: { name: true, askingPrice: true, expiresAt: true },
      orderBy: prismaOrderByForPriority(config.queuePriority),
    }),
    db.outboundCampaign.findMany({
      where: { userId, sellDomain: { not: null } },
      orderBy: { createdAt: "desc" },
      select: { sellDomain: true, status: true, analysis: true },
    }),
  ]);

  const campaignsByDomain = new Map<
    string,
    Array<{ sellDomain: string | null; status: string; analysis: unknown }>
  >();
  for (const c of existingCampaigns) {
    const key = (c.sellDomain || "").trim().toLowerCase();
    if (!key) continue;
    const arr = campaignsByDomain.get(key) || [];
    arr.push(c);
    campaignsByDomain.set(key, arr);
  }

  let processedCount = 0;
  let skippedTrademarkCount = 0;
  let untouchedCount = 0;
  let nextDomain: {
    name: string;
    price: number | null;
    expiresAt: string | null;
    nextRound?: number;
  } | null = null;
  const cycleCandidates: Array<{
    name: string;
    price: number | null;
    expiresAt: string | null;
    maxRound: number;
  }> = [];

  for (const d of activeDomains) {
    const lower = d.name.trim().toLowerCase();
    const safety = checkDomainOutboundSafety(lower, {
      skipTrademarks: config.skipTrademarks,
      excludedPatterns: config.excludedPatterns,
    });
    const domainCamps = campaignsByDomain.get(lower);

    if (domainCamps && domainCamps.length > 0) {
      processedCount++;
      if (safety.blocked) continue;
      // Never cycle a domain that is currently running or paused
      if (domainCamps.some((c) => c.status === "running" || c.status === "paused")) {
        continue;
      }
      const latestMeta = readDiscoveryMeta(domainCamps[0].analysis);
      let maxRound = 1;
      for (const c of domainCamps) {
        maxRound = Math.max(maxRound, readDiscoveryMeta(c.analysis).round);
      }
      if (
        !latestMeta.exhausted &&
        maxRound < effectiveMaxAutopilotRounds
      ) {
        cycleCandidates.push({
          name: d.name,
          price: d.askingPrice ?? null,
          expiresAt: d.expiresAt ? d.expiresAt.toISOString() : null,
          maxRound,
        });
      }
      continue;
    }

    if (safety.blocked) {
      skippedTrademarkCount++;
      continue;
    }
    untouchedCount++;
    if (!nextDomain) {
      nextDomain = {
        name: d.name,
        price: d.askingPrice ?? null,
        expiresAt: d.expiresAt ? d.expiresAt.toISOString() : null,
        nextRound: 1,
      };
    }
  }

  let remainingCount = untouchedCount;
  if (!nextDomain && cycleCandidates.length > 0) {
    // Stable sort by lowest completed round first so all domains finish Round 1 before Round 2, etc.
    const sorted = [...cycleCandidates].sort((a, b) => a.maxRound - b.maxRound);
    const chosen = sorted[0];
    nextDomain = {
      name: chosen.name,
      price: chosen.price,
      expiresAt: chosen.expiresAt,
      nextRound: chosen.maxRound + 1,
    };
    remainingCount = cycleCandidates.length;
  }

  return {
    config,
    totalAvailable: activeDomains.length,
    processedCount,
    skippedTrademarkCount,
    remainingCount,
    nextDomain,
  };
}

// ---------------------------------------------------------------------------
// Stage 0: Recover stuck jobs & discovery phases
// ---------------------------------------------------------------------------
async function recoverStuckJobs(now: Date): Promise<void> {
  const jobCutoff = new Date(now.getTime() - STUCK_MS);
  const discoveryCutoff = new Date(now.getTime() - STUCK_DISCOVERY_MS);

  await db.outboundJob.updateMany({
    where: { status: "sending", updatedAt: { lt: jobCutoff } },
    data: { status: "queued" },
  });
  await db.outboundJob.updateMany({
    where: { status: "enriching", updatedAt: { lt: jobCutoff } },
    data: { status: "pending" },
  });
  await db.outboundCampaign.updateMany({
    where: {
      status: "running",
      phase: "discovering",
      updatedAt: { lt: discoveryCutoff },
    },
    data: { phase: "analyzing" },
  });
}

// ---------------------------------------------------------------------------
// Stage 0.5: Multi-tenant 24/7 Portfolio Autopilot
// ---------------------------------------------------------------------------
async function executePortfolioAutopilot(): Promise<OutboundAction[]> {
  const actions: OutboundAction[] = [];
  const enabledConfigs = await db.autopilotConfig.findMany({
    where: { enabled: true },
    include: {
      user: {
        select: {
          id: true,
          email: true,
          planTier: true,
          subscriptionStatus: true,
          campaignsCreatedToday: true,
          campaignsCreatedDayKey: true,
        },
      },
    },
  });

  const now = new Date();

  for (const cfg of enabledConfigs) {
    const plan = getEffectivePlan(cfg.user);
    if (!plan.autopilotEnabled) continue;

    const userId = cfg.userId;

    // Auto-pause running campaigns if domain is sold/delisted/paused or blocked by trademark guard
    const runningCampaigns = await db.outboundCampaign.findMany({
      where: { userId, status: "running", sellDomain: { not: null } },
      select: { id: true, sellDomain: true, askingPrice: true },
    });

    if (runningCampaigns.length > 0) {
      const sellNames = Array.from(
        new Set(
          runningCampaigns
            .map((c) => (c.sellDomain || "").trim().toLowerCase())
            .filter(Boolean)
        )
      );
      const portfolioRows = await db.portfolioDomain.findMany({
        where: { userId, name: { in: sellNames } },
        select: { name: true, status: true, askingPrice: true },
      });
      const domainMap = new Map(
        portfolioRows.map((d) => [d.name.trim().toLowerCase(), d])
      );

      for (const camp of runningCampaigns) {
        const key = (camp.sellDomain || "").trim().toLowerCase();
        const safety = checkDomainOutboundSafety(key, {
          skipTrademarks: cfg.skipTrademarks,
          excludedPatterns: cfg.excludedPatterns,
        });
        if (safety.blocked) {
          await db.outboundCampaign.update({
            where: { id: camp.id },
            data: { status: "paused" },
          });
          await logOutboundEvent(
            camp.id,
            "warning",
            "autopilot",
            `Auto-paused "${camp.sellDomain}" — blocked by trademark/exclusion guard (${safety.matchedTerm}).`
          );
          continue;
        }
        const row = domainMap.get(key);
        if (row && row.status !== "active") {
          await db.outboundCampaign.update({
            where: { id: camp.id },
            data: { status: "paused" },
          });
          await logOutboundEvent(
            camp.id,
            "warning",
            "autopilot",
            `Auto-paused "${camp.sellDomain}" because portfolio status changed to "${row.status}".`
          );
          continue;
        }
        if (
          row &&
          row.askingPrice &&
          row.askingPrice > 0 &&
          camp.askingPrice !== row.askingPrice
        ) {
          await db.outboundCampaign.update({
            where: { id: camp.id },
            data: { askingPrice: row.askingPrice },
          });
        }
      }
    }

    // Wait while any running campaign for THIS user is discovering or has in-flight jobs
    const [discoveringCount, inFlightCount] = await Promise.all([
      db.outboundCampaign.count({
        where: {
          userId,
          status: "running",
          phase: { in: ["analyzing", "discovering"] },
        },
      }),
      db.outboundJob.count({
        where: {
          status: { in: IN_FLIGHT_STATUSES },
          campaign: { userId, status: "running" },
        },
      }),
    ]);
    if (discoveringCount > 0 || inFlightCount > 0) continue;

    // Only launch if user has at least 1 active matching mailbox
    const configuredMailboxIds = Array.isArray(cfg.mailboxIds)
      ? cfg.mailboxIds.filter(Boolean)
      : [];
    const mailboxCount = await db.outboundMailbox.count({
      where: {
        userId,
        isActive: true,
        ...(configuredMailboxIds.length > 0
          ? { id: { in: configuredMailboxIds } }
          : {}),
      },
    });
    if (mailboxCount === 0) continue;

    const minPrice = Math.max(0, cfg.minDomainPrice || 0);
    const queuePriority = normalizePortfolioPriority(cfg.queuePriority);
    const outreachStyle = normalizeOutreachStyle(cfg.outreachStyle);
    const customInstructions = plan.aiEnabled
      ? sanitizeCustomInstructions(cfg.customInstructions)
      : null;
    const [activeDomains, existingCampaigns] = await Promise.all([
      db.portfolioDomain.findMany({
        where: {
          userId,
          status: "active",
          AND: [
            { OR: [{ expiresAt: null }, { expiresAt: { gt: now } }] },
            ...(minPrice > 0 ? [{ askingPrice: { gte: minPrice } }] : []),
          ],
        },
        select: { name: true, askingPrice: true, expiresAt: true },
        orderBy: prismaOrderByForPriority(queuePriority),
      }),
      db.outboundCampaign.findMany({
        where: { userId, sellDomain: { not: null } },
        orderBy: { createdAt: "desc" },
        select: {
          id: true,
          name: true,
          sellDomain: true,
          status: true,
          mode: true,
          analysis: true,
          createdAt: true,
        },
      }),
    ]);

    const campaignsByDomain = new Map<
      string,
      typeof existingCampaigns
    >();
    for (const c of existingCampaigns) {
      const key = (c.sellDomain || "").trim().toLowerCase();
      if (!key) continue;
      const arr = campaignsByDomain.get(key) || [];
      arr.push(c);
      campaignsByDomain.set(key, arr);
    }

    const filteredScopes = Array.isArray(cfg.scopes)
      ? cfg.scopes.filter((s) =>
          (ALL_CAMPAIGN_SCOPES as readonly string[]).includes(s)
        )
      : [];
    const finalScopes =
      filteredScopes.length > 0
        ? filteredScopes
        : [...DEFAULT_AUTOPILOT_SCOPES];
    const minFitScore = Math.max(0, Math.min(95, cfg.minFitScore ?? 70));
    const followUpDelayDays = Math.max(
      1,
      Math.min(30, cfg.followUpDelayDays || 4)
    );

    // Pass 1: pick first eligible active domain with no campaign yet (Round 1)
    const untouched = activeDomains.find((d) => {
      const lower = d.name.trim().toLowerCase();
      if (campaignsByDomain.has(lower)) return false;
      const safety = checkDomainOutboundSafety(lower, {
        skipTrademarks: cfg.skipTrademarks,
        excludedPatterns: cfg.excludedPatterns,
      });
      return !safety.blocked;
    });

    if (untouched) {
      const startOfDay = getStartOfDailyQuotaWindow();
      const todayKey = startOfDay.toISOString().slice(0, 10);
      const dbCreatedToday = await db.outboundCampaign.count({
        where: { userId, createdAt: { gte: startOfDay } },
      });
      const storedToday =
        cfg.user.campaignsCreatedDayKey === todayKey
          ? cfg.user.campaignsCreatedToday
          : 0;
      const createdToday = Math.max(dbCreatedToday, storedToday);
      if (
        plan.maxCampaignsPerDay !== null &&
        createdToday >= plan.maxCampaignsPerDay
      ) {
        continue;
      }

      const domainLower = untouched.name.trim().toLowerCase();
      const campaign = await db.outboundCampaign.create({
        data: {
          userId,
          name: `Outbound - ${domainLower}`,
          sellDomain: domainLower,
          askingPrice: untouched.askingPrice ?? null,
          mode: "autopilot",
          scopes: finalScopes,
          phase: "analyzing",
          followUpEnabled: cfg.followUpEnabled,
          followUpDelayDays,
          minFitScore,
          outreachStyle,
          customInstructions,
          mailboxIds: configuredMailboxIds,
          status: "running",
        },
      });

      await db.user.update({
        where: { id: userId },
        data: {
          campaignsCreatedToday: createdToday + 1,
          campaignsCreatedDayKey: todayKey,
        },
      });

      await logOutboundEvent(
        campaign.id,
        "info",
        "autopilot",
        `Autopilot launched "${domainLower}"${untouched.askingPrice ? ` ($${untouched.askingPrice.toLocaleString("en-US")})` : ""} (${Math.round(cfg.sendGapSeconds / 60)}m pacing, min fit ${minFitScore}${plan.aiEnabled ? "" : ", smart drafting"}).`
      );

      actions.push({
        action: "autopilot_launched",
        userId,
        campaignId: campaign.id,
        campaignName: campaign.name,
        domain: domainLower,
      });
      continue;
    }

    // Pass 2: all eligible domains finished Round 1 — cycle back for Round 2..effectiveMaxAutopilotRounds
    const effectiveMaxAutopilotRounds = Math.min(
      MAX_AUTOPILOT_DISCOVERY_ROUNDS,
      Math.max(1, plan.maxDiscoveryRounds)
    );
    const cycleCandidates: Array<{
      domain: (typeof activeDomains)[number];
      latest: (typeof existingCampaigns)[number];
      maxRound: number;
    }> = [];

    for (const d of activeDomains) {
      const lower = d.name.trim().toLowerCase();
      const domainCamps = campaignsByDomain.get(lower);
      if (!domainCamps || domainCamps.length === 0) continue;
      const safety = checkDomainOutboundSafety(lower, {
        skipTrademarks: cfg.skipTrademarks,
        excludedPatterns: cfg.excludedPatterns,
      });
      if (safety.blocked) continue;
      if (domainCamps.some((c) => c.status === "running" || c.status === "paused")) {
        continue;
      }
      const latest = domainCamps[0];
      const latestMeta = readDiscoveryMeta(latest.analysis);
      let maxRound = 1;
      for (const c of domainCamps) {
        maxRound = Math.max(maxRound, readDiscoveryMeta(c.analysis).round);
      }
      if (
        latestMeta.exhausted ||
        maxRound >= effectiveMaxAutopilotRounds
      ) {
        continue;
      }
      cycleCandidates.push({ domain: d, latest, maxRound });
    }

    if (cycleCandidates.length === 0) continue;

    // Pick lowest completed round first, preserving priority order for ties
    cycleCandidates.sort((a, b) => a.maxRound - b.maxRound);
    const chosen = cycleCandidates[0];
    const domainLower = chosen.domain.name.trim().toLowerCase();
    const nextRound = chosen.maxRound + 1;

    if (chosen.latest.status === "completed" && chosen.latest.mode === "autopilot") {
      const existingObj =
        chosen.latest.analysis && typeof chosen.latest.analysis === "object"
          ? (chosen.latest.analysis as Record<string, unknown>)
          : {};
      await db.outboundCampaign.update({
        where: { id: chosen.latest.id },
        data: {
          scopes: finalScopes,
          askingPrice: chosen.domain.askingPrice ?? null,
          minFitScore,
          followUpEnabled: cfg.followUpEnabled,
          followUpDelayDays,
          outreachStyle,
          customInstructions,
          mailboxIds: configuredMailboxIds,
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
        chosen.latest.id,
        "info",
        "autopilot",
        `Autopilot cycling "${domainLower}" into Round ${nextRound} discovery (excluding previously found buyers)...`
      );

      actions.push({
        action: "autopilot_launched",
        userId,
        campaignId: chosen.latest.id,
        campaignName: chosen.latest.name,
        domain: domainLower,
      });
    } else {
      const campaign = await db.outboundCampaign.create({
        data: {
          userId,
          name: `Outbound - ${domainLower} (R${nextRound})`,
          sellDomain: domainLower,
          askingPrice: chosen.domain.askingPrice ?? null,
          mode: "autopilot",
          scopes: finalScopes,
          phase: "analyzing",
          followUpEnabled: cfg.followUpEnabled,
          followUpDelayDays,
          minFitScore,
          outreachStyle,
          customInstructions,
          mailboxIds: configuredMailboxIds,
          status: "running",
        },
      });

      await logOutboundEvent(
        campaign.id,
        "info",
        "autopilot",
        `Autopilot launched Round ${nextRound} for "${domainLower}" (excluding previously found buyers).`
      );

      actions.push({
        action: "autopilot_launched",
        userId,
        campaignId: campaign.id,
        campaignName: campaign.name,
        domain: domainLower,
      });
    }
  }

  return actions;
}

// ---------------------------------------------------------------------------
// Stage 1: Analyze domain & run 8-scope buyer discovery
// ---------------------------------------------------------------------------
async function executeDiscoveryPhase(now: Date): Promise<OutboundAction[]> {
  const actions: OutboundAction[] = [];

  const candidate = await db.outboundCampaign.findFirst({
    where: { status: "running", phase: "analyzing" },
    orderBy: { createdAt: "asc" },
    include: {
      user: {
        select: {
          email: true,
          planTier: true,
          subscriptionStatus: true,
        },
      },
    },
  });
  if (!candidate) return actions;

  const candidatePlan = getEffectivePlan(candidate.user);

  const claimed = await db.outboundCampaign.updateMany({
    where: { id: candidate.id, status: "running", phase: "analyzing" },
    data: { phase: "discovering", updatedAt: now },
  });
  if (claimed.count === 0) return actions;

  const sellDomain = (
    candidate.sellDomain || candidate.name.replace(/^Outbound\s*-\s*/i, "")
  )
    .trim()
    .toLowerCase();

  try {
    // Load all previously discovered domains across ALL campaigns for (userId, sellDomain)
    const [priorJobs, otherCampaigns] = await Promise.all([
      db.outboundJob.findMany({
        where: { campaign: { userId: candidate.userId, sellDomain } },
        select: { domainName: true },
      }),
      db.outboundCampaign.findMany({
        where: {
          userId: candidate.userId,
          sellDomain,
          id: { not: candidate.id },
        },
        select: { analysis: true },
      }),
    ]);

    const excludeDomains = new Set<string>(
      priorJobs
        .map((j) => j.domainName.trim().toLowerCase())
        .filter(Boolean)
    );

    const existingAnalysis =
      candidate.analysis && typeof candidate.analysis === "object"
        ? (candidate.analysis as unknown as DomainAnalysis)
        : null;
    const meta = readDiscoveryMeta(existingAnalysis);

    let maxOtherRound = 0;
    const otherUsedQueries: string[] = [];
    for (const oc of otherCampaigns) {
      const ocMeta = readDiscoveryMeta(oc.analysis);
      maxOtherRound = Math.max(maxOtherRound, ocMeta.round);
      otherUsedQueries.push(...ocMeta.usedQueries);
    }

    const round =
      meta.round >= 2
        ? meta.round
        : otherCampaigns.length > 0 && excludeDomains.size > 0
          ? Math.max(maxOtherRound + 1, otherCampaigns.length + 1)
          : 1;

    const previousQueries = Array.from(
      new Set([...otherUsedQueries, ...meta.usedQueries])
    );

    let analysis: DomainAnalysis;
    let extraQueries: string[] = [];
    let extraKeywords: string[] = [];

    if (round === 1 || !existingAnalysis || !existingAnalysis.baseName) {
      await logOutboundEvent(
        candidate.id,
        "info",
        "analyzer",
        candidatePlan.aiEnabled
          ? `Analyzing "${sellDomain}" (word segmentation, TLD keywords, Datamuse synonyms & LLM personas)...`
          : `Analyzing "${sellDomain}" (word segmentation, TLD keywords & smart buyer matching)...`
      );
      analysis = await analyzeDomain(sellDomain, {
        useLlm: candidatePlan.aiEnabled,
      });
      await logOutboundEvent(
        candidate.id,
        "success",
        "analyzer",
        `Tokens: [${analysis.tokens.join(", ")}] · Industry: ${analysis.industry}${analysis.synonyms.length ? ` · Related: ${analysis.synonyms.slice(0, 5).join(", ")}` : ""}${analysis.llmUsed ? ` · AI: ${analysis.llmUsed}` : " · Deterministic mode"}`
      );
    } else {
      analysis = existingAnalysis;
      await logOutboundEvent(
        candidate.id,
        "info",
        "analyzer",
        `Round ${round} expansion for "${sellDomain}" — excluding ${excludeDomains.size} previously discovered domain(s) and generating fresh queries...`
      );
      const expansion = await expandDiscoveryForRound(
        analysis,
        round,
        previousQueries,
        Array.from(excludeDomains).slice(0, 15)
      );
      extraQueries = expansion.queries;
      extraKeywords = expansion.keywords;
      await logOutboundEvent(
        candidate.id,
        "success",
        "analyzer",
        `Round ${round} angles ready — ${extraQueries.length} fresh queries${extraKeywords.length ? ` · Keywords: ${extraKeywords.join(", ")}` : ""}.`
      );
    }

    const prospects = await runDiscoveryScouts(
      analysis,
      candidate.scopes,
      (level, scope, message) =>
        logOutboundEvent(candidate.id, level, scope, message),
      { round, excludeDomains, extraQueries, extraKeywords }
    );

    const newProspects = prospects
      .filter((p) => !excludeDomains.has(p.domainName.trim().toLowerCase()))
      .slice(0, candidatePlan.maxProspectsPerCampaign);

    if (newProspects.length > 0) {
      await db.outboundJob.createMany({
        data: newProspects.map((p) => ({
          campaignId: candidate.id,
          domainName: p.domainName,
          sellDomain,
          targetEmail: "",
          subject: "",
          body: "",
          status: "pending",
          scheduledFor: new Date(),
          source: p.source,
          sourceUrl: p.sourceUrl || null,
          sourceNote: p.sourceNote || null,
          companyName: p.companyName || null,
          companySummary: p.companySummary || null,
          fitScore: p.baseScore,
          angle: p.angle,
          allEmails: p.discoveredEmails || [],
        })),
        skipDuplicates: true,
      });
    }

    const remainingInFlight = await db.outboundJob.count({
      where: {
        campaignId: candidate.id,
        status: { in: IN_FLIGHT_STATUSES },
      },
    });

    const nextPhase =
      newProspects.length > 0 || remainingInFlight > 0
        ? "processing"
        : "completed";
    const nextStatus =
      newProspects.length > 0 || remainingInFlight > 0
        ? "running"
        : "completed";

    const usedQueries = Array.from(
      new Set([
        ...previousQueries,
        ...(round === 1 ? analysis.searchQueries.slice(0, 2) : extraQueries),
      ])
    ).slice(-40);

    const updatedAnalysis: DomainAnalysis = {
      ...analysis,
      discoveryRound: round,
      usedQueries,
      discoveryExhausted: newProspects.length === 0,
      lastRoundAdded: newProspects.length,
    };

    await db.outboundCampaign.update({
      where: { id: candidate.id },
      data: {
        sellDomain,
        analysis: updatedAnalysis as unknown as Prisma.InputJsonValue,
        phase: nextPhase,
        status: nextStatus,
      },
    });

    await logOutboundEvent(
      candidate.id,
      newProspects.length > 0 ? "success" : "warning",
      "discovery",
      newProspects.length > 0
        ? `Round ${round}: queued ${newProspects.length} brand-new prospect domain(s) (excluded ${excludeDomains.size} prior). Starting enrichment & email verification...`
        : remainingInFlight > 0
          ? `Round ${round}: no additional unseen domains found across enabled scopes (excluded ${excludeDomains.size} prior). Continuing remaining in-flight jobs.`
          : `Round ${round}: no additional unseen domains discovered across enabled scopes (excluded ${excludeDomains.size} prior). Campaign marked completed.`
    );

    actions.push({
      action:
        newProspects.length > 0 || remainingInFlight > 0
          ? "discovered"
          : "campaign_completed",
      userId: candidate.userId,
      campaignId: candidate.id,
      campaignName: candidate.name,
      domain: sellDomain,
      prospectsCount: newProspects.length,
    });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : String(err);
    await logOutboundEvent(
      candidate.id,
      "error",
      "discovery",
      `Discovery error: ${msg}. Will retry shortly.`
    );
    await db.outboundCampaign.update({
      where: { id: candidate.id },
      data: { phase: "analyzing" },
    });
  }

  return actions;
}

// ---------------------------------------------------------------------------
// Stage 2: Per-user send queued pitches & due follow-ups
// ---------------------------------------------------------------------------
async function executeSendPhase(batchSize: number): Promise<OutboundAction[]> {
  const actions: OutboundAction[] = [];
  const nowInit = new Date();

  const usersWithReadyJobs = await db.outboundCampaign.findMany({
    where: {
      status: "running",
      OR: [
        {
          jobs: {
            some: {
              status: "queued",
              targetEmail: { not: "" },
              scheduledFor: { lte: nowInit },
            },
          },
        },
        {
          followUpEnabled: true,
          jobs: {
            some: {
              status: "sent",
              followUpCount: 0,
              followUpAt: { lte: nowInit },
              repliedAt: null,
              targetEmail: { not: "" },
            },
          },
        },
      ],
    },
    select: {
      userId: true,
      user: {
        select: {
          email: true,
          name: true,
          senderName: true,
          planTier: true,
          subscriptionStatus: true,
          autopilot: {
            select: { enabled: true, sendGapSeconds: true, dailySendCap: true },
          },
        },
      },
    },
    distinct: ["userId"],
  });

  if (usersWithReadyJobs.length === 0) return actions;

  const cooldownCutoff = new Date(
    nowInit.getTime() - COOLDOWN_DAYS * 24 * 60 * 60 * 1000
  );

  for (const row of usersWithReadyJobs) {
    if (actions.filter((a) => a.action === "sent" || a.action === "followed_up").length >= batchSize) {
      break;
    }

    const userId = row.userId;
    const plan = getEffectivePlan(row.user);
    const sendGapSeconds = getEffectiveSendGapSeconds(row.user.autopilot);
    const effectiveDailyCap = getEffectiveDailyCapForUser(
      plan.dailySendCap,
      row.user.autopilot?.dailySendCap
    );

    const now = new Date();
    const sentToday = await dailySentCountForUser(userId, now);
    if (sentToday >= effectiveDailyCap) {
      const runningCamp = await db.outboundCampaign.findFirst({
        where: { userId, status: "running" },
        orderBy: { createdAt: "desc" },
        select: { id: true },
      });
      if (runningCamp) {
        await logDailyQuotaReachedOnce({
          userId,
          campaignId: runningCamp.id,
          kind: "plan",
          sentToday,
          effectiveDailyCap,
          planName: plan.name,
          now,
          maxPerMailboxDailyCap: plan.maxPerMailboxDailyCap,
          activeMailboxCount: 0,
          maxMailboxes: plan.maxMailboxes,
          planDailyCap: plan.dailySendCap,
        });
      }
      actions.push({
        action: "daily_quota_full",
        userId,
        reason: `Daily quota reached (${sentToday}/${effectiveDailyCap}).`,
      });
      continue;
    }

    const userMailboxes = await getDecryptedUserMailboxes(userId, {
      onlyActive: true,
    });
    if (userMailboxes.length === 0) continue;

    const allMailboxIds = userMailboxes.map((m) => m.id);
    const [fetchedSentById, lastSentRows, initialCandidates, followUpCandidates] =
      await Promise.all([
        dailySentCountsByMailboxForUser(userId, allMailboxIds, now),
        db.outboundJob.groupBy({
          by: ["senderMailboxId"],
          where: {
            status: { in: ["sent", "followed_up", "replied"] },
            sentAt: { not: null },
            senderMailboxId: { in: allMailboxIds },
          },
          _max: { sentAt: true },
        }),
        db.outboundJob.findMany({
          where: {
            status: "queued",
            targetEmail: { not: "" },
            scheduledFor: { lte: now },
            campaign: { userId, status: "running" },
          },
          include: {
            campaign: {
              select: {
                id: true,
                name: true,
                sellDomain: true,
                askingPrice: true,
                followUpEnabled: true,
                followUpDelayDays: true,
                outreachStyle: true,
                customInstructions: true,
                mailboxIds: true,
              },
            },
          },
          orderBy: [{ fitScore: "desc" }, { scheduledFor: "asc" }],
          take: 20,
        }),
        db.outboundJob.findMany({
          where: {
            status: "sent",
            followUpCount: 0,
            followUpAt: { lte: now },
            repliedAt: null,
            targetEmail: { not: "" },
            campaign: { userId, status: "running", followUpEnabled: true },
          },
          include: {
            campaign: {
              select: {
                id: true,
                name: true,
                sellDomain: true,
                askingPrice: true,
                followUpEnabled: true,
                followUpDelayDays: true,
                outreachStyle: true,
                customInstructions: true,
                mailboxIds: true,
              },
            },
          },
          orderBy: { followUpAt: "asc" },
          take: 20,
        }),
      ]);

    const sentById = new Map<string, number>();
    const lastSentById = new Map<string, Date>();
    for (const [id, count] of fetchedSentById.entries()) {
      sentById.set(id, count);
    }
    for (const mbRow of lastSentRows) {
      if (mbRow.senderMailboxId && mbRow._max.sentAt) {
        lastSentById.set(mbRow.senderMailboxId, mbRow._max.sentAt);
      }
    }

    const candidates = [
      ...initialCandidates.map((j) => ({ job: j, isFollowUp: false })),
      ...followUpCandidates.map((j) => ({ job: j, isFollowUp: true })),
    ];
    if (candidates.length === 0) continue;

    let selectedJob: (typeof initialCandidates)[number] | null = null;
    let selectedIsFollowUp = false;
    let sendMailbox: DecryptedMailbox | null = null;
    let selectedPoolSize = 0;
    let remainingPoolCapacityExcludingPicked = 0;
    let anyPoolChecked = false;
    let anyUnderCap = false;
    let earliestNextAllowed: Date | null = null;

    for (const cand of candidates) {
      const allowedIds = Array.isArray(cand.job.campaign.mailboxIds)
        ? cand.job.campaign.mailboxIds.filter(Boolean)
        : [];
      const pool =
        allowedIds.length > 0
          ? userMailboxes.filter((m) => allowedIds.includes(m.id))
          : userMailboxes;
      // Never silently fall back to unselected mailboxes when explicit mailboxIds are configured
      if (pool.length === 0) continue;

      anyPoolChecked = true;
      const attempt = pickFromMailboxPool(
        userId,
        pool,
        now,
        sendGapSeconds,
        plan.maxPerMailboxDailyCap,
        sentById,
        lastSentById,
        cand.isFollowUp ? cand.job.senderMailboxId : null
      );
      if (attempt.mailbox) {
        selectedJob = cand.job;
        selectedIsFollowUp = cand.isFollowUp;
        sendMailbox = attempt.mailbox;
        selectedPoolSize = pool.length;
        remainingPoolCapacityExcludingPicked =
          attempt.remainingPoolCapacityExcludingPicked;
        break;
      }
      if (attempt.anyUnderCap) anyUnderCap = true;
      if (
        attempt.earliestNextAllowed &&
        (!earliestNextAllowed || attempt.earliestNextAllowed < earliestNextAllowed)
      ) {
        earliestNextAllowed = attempt.earliestNextAllowed;
      }
    }

    if (!selectedJob || !sendMailbox) {
      if (anyPoolChecked && !anyUnderCap) {
        const runningCamp = await db.outboundCampaign.findFirst({
          where: { userId, status: "running" },
          orderBy: { createdAt: "desc" },
          select: { id: true },
        });
        if (runningCamp) {
          await logDailyQuotaReachedOnce({
            userId,
            campaignId: runningCamp.id,
            kind: "mailbox",
            sentToday,
            effectiveDailyCap,
            planName: plan.name,
            now,
            maxPerMailboxDailyCap: plan.maxPerMailboxDailyCap,
            activeMailboxCount: userMailboxes.length,
            maxMailboxes: plan.maxMailboxes,
            planDailyCap: plan.dailySendCap,
          });
        }
        actions.push({
          action: "daily_quota_full",
          userId,
          reason: "All active mailboxes reached their daily cap.",
        });
      } else if (earliestNextAllowed) {
        actions.push({
          action: "rate_limited",
          userId,
          reason: `Next send allowed after ${earliestNextAllowed.toISOString()}.`,
        });
      }
      continue;
    }

    const job = selectedJob;
    const isFollowUp = selectedIsFollowUp;
    const picked = {
      mailbox: sendMailbox,
      sentToday,
      sentById,
      activeMailboxCount: selectedPoolSize,
      remainingMailboxCapacityExcludingPicked:
        remainingPoolCapacityExcludingPicked,
    };

    const targetEmail = job.targetEmail.trim().toLowerCase();
    const optOutSet = await batchCheckOptOut([targetEmail]);
    if (optOutSet.has(targetEmail)) {
      await db.outboundJob.update({
        where: { id: job.id },
        data: {
          status: "skipped",
          followUpAt: null,
          error: "Recipient opted out (suppression list).",
        },
      });
      await logOutboundEvent(
        job.campaignId,
        "warning",
        "mailer",
        `Skipped ${targetEmail} — opted out.`
      );
      actions.push({
        action: "skipped",
        userId,
        domain: job.domainName,
        reason: "Opted out",
      });
      continue;
    }

    const sellDomain = (
      job.sellDomain ||
      job.campaign.sellDomain ||
      job.domainName
    ).toLowerCase();

    if (!isFollowUp) {
      const duplicateSameSell = await db.outboundJob.findFirst({
        where: {
          id: { not: job.id },
          targetEmail: { equals: targetEmail, mode: "insensitive" },
          sellDomain: { equals: sellDomain, mode: "insensitive" },
          sentAt: { not: null },
          campaign: { userId },
        },
        select: { id: true },
      });
      if (duplicateSameSell) {
        await db.outboundJob.update({
          where: { id: job.id },
          data: {
            status: "skipped",
            error: `Already contacted about ${sellDomain}.`,
          },
        });
        continue;
      }

      const recentContact = await db.outboundJob.findFirst({
        where: {
          id: { not: job.id },
          targetEmail: { equals: targetEmail, mode: "insensitive" },
          sentAt: { gte: cooldownCutoff },
          campaign: { userId },
        },
        select: { id: true },
      });
      if (recentContact) {
        await db.outboundJob.update({
          where: { id: job.id },
          data: {
            status: "skipped",
            error: `Recently contacted within ${COOLDOWN_DAYS}-day cooldown.`,
          },
        });
        continue;
      }

      if (job.emailVerificationStatus === "invalid") {
        await db.outboundJob.update({
          where: { id: job.id },
          data: {
            status: "skipped",
            followUpAt: null,
            error: `Blocked before send — invalid email: ${job.emailVerificationReason || "failed verification"}`,
          },
        });
        continue;
      }

      if (!job.emailVerificationStatus || !job.emailVerifiedAt) {
        const v = await verifyEmailAddress(targetEmail);
        const verifiedAt = new Date();
        if (!v.deliverable) {
          await db.outboundJob.update({
            where: { id: job.id },
            data: {
              status: "skipped",
              followUpAt: null,
              emailVerificationStatus: v.status,
              emailVerificationReason: v.reason,
              emailVerifiedAt: verifiedAt,
              error: `Blocked before send — ${v.reason}`,
            },
          });
          await logOutboundEvent(
            job.campaignId,
            "warning",
            "verifier",
            `Blocked ${targetEmail} (${job.domainName}) before send — ${v.reason}.`
          );
          continue;
        }
        await db.outboundJob.update({
          where: { id: job.id },
          data: {
            emailVerificationStatus: v.status,
            emailVerificationReason: v.reason,
            emailVerifiedAt: verifiedAt,
          },
        });
      }

      const claimed = await db.outboundJob.updateMany({
        where: {
          id: job.id,
          status: "queued",
          campaign: { status: "running" },
        },
        data: { status: "sending" },
      });
      if (claimed.count === 0) continue;
    } else {
      const claimed = await db.outboundJob.updateMany({
        where: {
          id: job.id,
          status: "sent",
          followUpCount: 0,
          repliedAt: null,
          campaign: { status: "running", followUpEnabled: true },
        },
        data: { status: "sending" },
      });
      if (claimed.count === 0) continue;
    }

    // `sendMailbox` is already resolved from this campaign's allowed active mailbox pool
    // (preferring the original sender mailbox on follow-ups when eligible).

    try {
      let subject = job.subject;
      let body = job.body;

      if (isFollowUp) {
        const followPitch = await generatePersonalizedPitch({
          sellDomain,
          targetDomain: job.domainName,
          targetEmail,
          senderName: sendMailbox.fromName || row.user.senderName || row.user.name,
          askingPrice: job.campaign.askingPrice,
          companyName: job.companyName,
          companySummary: job.companySummary,
          source: job.source,
          angle: job.angle,
          sourceNote: job.sourceNote,
          isFollowUp: true,
          originalSubject: job.subject,
          outreachStyle: job.campaign.outreachStyle,
          customInstructions: job.campaign.customInstructions,
        });
        subject = followPitch.subject;
        body = followPitch.body;
      }

      const result = await sendOutboundEmail(
        {
          to: targetEmail,
          subject,
          body,
          inReplyTo: isFollowUp && job.messageId ? job.messageId : undefined,
          references: isFollowUp && job.messageId ? job.messageId : undefined,
        },
        sendMailbox
      );

      const sentAt = new Date();
      lastSentByMailbox.set(sendMailbox.id, sentAt);
      const jitterMs = 30_000 + Math.floor(Math.random() * 90_000);
      nextSendAllowedByMailbox.set(
        sendMailbox.id,
        new Date(sentAt.getTime() + sendGapSeconds * 1000 + jitterMs)
      );

      if (isFollowUp) {
        await db.outboundJob.update({
          where: { id: job.id },
          data: {
            status: "followed_up",
            followUpCount: 1,
            followUpAt: null,
            error: null,
          },
        });
        await logOutboundEvent(
          job.campaignId,
          "success",
          "mailer",
          `Follow-up sent to ${targetEmail} (${job.domainName}) via ${result.senderMailbox}.`
        );
      } else {
        const delayDays = Math.max(1, job.campaign.followUpDelayDays || 4);
        const nextFollowUp = job.campaign.followUpEnabled
          ? new Date(sentAt.getTime() + delayDays * 24 * 60 * 60 * 1000)
          : null;

        await db.outboundJob.update({
          where: { id: job.id },
          data: {
            status: "sent",
            sentAt,
            messageId: result.messageId,
            senderMailbox: result.senderMailbox,
            senderMailboxId: result.senderMailboxId,
            followUpAt: nextFollowUp,
            error: null,
          },
        });
        await logOutboundEvent(
          job.campaignId,
          "success",
          "mailer",
          `Pitch sent to ${targetEmail} (${job.domainName}, fit ${job.fitScore}/100) via ${result.senderMailbox}.`
        );
      }

      if (picked.sentToday + 1 >= effectiveDailyCap) {
        await logDailyQuotaReachedOnce({
          userId,
          campaignId: job.campaignId,
          kind: "plan",
          sentToday: picked.sentToday + 1,
          effectiveDailyCap,
          planName: plan.name,
          now: sentAt,
        });
      } else {
        const pickedEffectiveCap = Math.min(
          picked.mailbox.dailyCap,
          plan.maxPerMailboxDailyCap
        );
        const pickedUsedAfter = (picked.sentById.get(picked.mailbox.id) || 0) + 1;
        if (
          pickedUsedAfter >= pickedEffectiveCap &&
          picked.remainingMailboxCapacityExcludingPicked === 0
        ) {
          await logDailyQuotaReachedOnce({
            userId,
            campaignId: job.campaignId,
            kind: "mailbox",
            sentToday: picked.sentToday + 1,
            effectiveDailyCap,
            planName: plan.name,
            now: sentAt,
            maxPerMailboxDailyCap: plan.maxPerMailboxDailyCap,
            activeMailboxCount: picked.activeMailboxCount,
            maxMailboxes: plan.maxMailboxes,
            planDailyCap: plan.dailySendCap,
          });
        }
      }

      actions.push({
        action: isFollowUp ? "followed_up" : "sent",
        userId,
        campaignId: job.campaignId,
        domain: job.domainName,
        targetEmail,
        isFollowUp,
      });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "SMTP sending failed.";
      const attempts = job.retryCount ?? 0;

      if (isPermanentSmtpAuthError(err)) {
        const authHint = formatSmtpAuthHint(sendMailbox.provider, msg);
        invalidateMailboxTransporter(sendMailbox.id);

        await db.outboundMailbox
          .update({
            where: { id: sendMailbox.id },
            data: { isActive: false, lastError: authHint.slice(0, 220) },
          })
          .catch(() => undefined);

        if (isFollowUp) {
          await db.outboundJob.update({
            where: { id: job.id },
            data: {
              status: "sent",
              error: `Paused — mailbox auth failed: ${authHint}`,
            },
          });
        } else {
          await db.outboundJob.update({
            where: { id: job.id },
            data: {
              status: "queued",
              scheduledFor: new Date(Date.now() + 60_000),
              error: `Paused — mailbox auth failed: ${authHint}`,
            },
          });
        }

        const remainingActive = await db.outboundMailbox.count({
          where: { userId, isActive: true },
        });
        if (remainingActive === 0) {
          await db.outboundCampaign.updateMany({
            where: { userId, status: "running" },
            data: { status: "paused" },
          });
          await logOutboundEvent(
            job.campaignId,
            "error",
            "mailer",
            `Paused mailbox ${sendMailbox.fromAddress} and active campaign(s) — ${authHint} Update the password in Mailboxes, test the connection, and resume.`
          );
        } else {
          await logOutboundEvent(
            job.campaignId,
            "error",
            "mailer",
            `Paused mailbox ${sendMailbox.fromAddress} due to SMTP authentication failure (${authHint}). Queued emails will use your other active mailbox(es).`
          );
        }

        actions.push({
          action: "failed_sending",
          userId,
          domain: job.domainName,
          error: authHint,
          isFollowUp,
        });
        continue;
      }

      nextSendAllowedByMailbox.set(sendMailbox.id, new Date(Date.now() + 30_000));

      await db.outboundMailbox
        .update({
          where: { id: sendMailbox.id },
          data: { lastError: msg.slice(0, 180) },
        })
        .catch(() => undefined);

      if (isFollowUp) {
        await db.outboundJob.update({
          where: { id: job.id },
          data: {
            status: "sent",
            retryCount: attempts + 1,
            followUpAt:
              attempts + 1 >= MAX_SEND_RETRIES
                ? null
                : new Date(Date.now() + (attempts + 1) * RETRY_BACKOFF_MS),
            error: `follow-up error (${attempts + 1}/${MAX_SEND_RETRIES}): ${msg}`,
          },
        });
        await logOutboundEvent(
          job.campaignId,
          "error",
          "mailer",
          `Follow-up failed for ${targetEmail}: ${msg}`
        );
      } else if (attempts + 1 >= MAX_SEND_RETRIES) {
        await db.outboundJob.update({
          where: { id: job.id },
          data: { status: "failed", error: msg, retryCount: attempts + 1 },
        });
        await logOutboundEvent(
          job.campaignId,
          "error",
          "mailer",
          `Failed sending to ${targetEmail} after ${MAX_SEND_RETRIES} attempts: ${msg}`
        );
      } else {
        await db.outboundJob.update({
          where: { id: job.id },
          data: {
            status: "queued",
            scheduledFor: new Date(
              Date.now() + (attempts + 1) * RETRY_BACKOFF_MS
            ),
            retryCount: attempts + 1,
            error: `retry ${attempts + 1}/${MAX_SEND_RETRIES}: ${msg}`,
          },
        });
        await logOutboundEvent(
          job.campaignId,
          "warning",
          "mailer",
          `Retry #${attempts + 1} scheduled for ${targetEmail}: ${msg}`
        );
      }
      actions.push({
        action: "failed_sending",
        userId,
        domain: job.domainName,
        error: msg,
        isFollowUp,
      });
    }
  }

  return actions;
}

// ---------------------------------------------------------------------------
// Stage 3: Enrich prospects, verify emails, generate personalized pitches
// ---------------------------------------------------------------------------
async function executeEnrichPhase(
  batchSize: number,
  budgetLeft: () => number
): Promise<OutboundAction[]> {
  if (budgetLeft() <= GENERATE_RESERVE_MS) return [];

  // Enforce a rolling ready-draft buffer per campaign so we don't burn dozens of
  // upfront AI drafting calls for prospects that won't be sent for days.
  const runningCampaignsWithPending = await db.outboundCampaign.findMany({
    where: {
      status: "running",
      jobs: { some: { status: "pending", targetEmail: "" } },
    },
    select: {
      id: true,
      user: { select: { email: true, planTier: true, subscriptionStatus: true } },
    },
  });
  if (runningCampaignsWithPending.length === 0) return [];

  const candidateCampaignIds = runningCampaignsWithPending.map((c) => c.id);
  const readyCountRows = await db.outboundJob.groupBy({
    by: ["campaignId"],
    where: {
      campaignId: { in: candidateCampaignIds },
      status: { in: ["draft_ready", "queued", "sending", "enriching"] },
    },
    _count: { id: true },
  });
  const readyCountByCampaign = new Map(
    readyCountRows.map((r) => [r.campaignId, r._count.id])
  );

  const remainingSlotsByCampaign = new Map<string, number>();
  const planByCampaignId = new Map<string, PlanLimits>();
  const eligibleCampaignIds: string[] = [];
  for (const camp of runningCampaignsWithPending) {
    const plan = getEffectivePlan(camp.user);
    planByCampaignId.set(camp.id, plan);
    const bufferLimit = Math.min(
      MAX_READY_DRAFT_BUFFER,
      plan.maxProspectsPerCampaign
    );
    const readyNow = readyCountByCampaign.get(camp.id) || 0;
    const slots = Math.max(0, bufferLimit - readyNow);
    if (slots > 0) {
      remainingSlotsByCampaign.set(camp.id, slots);
      eligibleCampaignIds.push(camp.id);
    }
  }
  if (eligibleCampaignIds.length === 0) return [];

  const pendingJobs = await db.outboundJob.findMany({
    where: {
      status: "pending",
      targetEmail: "",
      campaignId: { in: eligibleCampaignIds },
      campaign: { status: "running" },
    },
    include: {
      campaign: {
        select: {
          id: true,
          userId: true,
          sellDomain: true,
          askingPrice: true,
          mode: true,
          minFitScore: true,
          outreachStyle: true,
          customInstructions: true,
          analysis: true,
          user: { select: { name: true, senderName: true } },
        },
      },
    },
    orderBy: [{ fitScore: "desc" }, { createdAt: "asc" }],
    take: Math.max(batchSize * 2, 24),
  });

  if (pendingJobs.length === 0) return [];

  const claimedJobs: typeof pendingJobs = [];
  for (const job of pendingJobs) {
    if (claimedJobs.length >= batchSize) break;
    const slotsLeft = remainingSlotsByCampaign.get(job.campaignId) || 0;
    if (slotsLeft <= 0) continue;

    const res = await db.outboundJob.updateMany({
      where: { id: job.id, status: "pending", campaign: { status: "running" } },
      data: { status: "enriching" },
    });
    if (res.count > 0) {
      claimedJobs.push(job);
      remainingSlotsByCampaign.set(job.campaignId, slotsLeft - 1);
    }
  }
  if (claimedJobs.length === 0) return [];

  const claimedCampaignIds = Array.from(new Set(claimedJobs.map((j) => j.campaignId)));
  const existingSubjectRows = await db.outboundJob.findMany({
    where: {
      campaignId: { in: claimedCampaignIds },
      subject: { not: "" },
    },
    select: {
      campaignId: true,
      subject: true,
    },
  });

  const subjectStateByCampaign = new Map<
    string,
    {
      assignedCount: number;
      persistedSubjects: Set<string>;
      usedSubjects: Set<string>;
    }
  >();
  for (const campId of claimedCampaignIds) {
    subjectStateByCampaign.set(campId, {
      assignedCount: 0,
      persistedSubjects: new Set<string>(),
      usedSubjects: new Set<string>(),
    });
  }
  for (const row of existingSubjectRows) {
    const st = subjectStateByCampaign.get(row.campaignId);
    if (!st) continue;
    st.assignedCount += 1;
    const key = normalizeSubjectKey(row.subject);
    if (key) {
      st.persistedSubjects.add(key);
      st.usedSubjects.add(key);
    }
  }

  return mapWithConcurrency(
    claimedJobs,
    PHASE2_CONCURRENCY,
    async (job): Promise<OutboundAction> => {
      const targetDomain = job.domainName;
      const sellDomain = (
        job.sellDomain ||
        job.campaign.sellDomain ||
        targetDomain
      ).toLowerCase();

      const enriched = await enrichProspectDomain(targetDomain, {
        discoveredEmails: job.allEmails,
        companyName: job.companyName,
        companySummary: job.companySummary,
      });

      if (!enriched.hasMx) {
        await db.outboundJob.update({
          where: { id: job.id },
          data: {
            status: "skipped",
            error: "Domain has no mail server (likely parked/inactive).",
          },
        });
        return {
          action: "skipped",
          campaignId: job.campaignId,
          domain: targetDomain,
          reason: "No MX record",
        };
      }

      if (enriched.isParked) {
        await db.outboundJob.update({
          where: { id: job.id },
          data: {
            status: "skipped",
            error:
              enriched.parkedReason || "Parked / for-sale domain page detected.",
          },
        });
        return {
          action: "skipped",
          campaignId: job.campaignId,
          domain: targetDomain,
          reason: enriched.parkedReason || "Parked",
        };
      }

      let discoveredBestEmail = enriched.bestEmail;
      let discoveredEmailSource: string | null = enriched.emailSource || null;
      let discoveredEmailsList = enriched.emails;

      if (
        !discoveredBestEmail &&
        enriched.hasMx &&
        !enriched.isParked &&
        enriched.fitBonus > 0
      ) {
        const vInfo = getVerifierInfo();
        const canConfirmMailbox =
          vInfo.externalProvider !== null ||
          (!vInfo.port25Blocked &&
            process.env.OUTBOUND_DISABLE_SMTP_VERIFY !== "true");
        if (canConfirmMailbox) {
          for (const prefix of ["hello", "info", "contact"]) {
            const candidate = `${prefix}@${targetDomain}`;
            const v = await verifyEmailAddress(candidate);
            if (v.status === "valid") {
              discoveredBestEmail = v.email;
              discoveredEmailsList = [v.email];
              discoveredEmailSource = "pattern_verified";
              break;
            }
          }
        }
      }

      if (!discoveredBestEmail) {
        await db.outboundJob.update({
          where: { id: job.id },
          data: {
            status: "failed",
            companyName: enriched.companyName || job.companyName,
            companySummary: enriched.companySummary || job.companySummary,
            allEmails: discoveredEmailsList,
            error: enriched.scrapeError
              ? `Scrape error: ${enriched.scrapeError}`
              : "No owner contact email found on site or RDAP.",
          },
        });
        return {
          action: "failed_scraping",
          campaignId: job.campaignId,
          domain: targetDomain,
        };
      }

      const candidates = Array.from(
        new Set([discoveredBestEmail, ...discoveredEmailsList].filter(Boolean))
      );
      const verificationPass = await verifyCandidateList(
        candidates,
        targetDomain,
        3
      );
      const verifiedAt = new Date();

      if (!verificationPass.selected) {
        const firstAttempt = verificationPass.attempts[0];
        const lastAttempt =
          verificationPass.attempts[verificationPass.attempts.length - 1];
        const failReason =
          lastAttempt?.reason || "No deliverable email address found.";
        await db.outboundJob.update({
          where: { id: job.id },
          data: {
            status: "skipped",
            targetEmail: firstAttempt?.email || discoveredBestEmail,
            emailSource: discoveredEmailSource,
            allEmails: discoveredEmailsList,
            companyName: enriched.companyName || job.companyName,
            companySummary: enriched.companySummary || job.companySummary,
            emailVerificationStatus: lastAttempt?.status || "invalid",
            emailVerificationReason: failReason,
            emailVerifiedAt: verifiedAt,
            error: `Email failed verification: ${failReason}`,
          },
        });
        await logOutboundEvent(
          job.campaignId,
          "warning",
          "verifier",
          `Skipped ${targetDomain} — candidate email(s) failed verification (${failReason}).`
        );
        return {
          action: "skipped",
          campaignId: job.campaignId,
          domain: targetDomain,
          reason: failReason,
        };
      }

      const chosenEmail = verificationPass.selected.email;
      const chosenVerification = verificationPass.selected.verification;
      const targetEmailPart = chosenEmail.split("@")[1] || "";
      if (
        targetEmailPart &&
        targetEmailPart !== targetDomain &&
        !(await hasMxRecord(targetEmailPart))
      ) {
        await db.outboundJob.update({
          where: { id: job.id },
          data: {
            status: "failed",
            allEmails: discoveredEmailsList,
            error: `Contact domain ${targetEmailPart} has no MX record.`,
          },
        });
        return {
          action: "failed_scraping",
          campaignId: job.campaignId,
          domain: targetDomain,
        };
      }

      const fitScore = calculateFitScore({
        baseScore: job.fitScore || 50,
        hasActiveSite: enriched.fitBonus > 0,
        bestEmail: chosenEmail,
        targetDomain,
      });

      const minFitScore = job.campaign.minFitScore ?? 0;
      if (fitScore < minFitScore) {
        await db.outboundJob.update({
          where: { id: job.id },
          data: {
            status: "skipped",
            targetEmail: chosenEmail,
            emailSource: discoveredEmailSource,
            allEmails: discoveredEmailsList,
            companyName: enriched.companyName || job.companyName,
            companySummary: enriched.companySummary || job.companySummary,
            emailVerificationStatus: chosenVerification.status,
            emailVerificationReason: chosenVerification.reason,
            emailVerifiedAt: verifiedAt,
            fitScore,
            error: `Low buyer fit score (${fitScore}/100 < min ${minFitScore}).`,
          },
        });
        return {
          action: "skipped",
          campaignId: job.campaignId,
          domain: targetDomain,
          reason: `Fit ${fitScore} < ${minFitScore}`,
        };
      }

      const analysisObj = job.campaign.analysis as {
        industry?: string;
        upgradeAngles?: string[];
      } | null;
      const jobPlan = planByCampaignId.get(job.campaignId) ?? PLANS.free;
      let campState = subjectStateByCampaign.get(job.campaignId);
      if (!campState) {
        campState = {
          assignedCount: 0,
          persistedSubjects: new Set<string>(),
          usedSubjects: new Set<string>(),
        };
        subjectStateByCampaign.set(job.campaignId, campState);
      }
      const reservedSubject = pickPoolSubject({
        sellDomain,
        targetDomain,
        companyName: enriched.companyName || job.companyName,
        outreachStyle: job.campaign.outreachStyle,
        askingPrice: job.campaign.askingPrice,
        campaignId: job.campaignId,
        slotIndex: campState.assignedCount,
        usedSubjects: campState.usedSubjects,
      });
      const reservedKey = normalizeSubjectKey(reservedSubject);
      campState.assignedCount += 1;
      if (reservedKey) campState.usedSubjects.add(reservedKey);

      const pitch = await generatePersonalizedPitch({
        sellDomain,
        targetDomain,
        targetEmail: chosenEmail,
        senderName: job.campaign.user.senderName || job.campaign.user.name,
        askingPrice: job.campaign.askingPrice,
        companyName: enriched.companyName || job.companyName,
        companySummary: enriched.companySummary || job.companySummary,
        source: job.source,
        angle: job.angle,
        sourceNote: job.sourceNote,
        domainIndustry: analysisObj?.industry || null,
        upgradeAngles: Array.isArray(analysisObj?.upgradeAngles)
          ? analysisObj.upgradeAngles
          : null,
        outreachStyle: job.campaign.outreachStyle,
        customInstructions: jobPlan.aiEnabled
          ? job.campaign.customInstructions
          : null,
        useAi: jobPlan.aiEnabled,
        campaignId: job.campaignId,
        forcedSubject: reservedSubject,
      });

      if (pitch.skipped) {
        if (reservedKey && !campState.persistedSubjects.has(reservedKey)) {
          campState.usedSubjects.delete(reservedKey);
        }
        const skipReason = pitch.skipReason || "Not a relevant buyer";
        await db.outboundJob.update({
          where: { id: job.id },
          data: {
            status: "skipped",
            targetEmail: chosenEmail,
            emailSource: discoveredEmailSource,
            allEmails: discoveredEmailsList,
            companyName: enriched.companyName || job.companyName,
            companySummary: enriched.companySummary || job.companySummary,
            emailVerificationStatus: chosenVerification.status,
            emailVerificationReason: chosenVerification.reason,
            emailVerifiedAt: verifiedAt,
            fitScore,
            error: `AI relevance filter: ${skipReason}`,
          },
        });
        await logOutboundEvent(
          job.campaignId,
          "info",
          "ai",
          `Skipped ${targetDomain} (AI filter): ${skipReason}`
        );
        return {
          action: "skipped",
          campaignId: job.campaignId,
          domain: targetDomain,
          reason: skipReason,
        };
      }

      const isReview = job.campaign.mode === "review";
      await db.outboundJob.update({
        where: { id: job.id },
        data: {
          status: isReview ? "draft_ready" : "queued",
          targetEmail: chosenEmail,
          emailSource: discoveredEmailSource,
          allEmails: discoveredEmailsList,
          companyName: enriched.companyName || job.companyName,
          companySummary: enriched.companySummary || job.companySummary,
          emailVerificationStatus: chosenVerification.status,
          emailVerificationReason: chosenVerification.reason,
          emailVerifiedAt: verifiedAt,
          fitScore,
          subject: pitch.subject,
          body: pitch.body,
          scheduledFor: new Date(),
          error: null,
        },
      });

      await logOutboundEvent(
        job.campaignId,
        "info",
        "ai",
        `${isReview ? "Draft ready" : "Queued"} ${targetDomain} -> ${chosenEmail} [${chosenVerification.status}] (${pitch.aiGenerated ? "AI" : "template"}, fit ${fitScore}/100).`
      );

      return {
        action: "generated",
        userId: job.campaign.userId,
        campaignId: job.campaignId,
        domain: targetDomain,
        targetEmail: chosenEmail,
        fitScore,
      };
    }
  );
}

// ---------------------------------------------------------------------------
// Stage 4: Complete campaigns when all work & follow-ups finish
// ---------------------------------------------------------------------------
async function executeCampaignCompletion(): Promise<OutboundAction[]> {
  const actions: OutboundAction[] = [];

  const activeCampaigns = await db.outboundCampaign.findMany({
    where: { status: "running", phase: "processing" },
    select: { id: true, userId: true, name: true, followUpEnabled: true },
  });
  if (activeCampaigns.length === 0) return actions;

  const campaignIds = activeCampaigns.map((c) => c.id);
  const [inFlightCounts, pendingFollowUps, statusCounts] = await Promise.all([
    db.outboundJob.groupBy({
      by: ["campaignId"],
      where: {
        campaignId: { in: campaignIds },
        status: { in: IN_FLIGHT_STATUSES },
      },
      _count: { id: true },
    }),
    db.outboundJob.groupBy({
      by: ["campaignId"],
      where: {
        campaignId: { in: campaignIds },
        status: "sent",
        followUpCount: 0,
        followUpAt: { not: null },
        repliedAt: null,
      },
      _count: { id: true },
    }),
    db.outboundJob.groupBy({
      by: ["campaignId", "status"],
      where: { campaignId: { in: campaignIds } },
      _count: { id: true },
    }),
  ]);

  const hasInFlight = new Set(inFlightCounts.map((r) => r.campaignId));
  const hasFollowUps = new Set(pendingFollowUps.map((r) => r.campaignId));
  const sentCountByCampaign = new Map<string, number>();
  const failedCountByCampaign = new Map<string, number>();

  for (const row of statusCounts) {
    if (
      row.status === "sent" ||
      row.status === "followed_up" ||
      row.status === "replied"
    ) {
      sentCountByCampaign.set(
        row.campaignId,
        (sentCountByCampaign.get(row.campaignId) || 0) + row._count.id
      );
    } else if (row.status === "failed") {
      failedCountByCampaign.set(
        row.campaignId,
        (failedCountByCampaign.get(row.campaignId) || 0) + row._count.id
      );
    }
  }

  for (const camp of activeCampaigns) {
    if (hasInFlight.has(camp.id)) continue;
    if (camp.followUpEnabled && hasFollowUps.has(camp.id)) continue;

    const sentLike = sentCountByCampaign.get(camp.id) || 0;
    const failedCount = failedCountByCampaign.get(camp.id) || 0;

    if (sentLike === 0 && failedCount > 0) {
      await db.outboundCampaign.update({
        where: { id: camp.id },
        data: { status: "paused", phase: "processing" },
      });
      await logOutboundEvent(
        camp.id,
        "error",
        "campaign",
        `Campaign "${camp.name}" paused — 0 emails sent (${failedCount} failed). Check your mailbox connection and retry failed emails.`
      );
      actions.push({
        action: "campaign_paused",
        userId: camp.userId,
        campaignId: camp.id,
        campaignName: camp.name,
      });
      continue;
    }

    await db.outboundCampaign.update({
      where: { id: camp.id },
      data: { status: "completed", phase: "completed" },
    });
    if (failedCount > 0) {
      await logOutboundEvent(
        camp.id,
        "warning",
        "campaign",
        `Campaign "${camp.name}" completed with ${sentLike} sent and ${failedCount} failed.`
      );
    } else {
      await logOutboundEvent(
        camp.id,
        "success",
        "campaign",
        `Campaign "${camp.name}" completed (${sentLike} sent).`
      );
    }
    actions.push({
      action: "campaign_completed",
      userId: camp.userId,
      campaignId: camp.id,
      campaignName: camp.name,
    });
  }

  return actions;
}

export interface ProcessTickResult {
  status: "processed" | "idle";
  actions?: OutboundAction[];
  message?: string;
  retryAfterMs?: number;
}

export async function processTick(batchSize = 5): Promise<ProcessTickResult> {
  if (globalForProcessor.__outboundingTickActive) {
    return {
      status: "idle",
      message: "Another worker tick is currently running.",
      retryAfterMs: 3_000,
    };
  }

  globalForProcessor.__outboundingTickActive = true;
  try {
    const now = new Date();
    const tickStart = Date.now();
    const budgetLeft = () => TICK_BUDGET_MS - (Date.now() - tickStart);

    await recoverStuckJobs(now);

    const allActions: OutboundAction[] = [];

    allActions.push(...(await executePortfolioAutopilot()));
    allActions.push(...(await executeDiscoveryPhase(now)));
    await syncAllActiveUsersImap();
    allActions.push(...(await executeSendPhase(batchSize)));
    allActions.push(
      ...(await executeEnrichPhase(
        Math.max(batchSize, ENRICH_BATCH_SIZE),
        budgetLeft
      ))
    );
    allActions.push(...(await executeCampaignCompletion()));

    if (allActions.some((a) => a.action !== "rate_limited")) {
      return { status: "processed", actions: allActions };
    }

    const rateLimited = allActions.some((a) => a.action === "rate_limited");
    return {
      status: "idle",
      message: rateLimited
        ? "Waiting for per-user send pacing window."
        : "Background worker idle — standing by for campaigns or follow-ups.",
      retryAfterMs: rateLimited ? 10_000 : undefined,
    };
  } finally {
    globalForProcessor.__outboundingTickActive = false;
  }
}
