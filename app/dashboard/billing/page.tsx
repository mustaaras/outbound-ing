"use client";

import { useState, useEffect, useCallback } from "react";
import {
  Check,
  Loader2,
  CreditCard,
  Save,
  CheckCircle2,
  AlertCircle,
  Trash2,
  Plus,
} from "lucide-react";

interface PlanItem {
  id: string;
  name: string;
  priceMonthly: number;
  maxMailboxes: number;
  maxDomains: number;
  maxActiveCampaigns: number;
  dailySendCap: number;
  description: string;
  features: string[];
}

interface OptOutRow {
  id: string;
  email: string;
  reason: string | null;
  createdAt: string;
}

export default function BillingPage() {
  const [loading, setLoading] = useState(true);
  const [userPlanId, setUserPlanId] = useState("free");
  const [hasCustomer, setHasCustomer] = useState(false);
  const [stripeConfigured, setStripeConfigured] = useState(false);
  const [plans, setPlans] = useState<PlanItem[]>([]);
  const [usage, setUsage] = useState({
    domains: 0,
    mailboxes: 0,
    activeCampaigns: 0,
    sentToday: 0,
  });
  const [currentPlan, setCurrentPlan] = useState<PlanItem | null>(null);
  const [name, setName] = useState("");
  const [senderName, setSenderName] = useState("");
  const [savingProfile, setSavingProfile] = useState(false);
  const [busyTier, setBusyTier] = useState<string | null>(null);
  const [optOuts, setOptOuts] = useState<OptOutRow[]>([]);
  const [newOptOut, setNewOptOut] = useState("");
  const [notice, setNotice] = useState<{ type: "ok" | "err"; text: string } | null>(null);

  const load = useCallback(async () => {
    try {
      const [acctRes, optRes] = await Promise.all([
        fetch("/api/account", { cache: "no-store" }),
        fetch("/api/optout", { cache: "no-store" }),
      ]);
      const acct = await acctRes.json();
      setUserPlanId(acct.user?.planTier || "free");
      setHasCustomer(Boolean(acct.user?.hasStripeCustomer));
      setStripeConfigured(Boolean(acct.stripeConfigured));
      setPlans(acct.plans || []);
      setCurrentPlan(acct.plan || null);
      setUsage(acct.usage || usage);
      setName(acct.user?.name || "");
      setSenderName(acct.user?.senderName || "");
      if (optRes.ok) {
        const optData = await optRes.json();
        setOptOuts(optData.optOuts || []);
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  async function saveProfile(e: React.FormEvent) {
    e.preventDefault();
    setSavingProfile(true);
    setNotice(null);
    try {
      const res = await fetch("/api/account", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name, senderName }),
      });
      if (res.ok) setNotice({ type: "ok", text: "Sender profile updated." });
      else setNotice({ type: "err", text: "Failed to save profile." });
    } finally {
      setSavingProfile(false);
    }
  }

  async function startCheckout(tier: string) {
    setBusyTier(tier);
    setNotice(null);
    try {
      const res = await fetch("/api/billing/checkout", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ tier }),
      });
      const data = await res.json();
      if (!res.ok || !data?.url) {
        setNotice({ type: "err", text: data?.error || "Could not start checkout." });
      } else {
        window.location.href = data.url;
      }
    } finally {
      setBusyTier(null);
    }
  }

  async function openPortal() {
    setBusyTier("portal");
    try {
      const res = await fetch("/api/billing/portal", { method: "POST" });
      const data = await res.json();
      if (data?.url) window.location.href = data.url;
      else setNotice({ type: "err", text: data?.error || "Could not open portal." });
    } finally {
      setBusyTier(null);
    }
  }

  async function addOptOut() {
    if (!newOptOut.trim()) return;
    const res = await fetch("/api/optout", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email: newOptOut.trim(), reason: "Manual suppression" }),
    });
    if (res.ok) {
      setNewOptOut("");
      await load();
    }
  }

  async function removeOptOut(id: string) {
    await fetch(`/api/optout?id=${encodeURIComponent(id)}`, { method: "DELETE" });
    await load();
  }

  if (loading) {
    return (
      <div className="flex justify-center py-12">
        <Loader2 className="h-6 w-6 animate-spin text-emerald-500" />
      </div>
    );
  }

  return (
    <div className="space-y-8">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-zinc-900 dark:text-white">
          Billing & Settings
        </h1>
        <p className="mt-1 text-sm text-zinc-500 dark:text-zinc-400">
          Manage your plan, sender identity, and suppression list.
        </p>
      </div>

      {notice && (
        <div
          className={`flex items-center gap-2 rounded-xl border px-4 py-3 text-sm ${
            notice.type === "ok"
              ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-400"
              : "border-red-500/30 bg-red-500/10 text-red-700 dark:text-red-400"
          }`}
        >
          {notice.type === "ok" ? <CheckCircle2 className="h-4 w-4" /> : <AlertCircle className="h-4 w-4" />}
          {notice.text}
        </div>
      )}

      {/* Usage meters */}
      {currentPlan && (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 sm:gap-4">
          {[
            { label: "Domains", used: usage.domains, max: currentPlan.maxDomains },
            { label: "Mailboxes", used: usage.mailboxes, max: currentPlan.maxMailboxes },
            { label: "Active Campaigns", used: usage.activeCampaigns, max: currentPlan.maxActiveCampaigns },
            { label: "Emails Today", used: usage.sentToday, max: currentPlan.dailySendCap },
          ].map((m) => (
            <div
              key={m.label}
              className="rounded-xl border border-zinc-200 bg-white p-4 dark:border-white/10 dark:bg-white/[0.03]"
            >
              <p className="text-xs text-zinc-500">{m.label}</p>
              <p className="mt-1 text-xl font-bold text-zinc-900 dark:text-white">
                {m.used}{" "}
                <span className="text-sm font-normal text-zinc-500">/ {m.max}</span>
              </p>
            </div>
          ))}
        </div>
      )}

      {/* Plans */}
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-lg font-semibold text-zinc-900 dark:text-white">
            Plans
          </h2>
          {hasCustomer && stripeConfigured && (
            <button
              type="button"
              onClick={openPortal}
              disabled={busyTier === "portal"}
              className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-200 bg-white px-3.5 py-2 text-xs font-medium text-zinc-700 hover:bg-zinc-50 dark:border-white/10 dark:bg-white/5 dark:text-zinc-200"
            >
              <CreditCard className="h-3.5 w-3.5" />
              Manage Subscription
            </button>
          )}
        </div>
        {!stripeConfigured && (
          <p className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-2.5 text-xs text-amber-800 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-300">
            Stripe keys are not configured in this environment yet. Add STRIPE_SECRET_KEY, STRIPE_PRICE_STARTER_MONTHLY, and STRIPE_PRICE_PRO_MONTHLY to enable live upgrades.
          </p>
        )}
        <div className="grid gap-4 md:grid-cols-3">
          {plans.map((p) => {
            const isCurrent = p.id === userPlanId;
            return (
              <div
                key={p.id}
                className={`flex flex-col rounded-2xl border p-5 ${
                  isCurrent
                    ? "border-emerald-500/50 bg-emerald-500/[0.06]"
                    : "border-zinc-200 bg-white dark:border-white/10 dark:bg-white/[0.03]"
                }`}
              >
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <h3 className="font-semibold text-zinc-900 dark:text-white">
                    {p.name}
                  </h3>
                  {isCurrent && (
                    <span className="rounded-full bg-emerald-500 px-2 py-0.5 text-[10px] font-semibold text-zinc-950">
                      Current
                    </span>
                  )}
                </div>
                <p className="mt-2 text-3xl font-bold text-zinc-900 dark:text-white">
                  ${p.priceMonthly}
                  <span className="text-sm font-normal text-zinc-500">/mo</span>
                </p>
                <ul className="mt-4 flex-1 space-y-2 text-xs text-zinc-600 dark:text-zinc-300">
                  {p.features.map((f) => (
                    <li key={f} className="flex items-start gap-2">
                      <Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-500" />
                      {f}
                    </li>
                  ))}
                </ul>
                {!isCurrent && p.id !== "free" && (
                  <button
                    type="button"
                    disabled={!stripeConfigured || busyTier !== null}
                    onClick={() => startCheckout(p.id)}
                    className="mt-5 rounded-lg bg-emerald-500 px-4 py-2 text-xs font-semibold text-zinc-950 hover:bg-emerald-400 disabled:opacity-50"
                  >
                    {busyTier === p.id ? "Redirecting..." : `Upgrade to ${p.name}`}
                  </button>
                )}
              </div>
            );
          })}
        </div>
      </div>

      {/* Sender profile */}
      <form
        onSubmit={saveProfile}
        className="rounded-2xl border border-zinc-200 bg-white p-4 sm:p-6 dark:border-white/10 dark:bg-white/[0.03]"
      >
        <h2 className="text-base font-semibold text-zinc-900 dark:text-white">
          Sender Profile
        </h2>
        <div className="mt-4 grid gap-4 sm:grid-cols-2">
          <div>
            <label className="mb-1 block text-xs text-zinc-500">Account Name</label>
            <input
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="w-full rounded-lg border border-zinc-200 bg-zinc-50 px-3 py-2 text-base text-zinc-900 focus:border-emerald-500 focus:outline-none sm:text-sm dark:border-white/10 dark:bg-white/5 dark:text-white"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs text-zinc-500">
              Default Email Sign-off Name
            </label>
            <input
              value={senderName}
              onChange={(e) => setSenderName(e.target.value)}
              placeholder="Alex Rivera"
              className="w-full rounded-lg border border-zinc-200 bg-zinc-50 px-3 py-2 text-base text-zinc-900 focus:border-emerald-500 focus:outline-none sm:text-sm dark:border-white/10 dark:bg-white/5 dark:text-white"
            />
          </div>
        </div>
        <button
          type="submit"
          disabled={savingProfile}
          className="mt-4 inline-flex w-full items-center justify-center gap-2 rounded-lg bg-emerald-500 px-4 py-2 text-xs font-semibold text-zinc-950 hover:bg-emerald-400 disabled:opacity-60 sm:w-auto"
        >
          {savingProfile ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Save className="h-3.5 w-3.5" />}
          Save Profile
        </button>
      </form>

      {/* Suppression list */}
      <div className="rounded-2xl border border-zinc-200 bg-white p-4 sm:p-6 dark:border-white/10 dark:bg-white/[0.03]">
        <h2 className="text-base font-semibold text-zinc-900 dark:text-white">
          Opt-Out / Suppression List
        </h2>
        <p className="mt-1 text-xs text-zinc-500">
          Emails listed here (plus detected hard bounces & opt-out replies) are never contacted again.
        </p>
        <div className="mt-4 flex flex-col gap-2 sm:flex-row">
          <input
            type="email"
            value={newOptOut}
            onChange={(e) => setNewOptOut(e.target.value)}
            placeholder="person@example.com"
            className="flex-1 rounded-lg border border-zinc-200 bg-zinc-50 px-3 py-2 text-base text-zinc-900 focus:border-emerald-500 focus:outline-none sm:text-sm dark:border-white/10 dark:bg-white/5 dark:text-white"
          />
          <button
            type="button"
            onClick={addOptOut}
            className="inline-flex items-center justify-center gap-1 rounded-lg border border-zinc-200 bg-white px-3.5 py-2 text-xs font-medium text-zinc-700 hover:bg-zinc-50 dark:border-white/10 dark:bg-white/5 dark:text-white"
          >
            <Plus className="h-3.5 w-3.5" />
            Add
          </button>
        </div>
        {optOuts.length > 0 && (
          <div className="mt-4 divide-y divide-zinc-200 dark:divide-white/5">
            {optOuts.map((o) => (
              <div key={o.id} className="flex items-center justify-between gap-2 py-2.5 text-xs">
                <div className="min-w-0 break-all">
                  <span className="font-medium text-zinc-900 dark:text-white">{o.email}</span>
                  {o.reason && <span className="ml-2 text-zinc-500">{o.reason}</span>}
                </div>
                <button
                  type="button"
                  onClick={() => removeOptOut(o.id)}
                  className="shrink-0 rounded p-1 text-zinc-500 hover:text-red-400"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
