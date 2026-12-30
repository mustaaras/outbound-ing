"use client";

import { useState, useEffect, useCallback } from "react";
import Link from "next/link";
import {
  CheckCircle2,
  AlertCircle,
  Loader2,
  RefreshCw,
  Trash2,
  KeyRound,
} from "lucide-react";
import {
  AfternicFeedIcon,
  EncryptedVaultIcon,
  SpaceshipLinkIcon,
} from "@/components/icons/outbound-icons";
import { formatRelativeTime } from "@/lib/utils";
import {
  PORTFOLIO_PRIORITIES,
  getPortfolioPriorityMeta,
  normalizePortfolioPriority,
  type PortfolioPriority,
} from "@/lib/outbound/strategies";

interface ProviderStatus {
  connected: boolean;
  maskedKey: string | null;
  lastSyncAt: string | null;
}

export default function IntegrationsPage() {
  const [spaceship, setSpaceship] = useState<ProviderStatus | null>(null);
  const [afternic, setAfternic] = useState<ProviderStatus | null>(null);
  const [syncEnabled, setSyncEnabled] = useState(true);
  const [syncPriority, setSyncPriority] =
    useState<PortfolioPriority>("soonest_expiring");
  const [loading, setLoading] = useState(true);
  const [notice, setNotice] = useState<{
    type: "ok" | "err";
    text: string;
  } | null>(null);

  const [ssKey, setSsKey] = useState("");
  const [ssSecret, setSsSecret] = useState("");
  const [ssBusy, setSsBusy] = useState(false);

  const [anKey, setAnKey] = useState("");
  const [anSecret, setAnSecret] = useState("");
  const [anBusy, setAnBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      const res = await fetch("/api/integrations", { cache: "no-store" });
      if (!res.ok) throw new Error("Failed to load integrations");
      const data = await res.json();
      setSpaceship(data.spaceship);
      setAfternic(data.afternic);
      setSyncEnabled(data.marketplaceSyncEnabled !== false);
      setSyncPriority(normalizePortfolioPriority(data.syncPriority));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  async function saveProvider(provider: "spaceship" | "afternic") {
    const apiKey = provider === "spaceship" ? ssKey : anKey;
    const apiSecret = provider === "spaceship" ? ssSecret : anSecret;
    const setBusy = provider === "spaceship" ? setSsBusy : setAnBusy;
    setBusy(true);
    setNotice(null);
    try {
      const res = await fetch("/api/integrations", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ provider, apiKey, apiSecret }),
      });
      const data = await res.json();
      if (!res.ok) {
        setNotice({ type: "err", text: data?.error || "Failed to verify & save credentials." });
      } else {
        setNotice({
          type: "ok",
          text: `${provider === "spaceship" ? "Spaceship SellerHub" : "Afternic"} connected & verified${data.count !== undefined ? ` (${data.count} domains found)` : ""}.`,
        });
        if (provider === "spaceship") {
          setSsKey("");
          setSsSecret("");
        } else {
          setAnKey("");
          setAnSecret("");
        }
        await load();
      }
    } finally {
      setBusy(false);
    }
  }

  async function disconnect(provider: "spaceship" | "afternic") {
    if (!confirm(`Disconnect ${provider} API keys?`)) return;
    await fetch("/api/integrations", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ provider, disconnect: true }),
    });
    await load();
  }

  async function saveSyncPriority(next: PortfolioPriority) {
    setSyncPriority(next);
    setNotice(null);
    const res = await fetch("/api/integrations", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ syncPriority: next }),
    });
    if (res.ok) {
      setNotice({
        type: "ok",
        text: `Sync priority updated to "${getPortfolioPriorityMeta(next).label}".`,
      });
    }
  }

  async function syncNow(provider: "spaceship" | "afternic") {
    const setBusy = provider === "spaceship" ? setSsBusy : setAnBusy;
    setBusy(true);
    setNotice(null);
    try {
      const res = await fetch("/api/domains/sync", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ providers: [provider], priority: syncPriority }),
      });
      const data = await res.json();
      const r = data?.results?.[0];
      if (!res.ok || !r?.ok) {
        setNotice({ type: "err", text: r?.error || data?.error || "Sync failed." });
      } else {
        setNotice({
          type: "ok",
          text: `${provider === "spaceship" ? "Spaceship" : "Afternic"} synced (${r.totalRemote} live): +${r.added} added, ${r.updated} updated, ${r.delisted} delisted.`,
        });
        await load();
      }
    } finally {
      setBusy(false);
    }
  }

  if (loading) {
    return (
      <div className="flex justify-center py-12">
        <Loader2 className="h-6 w-6 animate-spin text-emerald-500" />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-zinc-900 dark:text-white">
          Marketplace Integrations
        </h1>
        <p className="mt-1 text-sm text-zinc-500 dark:text-zinc-400">
          Connect your Spaceship SellerHub & Afternic API keys to automatically import listings, BIN prices, and expiry dates.
        </p>
      </div>

      <div className="flex items-center gap-2 rounded-xl border border-zinc-200 bg-white px-4 py-3 text-xs text-zinc-500 dark:border-white/10 dark:bg-[#111115] dark:text-zinc-400">
        <EncryptedVaultIcon className="h-5 w-5 shrink-0" />
        Read-only portfolio sync. All API keys and secrets are encrypted at rest using AES-256-GCM and never exposed to the browser.
      </div>

      {!syncEnabled && (
        <div className="flex flex-col items-start justify-between gap-3 rounded-xl border border-amber-200 bg-amber-50 p-4 sm:flex-row sm:items-center dark:border-amber-500/30 dark:bg-amber-500/10">
          <div className="flex items-start gap-3">
            <EncryptedVaultIcon className="mt-0.5 h-5 w-5 shrink-0" />
            <div>
              <p className="text-sm font-medium text-amber-900 dark:text-amber-300">
                Afternic & Spaceship API sync is available on Starter ($5/mo) & Pro ($12/mo) plans
              </p>
              <p className="text-xs text-amber-800/80 dark:text-amber-200/75">
                On the Free plan you can add unlimited domains manually under Portfolio. Upgrade to unlock live marketplace sync and Autopilot.
              </p>
            </div>
          </div>
          <Link
            href="/dashboard/billing"
            className="shrink-0 rounded-lg bg-amber-500 px-3.5 py-2 text-xs font-semibold text-zinc-950 hover:bg-amber-400"
          >
            View Plans
          </Link>
        </div>
      )}

      <div className="flex flex-col gap-3 rounded-xl border border-zinc-200 bg-white px-4 py-3 text-xs sm:flex-row sm:items-center sm:justify-between dark:border-white/10 dark:bg-[#111115]">
        <div>
          <p className="font-medium text-zinc-900 dark:text-white">
            API Sync Priority Order
          </p>
          <p className="mt-0.5 text-zinc-500 dark:text-zinc-400">
            {getPortfolioPriorityMeta(syncPriority).description} Sold &amp; delisted domains are automatically marked and their campaigns paused.
          </p>
        </div>
        <select
          value={syncPriority}
          onChange={(e) => saveSyncPriority(e.target.value as PortfolioPriority)}
          className="shrink-0 rounded-lg border border-zinc-200 bg-zinc-50 px-3 py-2 text-xs font-medium text-zinc-900 focus:border-emerald-500 focus:outline-none dark:border-white/10 dark:bg-zinc-900 dark:text-white"
        >
          {PORTFOLIO_PRIORITIES.map((p) => (
            <option key={p.id} value={p.id}>
              {p.label}
            </option>
          ))}
        </select>
      </div>

      {notice && (
        <div
          className={`flex flex-col items-start justify-between gap-2 rounded-xl border px-4 py-3 text-sm sm:flex-row sm:items-center ${
            notice.type === "ok"
              ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-400"
              : "border-red-500/30 bg-red-500/10 text-red-700 dark:text-red-400"
          }`}
        >
          <div className="flex items-center gap-2">
            {notice.type === "ok" ? <CheckCircle2 className="h-4 w-4 shrink-0" /> : <AlertCircle className="h-4 w-4 shrink-0" />}
            <span>{notice.text}</span>
          </div>
        </div>
      )}

      <div className="grid gap-6 lg:grid-cols-2">
        {/* Spaceship SellerHub */}
        <div className="rounded-2xl border border-zinc-200 bg-white p-4 sm:p-6 dark:border-white/10 dark:bg-[#111115]">
          <div className="flex items-start justify-between gap-2">
            <div className="flex items-start gap-3">
              <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-zinc-200/90 bg-zinc-50 dark:border-white/10 dark:bg-white/[0.04]">
                <SpaceshipLinkIcon className="h-6 w-6" />
              </span>
              <div>
                <h2 className="text-lg font-semibold text-zinc-900 dark:text-white">
                  Spaceship SellerHub
                </h2>
                <p className="mt-1 text-xs text-zinc-500">
                  Create an API key under Spaceship → API Manager with SellerHub read access (and optional Domains read for expiry dates).
                </p>
              </div>
            </div>
            <span
              className={`shrink-0 rounded-full px-2.5 py-0.5 text-[11px] font-medium ${
                spaceship?.connected
                  ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-400"
                  : "bg-zinc-500/15 text-zinc-600 dark:text-zinc-400"
              }`}
            >
              {spaceship?.connected ? "Connected" : "Not connected"}
            </span>
          </div>

          {spaceship?.connected && (
            <div className="mt-4 flex flex-col gap-3 rounded-lg border border-zinc-200 bg-zinc-50 px-3.5 py-2.5 text-xs sm:flex-row sm:items-center sm:justify-between dark:border-white/10 dark:bg-white/5">
              <div className="min-w-0">
                <p className="break-all font-mono text-zinc-800 dark:text-zinc-300">Key: {spaceship.maskedKey}</p>
                <p className="text-zinc-500">
                  Last sync: {formatRelativeTime(spaceship.lastSyncAt)}
                </p>
              </div>
              <div className="flex shrink-0 items-center gap-2">
                <button
                  type="button"
                  onClick={() => syncNow("spaceship")}
                  disabled={!syncEnabled || ssBusy}
                  className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg bg-emerald-500 px-3 py-1.5 text-xs font-semibold text-zinc-950 hover:bg-emerald-400 disabled:opacity-60 sm:flex-initial"
                >
                  <RefreshCw className={`h-3.5 w-3.5 ${ssBusy ? "animate-spin" : ""}`} />
                  Sync Now
                </button>
                <button
                  type="button"
                  onClick={() => disconnect("spaceship")}
                  className="rounded-lg border border-zinc-200 p-1.5 text-zinc-500 hover:text-red-400 dark:border-white/10"
                  title="Disconnect"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
            </div>
          )}

          <div className="mt-4 space-y-3">
            <input
              type="text"
              value={ssKey}
              onChange={(e) => setSsKey(e.target.value)}
              placeholder="Spaceship API Key"
              className="w-full rounded-lg border border-zinc-200 bg-zinc-50 px-3.5 py-2 text-base text-zinc-900 placeholder:text-zinc-500 focus:border-emerald-500 focus:outline-none sm:text-sm dark:border-white/10 dark:bg-white/5 dark:text-white"
            />
            <input
              type="password"
              value={ssSecret}
              onChange={(e) => setSsSecret(e.target.value)}
              placeholder="Spaceship API Secret"
              className="w-full rounded-lg border border-zinc-200 bg-zinc-50 px-3.5 py-2 text-base text-zinc-900 placeholder:text-zinc-500 focus:border-emerald-500 focus:outline-none sm:text-sm dark:border-white/10 dark:bg-white/5 dark:text-white"
            />
            <button
              type="button"
              onClick={() => saveProvider("spaceship")}
              disabled={!syncEnabled || ssBusy || !ssKey.trim() || !ssSecret.trim()}
              className="inline-flex w-full items-center justify-center gap-2 rounded-lg border border-emerald-500/40 bg-emerald-500/10 px-4 py-2 text-sm font-medium text-emerald-500 hover:bg-emerald-500/20 disabled:opacity-50"
            >
              {ssBusy ? <Loader2 className="h-4 w-4 animate-spin" /> : <KeyRound className="h-4 w-4" />}
              Test & Save Spaceship Keys
            </button>
          </div>
        </div>

        {/* Afternic */}
        <div className="rounded-2xl border border-zinc-200 bg-white p-4 sm:p-6 dark:border-white/10 dark:bg-[#111115]">
          <div className="flex items-start justify-between gap-2">
            <div className="flex items-start gap-3">
              <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-zinc-200/90 bg-zinc-50 dark:border-white/10 dark:bg-white/[0.04]">
                <AfternicFeedIcon className="h-6 w-6" />
              </span>
              <div>
                <h2 className="text-lg font-semibold text-zinc-900 dark:text-white">
                  Afternic API v3
                </h2>
                <p className="mt-1 text-xs text-zinc-500">
                  Use your Afternic / GoDaddy Developer SSO API Key & Secret to sync active listings and BIN prices.
                </p>
              </div>
            </div>
            <span
              className={`shrink-0 rounded-full px-2.5 py-0.5 text-[11px] font-medium ${
                afternic?.connected
                  ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-400"
                  : "bg-zinc-500/15 text-zinc-600 dark:text-zinc-400"
              }`}
            >
              {afternic?.connected ? "Connected" : "Not connected"}
            </span>
          </div>

          {afternic?.connected && (
            <div className="mt-4 flex flex-col gap-3 rounded-lg border border-zinc-200 bg-zinc-50 px-3.5 py-2.5 text-xs sm:flex-row sm:items-center sm:justify-between dark:border-white/10 dark:bg-white/5">
              <div className="min-w-0">
                <p className="break-all font-mono text-zinc-800 dark:text-zinc-300">Key: {afternic.maskedKey}</p>
                <p className="text-zinc-500">
                  Last sync: {formatRelativeTime(afternic.lastSyncAt)}
                </p>
              </div>
              <div className="flex shrink-0 items-center gap-2">
                <button
                  type="button"
                  onClick={() => syncNow("afternic")}
                  disabled={!syncEnabled || anBusy}
                  className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg bg-emerald-500 px-3 py-1.5 text-xs font-semibold text-zinc-950 hover:bg-emerald-400 disabled:opacity-60 sm:flex-initial"
                >
                  <RefreshCw className={`h-3.5 w-3.5 ${anBusy ? "animate-spin" : ""}`} />
                  Sync Now
                </button>
                <button
                  type="button"
                  onClick={() => disconnect("afternic")}
                  className="rounded-lg border border-zinc-200 p-1.5 text-zinc-500 hover:text-red-400 dark:border-white/10"
                  title="Disconnect"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
            </div>
          )}

          <div className="mt-4 space-y-3">
            <input
              type="text"
              value={anKey}
              onChange={(e) => setAnKey(e.target.value)}
              placeholder="Afternic API Key"
              className="w-full rounded-lg border border-zinc-200 bg-zinc-50 px-3.5 py-2 text-base text-zinc-900 placeholder:text-zinc-500 focus:border-emerald-500 focus:outline-none sm:text-sm dark:border-white/10 dark:bg-white/5 dark:text-white"
            />
            <input
              type="password"
              value={anSecret}
              onChange={(e) => setAnSecret(e.target.value)}
              placeholder="Afternic API Secret"
              className="w-full rounded-lg border border-zinc-200 bg-zinc-50 px-3.5 py-2 text-base text-zinc-900 placeholder:text-zinc-500 focus:border-emerald-500 focus:outline-none sm:text-sm dark:border-white/10 dark:bg-white/5 dark:text-white"
            />
            <button
              type="button"
              onClick={() => saveProvider("afternic")}
              disabled={!syncEnabled || anBusy || !anKey.trim() || !anSecret.trim()}
              className="inline-flex w-full items-center justify-center gap-2 rounded-lg border border-amber-500/40 bg-amber-500/10 px-4 py-2 text-sm font-medium text-amber-700 hover:bg-amber-500/20 disabled:opacity-50 dark:text-amber-400"
            >
              {anBusy ? <Loader2 className="h-4 w-4 animate-spin" /> : <KeyRound className="h-4 w-4" />}
              Test & Save Afternic Keys
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
