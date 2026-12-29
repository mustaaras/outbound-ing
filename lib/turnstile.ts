export function getTurnstileSiteKey(): string {
  return (
    process.env.TURNSTILE_SITE_KEY?.trim() ||
    process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY?.trim() ||
    ""
  );
}

export function isTurnstileEnabled(): boolean {
  return Boolean(
    getTurnstileSiteKey() && process.env.TURNSTILE_SECRET_KEY?.trim()
  );
}

export async function verifyTurnstileToken(
  token: string | null | undefined,
  remoteIp?: string | null
): Promise<{ ok: boolean; skipped?: boolean; error?: string }> {
  if (!isTurnstileEnabled()) {
    return { ok: true, skipped: true };
  }

  const secret = process.env.TURNSTILE_SECRET_KEY!.trim();
  const cleanToken = (token || "").trim();
  if (!cleanToken) {
    return { ok: false, error: "Please complete the human verification check." };
  }

  try {
    const form = new URLSearchParams();
    form.set("secret", secret);
    form.set("response", cleanToken);
    if (remoteIp?.trim()) {
      form.set("remoteip", remoteIp.trim());
    }

    const res = await fetch(
      "https://challenges.cloudflare.com/turnstile/v0/siteverify",
      {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: form.toString(),
        signal: AbortSignal.timeout(8000),
      }
    );

    if (!res.ok) {
      return {
        ok: false,
        error: "Verification service unavailable. Please try again.",
      };
    }

    const data = (await res.json()) as {
      success?: boolean;
      "error-codes"?: string[];
    };

    if (!data.success) {
      return {
        ok: false,
        error: "Verification failed or expired. Please try again.",
      };
    }

    return { ok: true };
  } catch (err) {
    console.error("[Turnstile] Verification error:", err);
    return {
      ok: false,
      error: "Verification timed out. Please try again.",
    };
  }
}

export function getClientIpFromRequest(req: Request): string | null {
  const cfIp = req.headers.get("cf-connecting-ip");
  if (cfIp?.trim()) return cfIp.trim();
  const xff = req.headers.get("x-forwarded-for");
  if (xff?.trim()) return xff.split(",")[0]?.trim() || null;
  return null;
}
