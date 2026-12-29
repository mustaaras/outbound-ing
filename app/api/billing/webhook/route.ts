import { NextResponse } from "next/server";
import type Stripe from "stripe";
import { db } from "@/lib/db";
import { getStripe, getTierForPriceId, isStripeConfigured } from "@/lib/stripe";
import { PLANS } from "@/lib/plans";
import { sendSubscriptionUpgradedEmail } from "@/lib/transactional-email";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  if (!isStripeConfigured()) {
    return NextResponse.json({ error: "Stripe not configured" }, { status: 503 });
  }
  const webhookSecret = process.env.STRIPE_WEBHOOK_SECRET?.trim();
  if (!webhookSecret) {
    return NextResponse.json(
      { error: "STRIPE_WEBHOOK_SECRET not configured" },
      { status: 503 }
    );
  }

  const sig = req.headers.get("stripe-signature");
  if (!sig) {
    return NextResponse.json({ error: "Missing signature" }, { status: 400 });
  }

  const rawBody = await req.text();
  const stripe = getStripe();
  let event: Stripe.Event;

  try {
    event = stripe.webhooks.constructEvent(rawBody, sig, webhookSecret);
  } catch (err: unknown) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Invalid signature" },
      { status: 400 }
    );
  }

  try {
    switch (event.type) {
      case "checkout.session.completed": {
        const session = event.data.object as Stripe.Checkout.Session;
        const userId = session.metadata?.userId;
        const tier = session.metadata?.tier || "starter";
        if (userId) {
          const planKey = tier === "pro" ? "pro" : "starter";
          const updatedUser = await db.user.update({
            where: { id: userId },
            data: {
              stripeCustomerId:
                typeof session.customer === "string"
                  ? session.customer
                  : undefined,
              stripeSubscriptionId:
                typeof session.subscription === "string"
                  ? session.subscription
                  : undefined,
              planTier: planKey,
              subscriptionStatus: "active",
            },
            select: { email: true, name: true },
          });
          const plan = PLANS[planKey];
          void sendSubscriptionUpgradedEmail({
            to: updatedUser.email,
            name: updatedUser.name,
            planName: plan.name,
            priceMonthly: plan.priceMonthly,
          }).catch((err) =>
            console.error("[Brevo] Upgrade email failed:", err)
          );
        }
        break;
      }
      case "customer.subscription.created":
      case "customer.subscription.updated":
      case "customer.subscription.deleted": {
        const sub = event.data.object as Stripe.Subscription;
        const customerId =
          typeof sub.customer === "string" ? sub.customer : sub.customer?.id;
        if (!customerId) break;

        const priceId = sub.items.data[0]?.price?.id;
        const activeStatuses = new Set(["active", "trialing"]);
        const isActive = activeStatuses.has(sub.status);
        const periodEndUnix =
          (sub as unknown as { current_period_end?: number })
            .current_period_end ?? null;

        await db.user.updateMany({
          where: { stripeCustomerId: customerId },
          data: {
            stripeSubscriptionId: sub.id,
            subscriptionStatus: sub.status,
            planTier: isActive ? getTierForPriceId(priceId) : "free",
            currentPeriodEnd: periodEndUnix
              ? new Date(periodEndUnix * 1000)
              : null,
          },
        });
        break;
      }
      default:
        break;
    }

    return NextResponse.json({ received: true });
  } catch (err: unknown) {
    console.error("[Stripe Webhook] Processing error:", err);
    return NextResponse.json(
      { error: "Webhook processing failed" },
      { status: 500 }
    );
  }
}
