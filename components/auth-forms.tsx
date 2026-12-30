"use client";

import { useState, Suspense } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { signIn } from "next-auth/react";
import {
  Loader2,
  ArrowRight,
  Eye,
  EyeOff,
  Check,
  X,
} from "lucide-react";
import { evaluatePassword, PASSWORD_CHECKS } from "@/lib/password";
import { TurnstileWidget } from "@/components/turnstile-widget";

function GoogleIcon() {
  return (
    <svg viewBox="0 0 24 24" className="h-4 w-4 shrink-0" aria-hidden="true">
      <path
        fill="#EA4335"
        d="M12 10.2v3.9h5.5c-.2 1.3-1.5 3.9-5.5 3.9-3.3 0-6-2.7-6-6s2.7-6 6-6c1.9 0 3.1.8 3.9 1.5l2.7-2.6C16.9 3.3 14.7 2.4 12 2.4 6.7 2.4 2.4 6.7 2.4 12s4.3 9.6 9.6 9.6c5.5 0 9.2-3.9 9.2-9.4 0-.6-.1-1.1-.2-1.6H12z"
      />
      <path
        fill="#34A853"
        d="M3.5 7.4l3.2 2.3C7.6 7.5 9.6 6 12 6c1.9 0 3.1.8 3.9 1.5l2.7-2.6C16.9 3.3 14.7 2.4 12 2.4 8.2 2.4 5 4.5 3.5 7.4z"
      />
      <path
        fill="#FBBC05"
        d="M12 21.6c2.6 0 4.8-.9 6.4-2.4l-3-2.5c-.8.6-1.9 1-3.4 1-2.6 0-4.8-1.7-5.6-4.1l-3.2 2.5c1.5 3.1 4.8 5.5 8.8 5.5z"
      />
      <path
        fill="#4285F4"
        d="M21.2 12.2c0-.6-.1-1.1-.2-1.6H12v3.9h5.5c-.3 1.4-1.1 2.4-2.1 3.1l3 2.5c1.8-1.6 2.8-4.1 2.8-7.9z"
      />
    </svg>
  );
}

function GoogleButton({
  callbackUrl,
  loading,
  onStart,
}: {
  callbackUrl: string;
  loading: boolean;
  onStart: () => void;
}) {
  return (
    <>
      <button
        type="button"
        disabled={loading}
        onClick={() => {
          onStart();
          void signIn("google", { callbackUrl });
        }}
        className="flex w-full items-center justify-center gap-2.5 rounded-lg border border-zinc-300 bg-white px-4 py-2.5 text-sm font-semibold text-zinc-900 shadow-xs transition hover:bg-zinc-50 disabled:opacity-60 dark:border-white/15"
      >
        {loading ? (
          <Loader2 className="h-4 w-4 animate-spin text-zinc-700" />
        ) : (
          <GoogleIcon />
        )}
        Continue with Google
      </button>

      <div className="relative my-2 flex items-center py-1">
        <div className="flex-grow border-t border-zinc-200 dark:border-white/10" />
        <span className="mx-3 shrink-0 text-[11px] uppercase tracking-wide text-zinc-500">
          or continue with email
        </span>
        <div className="flex-grow border-t border-zinc-200 dark:border-white/10" />
      </div>
    </>
  );
}

function LoginFormInner({ googleEnabled }: { googleEnabled: boolean }) {
  const router = useRouter();
  const params = useSearchParams();
  const callbackUrl = params.get("callbackUrl") || "/dashboard";
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [googleLoading, setGoogleLoading] = useState(false);
  const [error, setError] = useState("");

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    setLoading(true);
    try {
      const res = await signIn("credentials", {
        email,
        password,
        redirect: false,
      });
      if (res?.error) {
        setError("Invalid email or password.");
      } else {
        router.push(callbackUrl);
        router.refresh();
      }
    } catch {
      setError("Something went wrong. Please try again.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <form
      onSubmit={handleSubmit}
      className="mt-8 space-y-4 rounded-2xl border border-zinc-200 bg-white p-5 shadow-xl shadow-zinc-200/50 sm:p-7 dark:border-white/10 dark:bg-[#0f0f13] dark:shadow-none"
    >
      {error && (
        <div className="rounded-lg border border-red-500/30 bg-red-500/10 px-3.5 py-2.5 text-sm text-red-600 dark:text-red-400">
          {error}
        </div>
      )}

      {googleEnabled && (
        <GoogleButton
          callbackUrl={callbackUrl}
          loading={googleLoading}
          onStart={() => setGoogleLoading(true)}
        />
      )}

      <div>
        <label className="mb-1.5 block text-xs font-medium text-zinc-600 dark:text-zinc-400">
          Email address
        </label>
        <input
          type="email"
          required
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          placeholder="you@domain.com"
          className="w-full rounded-lg border border-zinc-200 bg-zinc-50 px-3.5 py-2.5 text-base text-zinc-900 placeholder:text-zinc-400 focus:border-emerald-500 focus:outline-none sm:text-sm dark:border-white/10 dark:bg-white/5 dark:text-white dark:placeholder:text-zinc-500"
        />
      </div>
      <div>
        <div className="mb-1.5 flex items-center justify-between">
          <label className="text-xs font-medium text-zinc-600 dark:text-zinc-400">
            Password
          </label>
          <Link
            href="/forgot-password"
            className="text-xs text-emerald-600 hover:underline dark:text-emerald-400"
          >
            Forgot password?
          </Link>
        </div>
        <div className="relative">
          <input
            type={showPassword ? "text" : "password"}
            required
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="••••••••"
            className="w-full rounded-lg border border-zinc-200 bg-zinc-50 px-3.5 py-2.5 pr-10 text-base text-zinc-900 placeholder:text-zinc-400 focus:border-emerald-500 focus:outline-none sm:text-sm dark:border-white/10 dark:bg-white/5 dark:text-white dark:placeholder:text-zinc-500"
          />
          <button
            type="button"
            onClick={() => setShowPassword((v) => !v)}
            aria-label={showPassword ? "Hide password" : "Show password"}
            className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded p-1 text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-200"
          >
            {showPassword ? (
              <EyeOff className="h-4 w-4" />
            ) : (
              <Eye className="h-4 w-4" />
            )}
          </button>
        </div>
      </div>
      <button
        type="submit"
        disabled={loading || googleLoading}
        className="flex w-full items-center justify-center gap-2 rounded-lg bg-emerald-500 px-4 py-2.5 text-sm font-semibold text-zinc-950 transition hover:bg-emerald-400 disabled:opacity-60"
      >
        {loading ? (
          <Loader2 className="h-4 w-4 animate-spin" />
        ) : (
          <>
            Sign in
            <ArrowRight className="h-4 w-4" />
          </>
        )}
      </button>
      <p className="pt-2 text-center text-xs text-zinc-600 dark:text-zinc-400">
        Don&apos;t have an account?{" "}
        <Link
          href="/signup"
          className="text-emerald-600 hover:underline dark:text-emerald-400"
        >
          Create one free
        </Link>
      </p>
    </form>
  );
}

export function LoginForm({ googleEnabled }: { googleEnabled: boolean }) {
  return (
    <Suspense
      fallback={
        <div className="mt-8 flex justify-center rounded-2xl border border-zinc-200 bg-white p-12 dark:border-white/10 dark:bg-[#0f0f13]">
          <Loader2 className="h-5 w-5 animate-spin text-emerald-500" />
        </div>
      }
    >
      <LoginFormInner googleEnabled={googleEnabled} />
    </Suspense>
  );
}

export function SignupForm({
  googleEnabled,
  turnstileSiteKey = "",
}: {
  googleEnabled: boolean;
  turnstileSiteKey?: string;
}) {
  const router = useRouter();
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);
  const [acceptedTerms, setAcceptedTerms] = useState(false);
  const [turnstileToken, setTurnstileToken] = useState("");
  const [turnstileResetKey, setTurnstileResetKey] = useState(0);
  const [loading, setLoading] = useState(false);
  const [googleLoading, setGoogleLoading] = useState(false);
  const [error, setError] = useState("");

  const pwEval = evaluatePassword(password);
  const passwordsMatch =
    confirmPassword.length > 0 && password === confirmPassword;
  const showMismatch =
    confirmPassword.length > 0 && password !== confirmPassword;
  const needsTurnstile = Boolean(turnstileSiteKey);

  const strengthColors = [
    "bg-zinc-200 dark:bg-white/10",
    "bg-red-500",
    "bg-amber-500",
    "bg-sky-500",
    "bg-emerald-500",
  ];

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError("");

    if (!pwEval.isValid) {
      setError("Please meet all password requirements.");
      return;
    }
    if (password !== confirmPassword) {
      setError("Passwords do not match.");
      return;
    }
    if (!acceptedTerms) {
      setError("Please agree to the Terms of Service and Privacy Policy.");
      return;
    }
    if (needsTurnstile && !turnstileToken) {
      setError("Please complete the human verification check.");
      return;
    }

    setLoading(true);
    try {
      const res = await fetch("/api/auth/signup", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name,
          email,
          password,
          confirmPassword,
          acceptedTerms,
          turnstileToken: turnstileToken || undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data?.error || "Failed to create account.");
        if (needsTurnstile) setTurnstileResetKey((k) => k + 1);
        setLoading(false);
        return;
      }

      const login = await signIn("credentials", {
        email,
        password,
        redirect: false,
      });
      if (login?.error) {
        router.push("/login");
      } else {
        router.push("/dashboard/portfolio");
        router.refresh();
      }
    } catch {
      setError("Network error. Please try again.");
      if (needsTurnstile) setTurnstileResetKey((k) => k + 1);
    } finally {
      setLoading(false);
    }
  }

  return (
    <form
      onSubmit={handleSubmit}
      className="mt-8 space-y-4 rounded-2xl border border-zinc-200 bg-white p-5 shadow-xl shadow-zinc-200/50 sm:p-7 dark:border-white/10 dark:bg-[#0f0f13] dark:shadow-none"
    >
      {error && (
        <div className="rounded-lg border border-red-500/30 bg-red-500/10 px-3.5 py-2.5 text-sm text-red-600 dark:text-red-400">
          {error}
        </div>
      )}

      {googleEnabled && (
        <GoogleButton
          callbackUrl="/dashboard/portfolio"
          loading={googleLoading}
          onStart={() => setGoogleLoading(true)}
        />
      )}

      <div>
        <label className="mb-1.5 block text-xs font-medium text-zinc-600 dark:text-zinc-400">
          Your name (used as email sign-off)
        </label>
        <input
          type="text"
          required
          autoComplete="name"
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="Alex Rivera"
          className="w-full rounded-lg border border-zinc-200 bg-zinc-50 px-3.5 py-2.5 text-base text-zinc-900 placeholder:text-zinc-400 focus:border-emerald-500 focus:outline-none sm:text-sm dark:border-white/10 dark:bg-white/5 dark:text-white dark:placeholder:text-zinc-500"
        />
      </div>
      <div>
        <label className="mb-1.5 block text-xs font-medium text-zinc-600 dark:text-zinc-400">
          Email address
        </label>
        <input
          type="email"
          required
          autoComplete="email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          placeholder="you@domain.com"
          className="w-full rounded-lg border border-zinc-200 bg-zinc-50 px-3.5 py-2.5 text-base text-zinc-900 placeholder:text-zinc-400 focus:border-emerald-500 focus:outline-none sm:text-sm dark:border-white/10 dark:bg-white/5 dark:text-white dark:placeholder:text-zinc-500"
        />
      </div>
      <div>
        <label className="mb-1.5 block text-xs font-medium text-zinc-600 dark:text-zinc-400">
          Password
        </label>
        <div className="relative">
          <input
            type={showPassword ? "text" : "password"}
            required
            autoComplete="new-password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="Create a strong password"
            className="w-full rounded-lg border border-zinc-200 bg-zinc-50 px-3.5 py-2.5 pr-10 text-base text-zinc-900 placeholder:text-zinc-400 focus:border-emerald-500 focus:outline-none sm:text-sm dark:border-white/10 dark:bg-white/5 dark:text-white dark:placeholder:text-zinc-500"
          />
          <button
            type="button"
            onClick={() => setShowPassword((v) => !v)}
            aria-label={showPassword ? "Hide password" : "Show password"}
            className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded p-1 text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-200"
          >
            {showPassword ? (
              <EyeOff className="h-4 w-4" />
            ) : (
              <Eye className="h-4 w-4" />
            )}
          </button>
        </div>

        {password.length > 0 && (
          <div className="mt-2.5 space-y-2">
            <div className="flex items-center gap-1.5">
              {[1, 2, 3, 4].map((idx) => (
                <div
                  key={idx}
                  className={`h-1 flex-1 rounded-full transition-colors ${
                    pwEval.score >= idx
                      ? strengthColors[pwEval.score]
                      : "bg-zinc-200 dark:bg-white/10"
                  }`}
                />
              ))}
              <span className="ml-1 text-[11px] font-medium text-zinc-500 dark:text-zinc-400">
                {pwEval.label}
              </span>
            </div>
            <ul className="grid grid-cols-1 gap-1 sm:grid-cols-2">
              {PASSWORD_CHECKS.map((rule) => {
                const passed = pwEval[rule.key];
                return (
                  <li
                    key={rule.key}
                    className={`flex items-center gap-1.5 text-[11px] ${
                      passed
                        ? "text-emerald-600 dark:text-emerald-400"
                        : "text-zinc-500 dark:text-zinc-400"
                    }`}
                  >
                    {passed ? (
                      <Check className="h-3 w-3 shrink-0" />
                    ) : (
                      <X className="h-3 w-3 shrink-0 text-zinc-400" />
                    )}
                    {rule.label}
                  </li>
                );
              })}
            </ul>
          </div>
        )}
      </div>
      <div>
        <label className="mb-1.5 block text-xs font-medium text-zinc-600 dark:text-zinc-400">
          Confirm password
        </label>
        <div className="relative">
          <input
            type={showConfirm ? "text" : "password"}
            required
            autoComplete="new-password"
            value={confirmPassword}
            onChange={(e) => setConfirmPassword(e.target.value)}
            placeholder="Re-enter your password"
            className={`w-full rounded-lg border bg-zinc-50 px-3.5 py-2.5 pr-10 text-base text-zinc-900 placeholder:text-zinc-400 focus:outline-none sm:text-sm dark:bg-white/5 dark:text-white dark:placeholder:text-zinc-500 ${
              showMismatch
                ? "border-red-500/60 focus:border-red-500"
                : passwordsMatch
                  ? "border-emerald-500/60 focus:border-emerald-500"
                  : "border-zinc-200 focus:border-emerald-500 dark:border-white/10"
            }`}
          />
          <button
            type="button"
            onClick={() => setShowConfirm((v) => !v)}
            aria-label={showConfirm ? "Hide password" : "Show password"}
            className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded p-1 text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-200"
          >
            {showConfirm ? (
              <EyeOff className="h-4 w-4" />
            ) : (
              <Eye className="h-4 w-4" />
            )}
          </button>
        </div>
        {showMismatch && (
          <p className="mt-1 text-[11px] text-red-600 dark:text-red-400">
            Passwords do not match.
          </p>
        )}
        {passwordsMatch && (
          <p className="mt-1 flex items-center gap-1 text-[11px] text-emerald-600 dark:text-emerald-400">
            <Check className="h-3 w-3" />
            Passwords match
          </p>
        )}
      </div>

      <label className="flex cursor-pointer items-start gap-2.5 pt-1 text-xs leading-relaxed text-zinc-600 dark:text-zinc-400">
        <input
          type="checkbox"
          required
          checked={acceptedTerms}
          onChange={(e) => setAcceptedTerms(e.target.checked)}
          className="mt-0.5 h-4 w-4 shrink-0 rounded accent-emerald-500"
        />
        <span>
          I agree to the{" "}
          <Link
            href="/terms"
            target="_blank"
            rel="noopener noreferrer"
            className="font-medium text-emerald-600 hover:underline dark:text-emerald-400"
          >
            Terms of Service
          </Link>{" "}
          and{" "}
          <Link
            href="/privacy"
            target="_blank"
            rel="noopener noreferrer"
            className="font-medium text-emerald-600 hover:underline dark:text-emerald-400"
          >
            Privacy Policy
          </Link>
          .
        </span>
      </label>

      {needsTurnstile && (
        <TurnstileWidget
          siteKey={turnstileSiteKey}
          onToken={setTurnstileToken}
          resetKey={turnstileResetKey}
        />
      )}

      <button
        type="submit"
        disabled={
          loading ||
          googleLoading ||
          !acceptedTerms ||
          (needsTurnstile && !turnstileToken)
        }
        className="flex w-full items-center justify-center gap-2 rounded-lg bg-emerald-500 px-4 py-2.5 text-sm font-semibold text-zinc-950 transition hover:bg-emerald-400 disabled:opacity-50"
      >
        {loading ? (
          <Loader2 className="h-4 w-4 animate-spin" />
        ) : (
          <>
            Create free account
            <ArrowRight className="h-4 w-4" />
          </>
        )}
      </button>
      <p className="pt-2 text-center text-xs text-zinc-600 dark:text-zinc-400">
        Already have an account?{" "}
        <Link
          href="/login"
          className="text-emerald-600 hover:underline dark:text-emerald-400"
        >
          Sign in
        </Link>
      </p>
    </form>
  );
}
