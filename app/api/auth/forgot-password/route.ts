import crypto from "crypto";
import { NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/lib/db";
import { sendPasswordResetEmail } from "@/lib/transactional-email";
import {
  getClientIpFromRequest,
  verifyTurnstileToken,
} from "@/lib/turnstile";

const schema = z.object({
  email: z.string().trim().email("Valid email is required").max(160),
  turnstileToken: z.string().optional(),
});

export async function POST(req: Request) {
  try {
    const body = await req.json();
    const parsed = schema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Invalid email" },
        { status: 400 }
      );
    }

    const turnstile = await verifyTurnstileToken(
      parsed.data.turnstileToken,
      getClientIpFromRequest(req)
    );
    if (!turnstile.ok) {
      return NextResponse.json(
        { error: turnstile.error || "Human verification failed." },
        { status: 400 }
      );
    }

    const email = parsed.data.email.toLowerCase();
    const user = await db.user.findUnique({
      where: { email },
      select: { id: true, email: true, name: true },
    });

    // Always return success to prevent account enumeration
    if (user) {
      const rawToken = crypto.randomBytes(32).toString("hex");
      const tokenHash = crypto
        .createHash("sha256")
        .update(rawToken)
        .digest("hex");
      const expiresAt = new Date(Date.now() + 60 * 60 * 1000); // 1 hour

      await db.user.update({
        where: { id: user.id },
        data: {
          passwordResetToken: tokenHash,
          passwordResetExpires: expiresAt,
        },
      });

      const appUrl = (
        process.env.NEXT_PUBLIC_APP_URL ||
        process.env.AUTH_URL ||
        "https://outbound.ing"
      ).replace(/\/+$/, "");

      const resetUrl = `${appUrl}/reset-password?token=${rawToken}`;
      await sendPasswordResetEmail({
        to: user.email,
        name: user.name,
        resetUrl,
      }).catch((err) =>
        console.error("[Brevo] Password reset email failed:", err)
      );
    }

    return NextResponse.json({
      ok: true,
      message:
        "If an account exists for that email, we've sent a password reset link.",
    });
  } catch (err: unknown) {
    console.error("[ForgotPassword] Error:", err);
    return NextResponse.json(
      { error: "Unable to process request right now." },
      { status: 500 }
    );
  }
}
