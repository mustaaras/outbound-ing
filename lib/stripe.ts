import Stripe from "stripe";
import type { PlanTier } from "@/lib/plans";

let stripeInstance: Stripe | null = null;

export function isStripeKeyConfigured(): boolean {
  return Boolean(
    process.env.STRIPE_SECRET_KEY &&
      process.env.STRIPE_SECRET_KEY.trim().length > 0
  );
}

export function isStripeConfigured(): boolean {
  return Boolean(
    isStripeKeyConfigured() &&
      process.env.STRIPE_PRICE_STARTER_MONTHLY?.trim() &&
      process.env.STRIPE_PRICE_PRO_MONTHLY?.trim()
  );
}

export function isStripeMissingResourceError(err: unknown): boolean {
  if (!err || typeof err !== "object") return false;
  return (err as { code?: string }).code === "resource_missing";
}

export function getStripe(): Stripe {
  if (!stripeInstance) {
    const key = process.env.STRIPE_SECRET_KEY?.trim();
    if (!key) {
      throw new Error("STRIPE_SECRET_KEY is not configured.");
    }
    stripeInstance = new Stripe(key, {
      typescript: true,
    });
  }
  return stripeInstance;
}

export function getPriceIdForTier(tier: PlanTier): string | null {
  if (tier === "starter") return process.env.STRIPE_PRICE_STARTER_MONTHLY?.trim() || null;
  if (tier === "pro") return process.env.STRIPE_PRICE_PRO_MONTHLY?.trim() || null;
  return null;
}

export function getTierForPriceId(priceId: string | null | undefined): PlanTier {
  if (!priceId) return "free";
  if (priceId === process.env.STRIPE_PRICE_PRO_MONTHLY?.trim()) return "pro";
  if (priceId === process.env.STRIPE_PRICE_STARTER_MONTHLY?.trim()) return "starter";
  return "free";
}
