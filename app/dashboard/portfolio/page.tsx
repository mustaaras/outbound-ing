"use client";

import { useState, useEffect, useCallback, useRef } from "react";
import Link from "next/link";
import {
  Plus,
  RefreshCw,
  Upload,
  Loader2,
  Trash2,
  Search,
  Send,
  ShieldAlert,
  X,
  CheckCircle2,
  AlertCircle,
} from "lucide-react";
import { formatCurrency, formatRelativeTime } from "@/lib/utils";
import {
  PORTFOLIO_PRIORITIES,
  normalizePortfolioPriority,
  type PortfolioPriority,
} from "@/lib/outbound/strategies";

interface PortfolioDomain {
  id: string;
  name: string;
  askingPrice: number | null;
  expiresAt: string | null;
  source: string;
  status: string;
  lastSyncedAt: string | null;
  safetyBlocked: boolean;
  safetyReason: string | null;
  campaign: { id: string; status: string; phase: string } | null;
}

interface IntegrationState {
  syncPriority?: PortfolioPriority;
  spaceshipConnected: boolean;
  spaceshipLastSyncAt: string | null;
  afternicConnected: boolean;
  afternicLastSyncAt: string | null;
}

export default function PortfolioPage() {
  const [domains, setDomains] = useState<PortfolioDomain[]>([]);
  const [integrations, setIntegrations] = useState<IntegrationState | null>(null);
  const [syncPriority, setSyncPriority] =
    useState<PortfolioPriority>("soonest_expiring");
  const [maxDomains, setMaxDomains] = useState(5);
  const [syncAllowed, setSyncAllowed] = useState(true);
  const [loading, setLoading] = useState(true);
  const [syncing, setSyncing] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [sourceFilter, setSourceFilter] = useState("all");
  const [notice, setNotice] = useState<{
    type: "ok" | "err";
    text: string;
    skippedLimit?: number;
  } | null>(null);

  // Bulk modal
  const [showBulk, setShowBulk] = useState(false);
  const [bulkText, setBulkText] = useState("");
  const [importing, setImporting] = useState(false);
  const fileRef = useRef<HTMLInputElement | null>(null);

  const loadPortfolio = useCallback(async () => {
    try {
      const res = await fetch("/api/domains", { cache: "no-store" });
      if (!res.ok) throw new Error("Failed to load portfolio");
      const data = await res.json();
      setDomains(data.domains || []);
      setIntegrations(data.integrations || null);
      if (data.integrations?.syncPriority) {
        setSyncPriority(normalizePortfolioPriority(data.integrations.syncPriority));
      }
      if (data.plan?.maxDomains) setMaxDomains(data.plan.maxDomains);
      setSyncAllowed(data.plan?.marketplaceSyncEnabled !== false);
    } catch (e: unknown) {
      setNotice({
        type: "err",
        text: e instanceof Error ? e.message : "Failed to load",
      });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadPortfolio();
  }, [loadPortfolio]);

  async function handlePriorityChange(next: PortfolioPriority) {
    setSyncPriority(next);
    try {
      await fetch("/api/integrations", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ syncPriority: next }),
      });
    } catch {
      // non-fatal; sent again on sync
    }
  }

  async function handleSync(provider: "spaceship" | "afternic") {
    setSyncing(provider);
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
        setNotice({
          type: "err",
          text: r?.error || data?.error || `${provider} sync failed`,
        });
      } else {
        setNotice({
          type: "ok",
          text: `${provider === "spaceship" ? "Spaceship SellerHub" : "Afternic"} synced (${r.totalRemote} live): +${r.added} added, ${r.updated} updated, ${r.delisted} delisted${r.skippedLimit ? ` — ${r.skippedLimit} skipped by your ${maxDomains}-domain plan limit.` : "."}`,
          skippedLimit: r.skippedLimit || 0,
        });
        await loadPortfolio();
      }
    } catch {
      setNotice({ type: "err", text: "Network error during sync." });
    } finally {
      setSyncing(null);
    }
  }

  async function handleBulkImport() {
    if (!bulkText.trim()) return;
    setImporting(true);
    setNotice(null);
    try {
      const res = await fetch("/api/domains/bulk", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text: bulkText }),
      });
      const data = await res.json();
      if (!res.ok) {
        setNotice({ type: "err", text: data?.error || "Bulk import failed" });
      } else {
        setNotice({
          type: "ok",
          text: `Imported: +${data.added} added, ${data.updated} updated${data.skippedLimit ? `, ${data.skippedLimit} skipped (plan limit ${data.maxDomains})` : ""}${data.invalidLines?.length ? `, ${data.invalidLines.length} invalid skipped` : ""}.`,
          skippedLimit: data.skippedLimit || 0,
        });
        setBulkText("");
        setShowBulk(false);
        await loadPortfolio();
      }
    } catch {
      setNotice({ type: "err", text: "Network error during import." });
    } finally {
      setImporting(false);
    }
  }

  async function handleDelete(id: string) {
    if (!confirm("Remove this domain from your portfolio?")) return;
    await fetch(`/api/domains?id=${encodeURIComponent(id)}`, { method: "DELETE" });
    await loadPortfolio();
  }

  function onFileSelected(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      setBulkText(String(reader.result || ""));
    };
    reader.readAsText(file);
  }

  const filtered = domains.filter((d) => {
    const matchSearch =
      !search.trim() || d.name.toLowerCase().includes(search.trim().toLowerCase());
    const matchSource = sourceFilter === "all" || d.source === sourceFilter;
    return matchSearch && matchSource;
  });

  const activeUsed = domains.filter(
    (d) => d.status !== "delisted" && d.status !== "sold"
  ).length;

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-zinc-900 dark:text-white">
            Domain Portfolio
          </h1>
          <p className="mt-1 text-sm text-zinc-500 dark:text-zinc-400">
            {activeUsed} / {maxDomains} active slots used · Sold & delisted domains free up slots automatically.
          </p>
        </div>
        <div className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap sm:items-center">
          {!syncAllowed ? (
            <Link
              href="/dashboard/billing"
              className="col-span-2 inline-flex items-center justify-center gap-1.5 rounded-lg border border-amber-300 bg-amber-50 px-3.5 py-2 text-center text-xs font-medium text-amber-800 hover:bg-amber-100 sm:col-span-1 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-300 dark:hover:bg-amber-500/20"
            >
              Unlock Afternic & Spaceship Sync ($5/mo)
            </Link>
          ) : (
            <>
              {integrations?.spaceshipConnected ? (
                <button
                  type="button"
                  onClick={() => handleSync("spaceship")}
                  disabled={syncing !== null}
                  className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-zinc-200 bg-white px-3 py-2 text-xs font-medium text-zinc-800 hover:bg-zinc-50 disabled:opacity-60 sm:px-3.5 dark:border-white/10 dark:bg-white/5 dark:text-white dark:hover:bg-white/10"
                >
                  <RefreshCw className={`h-3.5 w-3.5 ${syncing === "spaceship" ? "animate-spin" : ""}`} />
                  Sync Spaceship
                </button>
              ) : (
                <Link
                  href="/dashboard/integrations"
                  className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-zinc-200 bg-white px-3 py-2 text-xs font-medium text-zinc-500 hover:text-zinc-900 sm:px-3.5 dark:border-white/10 dark:bg-white/5 dark:text-zinc-400 dark:hover:text-white"
                >
                  Connect Spaceship
                </Link>
              )}

              {integrations?.afternicConnected ? (
                <button
                  type="button"
                  onClick={() => handleSync("afternic")}
                  disabled={syncing !== null}
                  className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-zinc-200 bg-white px-3 py-2 text-xs font-medium text-zinc-800 hover:bg-zinc-50 disabled:opacity-60 sm:px-3.5 dark:border-white/10 dark:bg-white/5 dark:text-white dark:hover:bg-white/10"
                >
                  <RefreshCw className={`h-3.5 w-3.5 ${syncing === "afternic" ? "animate-spin" : ""}`} />
                  Sync Afternic
                </button>
              ) : (
                <Link
                  href="/dashboard/integrations"
                  className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-zinc-200 bg-white px-3 py-2 text-xs font-medium text-zinc-500 hover:text-zinc-900 sm:px-3.5 dark:border-white/10 dark:bg-white/5 dark:text-zinc-400 dark:hover:text-white"
                >
                  Connect Afternic
                </Link>
              )}
            </>
          )}

          <button
            type="button"
            onClick={() => setShowBulk(true)}
            className="col-span-2 inline-flex min-h-[38px] items-center justify-center gap-1.5 rounded-lg bg-emerald-500 px-3.5 py-2 text-xs font-semibold text-zinc-950 hover:bg-emerald-400 sm:col-span-1"
          >
            <Plus className="h-3.5 w-3.5" />
            Bulk Add Domains
          </button>
        </div>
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
            {notice.type === "ok" ? (
              <CheckCircle2 className="h-4 w-4 shrink-0" />
            ) : (
              <AlertCircle className="h-4 w-4 shrink-0" />
            )}
            <span>{notice.text}</span>
          </div>
          {notice.skippedLimit && notice.skippedLimit > 0 ? (
            <Link
              href="/dashboard/billing"
              className="shrink-0 rounded-lg bg-emerald-500 px-3 py-1.5 text-xs font-semibold text-zinc-950 hover:bg-emerald-400"
            >
              Upgrade to Pro ($12/mo · 10k)
            </Link>
          ) : null}
        </div>
      )}

      {syncAllowed &&
        (integrations?.spaceshipConnected || integrations?.afternicConnected) && (
          <div className="flex flex-col gap-2 rounded-xl border border-zinc-200 bg-white px-4 py-3 text-xs sm:flex-row sm:items-center sm:justify-between dark:border-white/10 dark:bg-white/[0.03]">
            <span className="text-zinc-600 dark:text-zinc-400">
              <strong className="text-zinc-900 dark:text-white">Sync Priority</strong>{" "}
              (used when your remote account exceeds {maxDomains} domains):
            </span>
            <select
              value={syncPriority}
              onChange={(e) =>
                handlePriorityChange(e.target.value as PortfolioPriority)
              }
              className="rounded-lg border border-zinc-200 bg-zinc-50 px-3 py-1.5 text-xs font-medium text-zinc-900 focus:border-emerald-500 focus:outline-none dark:border-white/10 dark:bg-zinc-900 dark:text-white"
            >
              {PORTFOLIO_PRIORITIES.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.label}
                </option>
              ))}
            </select>
          </div>
        )}

      {/* Search & filters */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="relative w-full flex-1 sm:max-w-md">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-500" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search domains..."
            className="w-full rounded-lg border border-zinc-200 bg-white py-2 pl-9 pr-3 text-base text-zinc-900 placeholder:text-zinc-500 focus:border-emerald-500 focus:outline-none sm:text-sm dark:border-white/10 dark:bg-white/5 dark:text-white"
          />
        </div>
        <div className="no-scrollbar flex items-center gap-1.5 overflow-x-auto sm:flex-wrap">
          {["all", "spaceship", "afternic", "bulk", "manual"].map((s) => (
            <button
              key={s}
              type="button"
              onClick={() => setSourceFilter(s)}
              className={`shrink-0 rounded-lg px-3 py-1.5 text-xs font-medium capitalize ${
                sourceFilter === s
                  ? "bg-emerald-500/15 text-emerald-500"
                  : "text-zinc-500 hover:bg-zinc-100 dark:hover:bg-white/5"
              }`}
            >
              {s}
            </button>
          ))}
        </div>
      </div>

      {/* Sync timestamps */}
      {(integrations?.spaceshipLastSyncAt || integrations?.afternicLastSyncAt) && (
        <div className="flex flex-wrap gap-4 text-xs text-zinc-500">
          {integrations.spaceshipLastSyncAt && (
            <span>Spaceship synced {formatRelativeTime(integrations.spaceshipLastSyncAt)}</span>
          )}
          {integrations.afternicLastSyncAt && (
            <span>Afternic synced {formatRelativeTime(integrations.afternicLastSyncAt)}</span>
          )}
        </div>
      )}

      {/* Table */}
      <div className="overflow-hidden rounded-2xl border border-zinc-200 bg-white dark:border-white/10 dark:bg-white/[0.03]">
        {loading ? (
          <div className="flex justify-center py-12">
            <Loader2 className="h-6 w-6 animate-spin text-emerald-500" />
          </div>
        ) : filtered.length === 0 ? (
          <div className="p-12 text-center">
            <p className="text-sm font-medium text-zinc-700 dark:text-zinc-300">
              No domains found
            </p>
            <p className="mt-1 text-xs text-zinc-500">
              Click “Bulk Add Domains” or sync from Spaceship SellerHub / Afternic.
            </p>
          </div>
        ) : (
          <>
            {/* Mobile domain cards */}
            <div className="divide-y divide-zinc-200 md:hidden dark:divide-white/5">
              {filtered.map((d) => (
                <div key={d.id} className="space-y-2.5 p-4">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5 break-all font-semibold text-zinc-900 dark:text-white">
                        {d.name}
                        {d.safetyBlocked && (
                          <span
                            className="inline-flex items-center gap-1 rounded bg-red-500/15 px-1.5 py-0.5 text-[10px] font-medium text-red-700 dark:text-red-400"
                            title={d.safetyReason || "Trademark guard"}
                          >
                            <ShieldAlert className="h-3 w-3" />
                            Guard
                          </span>
                        )}
                      </div>
                      <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-zinc-500">
                        <span className="rounded bg-zinc-100 px-2 py-0.5 capitalize text-zinc-600 dark:bg-white/10 dark:text-zinc-300">
                          {d.source}
                        </span>
                        <span>
                          exp {d.expiresAt ? new Date(d.expiresAt).toLocaleDateString() : "—"}
                        </span>
                      </div>
                    </div>
                    <span className="shrink-0 text-sm font-semibold text-emerald-600 dark:text-emerald-400">
                      {formatCurrency(d.askingPrice)}
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-2 pt-0.5">
                    <div className="flex items-center gap-1.5">
                      <span
                        className={`rounded-full px-2 py-0.5 text-[11px] font-medium capitalize ${
                          d.status === "active"
                            ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-400"
                            : d.status === "delisted"
                              ? "bg-amber-500/15 text-amber-700 dark:text-amber-400"
                              : "bg-zinc-500/15 text-zinc-600 dark:text-zinc-400"
                        }`}
                      >
                        {d.status}
                      </span>
                      {d.campaign && (
                        <span className="text-[11px] text-zinc-500">
                          ({d.campaign.status})
                        </span>
                      )}
                    </div>
                    <div className="flex items-center gap-2">
                      <Link
                        href={`/dashboard?domain=${encodeURIComponent(d.name)}${d.askingPrice ? `&price=${d.askingPrice}` : ""}`}
                        className="inline-flex items-center gap-1 rounded-lg bg-emerald-500/10 px-3 py-1.5 text-xs font-medium text-emerald-600 hover:bg-emerald-500/20 dark:text-emerald-400"
                      >
                        <Send className="h-3 w-3" />
                        Launch
                      </Link>
                      <button
                        type="button"
                        onClick={() => handleDelete(d.id)}
                        className="rounded-lg border border-zinc-200 p-1.5 text-zinc-500 hover:text-red-400 dark:border-white/10"
                        title="Delete domain"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  </div>
                </div>
              ))}
            </div>

            {/* Desktop table */}
            <div className="hidden overflow-x-auto md:block">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-zinc-200 text-xs uppercase text-zinc-500 dark:border-white/10">
                  <tr>
                    <th className="px-5 py-3">Domain</th>
                    <th className="px-4 py-3">Asking</th>
                    <th className="px-4 py-3">Source</th>
                    <th className="px-4 py-3">Expires</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-5 py-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-200 dark:divide-white/5">
                  {filtered.map((d) => (
                    <tr key={d.id} className="hover:bg-zinc-50 dark:hover:bg-white/[0.02]">
                      <td className="px-5 py-3">
                        <div className="flex items-center gap-2 font-medium text-zinc-900 dark:text-white">
                          {d.name}
                          {d.safetyBlocked && (
                            <span
                              className="inline-flex items-center gap-1 rounded bg-red-500/15 px-1.5 py-0.5 text-[10px] font-medium text-red-700 dark:text-red-400"
                              title={d.safetyReason || "Trademark guard"}
                            >
                              <ShieldAlert className="h-3 w-3" />
                              Guard
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="px-4 py-3 font-medium text-emerald-600 dark:text-emerald-400">
                        {formatCurrency(d.askingPrice)}
                      </td>
                      <td className="px-4 py-3">
                        <span className="rounded bg-zinc-100 px-2 py-0.5 text-xs capitalize text-zinc-600 dark:bg-white/10 dark:text-zinc-300">
                          {d.source}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-xs text-zinc-500">
                        {d.expiresAt ? new Date(d.expiresAt).toLocaleDateString() : "—"}
                      </td>
                      <td className="px-4 py-3">
                        <span
                          className={`rounded-full px-2 py-0.5 text-xs font-medium capitalize ${
                            d.status === "active"
                              ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-400"
                              : d.status === "delisted"
                                ? "bg-amber-500/15 text-amber-700 dark:text-amber-400"
                                : "bg-zinc-500/15 text-zinc-600 dark:text-zinc-400"
                          }`}
                        >
                          {d.status}
                        </span>
                        {d.campaign && (
                          <span className="ml-2 text-[11px] text-zinc-500">
                            ({d.campaign.status})
                          </span>
                        )}
                      </td>
                      <td className="px-5 py-3 text-right">
                        <div className="inline-flex items-center gap-2">
                          <Link
                            href={`/dashboard?domain=${encodeURIComponent(d.name)}${d.askingPrice ? `&price=${d.askingPrice}` : ""}`}
                            className="inline-flex items-center gap-1 rounded-lg bg-emerald-500/10 px-2.5 py-1 text-xs font-medium text-emerald-500 hover:bg-emerald-500/20"
                          >
                            <Send className="h-3 w-3" />
                            Launch
                          </Link>
                          <button
                            type="button"
                            onClick={() => handleDelete(d.id)}
                            className="rounded p-1 text-zinc-500 hover:text-red-400"
                            title="Delete domain"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
      </div>

      {/* Bulk Add Modal */}
      {showBulk && (
        <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-black/60 p-4 backdrop-blur-xs sm:items-center">
          <div className="my-auto max-h-[90dvh] w-full max-w-lg overflow-y-auto rounded-2xl border border-zinc-200 bg-white p-4 shadow-2xl sm:p-6 dark:border-white/10 dark:bg-[#0f0f13]">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-semibold text-zinc-900 dark:text-white">
                Bulk Add Domains
              </h3>
              <button
                type="button"
                onClick={() => setShowBulk(false)}
                className="rounded-lg p-1 text-zinc-500 hover:bg-zinc-100 hover:text-zinc-900 dark:text-zinc-400 dark:hover:bg-white/10 dark:hover:text-white"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <p className="mt-2 text-xs text-zinc-600 dark:text-zinc-400">
              One domain per line. Optionally include asking price and expiry date:
              <code className="ml-1 rounded bg-zinc-100 px-1 py-0.5 text-emerald-700 dark:bg-white/10 dark:text-emerald-300">
                acme.com, 2500, 2027-06-01
              </code>
            </p>
            <div className="mt-3">
              <input
                ref={fileRef}
                type="file"
                accept=".csv,.txt"
                onChange={onFileSelected}
                className="hidden"
              />
              <button
                type="button"
                onClick={() => fileRef.current?.click()}
                className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-200 bg-zinc-50 px-3 py-1.5 text-xs font-medium text-zinc-700 hover:bg-zinc-100 dark:border-white/15 dark:bg-white/5 dark:text-zinc-200 dark:hover:bg-white/10"
              >
                <Upload className="h-3.5 w-3.5" />
                Upload CSV / TXT
              </button>
            </div>
            <textarea
              rows={9}
              value={bulkText}
              onChange={(e) => setBulkText(e.target.value)}
              placeholder={"cloudpulse.com, 4900\nnextflow.io, 1800\nbrandspark.ai"}
              className="mt-3 w-full rounded-lg border border-zinc-200 bg-zinc-50 p-3 font-mono text-base text-zinc-900 placeholder:text-zinc-400 focus:border-emerald-500 focus:outline-none sm:text-xs dark:border-white/10 dark:bg-white/5 dark:text-white dark:placeholder:text-zinc-500"
            />
            <div className="mt-4 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowBulk(false)}
                className="rounded-lg border border-zinc-200 px-4 py-2 text-xs font-medium text-zinc-700 hover:bg-zinc-100 dark:border-white/10 dark:text-zinc-300 dark:hover:bg-white/5"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={importing || !bulkText.trim()}
                onClick={handleBulkImport}
                className="inline-flex items-center gap-2 rounded-lg bg-emerald-500 px-4 py-2 text-xs font-semibold text-zinc-950 hover:bg-emerald-400 disabled:opacity-60"
              >
                {importing && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                Import Domains
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
