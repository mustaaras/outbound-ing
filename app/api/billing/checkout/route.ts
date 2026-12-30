import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { getAuthedUser } from "@/lib/auth-helper";
import {
  getPriceIdForTier,
  getStripe,
  isStripeConfigured,
  isStripeMissingResourceError,
} from "@/lib/stripe";
import type { PlanTier } from "@/lib/plans";

const ACTIVE_SUB_STATUSES = new Set(["active", "trialing", "past_due"]);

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
            "Stripe billing is not configured yet. Add STRIPE_SECRET_KEY, STRIPE_WEBHOOK_SECRET, STRIPE_PRICE_STARTER_MONTHLY, and STRIPE_PRICE_PRO_MONTHLY in your environment.",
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
    let needsNewCustomer = !customerId;

    if (customerId) {
      try {
        const retrieved = await stripe.customers.retrieve(customerId);
        if ("deleted" in retrieved && retrieved.deleted) {
          needsNewCustomer = true;
        }
      } catch (err: unknown) {
        if (isStripeMissingResourceError(err)) {
          needsNewCustomer = true;
        } else {
          throw err;
        }
      }
    }

    if (needsNewCustomer) {
      const customer = await stripe.customers.create({
        email: user.email,
        name: user.name || undefined,
        metadata: { userId: user.id },
      });
      customerId = customer.id;
      await db.user.update({
        where: { id: user.id },
        data: {
          stripeCustomerId: customerId,
          stripeSubscriptionId: null,
          subscriptionStatus: null,
        },
      });
    }

    const appUrl = (
      process.env.NEXT_PUBLIC_APP_URL ||
      process.env.AUTH_URL ||
      "http://localhost:3000"
    ).replace(/\/+$/, "");

    // Prevent double-billing: if an active/trialing/past_due subscription already exists,
    // route the user to the Billing Portal to switch or manage plans instead.
    const existingSubs = await stripe.subscriptions.list({
      customer: customerId!,
      status: "all",
      limit: 10,
    });
    const activeSub = existingSubs.data.find((s) =>
      ACTIVE_SUB_STATUSES.has(s.status)
    );

    if (activeSub) {
      try {
        const portal = await stripe.billingPortal.sessions.create({
          customer: customerId!,
          return_url: `${appUrl}/dashboard/billing`,
          flow_data: {
            type: "subscription_update",
            subscription_update: {
              subscription: activeSub.id,
            },
          },
        });
        return NextResponse.json({ url: portal.url });
      } catch {
        const portal = await stripe.billingPortal.sessions.create({
          customer: customerId!,
          return_url: `${appUrl}/dashboard/billing`,
        });
        return NextResponse.json({ url: portal.url });
      }
    }

    const session = await stripe.checkout.sessions.create({
      customer: customerId!,
      mode: "subscription",
      line_items: [{ price: priceId, quantity: 1 }],
      success_url: `${appUrl}/dashboard/billing?upgraded=1`,
      cancel_url: `${appUrl}/dashboard/billing?canceled=1`,
      metadata: { userId: user.id, tier },
      subscription_data: {
        metadata: { userId: user.id, tier },
      },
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
