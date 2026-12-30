import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { getAuthedUser } from "@/lib/auth-helper";
import { encryptSecret, safeDecrypt } from "@/lib/crypto";
import { testMarketplaceCredentials } from "@/lib/marketplace-import";
import { normalizePortfolioPriority } from "@/lib/outbound/strategies";

export const dynamic = "force-dynamic";

function maskSecret(raw: string | null | undefined): string | null {
  const dec = safeDecrypt(raw);
  if (!dec) return null;
  if (dec.length <= 6) return "••••••";
  return `${dec.slice(0, 3)}••••${dec.slice(-3)}`;
}

export async function GET() {
  const user = await getAuthedUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const row = await db.user.findUnique({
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
  });

  return NextResponse.json({
    marketplaceSyncEnabled: user.plan.marketplaceSyncEnabled,
    syncPriority: normalizePortfolioPriority(row?.syncPriority),
    spaceship: {
      connected: Boolean(row?.spaceshipApiKey && row?.spaceshipApiSecret),
      maskedKey: maskSecret(row?.spaceshipApiKey),
      lastSyncAt: row?.spaceshipLastSyncAt || null,
    },
    afternic: {
      connected: Boolean(row?.afternicApiKey && row?.afternicApiSecret),
      maskedKey: maskSecret(row?.afternicApiKey),
      lastSyncAt: row?.afternicLastSyncAt || null,
    },
  });
}

export async function PUT(req: Request) {
  try {
    const user = await getAuthedUser();
    if (!user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const body = await req.json();

    // Standalone sync priority update (no provider credentials change)
    if (body?.syncPriority !== undefined && !body?.provider) {
      const nextPriority = normalizePortfolioPriority(body.syncPriority);
      await db.user.update({
        where: { id: user.id },
        data: { syncPriority: nextPriority },
      });
      return NextResponse.json({ success: true, syncPriority: nextPriority });
    }

    const provider = body?.provider;
    if (provider !== "spaceship" && provider !== "afternic") {
      return NextResponse.json(
        { error: "Provider must be 'spaceship' or 'afternic'." },
        { status: 400 }
      );
    }

    if (body?.disconnect === true) {
      await db.user.update({
        where: { id: user.id },
        data:
          provider === "spaceship"
            ? { spaceshipApiKey: null, spaceshipApiSecret: null }
            : { afternicApiKey: null, afternicApiSecret: null },
      });
      return NextResponse.json({ success: true, disconnected: true });
    }

    if (!user.plan.marketplaceSyncEnabled) {
      return NextResponse.json(
        {
          error:
            "Afternic & Spaceship API sync requires Starter ($5/mo) or Pro. Upgrade under Billing to enable.",
        },
        { status: 403 }
      );
    }

    const apiKey = String(body?.apiKey || "").trim();
    const apiSecret = String(body?.apiSecret || "").trim();
    if (!apiKey || !apiSecret) {
      return NextResponse.json(
        { error: "Both API Key and API Secret are required." },
        { status: 400 }
      );
    }

    const testResult = await testMarketplaceCredentials(
      provider,
      apiKey,
      apiSecret
    );
    if (!testResult.ok) {
      return NextResponse.json(
        {
          error:
            testResult.error ||
            `Could not verify ${provider} API credentials.`,
        },
        { status: 400 }
      );
    }

    if (body?.testOnly === true) {
      return NextResponse.json({
        success: true,
        tested: true,
        count: testResult.count,
      });
    }

    await db.user.update({
      where: { id: user.id },
      data:
        provider === "spaceship"
          ? {
              spaceshipApiKey: encryptSecret(apiKey),
              spaceshipApiSecret: encryptSecret(apiSecret),
            }
          : {
              afternicApiKey: encryptSecret(apiKey),
              afternicApiSecret: encryptSecret(apiSecret),
            },
    });

    return NextResponse.json({
      success: true,
      connected: true,
      count: testResult.count,
      maskedKey:
        apiKey.length <= 6
          ? "••••••"
          : `${apiKey.slice(0, 3)}••••${apiKey.slice(-3)}`,
    });
  } catch (err: unknown) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to save API keys" },
      { status: 500 }
    );
  }
}
