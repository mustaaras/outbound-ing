import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { getAuthedUser } from "@/lib/auth-helper";
import { isValidDomainName, normalizeDomainName } from "@/lib/domain-parser";
import { checkDomainOutboundSafety } from "@/lib/outbound/trademark";
import { normalizePortfolioPriority } from "@/lib/outbound/strategies";

export const dynamic = "force-dynamic";

export async function GET() {
  const user = await getAuthedUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const [domains, campaigns, autopilot, userSync] = await Promise.all([
    db.portfolioDomain.findMany({
      where: { userId: user.id },
      orderBy: [{ status: "asc" }, { createdAt: "desc" }],
    }),
    db.outboundCampaign.findMany({
      where: { userId: user.id, sellDomain: { not: null } },
      select: { id: true, sellDomain: true, status: true, phase: true },
      orderBy: { createdAt: "desc" },
    }),
    db.autopilotConfig.findUnique({
      where: { userId: user.id },
      select: { skipTrademarks: true, excludedPatterns: true },
    }),
    db.user.findUnique({
      where: { id: user.id },
      select: {
        syncPriority: true,
        spaceshipApiKey: true,
        spaceshipApiSecret: true,
        spaceshipLastSyncAt: true,
        afternicApiKey: true,
        afternicApiSecret: true,
        afternicLastSyncAt: true,
      },
    }),
  ]);

  const campaignByDomain = new Map<
    string,
    { id: string; status: string; phase: string }
  >();
  for (const c of campaigns) {
    const key = (c.sellDomain || "").toLowerCase();
    if (key && !campaignByDomain.has(key)) {
      campaignByDomain.set(key, { id: c.id, status: c.status, phase: c.phase });
    }
  }

  const enriched = domains.map((d) => {
    const safety = checkDomainOutboundSafety(d.name, {
      skipTrademarks: autopilot?.skipTrademarks ?? true,
      excludedPatterns: autopilot?.excludedPatterns ?? [],
    });
    return {
      ...d,
      campaign: campaignByDomain.get(d.name.toLowerCase()) || null,
      safetyBlocked: safety.blocked,
      safetyReason: safety.reason,
    };
  });

  return NextResponse.json({
    domains: enriched,
    plan: user.plan,
    integrations: {
      syncPriority: normalizePortfolioPriority(userSync?.syncPriority),
      spaceshipConnected: Boolean(
        userSync?.spaceshipApiKey && userSync?.spaceshipApiSecret
      ),
      spaceshipLastSyncAt: userSync?.spaceshipLastSyncAt || null,
      afternicConnected: Boolean(
        userSync?.afternicApiKey && userSync?.afternicApiSecret
      ),
      afternicLastSyncAt: userSync?.afternicLastSyncAt || null,
    },
  });
}

export async function POST(req: Request) {
  const user = await getAuthedUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const body = await req.json();
  const name = normalizeDomainName(String(body?.name || ""));
  if (!isValidDomainName(name)) {
    return NextResponse.json(
      { error: "Please enter a valid domain name (e.g. acme.com)." },
      { status: 400 }
    );
  }

  const existing = await db.portfolioDomain.findUnique({
    where: { userId_name: { userId: user.id, name } },
  });
  if (!existing) {
    const count = await db.portfolioDomain.count({
      where: { userId: user.id, status: { notIn: ["delisted", "sold"] } },
    });
    if (count >= user.plan.maxDomains) {
      return NextResponse.json(
        {
          error: `Your ${user.plan.name} plan allows up to ${user.plan.maxDomains} domains. Upgrade to add more.`,
        },
        { status: 403 }
      );
    }
  }

  const askingPrice =
    body?.askingPrice !== undefined &&
    body?.askingPrice !== null &&
    String(body.askingPrice).trim() !== ""
      ? Number(body.askingPrice)
      : null;
  const expiresAt = body?.expiresAt ? new Date(String(body.expiresAt)) : null;

  const domain = await db.portfolioDomain.upsert({
    where: { userId_name: { userId: user.id, name } },
    update: {
      askingPrice:
        askingPrice && Number.isFinite(askingPrice) && askingPrice > 0
          ? askingPrice
          : existing?.askingPrice ?? null,
      expiresAt:
        expiresAt && !Number.isNaN(expiresAt.getTime())
          ? expiresAt
          : existing?.expiresAt ?? null,
      status: "active",
    },
    create: {
      userId: user.id,
      name,
      askingPrice:
        askingPrice && Number.isFinite(askingPrice) && askingPrice > 0
          ? askingPrice
          : null,
      expiresAt:
        expiresAt && !Number.isNaN(expiresAt.getTime()) ? expiresAt : null,
      source: "manual",
      status: "active",
    },
  });

  return NextResponse.json({ success: true, domain });
}

export async function PATCH(req: Request) {
  const user = await getAuthedUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const body = await req.json();
  const id = String(body?.id || "");
  if (!id) {
    return NextResponse.json({ error: "Missing domain id" }, { status: 400 });
  }

  const existing = await db.portfolioDomain.findFirst({
    where: { id, userId: user.id },
  });
  if (!existing) {
    return NextResponse.json({ error: "Domain not found" }, { status: 404 });
  }

  const data: Record<string, unknown> = {};
  if (body.askingPrice !== undefined) {
    const p = Number(body.askingPrice);
    data.askingPrice =
      body.askingPrice === "" || body.askingPrice === null
        ? null
        : Number.isFinite(p) && p > 0
          ? p
          : null;
  }
  if (
    body.status &&
    ["active", "sold", "delisted", "paused"].includes(String(body.status))
  ) {
    data.status = String(body.status);
  }
  if (body.expiresAt !== undefined) {
    if (!body.expiresAt) {
      data.expiresAt = null;
    } else {
      const d = new Date(String(body.expiresAt));
      if (!Number.isNaN(d.getTime())) data.expiresAt = d;
    }
  }

  const updated = await db.portfolioDomain.update({
    where: { id: existing.id },
    data,
  });

  return NextResponse.json({ success: true, domain: updated });
}

export async function DELETE(req: Request) {
  const user = await getAuthedUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const url = new URL(req.url);
  const singleId = url.searchParams.get("id");
  if (singleId) {
    await db.portfolioDomain.deleteMany({
      where: { id: singleId, userId: user.id },
    });
    return NextResponse.json({ success: true, deleted: 1 });
  }

  const body = await req.json().catch(() => ({}));
  const ids: string[] = Array.isArray(body?.ids)
    ? body.ids.filter((x: unknown): x is string => typeof x === "string")
    : [];
  if (ids.length === 0) {
    return NextResponse.json({ error: "No domain IDs provided" }, { status: 400 });
  }
  const res = await db.portfolioDomain.deleteMany({
    where: { id: { in: ids }, userId: user.id },
  });
  return NextResponse.json({ success: true, deleted: res.count });
}
