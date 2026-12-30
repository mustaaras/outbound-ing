import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { getAuthedUser } from "@/lib/auth-helper";
import {
  getStripe,
  isStripeKeyConfigured,
  isStripeMissingResourceError,
} from "@/lib/stripe";

export async function POST() {
  let authedUserId: string | null = null;
  try {
    const user = await getAuthedUser();
    if (!user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    authedUserId = user.id;
    if (!isStripeKeyConfigured()) {
      return NextResponse.json(
        { error: "Stripe is not configured." },
        { status: 503 }
      );
    }
    if (!user.stripeCustomerId) {
      return NextResponse.json(
        { error: "No active billing profile found." },
        { status: 400 }
      );
    }

    const stripe = getStripe();
    const appUrl = (
      process.env.NEXT_PUBLIC_APP_URL ||
      process.env.AUTH_URL ||
      "http://localhost:3000"
    ).replace(/\/+$/, "");

    const portal = await stripe.billingPortal.sessions.create({
      customer: user.stripeCustomerId,
      return_url: `${appUrl}/dashboard/billing`,
    });

    return NextResponse.json({ url: portal.url });
  } catch (err: unknown) {
    if (authedUserId && isStripeMissingResourceError(err)) {
      await db.user.update({
        where: { id: authedUserId },
        data: {
          stripeCustomerId: null,
          stripeSubscriptionId: null,
          subscriptionStatus: null,
          currentPeriodEnd: null,
        },
      });
      return NextResponse.json(
        {
          error:
            "Your previous billing profile is no longer valid in this Stripe environment. Please select a plan below to start a new subscription.",
        },
        { status: 400 }
      );
    }
    console.error("[Stripe Portal] Error:", err);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Portal failed" },
      { status: 500 }
    );
  }
}
