import { NextResponse } from "next/server";
import type Stripe from "stripe";
import { db } from "@/lib/db";
import {
  getStripe,
  getTierForPriceId,
  isStripeKeyConfigured,
} from "@/lib/stripe";
import { PLANS } from "@/lib/plans";
import { syncUserCapsForPlan } from "@/lib/outbound/processor";
import { triggerWorkerNow } from "@/lib/outbound/worker";
import { sendSubscriptionUpgradedEmail } from "@/lib/transactional-email";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  if (!isStripeKeyConfigured()) {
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
        if (
          session.mode !== "subscription" ||
          session.payment_status === "unpaid"
        ) {
          break;
        }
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
          await syncUserCapsForPlan(userId, planKey);
          triggerWorkerNow();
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

        const isDeleted = event.type === "customer.subscription.deleted";
        const firstItem = sub.items.data[0];
        const priceId = firstItem?.price?.id;
        const activeStatuses = new Set(["active", "trialing"]);
        const isActive = !isDeleted && activeStatuses.has(sub.status);
        const periodEndUnix =
          (firstItem as unknown as { current_period_end?: number })
            ?.current_period_end ??
          (sub as unknown as { current_period_end?: number })
            .current_period_end ??
          null;

        const updateData = isDeleted
          ? {
              stripeSubscriptionId: null,
              subscriptionStatus: "canceled",
              planTier: "free",
              currentPeriodEnd: null,
            }
          : {
              stripeSubscriptionId: sub.id,
              subscriptionStatus: sub.status,
              planTier: isActive ? getTierForPriceId(priceId) : "free",
              currentPeriodEnd: periodEndUnix
                ? new Date(periodEndUnix * 1000)
                : null,
            };

        const res = await db.user.updateMany({
          where: { stripeCustomerId: customerId },
          data: updateData,
        });

        if (res.count === 0 && sub.metadata?.userId) {
          await db.user.updateMany({
            where: { id: sub.metadata.userId },
            data: {
              ...updateData,
              stripeCustomerId: customerId,
            },
          });
        }

        if (updateData.planTier === "starter" || updateData.planTier === "pro") {
          const affectedUsers = await db.user.findMany({
            where: {
              OR: [
                { stripeCustomerId: customerId },
                ...(sub.metadata?.userId ? [{ id: sub.metadata.userId }] : []),
              ],
            },
            select: { id: true },
          });
          for (const u of affectedUsers) {
            await syncUserCapsForPlan(u.id, updateData.planTier);
          }
          if (affectedUsers.length > 0) {
            triggerWorkerNow();
          }
        }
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
