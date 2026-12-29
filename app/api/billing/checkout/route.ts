import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { getAuthedUser } from "@/lib/auth-helper";
import { getPriceIdForTier, getStripe, isStripeConfigured } from "@/lib/stripe";
import type { PlanTier } from "@/lib/plans";

export async function POST(req: Request) {
  try {
    const user = await getAuthedUser();
    if (!user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    if (!isStripeConfigured()) {
      return NextResponse.json(
        {
          error:
            "Stripe billing is not configured yet. Add STRIPE_SECRET_KEY and price IDs in your environment.",
        },
        { status: 503 }
      );
    }

    const body = await req.json();
    const tier = (body?.tier === "pro" ? "pro" : "starter") as PlanTier;
    const priceId = getPriceIdForTier(tier);
    if (!priceId) {
      return NextResponse.json(
        { error: `Stripe price ID for "${tier}" is not configured.` },
        { status: 503 }
      );
    }

    const stripe = getStripe();
    let customerId = user.stripeCustomerId;
    if (!customerId) {
      const customer = await stripe.customers.create({
        email: user.email,
        name: user.name || undefined,
        metadata: { userId: user.id },
      });
      customerId = customer.id;
      await db.user.update({
        where: { id: user.id },
        data: { stripeCustomerId: customerId },
      });
    }

    const appUrl = (
      process.env.NEXT_PUBLIC_APP_URL ||
      process.env.AUTH_URL ||
      "http://localhost:3000"
    ).replace(/\/+$/, "");

    const session = await stripe.checkout.sessions.create({
      customer: customerId,
      mode: "subscription",
      line_items: [{ price: priceId, quantity: 1 }],
      success_url: `${appUrl}/dashboard/billing?upgraded=1`,
      cancel_url: `${appUrl}/dashboard/billing?canceled=1`,
      metadata: { userId: user.id, tier },
      allow_promotion_codes: true,
    });

    return NextResponse.json({ url: session.url });
  } catch (err: unknown) {
    console.error("[Stripe Checkout] Error:", err);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Checkout failed" },
      { status: 500 }
    );
  }
}
