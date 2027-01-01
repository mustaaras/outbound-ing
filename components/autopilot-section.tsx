"use client";

import { useState, useEffect } from "react";
import Link from "next/link";
import {
  Loader2,
  CheckCircle2,
  AlertCircle,
  AlertTriangle,
  Save,
  ShieldCheck,
  SlidersHorizontal,
  X,
  ChevronDown,
  ChevronUp,
  ArrowRight,
  Sparkles,
  Lock,
} from "lucide-react";
import { AutopilotOrbIcon } from "@/components/icons/outbound-icons";
import { HIGH_VOLUME_DAILY_CAP_THRESHOLD } from "@/lib/plans";
import { formatCurrency } from "@/lib/utils";
import {
  OUTREACH_STYLES,
  PORTFOLIO_PRIORITIES,
  getOutreachStyleMeta,
  getPortfolioPriorityMeta,
  normalizeOutreachStyle,
  normalizePortfolioPriority,
  type OutreachStyle,
  type PortfolioPriority,
} from "@/lib/outbound/strategies";

export interface DiscoveryScopeOption {
  id: string;
  label: string;
  title: string;
}

export interface AutopilotMailboxOption {
  id: string;
  fromAddress: string;
  dailyCap: number;
  effectiveDailyCap?: number;
  isActive: boolean;
}

export interface AutopilotConfigPayload {
  enabled: boolean;
  sendGapSeconds: number;
  dailySendCap: number;
  minFitScore: number;
  followUpEnabled: boolean;
  followUpDelayDays: number;
  minDomainPrice: number;
  skipTrademarks: boolean;
  excludedPatterns: string[];
  scopes: string[];
  queuePriority: PortfolioPriority | string;
  outreachStyle: OutreachStyle | string;
  customInstructions: string | null;
  mailboxIds?: string[];
}

export interface AutopilotSummaryPayload {
  config: AutopilotConfigPayload;
  totalAvailable: number;
  processedCount: number;
  skippedTrademarkCount: number;
  remainingCount: number;
  nextDomain: {
    name: string;
    price: number | null;
    expiresAt: string | null;
    nextRound?: number;
  } | null;
}

export interface AutopilotPlanInfo {
  id: string;
  name: string;
  dailySendCap: number;
  aiEnabled: boolean;
  maxDiscoveryRounds: number;
}

export function AutopilotSection({
  summary,
  plan,
  scopesList,
  mailboxes,
  activeMailboxCount,
  loading,
  showPanel = true,
  drawerOpen,
  onOpenDrawer,
  onCloseDrawer,
  onSaved,
}: {
  summary: AutopilotSummaryPayload | null;
  plan: AutopilotPlanInfo | null;
  scopesList: DiscoveryScopeOption[];
  mailboxes: AutopilotMailboxOption[];
  activeMailboxCount: number;
  loading: boolean;
  showPanel?: boolean;
  drawerOpen: boolean;
  onOpenDrawer: () => void;
  onCloseDrawer: () => void;
  onSaved: () => Promise<void> | void;
}) {
  const planDailyCap = plan?.dailySendCap ?? 20;
  const aiEnabled = Boolean(plan?.aiEnabled);
  const maxDiscoveryRounds = plan?.maxDiscoveryRounds ?? 1;

  const [toggling, setToggling] = useState(false);
  const [stripNotice, setStripNotice] = useState<{
    type: "ok" | "err";
    text: string;
  } | null>(null);

  // Body scroll lock & Escape handler while drawer is open
  useEffect(() => {
    if (!drawerOpen) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onCloseDrawer();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [drawerOpen, onCloseDrawer]);

  const activeMailboxes = mailboxes.filter((m) => m.isActive);
  const configuredMailboxIds = (summary?.config.mailboxIds || []).filter((id) =>
    activeMailboxes.some((m) => m.id === id)
  );
  const activeMailboxBasis = Math.max(
    1,
    configuredMailboxIds.length > 0
      ? configuredMailboxIds.length
      : activeMailboxCount
  );
  const safeDailyThreshold =
    HIGH_VOLUME_DAILY_CAP_THRESHOLD * activeMailboxBasis;

  const liveEnabled = Boolean(summary?.config.enabled);
  const liveCap = Math.max(
    1,
    Math.min(planDailyCap, summary?.config.dailySendCap ?? planDailyCap)
  );
  const liveGapMin = Math.max(
    10,
    Math.round((summary?.config.sendGapSeconds ?? 600) / 60)
  );
  const totalAvailable = summary?.totalAvailable ?? 0;
  const processedCount = summary?.processedCount ?? 0;
  const remainingCount = summary?.remainingCount ?? 0;
  const nextDomain = summary?.nextDomain ?? null;

  async function handleQuickToggle() {
    if (!summary?.config || toggling) return;
    const nextEnabled = !liveEnabled;
    setStripNotice(null);

    if (nextEnabled && activeMailboxCount === 0) {
      setStripNotice({
        type: "err",
        text: "Connect a sending mailbox first to turn on Autopilot.",
      });
      onOpenDrawer();
      return;
    }

    if (nextEnabled && liveCap > safeDailyThreshold) {
      onOpenDrawer();
      return;
    }

    setToggling(true);
    try {
      const c = summary.config;
      const res = await fetch("/api/autopilot", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          enabled: nextEnabled,
          sendGapSeconds: Math.max(600, c.sendGapSeconds ?? 600),
          dailySendCap: liveCap,
          acceptHighVolumeRisk: false,
          minFitScore: c.minFitScore ?? 70,
          followUpEnabled: c.followUpEnabled ?? true,
          followUpDelayDays: c.followUpDelayDays ?? 4,
          minDomainPrice: c.minDomainPrice ?? 0,
          skipTrademarks: c.skipTrademarks ?? true,
          excludedPatterns: c.excludedPatterns || [],
          scopes: c.scopes?.length ? c.scopes : scopesList.map((s) => s.id),
          queuePriority: normalizePortfolioPriority(c.queuePriority),
          outreachStyle: normalizeOutreachStyle(c.outreachStyle),
          customInstructions: aiEnabled ? c.customInstructions || null : null,
          mailboxIds: c.mailboxIds || [],
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setStripNotice({
          type: "err",
          text: data?.error || "Failed to update Autopilot.",
        });
      } else {
        setStripNotice({
          type: "ok",
          text: nextEnabled
            ? "24/7 Portfolio Autopilot enabled."
            : "24/7 Portfolio Autopilot paused.",
        });
        await onSaved();
      }
    } catch {
      setStripNotice({
        type: "err",
        text: "Network error while updating Autopilot.",
      });
    } finally {
      setToggling(false);
    }
  }

  async function handleQuickMailboxChange(nextMailboxIds: string[]) {
    if (!summary?.config || toggling) return;
    setStripNotice(null);

    const nextBasis = Math.max(
      1,
      nextMailboxIds.length > 0 ? nextMailboxIds.length : activeMailboxes.length
    );
    if (
      liveEnabled &&
      liveCap > HIGH_VOLUME_DAILY_CAP_THRESHOLD * nextBasis
    ) {
      onOpenDrawer();
      return;
    }

    setToggling(true);
    try {
      const c = summary.config;
      const res = await fetch("/api/autopilot", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          enabled: liveEnabled,
          sendGapSeconds: Math.max(600, c.sendGapSeconds ?? 600),
          dailySendCap: liveCap,
          acceptHighVolumeRisk: false,
          minFitScore: c.minFitScore ?? 70,
          followUpEnabled: c.followUpEnabled ?? true,
          followUpDelayDays: c.followUpDelayDays ?? 4,
          minDomainPrice: c.minDomainPrice ?? 0,
          skipTrademarks: c.skipTrademarks ?? true,
          excludedPatterns: c.excludedPatterns || [],
          scopes: c.scopes?.length ? c.scopes : scopesList.map((s) => s.id),
          queuePriority: normalizePortfolioPriority(c.queuePriority),
          outreachStyle: normalizeOutreachStyle(c.outreachStyle),
          customInstructions: aiEnabled ? c.customInstructions || null : null,
          mailboxIds: nextMailboxIds,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setStripNotice({
          type: "err",
          text: data?.error || "Failed to update sending mailboxes.",
        });
      } else {
        await onSaved();
      }
    } catch {
      setStripNotice({
        type: "err",
        text: "Network error while updating sending mailboxes.",
      });
    } finally {
      setToggling(false);
    }
  }

  function toggleQuickMailbox(id: string) {
    const next = configuredMailboxIds.includes(id)
      ? configuredMailboxIds.filter((x) => x !== id)
      : [...configuredMailboxIds, id];
    void handleQuickMailboxChange(next);
  }

  return (
    <>
      {/* Bulk Portfolio Autopilot body (shown when Bulk tab is active) */}
      {showPanel && (
        <div className="px-4 pt-3.5 pb-4 sm:px-5 sm:pb-5">
          {loading && !summary ? (
            <div className="flex items-center gap-2 py-2 text-xs text-zinc-500">
              <Loader2 className="h-3.5 w-3.5 animate-spin text-emerald-500" />
              Loading autopilot…
            </div>
          ) : totalAvailable === 0 ? (
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <span className="h-2 w-2 shrink-0 rounded-full bg-zinc-400" />
                  <p className="text-sm font-medium text-zinc-900 dark:text-white">
                    24/7 Portfolio Autopilot
                  </p>
                </div>
                <p className="mt-1 text-xs text-zinc-500 dark:text-zinc-400">
                  Import or sync your portfolio to automatically find buyers and send paced outreach.
                </p>
              </div>
              <div className="flex shrink-0 flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={onOpenDrawer}
                  className="inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-medium text-zinc-500 transition hover:bg-zinc-100 hover:text-zinc-900 dark:text-zinc-400 dark:hover:bg-white/5 dark:hover:text-white"
                >
                  <SlidersHorizontal className="h-3.5 w-3.5" />
                  Configure
                </button>
                <Link
                  href="/dashboard/portfolio"
                  className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-500 px-3.5 py-2 text-xs font-semibold text-zinc-950 transition hover:bg-emerald-400"
                >
                  Add Portfolio Domains
                  <ArrowRight className="h-3.5 w-3.5" />
                </Link>
              </div>
            </div>
          ) : (
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <span
                    className={`h-2 w-2 shrink-0 rounded-full ${
                      liveEnabled
                        ? "animate-pulse bg-emerald-500"
                        : "bg-zinc-400"
                    }`}
                  />
                  <p className="text-sm font-medium text-zinc-900 dark:text-white">
                    24/7 Portfolio Autopilot
                  </p>
                  <span
                    className={`text-xs font-medium ${
                      liveEnabled
                        ? "text-emerald-600 dark:text-emerald-400"
                        : "text-zinc-400 dark:text-zinc-500"
                    }`}
                  >
                    {liveEnabled ? "Active" : "Off"}
                  </span>
                </div>
                <p className="mt-1 text-xs text-zinc-500 dark:text-zinc-400">
                  {liveEnabled ? (
                    <>
                      {processedCount}/{totalAvailable} processed
                      {nextDomain ? (
                        <>
                          {" "}· Next:{" "}
                          <span className="font-medium text-zinc-800 dark:text-zinc-200">
                            {nextDomain.name}
                          </span>
                          {nextDomain.nextRound && nextDomain.nextRound > 1
                            ? ` (R${nextDomain.nextRound})`
                            : ""}
                        </>
                      ) : null}{" "}
                      · {liveCap}/day · {liveGapMin}m ·{" "}
                      {aiEnabled ? "AI" : "Smart"}
                    </>
                  ) : (
                    <>
                      {remainingCount > 0
                        ? `${remainingCount} ${remainingCount === 1 ? "domain" : "domains"} ready`
                        : `${totalAvailable} ${totalAvailable === 1 ? "domain" : "domains"} in portfolio`}
                      {nextDomain ? (
                        <>
                          {" "}· Next:{" "}
                          <span className="font-medium text-zinc-800 dark:text-zinc-200">
                            {nextDomain.name}
                          </span>
                          {nextDomain.price
                            ? ` (${formatCurrency(nextDomain.price)})`
                            : ""}
                        </>
                      ) : null}{" "}
                      · {liveCap}/day · {liveGapMin}m ·{" "}
                      {aiEnabled ? "AI" : "Smart"}
                    </>
                  )}
                  {activeMailboxes.length === 1 && (
                    <> · {activeMailboxes[0].fromAddress}</>
                  )}
                </p>
                {activeMailboxes.length >= 2 && (
                  <div className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs">
                    <span className="text-zinc-400 dark:text-zinc-500">
                      Send from:
                    </span>
                    <button
                      type="button"
                      disabled={toggling}
                      onClick={() => void handleQuickMailboxChange([])}
                      className={`rounded-md px-2 py-0.5 font-medium transition disabled:opacity-60 ${
                        configuredMailboxIds.length === 0
                          ? "bg-zinc-900 text-white dark:bg-white/15 dark:text-white"
                          : "text-zinc-500 hover:bg-zinc-100 hover:text-zinc-900 dark:text-zinc-400 dark:hover:bg-white/5 dark:hover:text-white"
                      }`}
                    >
                      All active
                    </button>
                    {activeMailboxes.map((mb) => {
                      const on = configuredMailboxIds.includes(mb.id);
                      return (
                        <button
                          key={mb.id}
                          type="button"
                          disabled={toggling}
                          onClick={() => toggleQuickMailbox(mb.id)}
                          className={`rounded-md px-2 py-0.5 font-medium transition disabled:opacity-60 ${
                            on
                              ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300"
                              : "text-zinc-500 hover:bg-zinc-100 hover:text-zinc-900 dark:text-zinc-400 dark:hover:bg-white/5 dark:hover:text-white"
                          }`}
                        >
                          {mb.fromAddress}
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>

              <div className="flex shrink-0 flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={onOpenDrawer}
                  className="inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-medium text-zinc-500 transition hover:bg-zinc-100 hover:text-zinc-900 dark:text-zinc-400 dark:hover:bg-white/5 dark:hover:text-white"
                >
                  <SlidersHorizontal className="h-3.5 w-3.5" />
                  Configure
                </button>
                <button
                  type="button"
                  disabled={toggling}
                  onClick={() => void handleQuickToggle()}
                  className={
                    liveEnabled
                      ? "inline-flex items-center gap-1.5 rounded-lg border border-zinc-200 px-3.5 py-2 text-xs font-medium text-zinc-700 transition hover:bg-zinc-100 disabled:opacity-60 dark:border-white/10 dark:text-zinc-200 dark:hover:bg-white/5"
                      : "inline-flex items-center gap-1.5 rounded-lg bg-emerald-500 px-3.5 py-2 text-xs font-semibold text-zinc-950 transition hover:bg-emerald-400 disabled:opacity-60"
                  }
                >
                  {toggling ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : null}
                  {liveEnabled ? "Pause Autopilot" : "Activate Autopilot"}
                </button>
              </div>
            </div>
          )}

          {stripNotice && (
            <div
              className={`mt-2.5 flex items-center justify-between gap-2 text-xs ${
                stripNotice.type === "ok"
                  ? "text-emerald-700 dark:text-emerald-400"
                  : "text-red-700 dark:text-red-400"
              }`}
            >
              <span className="flex items-center gap-1.5">
                {stripNotice.type === "ok" ? (
                  <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
                ) : (
                  <AlertCircle className="h-3.5 w-3.5 shrink-0" />
                )}
                {stripNotice.text}
              </span>
              <button
                type="button"
                onClick={() => setStripNotice(null)}
                aria-label="Dismiss notice"
                className="opacity-70 hover:opacity-100"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          )}
        </div>
      )}

      {/* Slide-Over Settings Drawer */}
      {drawerOpen && (
        <div
          className="fixed inset-0 z-[60] flex items-end justify-end pt-10 sm:items-stretch sm:pt-0"
          role="dialog"
          aria-modal="true"
          aria-labelledby="autopilot-drawer-title"
        >
          <div
            className="absolute inset-0 bg-black/55 backdrop-blur-xs"
            onClick={onCloseDrawer}
          />
          <aside className="relative z-10 flex max-h-[calc(100dvh-2.5rem)] w-full flex-col overflow-hidden rounded-t-2xl border-t border-zinc-200 bg-white shadow-2xl sm:h-dvh sm:max-h-none sm:max-w-lg sm:rounded-none sm:border-t-0 sm:border-l dark:border-white/10 dark:bg-[#0f0f13]">
            {/* Mobile top grab handle */}
            <button
              type="button"
              onClick={onCloseDrawer}
              aria-label="Close Autopilot drawer"
              className="flex w-full shrink-0 items-center justify-center pt-2.5 pb-1 sm:hidden"
            >
              <span className="h-1.5 w-10 rounded-full bg-zinc-300 dark:bg-white/20" />
            </button>
            {/* Drawer Header */}
            <div className="flex shrink-0 items-center justify-between gap-3 border-b border-zinc-200 px-4 py-3 sm:px-5 sm:py-4 dark:border-white/10">
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <AutopilotOrbIcon className="h-5 w-5 shrink-0" />
                  <h2
                    id="autopilot-drawer-title"
                    className="truncate text-base font-semibold text-zinc-900 dark:text-white"
                  >
                    24/7 Portfolio Autopilot
                  </h2>
                </div>
                <p className="mt-0.5 text-xs text-zinc-500 dark:text-zinc-400">
                  {maxDiscoveryRounds > 1
                    ? `Continuously pitches eligible domains (up to ${Math.min(3, maxDiscoveryRounds)} autopilot rounds).`
                    : "Continuously pitches eligible domains hands-free (Round 1 on Free)."}
                </p>
              </div>
              <button
                type="button"
                onClick={onCloseDrawer}
                aria-label="Close Autopilot drawer"
                className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-zinc-200 bg-zinc-50 text-zinc-700 transition hover:bg-zinc-100 hover:text-zinc-900 dark:border-white/10 dark:bg-white/5 dark:text-zinc-200 dark:hover:bg-white/10 dark:hover:text-white"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {summary?.config ? (
              <AutopilotDrawerForm
                key={`${planDailyCap}-${summary.config.enabled ? 1 : 0}-${(summary.config.mailboxIds || []).join(",")}`}
                summary={summary}
                planDailyCap={planDailyCap}
                aiEnabled={aiEnabled}
                scopesList={scopesList}
                mailboxes={activeMailboxes}
                activeMailboxCount={activeMailboxCount}
                onCloseDrawer={onCloseDrawer}
                onSaved={onSaved}
              />
            ) : (
              <div className="flex flex-1 items-center justify-center">
                <Loader2 className="h-6 w-6 animate-spin text-emerald-500" />
              </div>
            )}
          </aside>
        </div>
      )}
    </>
  );
}

function AutopilotDrawerForm({
  summary,
  planDailyCap,
  aiEnabled,
  scopesList,
  mailboxes,
  activeMailboxCount,
  onCloseDrawer,
  onSaved,
}: {
  summary: AutopilotSummaryPayload;
  planDailyCap: number;
  aiEnabled: boolean;
  scopesList: DiscoveryScopeOption[];
  mailboxes: AutopilotMailboxOption[];
  activeMailboxCount: number;
  onCloseDrawer: () => void;
  onSaved: () => Promise<void> | void;
}) {
  const c = summary.config;
  const [saving, setSaving] = useState(false);
  const [showAdvanced, setShowAdvanced] = useState(false);
  const [enabled, setEnabled] = useState(Boolean(c.enabled));
  const [selectedMailboxIds, setSelectedMailboxIds] = useState<string[]>(() =>
    (c.mailboxIds || []).filter((id) => mailboxes.some((m) => m.id === id))
  );
  const [sendGapMinutes, setSendGapMinutes] = useState(
    Math.max(10, Math.round((c.sendGapSeconds ?? 600) / 60))
  );
  const [dailySendCap, setDailySendCap] = useState(
    Math.max(1, Math.min(planDailyCap, c.dailySendCap ?? planDailyCap))
  );
  const [acceptHighVolumeRisk, setAcceptHighVolumeRisk] = useState(false);
  const [minFitScore, setMinFitScore] = useState(c.minFitScore ?? 70);
  const [followUpEnabled, setFollowUpEnabled] = useState(
    c.followUpEnabled ?? true
  );
  const [followUpDelayDays, setFollowUpDelayDays] = useState(
    c.followUpDelayDays ?? 4
  );
  const [minDomainPrice, setMinDomainPrice] = useState(c.minDomainPrice ?? 0);
  const [skipTrademarks, setSkipTrademarks] = useState(
    c.skipTrademarks ?? true
  );
  const [exclusionsText, setExclusionsText] = useState(
    (c.excludedPatterns || []).join("\n")
  );
  const [scopes, setScopes] = useState<string[]>(
    c.scopes?.length ? c.scopes : scopesList.map((s) => s.id)
  );
  const [queuePriority, setQueuePriority] = useState<PortfolioPriority>(
    normalizePortfolioPriority(c.queuePriority)
  );
  const [outreachStyle, setOutreachStyle] = useState<OutreachStyle>(
    normalizeOutreachStyle(c.outreachStyle)
  );
  const [customInstructions, setCustomInstructions] = useState(
    c.customInstructions || ""
  );
  const [notice, setNotice] = useState<{
    type: "ok" | "err";
    text: string;
  } | null>(null);

  const activeMailboxBasis = Math.max(
    1,
    selectedMailboxIds.length > 0 ? selectedMailboxIds.length : activeMailboxCount
  );
  const safeDailyThreshold =
    HIGH_VOLUME_DAILY_CAP_THRESHOLD * activeMailboxBasis;
  const needsHighVolumeRisk = dailySendCap > safeDailyThreshold;
  const selectedPoolCap = (
    selectedMailboxIds.length > 0
      ? mailboxes.filter((m) => selectedMailboxIds.includes(m.id))
      : mailboxes
  ).reduce((sum, m) => sum + (m.effectiveDailyCap ?? m.dailyCap), 0);

  function toggleMailbox(id: string) {
    setSelectedMailboxIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
    setAcceptHighVolumeRisk(false);
  }
  const avgPerMailbox = Math.ceil(dailySendCap / activeMailboxBasis);
  const totalAvailable = summary.totalAvailable;
  const processedCount = summary.processedCount;
  const remainingCount = summary.remainingCount;
  const nextDomain = summary.nextDomain;

  function toggleScope(id: string) {
    setScopes((prev) =>
      prev.includes(id)
        ? prev.length > 1
          ? prev.filter((s) => s !== id)
          : prev
        : [...prev, id]
    );
  }

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setNotice(null);
    try {
      const res = await fetch("/api/autopilot", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          enabled,
          sendGapSeconds:
            Math.max(10, Math.min(60, Number(sendGapMinutes) || 10)) * 60,
          dailySendCap: Math.max(
            1,
            Math.min(planDailyCap, Number(dailySendCap) || planDailyCap)
          ),
          acceptHighVolumeRisk,
          minFitScore: Number(minFitScore),
          followUpEnabled,
          followUpDelayDays: Number(followUpDelayDays),
          minDomainPrice: Number(minDomainPrice),
          skipTrademarks,
          excludedPatterns: exclusionsText
            .split(/\r?\n|,/)
            .map((s) => s.trim())
            .filter(Boolean),
          scopes,
          queuePriority,
          outreachStyle,
          customInstructions: aiEnabled
            ? customInstructions.trim() || null
            : null,
          mailboxIds: selectedMailboxIds,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setNotice({ type: "err", text: data?.error || "Failed to save" });
      } else {
        setNotice({ type: "ok", text: "Autopilot settings saved." });
        setAcceptHighVolumeRisk(false);
        await onSaved();
      }
    } catch {
      setNotice({ type: "err", text: "Network error while saving." });
    } finally {
      setSaving(false);
    }
  }

  return (
            <form
              id="autopilot-settings-form"
              onSubmit={handleSave}
              className="flex min-h-0 flex-1 flex-col overflow-hidden"
            >
              <div className="flex-1 space-y-5 overflow-y-auto overscroll-contain px-4 py-4 sm:px-5 sm:py-5">
                {activeMailboxCount === 0 && (
                  <div className="rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-900 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-200">
                    Autopilot requires at least 1 active sending mailbox.{" "}
                    <Link
                      href="/dashboard/mailboxes"
                      onClick={onCloseDrawer}
                      className="font-semibold underline"
                    >
                      Connect one →
                    </Link>
                  </div>
                )}

                {notice && (
                  <div
                    className={`flex items-center gap-2 rounded-xl border px-3.5 py-2.5 text-xs ${
                      notice.type === "ok"
                        ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-400"
                        : "border-red-500/30 bg-red-500/10 text-red-700 dark:text-red-400"
                    }`}
                  >
                    {notice.type === "ok" ? (
                      <CheckCircle2 className="h-4 w-4 shrink-0" />
                    ) : (
                      <AlertCircle className="h-4 w-4 shrink-0" />
                    )}
                    {notice.text}
                  </div>
                )}

                {/* Compact Queue Metrics */}
                <div className="grid grid-cols-4 divide-x divide-zinc-200 rounded-xl border border-zinc-200 bg-zinc-50/70 dark:divide-white/10 dark:border-white/10 dark:bg-white/[0.02]">
                  <div className="p-2.5 text-center">
                    <p className="text-[10px] text-zinc-500">Eligible</p>
                    <p className="mt-0.5 text-base font-bold text-zinc-900 dark:text-white">
                      {totalAvailable}
                    </p>
                  </div>
                  <div className="p-2.5 text-center">
                    <p className="text-[10px] text-zinc-500">Processed</p>
                    <p className="mt-0.5 text-base font-bold text-emerald-600 dark:text-emerald-400">
                      {processedCount}
                    </p>
                  </div>
                  <div className="p-2.5 text-center">
                    <p className="text-[10px] text-zinc-500">Skipped</p>
                    <p className="mt-0.5 text-base font-bold text-zinc-700 dark:text-zinc-300">
                      {summary?.skippedTrademarkCount ?? 0}
                    </p>
                  </div>
                  <div className="p-2.5 text-center">
                    <p className="text-[10px] text-zinc-500">Remaining</p>
                    <p className="mt-0.5 text-base font-bold text-zinc-900 dark:text-white">
                      {remainingCount}
                    </p>
                  </div>
                </div>

                {nextDomain && (
                  <div className="flex items-center justify-between gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs dark:border-emerald-500/20 dark:bg-emerald-500/[0.06]">
                    <span className="truncate text-zinc-700 dark:text-zinc-300">
                      Next up:{" "}
                      <strong className="text-zinc-900 dark:text-white">
                        {nextDomain.name}
                      </strong>
                      {nextDomain.nextRound && nextDomain.nextRound > 1 && (
                        <span className="ml-1.5 rounded border border-sky-500/30 bg-sky-500/10 px-1.5 py-0.5 text-[10px] font-medium text-sky-700 dark:text-sky-400">
                          Round {nextDomain.nextRound}
                        </span>
                      )}
                      {nextDomain.price ? (
                        <span className="ml-1.5 font-medium text-emerald-700 dark:text-emerald-400">
                          {formatCurrency(nextDomain.price)}
                        </span>
                      ) : null}
                    </span>
                    {nextDomain.expiresAt && (
                      <span className="shrink-0 text-[11px] text-zinc-500 dark:text-zinc-400">
                        exp {new Date(nextDomain.expiresAt).toLocaleDateString()}
                      </span>
                    )}
                  </div>
                )}

                {/* Drafting Engine Card */}
                {!aiEnabled ? (
                  <div className="rounded-xl border border-zinc-200 bg-zinc-50 p-3.5 dark:border-white/10 dark:bg-white/[0.03]">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-zinc-900 dark:text-white">
                        Smart Picking &amp; Smart Templates
                      </span>
                      <span className="rounded bg-zinc-200 px-1.5 py-0.5 text-[10px] font-medium text-zinc-600 dark:bg-white/10 dark:text-zinc-300">
                        Free · {planDailyCap}/day
                      </span>
                    </div>
                    <p className="mt-1 text-[11px] leading-relaxed text-zinc-500 dark:text-zinc-400">
                      Uses deterministic buyer picking and multi-variant templates with zero AI cost.
                    </p>
                    <Link
                      href="/dashboard/billing"
                      onClick={onCloseDrawer}
                      className="mt-2 inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-600 hover:underline dark:text-emerald-400"
                    >
                      Upgrade to Starter ($5/mo) for AI 1-to-1 pitches, AI filtering, 100/day &amp; Rounds 2–5 →
                    </Link>
                  </div>
                ) : (
                  <div className="flex items-center gap-2 rounded-xl border border-violet-500/25 bg-violet-500/[0.06] px-3.5 py-2.5 text-xs text-violet-900 dark:text-violet-200">
                    <Sparkles className="h-4 w-4 shrink-0 text-violet-500" />
                    <span>
                      AI Buyer Analysis &amp; 1-to-1 Personalized Drafting enabled.
                    </span>
                  </div>
                )}

                {/* Essentials */}
                <div className="space-y-4">
                  <div className="flex items-center justify-between gap-4 rounded-xl border border-zinc-200 bg-white px-4 py-3 dark:border-white/10 dark:bg-white/[0.02]">
                    <div>
                      <p className="text-sm font-semibold text-zinc-900 dark:text-white">
                        Enable 24/7 Portfolio Autopilot
                      </p>
                      <p className="text-[11px] text-zinc-500">
                        Rotates through remaining active domains automatically.
                      </p>
                    </div>
                    <button
                      type="button"
                      role="switch"
                      aria-checked={enabled}
                      onClick={() => setEnabled((v) => !v)}
                      className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition ${
                        enabled ? "bg-emerald-500" : "bg-zinc-300 dark:bg-white/15"
                      }`}
                    >
                      <span
                        className={`inline-block h-4 w-4 transform rounded-full bg-white transition ${
                          enabled ? "translate-x-6" : "translate-x-1"
                        }`}
                      />
                    </button>
                  </div>

                  {mailboxes.length >= 2 && (
                    <div className="space-y-2 rounded-xl border border-zinc-200 bg-zinc-50/50 p-3.5 dark:border-white/10 dark:bg-white/[0.02]">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-medium text-zinc-700 dark:text-zinc-200">
                          Sending Mailboxes
                        </span>
                        <span className="text-[11px] text-zinc-500">
                          {selectedMailboxIds.length === 0
                            ? `All active · up to ${selectedPoolCap}/day`
                            : `${selectedMailboxIds.length} selected · up to ${selectedPoolCap}/day`}
                        </span>
                      </div>
                      <label className="flex cursor-pointer items-center gap-2 text-xs text-zinc-600 dark:text-zinc-300">
                        <input
                          type="checkbox"
                          checked={selectedMailboxIds.length === 0}
                          onChange={() => {
                            setSelectedMailboxIds([]);
                            setAcceptHighVolumeRisk(false);
                          }}
                          className="accent-emerald-500"
                        />
                        All active mailboxes (auto-rotate)
                      </label>
                      <div className="space-y-1.5 border-t border-zinc-200 pt-2 dark:border-white/10">
                        {mailboxes.map((mb) => (
                          <label
                            key={mb.id}
                            className="flex cursor-pointer items-center justify-between gap-2 text-xs text-zinc-700 dark:text-zinc-300"
                          >
                            <span className="flex min-w-0 items-center gap-2">
                              <input
                                type="checkbox"
                                checked={selectedMailboxIds.includes(mb.id)}
                                onChange={() => toggleMailbox(mb.id)}
                                className="accent-emerald-500"
                              />
                              <span className="truncate">{mb.fromAddress}</span>
                            </span>
                            <span className="shrink-0 text-[11px] text-zinc-400">
                              {mb.effectiveDailyCap ?? mb.dailyCap}/day
                            </span>
                          </label>
                        ))}
                      </div>
                    </div>
                  )}

                  <div className="grid gap-3.5 sm:grid-cols-2">
                    <div>
                      <label className="mb-1 block text-xs font-medium text-zinc-500">
                        Daily Send Cap (max {planDailyCap})
                      </label>
                      <input
                        type="number"
                        min={1}
                        max={planDailyCap}
                        value={dailySendCap}
                        onChange={(e) => {
                          const v = Number(e.target.value);
                          setDailySendCap(v);
                          if (v <= safeDailyThreshold) {
                            setAcceptHighVolumeRisk(false);
                          }
                        }}
                        className="w-full rounded-lg border border-zinc-200 bg-zinc-50 px-3 py-2 text-base text-zinc-900 focus:border-emerald-500 focus:outline-none sm:text-sm dark:border-white/10 dark:bg-white/5 dark:text-white"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-xs font-medium text-zinc-500">
                        Follow-Up Delay (days)
                      </label>
                      <input
                        type="number"
                        min={1}
                        max={30}
                        value={followUpDelayDays}
                        onChange={(e) =>
                          setFollowUpDelayDays(Number(e.target.value))
                        }
                        className="w-full rounded-lg border border-zinc-200 bg-zinc-50 px-3 py-2 text-base text-zinc-900 focus:border-emerald-500 focus:outline-none sm:text-sm dark:border-white/10 dark:bg-white/5 dark:text-white"
                      />
                    </div>
                  </div>

                  <label className="inline-flex items-center gap-2 text-xs text-zinc-600 dark:text-zinc-300">
                    <input
                      type="checkbox"
                      checked={followUpEnabled}
                      onChange={(e) => setFollowUpEnabled(e.target.checked)}
                      className="accent-emerald-500"
                    />
                    Auto-send 1 polite follow-up if no reply
                  </label>

                  <div>
                    <label className="mb-1 block text-xs font-medium text-zinc-500">
                      Domain Queue Priority
                    </label>
                    <select
                      value={queuePriority}
                      onChange={(e) =>
                        setQueuePriority(e.target.value as PortfolioPriority)
                      }
                      className="w-full rounded-lg border border-zinc-200 bg-zinc-50 px-3 py-2 text-base text-zinc-900 focus:border-emerald-500 focus:outline-none sm:text-sm dark:border-white/10 dark:bg-zinc-900 dark:text-white"
                    >
                      {PORTFOLIO_PRIORITIES.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.label}
                        </option>
                      ))}
                    </select>
                    <p className="mt-1 text-[11px] text-zinc-500 dark:text-zinc-400">
                      {getPortfolioPriorityMeta(queuePriority).description}
                    </p>
                  </div>

                  <div>
                    <label className="mb-1 block text-xs font-medium text-zinc-500">
                      {aiEnabled ? "AI Outreach Playbook" : "Outreach Template Style"}
                    </label>
                    <select
                      value={outreachStyle}
                      onChange={(e) =>
                        setOutreachStyle(e.target.value as OutreachStyle)
                      }
                      className="w-full rounded-lg border border-zinc-200 bg-zinc-50 px-3 py-2 text-base text-zinc-900 focus:border-emerald-500 focus:outline-none sm:text-sm dark:border-white/10 dark:bg-zinc-900 dark:text-white"
                    >
                      {OUTREACH_STYLES.map((st) => (
                        <option key={st.id} value={st.id}>
                          {st.label}
                        </option>
                      ))}
                    </select>
                    <p className="mt-1 text-[11px] text-zinc-500 dark:text-zinc-400">
                      {getOutreachStyleMeta(outreachStyle).description}
                    </p>
                  </div>
                </div>

                {/* Collapsible Advanced & Safety */}
                <div className="rounded-xl border border-zinc-200 dark:border-white/10">
                  <button
                    type="button"
                    onClick={() => setShowAdvanced((v) => !v)}
                    className="flex w-full items-center justify-between px-4 py-3 text-xs font-semibold text-zinc-700 hover:bg-zinc-50 dark:text-zinc-200 dark:hover:bg-white/[0.03]"
                  >
                    <span>Advanced &amp; Safety</span>
                    <span className="flex items-center gap-1.5 font-normal text-zinc-500">
                      {sendGapMinutes}m gap · Fit ≥ {minFitScore} · {scopes.length}/{scopesList.length} scopes
                      {showAdvanced ? (
                        <ChevronUp className="h-4 w-4" />
                      ) : (
                        <ChevronDown className="h-4 w-4" />
                      )}
                    </span>
                  </button>

                  {showAdvanced && (
                    <div className="space-y-4 border-t border-zinc-200 p-4 dark:border-white/10">
                      <div className="grid gap-3 sm:grid-cols-3">
                        <div>
                          <label className="mb-1 block text-[11px] font-medium text-zinc-500">
                            Send Gap (min 10m)
                          </label>
                          <input
                            type="number"
                            min={10}
                            max={60}
                            value={sendGapMinutes}
                            onChange={(e) =>
                              setSendGapMinutes(Number(e.target.value))
                            }
                            className="w-full rounded-lg border border-zinc-200 bg-zinc-50 px-2.5 py-2 text-base text-zinc-900 focus:border-emerald-500 focus:outline-none sm:text-sm dark:border-white/10 dark:bg-white/5 dark:text-white"
                          />
                        </div>
                        <div>
                          <label className="mb-1 block text-[11px] font-medium text-zinc-500">
                            Min Fit Score (0–95)
                          </label>
                          <input
                            type="number"
                            min={0}
                            max={95}
                            value={minFitScore}
                            onChange={(e) =>
                              setMinFitScore(Number(e.target.value))
                            }
                            className="w-full rounded-lg border border-zinc-200 bg-zinc-50 px-2.5 py-2 text-base text-zinc-900 focus:border-emerald-500 focus:outline-none sm:text-sm dark:border-white/10 dark:bg-white/5 dark:text-white"
                          />
                        </div>
                        <div>
                          <label className="mb-1 block text-[11px] font-medium text-zinc-500">
                            Min Price ($)
                          </label>
                          <input
                            type="number"
                            min={0}
                            value={minDomainPrice}
                            onChange={(e) =>
                              setMinDomainPrice(Number(e.target.value))
                            }
                            className="w-full rounded-lg border border-zinc-200 bg-zinc-50 px-2.5 py-2 text-base text-zinc-900 focus:border-emerald-500 focus:outline-none sm:text-sm dark:border-white/10 dark:bg-white/5 dark:text-white"
                          />
                        </div>
                      </div>

                      <p className="-mt-2 text-[11px] text-zinc-500">
                        Hard 10-min floor + 30–120s random jitter applies to every mailbox.
                      </p>

                      <label className="inline-flex items-center gap-2 text-xs text-zinc-600 dark:text-zinc-300">
                        <input
                          type="checkbox"
                          checked={skipTrademarks}
                          onChange={(e) => setSkipTrademarks(e.target.checked)}
                          className="accent-emerald-500"
                        />
                        <ShieldCheck className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
                        Skip trademark/risky domains
                      </label>

                      <div>
                        <label className="mb-1.5 block text-[11px] font-medium text-zinc-500">
                          Discovery Scopes
                        </label>
                        <div className="flex flex-wrap gap-1.5">
                          {scopesList.map((s) => {
                            const on = scopes.includes(s.id);
                            return (
                              <button
                                key={s.id}
                                type="button"
                                title={s.title}
                                onClick={() => toggleScope(s.id)}
                                className={`rounded-full border px-2.5 py-1 text-[11px] font-medium transition ${
                                  on
                                    ? "border-emerald-500/40 bg-emerald-500/15 text-emerald-700 dark:text-emerald-300"
                                    : "border-zinc-200 text-zinc-500 dark:border-white/10"
                                }`}
                              >
                                {s.label}
                              </button>
                            );
                          })}
                        </div>
                      </div>

                      <div>
                        <label className="mb-1 block text-[11px] font-medium text-zinc-500">
                          Custom Excluded Patterns (one per line or comma-separated)
                        </label>
                        <textarea
                          rows={2}
                          value={exclusionsText}
                          onChange={(e) => setExclusionsText(e.target.value)}
                          placeholder="mybrand.com, test-keyword"
                          className="w-full rounded-lg border border-zinc-200 bg-zinc-50 px-3 py-2 text-base text-zinc-900 placeholder:text-zinc-500 focus:border-emerald-500 focus:outline-none sm:text-xs dark:border-white/10 dark:bg-white/5 dark:text-white"
                        />
                      </div>

                      <div>
                        <div className="mb-1 flex items-center justify-between gap-2">
                          <label className="text-[11px] font-medium text-zinc-500">
                            Custom AI Instructions (optional)
                          </label>
                          {!aiEnabled && (
                            <Link
                              href="/dashboard/billing"
                              onClick={onCloseDrawer}
                              className="inline-flex items-center gap-1 text-[10px] font-semibold text-emerald-600 hover:underline dark:text-emerald-400"
                            >
                              <Lock className="h-2.5 w-2.5" />
                              Starter / Pro
                            </Link>
                          )}
                        </div>
                        <textarea
                          rows={2}
                          maxLength={400}
                          disabled={!aiEnabled}
                          value={aiEnabled ? customInstructions : ""}
                          onChange={(e) =>
                            setCustomInstructions(e.target.value)
                          }
                          placeholder={
                            aiEnabled
                              ? "e.g. Keep the tone casual and founder-to-founder; mention lease-to-own options."
                              : "Upgrade to Starter ($5/mo) to add custom instructions for AI-drafted 1-to-1 pitches."
                          }
                          className="w-full rounded-lg border border-zinc-200 bg-zinc-50 px-3 py-2 text-base text-zinc-900 placeholder:text-zinc-500 focus:border-emerald-500 focus:outline-none disabled:cursor-not-allowed disabled:opacity-60 sm:text-xs dark:border-white/10 dark:bg-white/5 dark:text-white"
                        />
                      </div>
                    </div>
                  )}
                </div>

                {needsHighVolumeRisk && (
                  <div className="space-y-2 rounded-xl border border-amber-300 bg-amber-50 p-3.5 text-xs leading-relaxed text-amber-900 dark:border-amber-500/40 dark:bg-amber-500/10 dark:text-amber-200">
                    <div className="flex items-start gap-2">
                      <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
                      <p>
                        <strong>High-volume risk warning:</strong> With{" "}
                        {activeMailboxBasis} active{" "}
                        {activeMailboxBasis === 1 ? "mailbox" : "mailboxes"},{" "}
                        {dailySendCap} emails/day averages ~{avgPerMailbox}/day
                        per mailbox (above the recommended{" "}
                        {HIGH_VOLUME_DAILY_CAP_THRESHOLD}/day per mailbox). This
                        increases the risk of spam/junk placement, provider rate
                        limits, temporary or permanent mailbox suspension, and
                        domain reputation damage.
                      </p>
                    </div>
                    <label className="flex cursor-pointer items-start gap-2 font-medium">
                      <input
                        type="checkbox"
                        checked={acceptHighVolumeRisk}
                        onChange={(e) =>
                          setAcceptHighVolumeRisk(e.target.checked)
                        }
                        className="mt-0.5 accent-amber-500"
                      />
                      <span>
                        I understand the risks of sending over{" "}
                        {HIGH_VOLUME_DAILY_CAP_THRESHOLD} emails/day per mailbox
                        and accept the{" "}
                        <Link
                          href="/terms"
                          target="_blank"
                          className="underline hover:text-amber-700 dark:hover:text-amber-100"
                        >
                          Terms of Service
                        </Link>
                        .
                      </span>
                    </label>
                  </div>
                )}
              </div>

              {/* Sticky Footer */}
              <div className="flex shrink-0 items-center justify-end gap-2 border-t border-zinc-200 bg-white px-4 pt-3 pb-[max(0.875rem,env(safe-area-inset-bottom))] sm:px-5 sm:py-3.5 dark:border-white/10 dark:bg-[#0f0f13]">
                <button
                  type="button"
                  onClick={onCloseDrawer}
                  className="inline-flex min-h-[42px] flex-1 items-center justify-center rounded-lg border border-zinc-200 px-4 py-2 text-xs font-medium text-zinc-700 hover:bg-zinc-50 sm:flex-none dark:border-white/10 dark:text-zinc-300 dark:hover:bg-white/5"
                >
                  Close
                </button>
                <button
                  type="submit"
                  disabled={
                    saving || (needsHighVolumeRisk && !acceptHighVolumeRisk)
                  }
                  className="inline-flex min-h-[42px] flex-1 items-center justify-center gap-2 rounded-lg bg-emerald-500 px-4 py-2 text-xs font-semibold text-zinc-950 hover:bg-emerald-400 disabled:opacity-60 sm:flex-none"
                >
                  {saving ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Save className="h-3.5 w-3.5" />
                  )}
                  Save Autopilot Settings
                </button>
              </div>
            </form>
  );
}
