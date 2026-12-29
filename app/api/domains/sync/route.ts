import { NextResponse } from "next/server";
import { getAuthedUser } from "@/lib/auth-helper";
import {
  syncUserMarketplaceDomains,
  type MarketplaceProvider,
} from "@/lib/marketplace-import";

export async function POST(req: Request) {
  try {
    const user = await getAuthedUser();
    if (!user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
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

    const body = await req.json().catch(() => ({}));
    const rawProviders = Array.isArray(body?.providers)
      ? body.providers
      : ["spaceship", "afternic"];
    const providers = rawProviders.filter(
      (p: unknown): p is MarketplaceProvider =>
        p === "spaceship" || p === "afternic"
    );

    if (providers.length === 0) {
      return NextResponse.json(
        { error: "Specify at least one provider (spaceship or afternic)." },
        { status: 400 }
      );
    }

    const results = await syncUserMarketplaceDomains(user.id, providers);
    return NextResponse.json({ success: true, results });
  } catch (err: unknown) {
    console.error("[Domains Sync] Error:", err);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Sync failed" },
      { status: 500 }
    );
  }
}
