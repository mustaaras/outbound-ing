import crypto from "crypto";
import { db } from "@/lib/db";
import { safeDecrypt } from "@/lib/crypto";
import { getEffectivePlan } from "@/lib/plans";
import {
  normalizePortfolioPriority,
  sortDomainsByPriority,
  type PortfolioPriority,
} from "@/lib/outbound/strategies";

export type MarketplaceProvider = "spaceship" | "afternic";

export interface ImportedMarketplaceDomain {
  name: string;
  askingPrice: number | null;
  minOfferPrice: number | null;
  expiresAt: Date | null;
  externalId: string | null;
}

export interface ProviderSyncSummary {
  provider: MarketplaceProvider;
  ok: boolean;
  priority?: PortfolioPriority;
  totalRemote: number;
  added: number;
  updated: number;
  delisted: number;
  pausedCampaigns: number;
  skippedLimit: number;
  error?: string;
}

const AFTERNIC_USER_AGENT = "OutboundIng/1.0 (support@outbound.ing)";
const REQUEST_TIMEOUT_MS = 20000;
const MAX_RETRIES = 3;
const AFTERNIC_MAX_RETRIES = 5;

const AFTERNIC_LISTED_STATUSES = new Set([
  "LISTED",
  "ACTIVE",
  "FOR_SALE",
  "LIVE",
  "PUBLISHED",
  "PENDING",
  "PENDING_REVIEW",
  "PENDING_VERIFICATION",
  "OWNERSHIP_REVIEW",
  "OWNERSHIP_UNVERIFIED",
  "IN_REVIEW",
]);

const NON_LISTED_STATUS_PATTERN =
  /\b(sold|inactive|expired|deleted|cancell?ed|removed|unlisted|not_listed|hidden|paused|suspended|disabled|closed|completed|transfer|escrow|pending_sale|under_offer|redemption|grace|rejected|denied|hold|draft|verification_required|pending_verification|in_review)\b/i;

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function fromMicrounits(val: unknown): number | null {
  if (typeof val !== "number" || !Number.isFinite(val) || val <= 0) return null;
  return Math.round(val / 1_000_000);
}

function parseFlexibleDate(value: unknown): Date | null {
  if (value == null || value === "") return null;
  if (typeof value === "number" && Number.isFinite(value)) {
    const ms = value > 1e11 ? value : value * 1000;
    const d = new Date(ms);
    return Number.isNaN(d.getTime()) ? null : d;
  }
  if (typeof value === "string") {
    const s = value.trim();
    if (!s) return null;
    if (/^\d+$/.test(s)) {
      const n = Number(s);
      const ms = n > 1e11 ? n : n * 1000;
      const d = new Date(ms);
      return Number.isNaN(d.getTime()) ? null : d;
    }
    const iso = new Date(s);
    return Number.isNaN(iso.getTime()) ? null : iso;
  }
  return null;
}

async function fetchWithRetry(
  url: string,
  init: RequestInit,
  retries = MAX_RETRIES
): Promise<Response> {
  let lastError: unknown;
  for (let attempt = 0; attempt <= retries; attempt++) {
    try {
      const res = await fetch(url, {
        ...init,
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      });
      if ((res.status === 429 || res.status >= 500) && attempt < retries) {
        const retryAfter = res.headers.get("retry-after");
        const parsedRetryAfter =
          retryAfter && !Number.isNaN(Number(retryAfter))
            ? Number(retryAfter) * 1000
            : null;
        const jitter = Math.floor(Math.random() * 400);
        const backoffMs =
          parsedRetryAfter !== null
            ? Math.min(30000, Math.max(1000, parsedRetryAfter)) + jitter
            : Math.min(20000, 1500 * Math.pow(2, attempt)) + jitter;
        await sleep(backoffMs);
        continue;
      }
      return res;
    } catch (err) {
      lastError = err;
      if (attempt < retries) {
        await sleep(1200 * Math.pow(2, attempt));
        continue;
      }
    }
  }
  throw lastError instanceof Error
    ? lastError
    : new Error("Request failed after retries");
}

function afternicHeaders(apiKey: string, apiSecret: string) {
  return {
    Authorization: `sso-key ${apiKey}:${apiSecret}`,
    "User-Agent": AFTERNIC_USER_AGENT,
    "X-Request-Id": crypto.randomUUID(),
    "Content-Type": "application/json",
    Accept: "application/json",
  };
}

function spaceshipHeaders(apiKey: string, apiSecret: string) {
  return {
    "X-API-Key": apiKey,
    "X-API-Secret": apiSecret,
    Accept: "application/json",
  };
}

export function isAfternicActivelyListed(item: Record<string, unknown>): boolean {
  if (
    item.isSold === true ||
    item.sold === true ||
    item.isListed === false ||
    item.listed === false
  ) {
    return false;
  }
  const rawStatus = item.listStatus ?? item.listingStatus ?? item.status ?? null;
  if (rawStatus !== null && rawStatus !== undefined && String(rawStatus).trim() !== "") {
    const normalized = String(rawStatus).trim().toUpperCase().replace(/[\s-]+/g, "_");
    if (!AFTERNIC_LISTED_STATUSES.has(normalized)) {
      return false;
    }
  }
  const saleStatus = item.saleStatus ?? item.transferStatus ?? null;
  if (saleStatus && NON_LISTED_STATUS_PATTERN.test(String(saleStatus))) {
    return false;
  }
  return true;
}

export function isSpaceshipActivelyListed(item: Record<string, unknown>): boolean {
  if (
    item.isSold === true ||
    item.sold === true ||
    item.isListed === false ||
    item.listed === false
  ) {
    return false;
  }
  const statusFields = [
    item.status,
    item.listingStatus,
    item.saleStatus,
    item.lifecycleStatus,
    item.marketStatus,
    item.sellerHubStatus,
  ];
  for (const raw of statusFields) {
    if (raw === undefined || raw === null) continue;
    const s = String(raw).trim();
    if (!s) continue;
    if (NON_LISTED_STATUS_PATTERN.test(s)) return false;
  }
  const binExplicitlyOff = item.binPriceEnabled === false;
  const minExplicitlyOff = item.minPriceEnabled === false;
  const binObj = item.binPrice as { amount?: unknown } | undefined;
  const minObj = item.minPrice as { amount?: unknown } | undefined;
  const hasBinPrice = binObj?.amount != null && parseFloat(String(binObj.amount)) > 0;
  const hasMinPrice = minObj?.amount != null && parseFloat(String(minObj.amount)) > 0;
  const hasFallbackPrice =
    (item.buyNowPrice != null && parseFloat(String(item.buyNowPrice)) > 0) ||
    (item.price != null && parseFloat(String(item.price)) > 0);
  if (binExplicitlyOff && minExplicitlyOff) return false;
  if (!hasBinPrice && !hasMinPrice && !hasFallbackPrice) return false;
  return true;
}

/**
 * Fetches all active listings from Spaceship SellerHub and best-effort merges
 * expiry dates from /v1/domains (non-fatal if key is SellerHub-scoped only).
 */
export async function fetchSpaceshipSellerHubPortfolio(
  apiKey: string,
  apiSecret: string
): Promise<{ domains: ImportedMarketplaceDomain[]; error?: string }> {
  const domains: ImportedMarketplaceDomain[] = [];
  const PAGE_SIZE = 100;
  let skip = 0;

  try {
    // 1. Fetch active SellerHub listings (required)
    while (skip < 20000) {
      const res = await fetchWithRetry(
        `https://spaceship.dev/api/v1/sellerhub/domains?take=${PAGE_SIZE}&skip=${skip}`,
        { method: "GET", headers: spaceshipHeaders(apiKey, apiSecret) }
      );
      if (!res.ok) {
        const errText = await res.text().catch(() => res.statusText);
        return {
          domains,
          error: `Spaceship SellerHub HTTP ${res.status}: ${errText.slice(0, 160)}`,
        };
      }
      const data = await res.json();
      const rawItems: Record<string, unknown>[] = Array.isArray(data?.items)
        ? data.items
        : Array.isArray(data?.domains)
          ? data.domains
          : Array.isArray(data)
            ? data
            : [];

      for (const item of rawItems) {
        const rawName = String(item.name || item.domainName || "").trim();
        if (!rawName) continue;
        if (!isSpaceshipActivelyListed(item)) continue;
        const binObj = item.binPrice as { amount?: unknown } | undefined;
        const minObj = item.minPrice as { amount?: unknown } | undefined;
        const parsedBin =
          binObj?.amount != null
            ? parseFloat(String(binObj.amount))
            : item.buyNowPrice != null
              ? parseFloat(String(item.buyNowPrice))
              : item.price != null
                ? parseFloat(String(item.price))
                : null;
        const parsedMin =
          minObj?.amount != null ? parseFloat(String(minObj.amount)) : null;

        domains.push({
          name: rawName.toLowerCase(),
          askingPrice:
            parsedBin != null && Number.isFinite(parsedBin) && parsedBin > 0
              ? Math.round(parsedBin * 100) / 100
              : null,
          minOfferPrice:
            parsedMin != null && Number.isFinite(parsedMin) && parsedMin > 0
              ? Math.round(parsedMin * 100) / 100
              : null,
          expiresAt: parseFlexibleDate(item.expirationDate ?? item.expiresAt),
          externalId: item.id ? String(item.id) : null,
        });
      }

      if (rawItems.length < PAGE_SIZE) break;
      skip += PAGE_SIZE;
    }

    // 2. Best-effort expiry date enrichment from /v1/domains (ignore 401/403 if SellerHub-only key)
    const expiryMap = new Map<string, Date>();
    try {
      let dSkip = 0;
      while (dSkip < 20000) {
        const res = await fetchWithRetry(
          `https://spaceship.dev/api/v1/domains?take=${PAGE_SIZE}&skip=${dSkip}`,
          { method: "GET", headers: spaceshipHeaders(apiKey, apiSecret) },
          1
        );
        if (!res.ok) break;
        const data = await res.json();
        const items: Record<string, unknown>[] = Array.isArray(data?.items)
          ? data.items
          : Array.isArray(data?.domains)
            ? data.domains
            : [];
        for (const item of items) {
          const key = String(item.name || item.domainName || "")
            .trim()
            .toLowerCase();
          const exp = parseFlexibleDate(
            item.expirationDate ?? item.expiresAt ?? item.expiryDate
          );
          if (key && exp) expiryMap.set(key, exp);
        }
        if (items.length < PAGE_SIZE) break;
        dSkip += PAGE_SIZE;
      }
    } catch {
      // Non-fatal: SellerHub sync still succeeds without registrar expiry scope
    }

    if (expiryMap.size > 0) {
      for (const d of domains) {
        if (!d.expiresAt && expiryMap.has(d.name)) {
          d.expiresAt = expiryMap.get(d.name) || null;
        }
      }
    }

    return { domains };
  } catch (err: unknown) {
    return {
      domains,
      error: err instanceof Error ? err.message : "Failed to fetch Spaceship portfolio",
    };
  }
}

/**
 * Fetches all active listings from Afternic API v3.
 */
export async function fetchAfternicPortfolio(
  apiKey: string,
  apiSecret: string
): Promise<{ domains: ImportedMarketplaceDomain[]; error?: string }> {
  const domains: ImportedMarketplaceDomain[] = [];
  const LIMIT = 100;
  let offset = 0;

  try {
    while (offset < 20000) {
      const res = await fetchWithRetry(
        `https://api.afternic.com/v3/aftermarket/customers/my/domains?limit=${LIMIT}&offset=${offset}`,
        { method: "GET", headers: afternicHeaders(apiKey, apiSecret) },
        AFTERNIC_MAX_RETRIES
      );
      if (!res.ok) {
        const errText = await res.text().catch(() => res.statusText);
        return {
          domains,
          error: `Afternic HTTP ${res.status}: ${errText.slice(0, 160)}`,
        };
      }
      const data = await res.json();
      const rawItems: Record<string, unknown>[] = Array.isArray(data?.domains)
        ? data.domains
        : [];

      for (const item of rawItems) {
        const rawName = String(item.name || "").trim();
        if (!rawName) continue;
        if (!isAfternicActivelyListed(item)) continue;
        domains.push({
          name: rawName.toLowerCase(),
          askingPrice: fromMicrounits(item.buynowPrice),
          minOfferPrice: fromMicrounits(item.minbidPrice),
          expiresAt: parseFlexibleDate(item.expirationDate ?? item.expiresAt),
          externalId: item.id ? String(item.id) : null,
        });
      }

      const total =
        typeof data?.pagination?.total === "number"
          ? data.pagination.total
          : null;
      if (
        rawItems.length < LIMIT ||
        (total !== null && offset + rawItems.length >= total)
      ) {
        break;
      }
      offset += LIMIT;
    }
    return { domains };
  } catch (err: unknown) {
    return {
      domains,
      error: err instanceof Error ? err.message : "Failed to fetch Afternic portfolio",
    };
  }
}

/**
 * Lightweight 1-page credential check before saving API keys.
 */
export async function testMarketplaceCredentials(
  provider: MarketplaceProvider,
  apiKey: string,
  apiSecret: string
): Promise<{ ok: boolean; count?: number; error?: string }> {
  try {
    if (provider === "spaceship") {
      const res = await fetchWithRetry(
        "https://spaceship.dev/api/v1/sellerhub/domains?take=5&skip=0",
        { method: "GET", headers: spaceshipHeaders(apiKey, apiSecret) },
        1
      );
      if (!res.ok) {
        const text = await res.text().catch(() => res.statusText);
        return {
          ok: false,
          error: `Spaceship HTTP ${res.status}: ${text.slice(0, 140)}`,
        };
      }
      const data = await res.json().catch(() => ({}));
      const total =
        typeof data?.total === "number"
          ? data.total
          : Array.isArray(data?.items)
            ? data.items.length
            : undefined;
      return { ok: true, count: total };
    }

    const res = await fetchWithRetry(
      "https://api.afternic.com/v3/aftermarket/customers/my/domains?limit=5&offset=0",
      { method: "GET", headers: afternicHeaders(apiKey, apiSecret) },
      1
    );
    if (!res.ok) {
      const text = await res.text().catch(() => res.statusText);
      return {
        ok: false,
        error: `Afternic HTTP ${res.status}: ${text.slice(0, 140)}`,
      };
    }
    const data = await res.json().catch(() => ({}));
    const total =
      typeof data?.pagination?.total === "number"
        ? data.pagination.total
        : Array.isArray(data?.domains)
          ? data.domains.length
          : undefined;
    return { ok: true, count: total };
  } catch (err: unknown) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : "Connection failed",
    };
  }
}

async function syncSingleProvider(
  userId: string,
  provider: MarketplaceProvider,
  apiKey: string,
  apiSecret: string,
  maxDomains: number | null,
  priority: PortfolioPriority
): Promise<ProviderSyncSummary> {
  const fetched =
    provider === "spaceship"
      ? await fetchSpaceshipSellerHubPortfolio(apiKey, apiSecret)
      : await fetchAfternicPortfolio(apiKey, apiSecret);

  if (fetched.error && fetched.domains.length === 0) {
    return {
      provider,
      ok: false,
      priority,
      totalRemote: 0,
      added: 0,
      updated: 0,
      delisted: 0,
      pausedCampaigns: 0,
      skippedLimit: 0,
      error: fetched.error,
    };
  }

  const now = new Date();
  const remoteMap = new Map<string, ImportedMarketplaceDomain>();
  for (const d of fetched.domains) {
    remoteMap.set(d.name.toLowerCase(), d);
  }

  const existingAll = await db.portfolioDomain.findMany({
    where: { userId },
    select: { id: true, name: true, source: true, status: true, askingPrice: true, expiresAt: true },
  });
  const existingByName = new Map(existingAll.map((d) => [d.name.toLowerCase(), d]));

  // Only active/paused marketplace-synced domains count toward API sync quota
  let activeUsed = existingAll.filter(
    (d) =>
      (d.source === "spaceship" || d.source === "afternic") &&
      d.status !== "delisted" &&
      d.status !== "sold"
  ).length;
  let added = 0;
  let updated = 0;
  let skippedLimit = 0;

  const newItems: ImportedMarketplaceDomain[] = [];
  const relistItems: Array<{
    item: ImportedMarketplaceDomain;
    existing: (typeof existingAll)[number];
  }> = [];

  for (const item of remoteMap.values()) {
    const existing = existingByName.get(item.name);
    if (existing) {
      if (existing.status === "delisted" || existing.status === "sold") {
        relistItems.push({ item, existing });
      } else {
        const wasManual =
          existing.source === "manual" || existing.source === "bulk";
        await db.portfolioDomain.update({
          where: { id: existing.id },
          data: {
            askingPrice: item.askingPrice ?? existing.askingPrice,
            minOfferPrice: item.minOfferPrice,
            expiresAt: item.expiresAt ?? existing.expiresAt,
            externalId: item.externalId,
            status: existing.status === "paused" ? "paused" : "active",
            source: wasManual ? provider : existing.source,
            lastSyncedAt: now,
          },
        });
        if (wasManual) activeUsed++;
        updated++;
      }
    } else {
      newItems.push(item);
    }
  }

  // Sort new & re-listed remote domains using the user's chosen priority before capping
  const sortedRelists = sortDomainsByPriority(
    relistItems.map((r) => ({
      ...r.item,
      _existing: r.existing,
    })),
    priority
  );
  for (const r of sortedRelists) {
    if (maxDomains !== null && activeUsed >= maxDomains) {
      skippedLimit++;
      continue;
    }
    await db.portfolioDomain.update({
      where: { id: r._existing.id },
      data: {
        askingPrice: r.askingPrice ?? r._existing.askingPrice,
        minOfferPrice: r.minOfferPrice,
        expiresAt: r.expiresAt ?? r._existing.expiresAt,
        externalId: r.externalId,
        status: "active",
        source: r._existing.source === "manual" || r._existing.source === "bulk" ? provider : r._existing.source,
        lastSyncedAt: now,
      },
    });
    activeUsed++;
    updated++;
  }

  const sortedNew = sortDomainsByPriority(newItems, priority);
  for (const item of sortedNew) {
    if (maxDomains !== null && activeUsed >= maxDomains) {
      skippedLimit++;
      continue;
    }
    await db.portfolioDomain.create({
      data: {
        userId,
        name: item.name,
        askingPrice: item.askingPrice,
        minOfferPrice: item.minOfferPrice,
        expiresAt: item.expiresAt,
        source: provider,
        status: "active",
        externalId: item.externalId,
        lastSyncedAt: now,
      },
    });
    activeUsed++;
    added++;
  }

  // Mark previously synced domains from this provider that are no longer actively listed as delisted
  const missingSynced = existingAll.filter(
    (d) =>
      d.source === provider &&
      d.status === "active" &&
      !remoteMap.has(d.name.toLowerCase())
  );

  let delisted = 0;
  let pausedCampaigns = 0;
  if (missingSynced.length > 0 && !fetched.error) {
    const missingIds = missingSynced.map((d) => d.id);
    const missingNames = missingSynced.map((d) => d.name.toLowerCase());

    await db.portfolioDomain.updateMany({
      where: { id: { in: missingIds } },
      data: { status: "delisted", lastSyncedAt: now },
    });
    delisted = missingSynced.length;

    const runningToPause = await db.outboundCampaign.findMany({
      where: {
        userId,
        status: "running",
        sellDomain: { in: missingNames },
      },
      select: { id: true, sellDomain: true },
    });

    if (runningToPause.length > 0) {
      await db.outboundCampaign.updateMany({
        where: { id: { in: runningToPause.map((c) => c.id) } },
        data: { status: "paused" },
      });
      for (const camp of runningToPause) {
        await db.outboundEvent
          .create({
            data: {
              campaignId: camp.id,
              level: "warning",
              scope: "sync",
              message: `Auto-paused "${camp.sellDomain}" — no longer actively listed on ${provider}.`,
            },
          })
          .catch(() => undefined);
      }
      pausedCampaigns = runningToPause.length;
    }
  }

  if (provider === "spaceship") {
    await db.user.update({
      where: { id: userId },
      data: { spaceshipLastSyncAt: now },
    });
  } else {
    await db.user.update({
      where: { id: userId },
      data: { afternicLastSyncAt: now },
    });
  }

  return {
    provider,
    ok: true,
    priority,
    totalRemote: remoteMap.size,
    added,
    updated,
    delisted,
    pausedCampaigns,
    skippedLimit,
    ...(fetched.error ? { error: fetched.error } : {}),
  };
}

/**
 * Syncs a user's portfolio from Spaceship SellerHub and/or Afternic API v3.
 */
export async function syncUserMarketplaceDomains(
  userId: string,
  providers: MarketplaceProvider[] = ["spaceship", "afternic"],
  priorityOverride?: PortfolioPriority
): Promise<ProviderSyncSummary[]> {
  const user = await db.user.findUnique({
    where: { id: userId },
    select: {
      email: true,
      planTier: true,
      subscriptionStatus: true,
      syncPriority: true,
      spaceshipApiKey: true,
      spaceshipApiSecret: true,
      afternicApiKey: true,
      afternicApiSecret: true,
    },
  });
  if (!user) throw new Error("User not found");

  const plan = getEffectivePlan(user);
  const priority = priorityOverride ?? normalizePortfolioPriority(user.syncPriority);
  const results: ProviderSyncSummary[] = [];

  for (const provider of Array.from(new Set(providers))) {
    const key =
      provider === "spaceship"
        ? safeDecrypt(user.spaceshipApiKey)
        : safeDecrypt(user.afternicApiKey);
    const secret =
      provider === "spaceship"
        ? safeDecrypt(user.spaceshipApiSecret)
        : safeDecrypt(user.afternicApiSecret);

    if (!key || !secret) {
      results.push({
        provider,
        ok: false,
        priority,
        totalRemote: 0,
        added: 0,
        updated: 0,
        delisted: 0,
        pausedCampaigns: 0,
        skippedLimit: 0,
        error: `${provider === "spaceship" ? "Spaceship SellerHub" : "Afternic"} API credentials are not configured.`,
      });
      continue;
    }

    results.push(
      await syncSingleProvider(userId, provider, key, secret, plan.maxDomains, priority)
    );
  }

  return results;
}
