import { NextResponse } from "next/server";
import { getAuthedUser } from "@/lib/auth-helper";
import { getStripe, isStripeConfigured } from "@/lib/stripe";

export async function POST() {
  try {
    const user = await getAuthedUser();
    if (!user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    if (!isStripeConfigured()) {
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
    console.error("[Stripe Portal] Error:", err);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Portal failed" },
      { status: 500 }
    );
  }
}
