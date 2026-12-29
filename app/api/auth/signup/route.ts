import { NextResponse } from "next/server";
import bcrypt from "bcryptjs";
import { z } from "zod";
import { db } from "@/lib/db";
import { sendWelcomeEmail } from "@/lib/transactional-email";
import { validateStrongPassword } from "@/lib/password";
import {
  getClientIpFromRequest,
  verifyTurnstileToken,
} from "@/lib/turnstile";

const signupSchema = z.object({
  name: z.string().trim().min(1, "Name is required").max(80),
  email: z.string().trim().email("Valid email is required").max(160),
  password: z.string().min(8, "Password must be at least 8 characters").max(128),
  confirmPassword: z.string().min(1, "Please confirm your password"),
  acceptedTerms: z.literal(true, {
    message: "Please accept the Terms of Service and Privacy Policy.",
  }),
  turnstileToken: z.string().optional(),
});

export async function POST(req: Request) {
  try {
    const body = await req.json();
    const parsed = signupSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Invalid input" },
        { status: 400 }
      );
    }

    const strength = validateStrongPassword(parsed.data.password);
    if (!strength.ok) {
      return NextResponse.json(
        { error: strength.error || "Password is too weak." },
        { status: 400 }
      );
    }

    if (parsed.data.password !== parsed.data.confirmPassword) {
      return NextResponse.json(
        { error: "Passwords do not match." },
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
    const existing = await db.user.findUnique({ where: { email } });
    if (existing) {
      return NextResponse.json(
        { error: "An account with this email already exists." },
        { status: 409 }
      );
    }

    const passwordHash = await bcrypt.hash(parsed.data.password, 12);
    const user = await db.user.create({
      data: {
        email,
        name: parsed.data.name,
        senderName: parsed.data.name,
        password: passwordHash,
        acceptedTermsAt: new Date(),
        planTier: "free",
      },
      select: { id: true, email: true, name: true },
    });

    void sendWelcomeEmail({ to: email, name: parsed.data.name }).catch((err) =>
      console.error("[Brevo] Welcome email failed:", err)
    );

    return NextResponse.json({ ok: true, user }, { status: 201 });
  } catch (err: unknown) {
    console.error("[Signup] Error:", err);
    return NextResponse.json(
      { error: "Failed to create account." },
      { status: 500 }
    );
  }
}
