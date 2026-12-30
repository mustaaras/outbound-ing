import type { Metadata } from "next";
import Link from "next/link";
import { BrandLogo } from "@/components/brand-logo";
import { SignupForm } from "@/components/auth-forms";
import { DynamicBackground } from "@/components/dynamic-background";
import { ThemeToggle } from "@/components/theme-toggle";
import { getTurnstileSiteKey, isTurnstileEnabled } from "@/lib/turnstile";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Create Account",
  robots: { index: false, follow: false },
};

export default function SignupPage() {
  const googleEnabled = Boolean(
    process.env.GOOGLE_CLIENT_ID?.trim() &&
      process.env.GOOGLE_CLIENT_SECRET?.trim()
  );
  const turnstileSiteKey = isTurnstileEnabled() ? getTurnstileSiteKey() : "";

  return (
    <div className="relative isolate flex min-h-dvh flex-col items-center justify-center overflow-hidden bg-zinc-50 px-4 pt-16 pb-10 sm:py-12 dark:bg-[#09090b]">
      <DynamicBackground variant="hero" />
      <div className="absolute right-4 top-4 z-20">
        <ThemeToggle />
      </div>
      <div className="relative z-10 w-full max-w-md">
        <div className="flex flex-col items-center text-center">
          <Link href="/">
            <BrandLogo size="lg" />
          </Link>
          <h1 className="mt-6 text-2xl font-bold text-zinc-900 dark:text-white">
            Create your account
          </h1>
          <p className="mt-1 text-sm text-zinc-600 dark:text-zinc-300">
            Start free with unlimited manual domains, 1 mailbox & 8-scope buyer discovery.
          </p>
        </div>
        <SignupForm
          googleEnabled={googleEnabled}
          turnstileSiteKey={turnstileSiteKey}
        />
      </div>
    </div>
  );
}
