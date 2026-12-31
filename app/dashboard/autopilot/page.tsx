"use client";

import { useState, useEffect, useCallback } from "react";
import Link from "next/link";
import {
  Loader2,
  CheckCircle2,
  AlertCircle,
  AlertTriangle,
  Save,
  ShieldCheck,
} from "lucide-react";
import {
  AutopilotOrbIcon,
  EncryptedVaultIcon,
} from "@/components/icons/outbound-icons";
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

const ALL_SCOPES = [
  { id: "taken_tlds", label: "Taken TLDs", title: "Exact TLD matches plus hyphenated and plural/singular DNS variants" },
  { id: "crt_variants", label: "Certs & Scans", title: "crt.sh SSL logs, Common Crawl, URLScan.io, Wayback Machine CDX, and prefix/suffix DNS" },
  { id: "github", label: "GitHub", title: "GitHub repos & owner profiles, npm, PyPI, Crates.io, RubyGems, and NuGet" },
  { id: "hackernews", label: "HN & YC", title: "Hacker News Show HN & stories, plus Y Combinator funded startups directory" },
  { id: "appstore", label: "Apps & Podcasts", title: "Apple App Store apps and Apple Podcasts with custom feed domains" },
  { id: "software_dirs", label: "Directories", title: "WordPress plugins & themes, Firefox Add-ons, VS Code Marketplace, and Reddit startup communities" },
  { id: "local_biz", label: "Local & SEC", title: "OpenStreetMap businesses and SEC EDGAR Form D funded startup filings" },
  { id: "web_keywords", label: "Web Search", title: "DuckDuckGo, Brave (optional key), Dev.to external blogs, Wikidata, and GLEIF corporate registry" },
];

export default function AutopilotPage() {
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [autopilotAllowed, setAutopilotAllowed] = useState(false);
  const [planDailyCap, setPlanDailyCap] = useState(10);
  const [mailboxCount, setMailboxCount] = useState(0);
  const [summary, setSummary] = useState<{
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
  } | null>(null);

  const [enabled, setEnabled] = useState(false);
  const [sendGapMinutes, setSendGapMinutes] = useState(10);
  const [dailySendCap, setDailySendCap] = useState(60);
  const [acceptHighVolumeRisk, setAcceptHighVolumeRisk] = useState(false);
  const [minFitScore, setMinFitScore] = useState(70);
  const [followUpEnabled, setFollowUpEnabled] = useState(true);
  const [followUpDelayDays, setFollowUpDelayDays] = useState(4);
  const [minDomainPrice, setMinDomainPrice] = useState(0);
  const [skipTrademarks, setSkipTrademarks] = useState(true);
  const [exclusionsText, setExclusionsText] = useState("");
  const [scopes, setScopes] = useState<string[]>(ALL_SCOPES.map((s) => s.id));
  const [queuePriority, setQueuePriority] =
    useState<PortfolioPriority>("soonest_expiring");
  const [outreachStyle, setOutreachStyle] =
    useState<OutreachStyle>("direct_owner");
  const [customInstructions, setCustomInstructions] = useState("");
  const [notice, setNotice] = useState<{ type: "ok" | "err"; text: string } | null>(null);

  const load = useCallback(async () => {
    try {
      const res = await fetch("/api/autopilot", { cache: "no-store" });
      if (!res.ok) throw new Error("Failed to load autopilot");
      const data = await res.json();
      setAutopilotAllowed(Boolean(data.plan?.autopilotEnabled));
      setPlanDailyCap(data.plan?.dailySendCap || 10);
      setMailboxCount(data.mailboxCount || 0);
      setSummary({
        totalAvailable: data.totalAvailable,
        processedCount: data.processedCount,
        skippedTrademarkCount: data.skippedTrademarkCount,
        remainingCount: data.remainingCount,
        nextDomain: data.nextDomain,
      });
      const c = data.config;
      if (c) {
        setEnabled(Boolean(c.enabled));
        setSendGapMinutes(
          Math.max(10, Math.round((c.sendGapSeconds ?? 600) / 60))
        );
        setDailySendCap(c.dailySendCap ?? data.plan?.dailySendCap ?? 60);
        setMinFitScore(c.minFitScore ?? 70);
        setFollowUpEnabled(c.followUpEnabled ?? true);
        setFollowUpDelayDays(c.followUpDelayDays ?? 4);
        setMinDomainPrice(c.minDomainPrice ?? 0);
        setSkipTrademarks(c.skipTrademarks ?? true);
        setExclusionsText((c.excludedPatterns || []).join("\n"));
        setScopes(c.scopes?.length ? c.scopes : ALL_SCOPES.map((s) => s.id));
        setQueuePriority(normalizePortfolioPriority(c.queuePriority));
        setOutreachStyle(normalizeOutreachStyle(c.outreachStyle));
        setCustomInstructions(c.customInstructions || "");
      }
    } catch (e: unknown) {
      setNotice({ type: "err", text: e instanceof Error ? e.message : "Load failed" });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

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
          dailySendCap: Number(dailySendCap),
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
          customInstructions: customInstructions.trim() || null,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setNotice({ type: "err", text: data?.error || "Failed to save" });
      } else {
        setNotice({ type: "ok", text: "Autopilot settings saved." });
        setAcceptHighVolumeRisk(false);
        await load();
      }
    } catch {
      setNotice({ type: "err", text: "Network error while saving." });
    } finally {
      setSaving(false);
    }
  }

  function toggleScope(id: string) {
    setScopes((prev) =>
      prev.includes(id)
        ? prev.length > 1
          ? prev.filter((s) => s !== id)
          : prev
        : [...prev, id]
    );
  }

  const activeMailboxBasis = Math.max(1, mailboxCount);
  const safeDailyThreshold =
    HIGH_VOLUME_DAILY_CAP_THRESHOLD * activeMailboxBasis;
  const needsHighVolumeRisk = dailySendCap > safeDailyThreshold;
  const avgPerMailbox = Math.ceil(dailySendCap / activeMailboxBasis);

  if (loading) {
    return (
      <div className="flex justify-center py-12">
        <Loader2 className="h-6 w-6 animate-spin text-emerald-500" />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-zinc-900 dark:text-white">
            24/7 Portfolio Autopilot
          </h1>
          <p className="mt-1 text-sm text-zinc-500 dark:text-zinc-400">
            Automatically pitches your portfolio using your chosen priority order and AI outreach playbook, cycles back for Round 2+ fresh buyer discovery after Round 1 finishes, pauses sold/delisted names, and enforces trademark safety.
          </p>
        </div>
      </div>

      {!autopilotAllowed && (
        <div className="flex flex-col items-start justify-between gap-3 rounded-xl border border-amber-200 bg-amber-50 p-4 sm:flex-row sm:items-center dark:border-amber-500/30 dark:bg-amber-500/10">
          <div className="flex items-start gap-3">
            <EncryptedVaultIcon className="mt-0.5 h-5 w-5 shrink-0" />
            <div>
              <p className="text-sm font-medium text-amber-900 dark:text-amber-300">
                Autopilot is available on Starter ($5/mo) & Pro ($12/mo) plans
              </p>
              <p className="text-xs text-amber-800/80 dark:text-amber-200/75">
                You can configure your defaults now and upgrade when you&apos;re ready for hands-free 24/7 campaigns.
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

      {mailboxCount === 0 && (
        <div className="rounded-xl border border-zinc-200 bg-white px-4 py-3 text-xs text-zinc-600 dark:border-white/10 dark:bg-[#111115] dark:text-zinc-300">
          Autopilot requires at least 1 active sending mailbox.{" "}
          <Link href="/dashboard/mailboxes" className="font-medium text-emerald-500 hover:underline">
            Connect one here →
          </Link>
        </div>
      )}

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

      {/* Queue metrics */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 sm:gap-4">
        <div className="rounded-xl border border-zinc-200 bg-white p-4 dark:border-white/10 dark:bg-[#111115]">
          <p className="text-xs text-zinc-500">Eligible Active</p>
          <p className="mt-1 text-2xl font-bold text-zinc-900 dark:text-white">
            {summary?.totalAvailable ?? 0}
          </p>
        </div>
        <div className="rounded-xl border border-zinc-200 bg-white p-4 dark:border-white/10 dark:bg-[#111115]">
          <p className="text-xs text-zinc-500">Already Processed</p>
          <p className="mt-1 text-2xl font-bold text-emerald-600 dark:text-emerald-400">
            {summary?.processedCount ?? 0}
          </p>
        </div>
        <div className="rounded-xl border border-zinc-200 bg-white p-4 dark:border-white/10 dark:bg-[#111115]">
          <p className="text-xs text-zinc-500">Guard Skipped</p>
          <p className="mt-1 text-2xl font-bold text-amber-600 dark:text-amber-400">
            {summary?.skippedTrademarkCount ?? 0}
          </p>
        </div>
        <div className="rounded-xl border border-zinc-200 bg-white p-4 dark:border-white/10 dark:bg-[#111115]">
          <p className="text-xs text-zinc-500">Remaining Queue</p>
          <p className="mt-1 text-2xl font-bold text-sky-600 dark:text-sky-400">
            {summary?.remainingCount ?? 0}
          </p>
        </div>
      </div>

      {summary?.nextDomain && (
        <div className="flex flex-col items-start gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm sm:flex-row sm:items-center sm:justify-between sm:px-5 sm:py-3.5 dark:border-emerald-500/20 dark:bg-emerald-500/[0.06]">
          <div className="flex min-w-0 items-start gap-2.5 sm:items-center">
            <AutopilotOrbIcon className="mt-0.5 h-5 w-5 shrink-0 sm:mt-0" />
            <span className="break-all text-zinc-700 dark:text-zinc-300">
              Next up in queue:{" "}
              <strong className="text-zinc-900 dark:text-white">{summary.nextDomain.name}</strong>
              {summary.nextDomain.nextRound && summary.nextDomain.nextRound > 1 && (
                <span className="ml-2 rounded border border-sky-500/30 bg-sky-500/10 px-1.5 py-0.5 text-[10px] font-medium text-sky-700 dark:text-sky-400">
                  Round {summary.nextDomain.nextRound}
                </span>
              )}
              {summary.nextDomain.price ? (
                <span className="ml-2 font-medium text-emerald-700 dark:text-emerald-400">
                  {formatCurrency(summary.nextDomain.price)}
                </span>
              ) : null}
            </span>
          </div>
          {summary.nextDomain.expiresAt && (
            <span className="shrink-0 text-xs text-zinc-500 dark:text-zinc-400">
              exp {new Date(summary.nextDomain.expiresAt).toLocaleDateString()}
            </span>
          )}
        </div>
      )}

      <form
        onSubmit={handleSave}
        className="space-y-6 rounded-2xl border border-zinc-200 bg-white p-4 sm:p-6 dark:border-white/10 dark:bg-[#111115]"
      >
        <div className="flex items-center justify-between gap-4 border-b border-zinc-200 pb-4 dark:border-white/10">
          <div>
            <h2 className="text-sm font-semibold text-zinc-900 dark:text-white">
              Enable 24/7 Portfolio Autopilot
            </h2>
            <p className="text-xs text-zinc-500">
              Continuously rotates through your remaining active domains one campaign at a time.
            </p>
          </div>
          <button
            type="button"
            disabled={!autopilotAllowed}
            onClick={() => setEnabled((v) => !v)}
            className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition ${
              enabled ? "bg-emerald-500" : "bg-zinc-300 dark:bg-white/15"
            } disabled:opacity-50`}
          >
            <span
              className={`inline-block h-4 w-4 transform rounded-full bg-white transition ${
                enabled ? "translate-x-6" : "translate-x-1"
              }`}
            />
          </button>
        </div>

        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <div>
            <label className="mb-1.5 block text-xs font-medium text-zinc-500">
              Send Gap (minutes, min 10)
            </label>
            <input
              type="number"
              min={10}
              max={60}
              value={sendGapMinutes}
              onChange={(e) => setSendGapMinutes(Number(e.target.value))}
              className="w-full rounded-lg border border-zinc-200 bg-zinc-50 px-3 py-2 text-base text-zinc-900 focus:border-emerald-500 focus:outline-none sm:text-sm dark:border-white/10 dark:bg-white/5 dark:text-white"
            />
            <p className="mt-1 text-[11px] text-zinc-500">
              Hard 10-min floor + 30–120s random jitter on all campaigns.
            </p>
          </div>
          <div>
            <label className="mb-1.5 block text-xs font-medium text-zinc-500">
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
            <label className="mb-1.5 block text-xs font-medium text-zinc-500">
              Minimum Fit Score (0–95)
            </label>
            <input
              type="number"
              min={0}
              max={95}
              value={minFitScore}
              onChange={(e) => setMinFitScore(Number(e.target.value))}
              className="w-full rounded-lg border border-zinc-200 bg-zinc-50 px-3 py-2 text-base text-zinc-900 focus:border-emerald-500 focus:outline-none sm:text-sm dark:border-white/10 dark:bg-white/5 dark:text-white"
            />
          </div>
          <div>
            <label className="mb-1.5 block text-xs font-medium text-zinc-500">
              Minimum Asking Price ($)
            </label>
            <input
              type="number"
              min={0}
              value={minDomainPrice}
              onChange={(e) => setMinDomainPrice(Number(e.target.value))}
              className="w-full rounded-lg border border-zinc-200 bg-zinc-50 px-3 py-2 text-base text-zinc-900 focus:border-emerald-500 focus:outline-none sm:text-sm dark:border-white/10 dark:bg-white/5 dark:text-white"
            />
          </div>
          <div>
            <label className="mb-1.5 block text-xs font-medium text-zinc-500">
              Follow-Up Delay (days)
            </label>
            <input
              type="number"
              min={1}
              max={30}
              value={followUpDelayDays}
              onChange={(e) => setFollowUpDelayDays(Number(e.target.value))}
              className="w-full rounded-lg border border-zinc-200 bg-zinc-50 px-3 py-2 text-base text-zinc-900 focus:border-emerald-500 focus:outline-none sm:text-sm dark:border-white/10 dark:bg-white/5 dark:text-white"
            />
          </div>
          <div className="flex flex-col justify-end gap-2 pb-1">
            <label className="inline-flex items-center gap-2 text-xs text-zinc-600 dark:text-zinc-300">
              <input
                type="checkbox"
                checked={followUpEnabled}
                onChange={(e) => setFollowUpEnabled(e.target.checked)}
                className="accent-emerald-500"
              />
              Auto-send 1 follow-up if no reply
            </label>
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
          </div>
        </div>

        <div className="grid gap-4 border-t border-zinc-200 pt-5 sm:grid-cols-2 dark:border-white/10">
          <div>
            <label className="mb-1.5 block text-xs font-medium text-zinc-500">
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
            <label className="mb-1.5 block text-xs font-medium text-zinc-500">
              AI Outreach Playbook
            </label>
            <select
              value={outreachStyle}
              onChange={(e) => setOutreachStyle(e.target.value as OutreachStyle)}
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
          <div className="sm:col-span-2">
            <label className="mb-1.5 block text-xs font-medium text-zinc-500">
              Custom AI Instructions (optional)
            </label>
            <textarea
              rows={2}
              maxLength={400}
              value={customInstructions}
              onChange={(e) => setCustomInstructions(e.target.value)}
              placeholder="e.g. Keep the tone casual and founder-to-founder; mention lease-to-own options are available if asked."
              className="w-full rounded-lg border border-zinc-200 bg-zinc-50 px-3 py-2 text-base text-zinc-900 placeholder:text-zinc-500 focus:border-emerald-500 focus:outline-none sm:text-xs dark:border-white/10 dark:bg-white/5 dark:text-white"
            />
          </div>
        </div>

        <div>
          <label className="mb-2 block text-xs font-medium text-zinc-500">
            Discovery Scopes
          </label>
          <div className="flex flex-wrap gap-2">
            {ALL_SCOPES.map((s) => {
              const on = scopes.includes(s.id);
              return (
                <button
                  key={s.id}
                  type="button"
                  title={s.title}
                  onClick={() => toggleScope(s.id)}
                  className={`rounded-full border px-3 py-1 text-xs font-medium transition ${
                    on
                      ? "border-emerald-500/40 bg-emerald-500/15 text-emerald-500 dark:text-emerald-300"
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
          <label className="mb-1.5 block text-xs font-medium text-zinc-500">
            Custom Excluded Patterns (one per line or comma-separated)
          </label>
          <textarea
            rows={3}
            value={exclusionsText}
            onChange={(e) => setExclusionsText(e.target.value)}
            placeholder="mybrand.com, test-keyword"
            className="w-full rounded-lg border border-zinc-200 bg-zinc-50 px-3 py-2 text-base text-zinc-900 placeholder:text-zinc-500 focus:border-emerald-500 focus:outline-none sm:text-xs dark:border-white/10 dark:bg-white/5 dark:text-white"
          />
        </div>

        {needsHighVolumeRisk && (
          <div className="space-y-2 rounded-xl border border-amber-300 bg-amber-50 p-3.5 text-xs leading-relaxed text-amber-900 dark:border-amber-500/40 dark:bg-amber-500/10 dark:text-amber-200">
            <div className="flex items-start gap-2">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
              <p>
                <strong>High-volume risk warning:</strong> With{" "}
                {activeMailboxBasis} active{" "}
                {activeMailboxBasis === 1 ? "mailbox" : "mailboxes"},{" "}
                {dailySendCap} emails/day averages ~{avgPerMailbox}/day per
                mailbox (above the recommended{" "}
                {HIGH_VOLUME_DAILY_CAP_THRESHOLD}/day per mailbox). This
                increases the risk of spam/junk placement, provider rate limits,
                temporary or permanent mailbox suspension, and domain reputation
                damage.
              </p>
            </div>
            <label className="flex cursor-pointer items-start gap-2 font-medium">
              <input
                type="checkbox"
                checked={acceptHighVolumeRisk}
                onChange={(e) => setAcceptHighVolumeRisk(e.target.checked)}
                className="mt-0.5 accent-amber-500"
              />
              <span>
                I understand the risks of sending over{" "}
                {HIGH_VOLUME_DAILY_CAP_THRESHOLD} emails/day per mailbox and
                accept the{" "}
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

        <div className="flex justify-end">
          <button
            type="submit"
            disabled={saving || (needsHighVolumeRisk && !acceptHighVolumeRisk)}
            className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-emerald-500 px-5 py-2.5 text-sm font-semibold text-zinc-950 hover:bg-emerald-400 disabled:opacity-60 sm:w-auto"
          >
            {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
            Save Autopilot Settings
          </button>
        </div>
      </form>
    </div>
  );
}
