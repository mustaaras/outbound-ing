"use client";

import { useState, useEffect, useRef, useCallback, Suspense } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import {
  Play,
  Pause,
  Loader2,
  Send,
  Trash2,
  RotateCcw,
  Check,
  X,
  Download,
  RefreshCw,
  Search,
  ShieldCheck,
  Ban,
  ChevronDown,
  ChevronUp,
  AlertCircle,
} from "lucide-react";
import {
  MailboxGaugeIcon,
  PacingCadenceIcon,
  RadarScopeIcon,
} from "@/components/icons/outbound-icons";
import {
  OUTREACH_STYLES,
  getOutreachStyleMeta,
  type OutreachStyle,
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

interface ProspectJob {
  id: string;
  domainName: string;
  source: string;
  companyName: string;
  fitScore: number;
  status: string;
  targetEmail: string;
  emailVerificationStatus: string;
  emailVerificationReason: string;
  subject: string;
  body: string;
  error: string;
  sentAt: string | null;
}

interface Campaign {
  id: string;
  name: string;
  sellDomain: string | null;
  askingPrice: number | null;
  mode: string;
  outreachStyle?: string;
  customInstructions?: string | null;
  phase: string;
  discoveryRound?: number;
  discoveryExhausted?: boolean;
  status: string;
  createdAt: string;
  totalJobs: number;
  pendingCount: number;
  draftReadyCount: number;
  queuedCount: number;
  sentCount: number;
  followedUpCount: number;
  repliedCount: number;
  bouncedCount: number;
  failedCount: number;
  retryableFailedCount: number;
  skippedCount: number;
  domains: ProspectJob[];
}

interface OutboundEventRow {
  id: string;
  campaignId: string;
  level: string;
  scope: string | null;
  message: string;
  createdAt: string;
}

interface SystemSnapshot {
  worker: { running: boolean; lastMessage: string | null; lastTickAt: string | null };
  llm: { provider: string; model: string } | null;
  mailboxes: Array<{
    id: string;
    fromAddress: string;
    dailyCap: number;
    effectiveDailyCap?: number;
    sentToday?: number;
    isActive: boolean;
  }>;
  maxMailboxes?: number;
  maxPerMailboxDailyCap?: number;
  activeMailboxCount?: number;
  activeMailboxCapacityToday?: number;
  allActiveMailboxesFull?: boolean;
  dailySentToday: number;
  dailyCap: number;
  planDailyCap?: number;
  maxDiscoveryRounds?: number;
  maxCampaignsPerDay?: number | null;
  planId?: string;
  planName?: string;
  nextQuotaResetAt?: string;
  sendGapSeconds?: number;
  imapSync: { lastSummary: string | null; lastSyncAt: string | null; isSyncing: boolean };
}

function formatLocalResumeTime(iso: string): string {
  const target = new Date(iso);
  if (Number.isNaN(target.getTime())) return iso;
  const now = new Date();
  const timeStr = new Intl.DateTimeFormat(undefined, {
    hour: "numeric",
    minute: "2-digit",
    timeZoneName: "short",
  }).format(target);

  const sameDay = (a: Date, b: Date) =>
    a.getFullYear() === b.getFullYear() &&
    a.getMonth() === b.getMonth() &&
    a.getDate() === b.getDate();

  const tomorrow = new Date(now);
  tomorrow.setDate(now.getDate() + 1);

  if (sameDay(target, now)) return `today at ${timeStr}`;
  if (sameDay(target, tomorrow)) return `tomorrow at ${timeStr}`;
  const dateStr = new Intl.DateTimeFormat(undefined, {
    month: "short",
    day: "numeric",
  }).format(target);
  return `${dateStr}, ${timeStr}`;
}

function formatEventMessage(message: string): string {
  return message.replace(/\[\[ts:([^\]]+)\]\]/g, (_m, iso: string) =>
    formatLocalResumeTime(iso)
  );
}

function statusBadge(status: string) {
  const styles: Record<string, string> = {
    running: "bg-emerald-500/15 text-emerald-700 border-emerald-500/30 dark:text-emerald-400",
    completed: "bg-sky-500/15 text-sky-700 border-sky-500/30 dark:text-sky-400",
    paused: "bg-amber-500/15 text-amber-700 border-amber-500/30 dark:text-amber-400",
    sent: "bg-emerald-500/15 text-emerald-700 border-emerald-500/30 dark:text-emerald-400",
    followed_up: "bg-teal-500/15 text-teal-700 border-teal-500/30 dark:text-teal-400",
    replied: "bg-indigo-500/15 text-indigo-700 border-indigo-500/30 dark:text-indigo-400",
    queued: "bg-sky-500/15 text-sky-700 border-sky-500/30 dark:text-sky-400",
    draft_ready: "bg-amber-500/15 text-amber-700 border-amber-500/30 dark:text-amber-400",
    pending: "bg-zinc-500/15 text-zinc-600 border-zinc-500/30 dark:text-zinc-400",
    enriching: "bg-violet-500/15 text-violet-700 border-violet-500/30 dark:text-violet-400",
    sending: "bg-emerald-500/15 text-emerald-700 border-emerald-500/30 dark:text-emerald-300",
    bounced: "bg-red-500/15 text-red-700 border-red-500/30 dark:text-red-400",
    failed: "bg-red-500/15 text-red-700 border-red-500/30 dark:text-red-400",
    skipped: "bg-zinc-500/15 text-zinc-600 border-zinc-500/20 dark:text-zinc-400",
  };
  return (
    <span
      className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[11px] font-medium capitalize ${
        styles[status] || "bg-zinc-500/15 text-zinc-400 border-zinc-500/30"
      }`}
    >
      {status.replace("_", " ")}
    </span>
  );
}

function CampaignsInner() {
  const searchParams = useSearchParams();
  const [campaigns, setCampaigns] = useState<Campaign[]>([]);
  const [events, setEvents] = useState<OutboundEventRow[]>([]);
  const [system, setSystem] = useState<SystemSnapshot | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  // Launch form
  const [seedDomain, setSeedDomain] = useState(searchParams.get("domain") || "");
  const [askingPrice, setAskingPrice] = useState(searchParams.get("price") || "");
  const [mode, setMode] = useState<"autopilot" | "review">("review");
  const [outreachStyle, setOutreachStyle] = useState<OutreachStyle>("direct_owner");
  const [customInstructions, setCustomInstructions] = useState("");
  const [showOptions, setShowOptions] = useState(false);
  const [minFitScore, setMinFitScore] = useState("45");
  const [selectedScopes, setSelectedScopes] = useState<string[]>(
    ALL_SCOPES.map((s) => s.id)
  );
  const [showTerminal, setShowTerminal] = useState(false);
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [jobFilter, setJobFilter] = useState<string>("all");
  const [editingJob, setEditingJob] = useState<ProspectJob | null>(null);
  const [editEmail, setEditEmail] = useState("");
  const [editSubject, setEditSubject] = useState("");
  const [editBody, setEditBody] = useState("");

  const termRef = useRef<HTMLDivElement | null>(null);

  const fetchCampaigns = useCallback(async () => {
    try {
      const res = await fetch("/api/campaigns", { cache: "no-store" });
      if (!res.ok) throw new Error("Failed to load campaigns");
      const data = await res.json();
      setCampaigns(data.campaigns || []);
      setEvents(data.events || []);
      setSystem(data.system || null);
      setError("");
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : "Failed to load");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void fetchCampaigns();
    const interval = setInterval(() => void fetchCampaigns(), 12_000);
    return () => clearInterval(interval);
  }, [fetchCampaigns]);

  // Real-time SSE event stream
  useEffect(() => {
    const es = new EventSource("/api/campaigns/stream");
    es.onmessage = (msg) => {
      try {
        const data = JSON.parse(msg.data);
        if (data.type === "events" && Array.isArray(data.events)) {
          setEvents((prev) => {
            const seen = new Set(prev.map((e) => e.id));
            const merged = [...prev];
            for (const ev of data.events as OutboundEventRow[]) {
              if (!seen.has(ev.id)) merged.push(ev);
            }
            return merged.slice(-120);
          });
          void fetchCampaigns();
        }
      } catch {
        // ignore parse errors
      }
    };
    return () => es.close();
  }, [fetchCampaigns]);

  useEffect(() => {
    if (termRef.current) {
      termRef.current.scrollTop = termRef.current.scrollHeight;
    }
  }, [events.length]);

  async function handleLaunch(e: React.FormEvent) {
    e.preventDefault();
    if (!seedDomain.trim()) return;
    setBusy(true);
    setError("");
    try {
      const res = await fetch("/api/campaigns", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          seedDomain: seedDomain.trim(),
          askingPrice: askingPrice.trim() ? Number(askingPrice) : null,
          mode,
          outreachStyle,
          customInstructions: customInstructions.trim() || null,
          minFitScore: Number(minFitScore) || 45,
          scopes: selectedScopes,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data?.error || "Failed to launch campaign.");
      } else {
        setSeedDomain("");
        setAskingPrice("");
        setCustomInstructions("");
        setExpandedId(data.campaignId);
        await fetchCampaigns();
      }
    } catch {
      setError("Network error while launching campaign.");
    } finally {
      setBusy(false);
    }
  }

  async function patchCampaign(payload: Record<string, unknown>) {
    setError("");
    const res = await fetch("/api/campaigns", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    const data = await res.json();
    if (!res.ok) setError(data?.error || "Action failed");
    await fetchCampaigns();
  }

  async function deleteCampaign(id: string) {
    if (!confirm("Delete this campaign and all its prospect records?")) return;
    const res = await fetch(`/api/campaigns?id=${encodeURIComponent(id)}`, {
      method: "DELETE",
    });
    if (res.ok) {
      if (expandedId === id) setExpandedId(null);
      await fetchCampaigns();
    }
  }

  function exportCsv(camp: Campaign) {
    const headers = ["Domain", "Status", "FitScore", "Source", "Company", "Email", "Verification", "Subject"];
    const rows = camp.domains.map((j) =>
      [
        j.domainName,
        j.status,
        j.fitScore,
        j.source,
        j.companyName,
        j.targetEmail,
        j.emailVerificationStatus,
        j.subject,
      ]
        .map((v) => `"${String(v ?? "").replace(/"/g, '""')}"`)
        .join(",")
    );
    const blob = new Blob([[headers.join(","), ...rows].join("\n")], {
      type: "text/csv",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${camp.sellDomain || "campaign"}-prospects.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  function openEditModal(job: ProspectJob) {
    setEditingJob(job);
    setEditEmail(job.targetEmail);
    setEditSubject(job.subject);
    setEditBody(job.body);
  }

  function toggleScope(id: string) {
    setSelectedScopes((prev) =>
      prev.includes(id)
        ? prev.length > 1
          ? prev.filter((s) => s !== id)
          : prev
        : [...prev, id]
    );
  }

  const activeMailboxes = system?.mailboxes.filter((m) => m.isActive).length || 0;

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-zinc-900 dark:text-white">
            Campaigns
          </h1>
          <p className="mt-1 text-sm text-zinc-500 dark:text-zinc-400">
            Find buyers, verify emails, and send from your mailboxes.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <span className="inline-flex items-center gap-1.5 rounded-full border border-zinc-200 bg-white px-3 py-1 text-xs text-zinc-600 dark:border-white/10 dark:bg-[#111115] dark:text-zinc-300">
            <span
              className={`h-2 w-2 rounded-full ${
                system?.worker.running ? "bg-emerald-500 animate-pulse" : "bg-zinc-400"
              }`}
            />
            {system?.worker.running ? "Worker Live" : "Worker Idle"}
          </span>
          <select
            aria-label="Send pacing interval"
            title="Safe send pacing between emails (+30–120s random jitter)"
            value={Math.max(600, system?.sendGapSeconds ?? 600)}
            onChange={(e) =>
              patchCampaign({
                action: "set_send_gap",
                sendGapSeconds: Number(e.target.value),
              })
            }
            className="rounded-lg border border-zinc-200 bg-white px-2.5 py-1.5 text-xs font-medium text-zinc-700 focus:border-emerald-500 focus:outline-none dark:border-white/10 dark:bg-zinc-900 dark:text-zinc-200"
          >
            <option value={600}>Every 10 min (Standard / Min)</option>
            <option value={900}>Every 15 min</option>
            <option value={1200}>Every 20 min</option>
            <option value={1800}>Every 30 min</option>
            <option value={3600}>Every 60 min</option>
            {system?.sendGapSeconds &&
              system.sendGapSeconds >= 600 &&
              ![600, 900, 1200, 1800, 3600].includes(system.sendGapSeconds) && (
                <option value={system.sendGapSeconds}>
                  Every {Math.round(system.sendGapSeconds / 60)} min
                </option>
              )}
          </select>
          <button
            type="button"
            onClick={() => patchCampaign({ action: "sync_imap" })}
            className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-200 bg-white px-3 py-1.5 text-xs font-medium text-zinc-700 hover:bg-zinc-50 dark:border-white/10 dark:bg-[#111115] dark:text-zinc-200 dark:hover:bg-[#18181f]"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${system?.imapSync.isSyncing ? "animate-spin" : ""}`} />
            Sync Inbox
          </button>
        </div>
      </div>

      {/* Missing mailbox banner */}
      {!loading && activeMailboxes === 0 && (
        <div className="flex flex-col items-start justify-between gap-3 rounded-xl border border-amber-200 bg-amber-50 p-4 sm:flex-row sm:items-center dark:border-amber-500/30 dark:bg-[#1a150b]">
          <div className="flex items-start gap-3">
            <MailboxGaugeIcon className="mt-0.5 h-5 w-5 shrink-0" />
            <div>
              <p className="text-sm font-medium text-amber-900 dark:text-amber-300">
                Connect a sending mailbox to start delivering emails
              </p>
              <p className="text-xs text-amber-800/80 dark:text-amber-200/75">
                Discovery & drafts work right away, and sending begins as soon as you add Gmail, Google Workspace, Spacemail, Namecheap, Zoho, Fastmail, or custom SMTP.
              </p>
            </div>
          </div>
          <Link
            href="/dashboard/mailboxes"
            className="shrink-0 rounded-lg bg-amber-500 px-3.5 py-2 text-xs font-semibold text-zinc-950 hover:bg-amber-400"
          >
            Connect Mailbox
          </Link>
        </div>
      )}

      {/* Daily quota full banner */}
      {!loading &&
        system &&
        system.dailyCap > 0 &&
        system.dailySentToday >= system.dailyCap && (
          <div className="flex flex-col items-start justify-between gap-3 rounded-xl border border-amber-300 bg-amber-50 p-4 sm:flex-row sm:items-center dark:border-amber-500/35 dark:bg-[#1a150b]">
            <div className="flex items-start gap-3">
              <PacingCadenceIcon className="mt-0.5 h-5 w-5 shrink-0" />
              <div>
                <p className="text-sm font-medium text-amber-900 dark:text-amber-300">
                  Daily quota limit is full ({system.dailySentToday} /{" "}
                  {system.dailyCap} sent today)
                </p>
                <p className="text-xs text-amber-800/80 dark:text-amber-200/75">
                  Sending is paused for today and will automatically resume{" "}
                  <strong className="font-semibold">
                    {system.nextQuotaResetAt
                      ? formatLocalResumeTime(system.nextQuotaResetAt)
                      : "at the next daily reset"}
                  </strong>
                  .
                </p>
              </div>
            </div>
            {system.planDailyCap && system.dailyCap < system.planDailyCap ? (
              <Link
                href="/dashboard/autopilot"
                className="shrink-0 rounded-lg bg-amber-500 px-3.5 py-2 text-xs font-semibold text-zinc-950 hover:bg-amber-400"
              >
                Adjust Cap
              </Link>
            ) : system.planId !== "pro" ? (
              <Link
                href="/dashboard/billing"
                className="shrink-0 rounded-lg bg-amber-500 px-3.5 py-2 text-xs font-semibold text-zinc-950 hover:bg-amber-400"
              >
                Upgrade Plan
              </Link>
            ) : null}
          </div>
        )}

      {/* Per-mailbox daily safety limit banner */}
      {!loading &&
        system &&
        !(system.dailyCap > 0 && system.dailySentToday >= system.dailyCap) &&
        system.allActiveMailboxesFull &&
        (() => {
          const activeCount =
            system.activeMailboxCount ??
            system.mailboxes.filter((m) => m.isActive).length;
          const maxMailboxes = system.maxMailboxes ?? 1;
          const perMailboxCap = system.maxPerMailboxDailyCap ?? 120;
          const canAddMore = activeCount < maxMailboxes;
          const hasLowerConfiguredCap = system.mailboxes.some(
            (m) => m.isActive && m.dailyCap < perMailboxCap
          );
          const resumeLabel = system.nextQuotaResetAt
            ? formatLocalResumeTime(system.nextQuotaResetAt)
            : "at the next daily reset";

          return (
            <div className="flex flex-col items-start justify-between gap-3 rounded-xl border border-amber-300 bg-amber-50 p-4 sm:flex-row sm:items-center dark:border-amber-500/35 dark:bg-[#1a150b]">
              <div className="flex items-start gap-3">
                <MailboxGaugeIcon className="mt-0.5 h-5 w-5 shrink-0" />
                <div>
                  <p className="text-sm font-medium text-amber-900 dark:text-amber-300">
                    Mailbox daily limit reached ({system.dailySentToday} /{" "}
                    {system.activeMailboxCapacityToday ?? system.dailySentToday}{" "}
                    sent today)
                  </p>
                  <p className="text-xs text-amber-800/80 dark:text-amber-200/75">
                    {hasLowerConfiguredCap ? (
                      <>
                        Your connected mailbox is currently set to{" "}
                        {system.activeMailboxCapacityToday ?? system.dailySentToday}
                        /day, while your {system.planName || "current"} plan
                        allows up to {perMailboxCap}/day per mailbox
                        {maxMailboxes > 1
                          ? ` (and up to ${maxMailboxes} mailboxes / ${system.planDailyCap ?? system.dailyCap}/day total)`
                          : ""}
                        . Raise your mailbox daily cap under Mailboxes to send
                        more today, or sending will automatically resume{" "}
                        <strong className="font-semibold">{resumeLabel}</strong>
                        .
                      </>
                    ) : canAddMore ? (
                      <>
                        Each mailbox is capped at {perMailboxCap}/day for sender
                        safety and deliverability. Your{" "}
                        {system.planName || "current"} plan supports up to{" "}
                        {maxMailboxes} mailboxes (up to{" "}
                        {system.planDailyCap ?? system.dailyCap}/day total)
                        &mdash; add a {activeCount === 1 ? "second" : "new"}{" "}
                        email address to increase your daily rate today, or
                        sending will automatically resume{" "}
                        <strong className="font-semibold">{resumeLabel}</strong>
                        .
                      </>
                    ) : (
                      <>
                        All connected mailboxes have reached their daily safety
                        limit. Sending is paused for today and will
                        automatically resume{" "}
                        <strong className="font-semibold">{resumeLabel}</strong>
                        .
                      </>
                    )}
                  </p>
                </div>
              </div>
              {hasLowerConfiguredCap ? (
                <Link
                  href="/dashboard/mailboxes"
                  className="shrink-0 rounded-lg bg-amber-500 px-3.5 py-2 text-xs font-semibold text-zinc-950 hover:bg-amber-400"
                >
                  Raise Mailbox Cap
                </Link>
              ) : canAddMore ? (
                <Link
                  href="/dashboard/mailboxes"
                  className="shrink-0 rounded-lg bg-amber-500 px-3.5 py-2 text-xs font-semibold text-zinc-950 hover:bg-amber-400"
                >
                  {activeCount === 1
                    ? "Add Second Mailbox"
                    : "Add Another Mailbox"}
                </Link>
              ) : system.planId !== "pro" ? (
                <Link
                  href="/dashboard/billing"
                  className="shrink-0 rounded-lg bg-amber-500 px-3.5 py-2 text-xs font-semibold text-zinc-950 hover:bg-amber-400"
                >
                  Upgrade Plan
                </Link>
              ) : null}
            </div>
          );
        })()}

      {error && (
        <div className="flex items-center gap-2 rounded-xl border border-red-500/30 bg-red-500/10 px-4 py-3 text-sm text-red-700 dark:text-red-400">
          <AlertCircle className="h-4 w-4 shrink-0" />
          {error}
        </div>
      )}

      {/* Launch form */}
      <form
        onSubmit={handleLaunch}
        className="rounded-2xl border border-zinc-200 bg-white p-4 shadow-xs sm:p-5 dark:border-white/10 dark:bg-[#111115]"
      >
        <div className="mb-3.5 flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between">
          <h2 className="text-sm font-semibold text-zinc-900 dark:text-white">
            New Campaign
          </h2>
          <Link
            href="/dashboard/portfolio"
            className="text-xs font-medium text-zinc-500 hover:text-emerald-600 dark:text-zinc-400 dark:hover:text-emerald-400"
          >
            Or import / sync portfolio →
          </Link>
        </div>
        <div className="grid grid-cols-2 gap-2.5 md:grid-cols-12">
          <input
            type="text"
            required
            value={seedDomain}
            onChange={(e) => setSeedDomain(e.target.value)}
            placeholder="Domain to sell (e.g. cloudpulse.com)"
            className="col-span-2 rounded-lg border border-zinc-200 bg-zinc-50 px-3.5 py-2.5 text-base text-zinc-900 placeholder:text-zinc-500 focus:border-emerald-500 focus:outline-none sm:text-sm md:col-span-5 dark:border-white/10 dark:bg-white/5 dark:text-white"
          />
          <input
            type="number"
            min="0"
            value={askingPrice}
            onChange={(e) => setAskingPrice(e.target.value)}
            placeholder="Asking $ (opt.)"
            className="col-span-1 rounded-lg border border-zinc-200 bg-zinc-50 px-3 py-2.5 text-base text-zinc-900 placeholder:text-zinc-500 focus:border-emerald-500 focus:outline-none sm:text-sm md:col-span-2 dark:border-white/10 dark:bg-white/5 dark:text-white"
          />
          <select
            aria-label="AI Outreach Playbook"
            value={outreachStyle}
            onChange={(e) => setOutreachStyle(e.target.value as OutreachStyle)}
            className="col-span-1 rounded-lg border border-zinc-200 bg-zinc-50 px-3 py-2.5 text-base text-zinc-900 focus:border-emerald-500 focus:outline-none sm:text-sm md:col-span-2 dark:border-white/10 dark:bg-zinc-900 dark:text-white"
          >
            {OUTREACH_STYLES.map((st) => (
              <option key={st.id} value={st.id}>
                {st.badge}
              </option>
            ))}
          </select>
          <button
            type="submit"
            disabled={busy}
            className="col-span-2 inline-flex min-h-[42px] items-center justify-center gap-2 rounded-lg bg-emerald-500 px-4 py-2.5 text-sm font-semibold text-zinc-950 transition hover:bg-emerald-400 disabled:opacity-60 md:col-span-3"
          >
            {busy ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <>
                <Send className="h-4 w-4" />
                Launch Agent
              </>
            )}
          </button>
        </div>

        <div className="mt-3">
          <button
            type="button"
            onClick={() => setShowOptions((v) => !v)}
            className="inline-flex flex-wrap items-center gap-1.5 text-xs text-zinc-500 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-white"
          >
            {showOptions ? (
              <ChevronUp className="h-3.5 w-3.5 shrink-0" />
            ) : (
              <ChevronDown className="h-3.5 w-3.5 shrink-0" />
            )}
            <span className="font-medium">Options</span>
            <span className="text-zinc-400 dark:text-zinc-500">
              · {mode === "review" ? "Review drafts" : "Auto-send"} · {selectedScopes.length}/{ALL_SCOPES.length} scopes · Fit ≥ {minFitScore || 0}
              {customInstructions.trim() ? " · Custom note" : ""}
            </span>
          </button>

          {showOptions && (
            <div className="mt-3 space-y-3 border-t border-zinc-200 pt-3 dark:border-white/10">
              <div className="grid gap-3 sm:grid-cols-12">
                <div className="sm:col-span-4">
                  <label className="mb-1 block text-[11px] font-medium text-zinc-500">
                    Sending Mode
                  </label>
                  <select
                    value={mode}
                    onChange={(e) => setMode(e.target.value as "autopilot" | "review")}
                    className="w-full rounded-lg border border-zinc-200 bg-zinc-50 px-3 py-2 text-base text-zinc-900 focus:border-emerald-500 focus:outline-none sm:text-xs dark:border-white/10 dark:bg-zinc-900 dark:text-white"
                  >
                    <option value="review">Review Drafts First</option>
                    <option value="autopilot">Auto-Send (Autopilot)</option>
                  </select>
                </div>
                <div className="sm:col-span-2">
                  <label className="mb-1 block text-[11px] font-medium text-zinc-500">
                    Min Fit Score
                  </label>
                  <input
                    type="number"
                    min="0"
                    max="95"
                    value={minFitScore}
                    onChange={(e) => setMinFitScore(e.target.value)}
                    className="w-full rounded-lg border border-zinc-200 bg-zinc-50 px-3 py-2 text-base text-zinc-900 focus:border-emerald-500 focus:outline-none sm:text-xs dark:border-white/10 dark:bg-white/5 dark:text-white"
                  />
                </div>
                <div className="sm:col-span-6">
                  <label className="mb-1 block text-[11px] font-medium text-zinc-500">
                    Playbook Style
                  </label>
                  <p className="rounded-lg border border-zinc-200 bg-zinc-50 px-3 py-2 text-xs text-zinc-600 dark:border-white/10 dark:bg-white/[0.02] dark:text-zinc-300">
                    <strong className="text-zinc-900 dark:text-white">
                      {getOutreachStyleMeta(outreachStyle).label}:
                    </strong>{" "}
                    {getOutreachStyleMeta(outreachStyle).description}
                  </p>
                </div>
              </div>

              <div className="no-scrollbar flex items-center gap-1.5 overflow-x-auto pb-1 sm:flex-wrap sm:pb-0">
                <span className="mr-1 shrink-0 text-[11px] font-medium text-zinc-500">Scopes:</span>
                {ALL_SCOPES.map((s) => {
                  const on = selectedScopes.includes(s.id);
                  return (
                    <button
                      key={s.id}
                      type="button"
                      title={s.title}
                      onClick={() => toggleScope(s.id)}
                      className={`shrink-0 rounded-full border px-2.5 py-1 text-[11px] font-medium transition ${
                        on
                          ? "border-zinc-900 bg-zinc-900 text-white dark:border-white/25 dark:bg-white/15 dark:text-white"
                          : "border-zinc-200 text-zinc-400 hover:text-zinc-700 dark:border-white/10 dark:hover:text-zinc-200"
                      }`}
                    >
                      {s.label}
                    </button>
                  );
                })}
              </div>

              <div>
                <label className="mb-1 block text-[11px] font-medium text-zinc-500">
                  Custom AI Instructions (optional)
                </label>
                <textarea
                  rows={2}
                  maxLength={400}
                  value={customInstructions}
                  onChange={(e) => setCustomInstructions(e.target.value)}
                  placeholder="e.g. Mention we also accept payment plans or keep it casual and direct."
                  className="w-full rounded-lg border border-zinc-200 bg-zinc-50 px-3 py-2 text-base text-zinc-900 placeholder:text-zinc-500 focus:border-emerald-500 focus:outline-none sm:text-xs dark:border-white/10 dark:bg-white/5 dark:text-white"
                />
              </div>
            </div>
          )}
        </div>
      </form>

      {/* Live Agent Log (collapsed by default for minimalism) */}
      <div
        className={`overflow-hidden rounded-xl border border-zinc-200 dark:border-white/10 ${
          showTerminal ? "bg-zinc-950" : "bg-white dark:bg-[#111115]"
        }`}
      >
        <button
          type="button"
          onClick={() => setShowTerminal((v) => !v)}
          className={`flex w-full items-center justify-between gap-3 px-4 py-2.5 text-xs font-medium transition ${
            showTerminal
              ? "text-zinc-300 hover:bg-white/5"
              : "text-zinc-600 hover:bg-zinc-50 dark:text-zinc-300 dark:hover:bg-white/5"
          }`}
        >
          <span className="flex min-w-0 items-center gap-2">
            <RadarScopeIcon className="h-4 w-4 shrink-0" />
            <span className="shrink-0">Live Activity ({events.length})</span>
            {!showTerminal && events.length > 0 && (
              <span className="hidden truncate font-normal text-zinc-400 sm:inline dark:text-zinc-500">
                · {formatEventMessage(events[events.length - 1].message)}
              </span>
            )}
          </span>
          {showTerminal ? (
            <ChevronUp className="h-4 w-4 shrink-0" />
          ) : (
            <ChevronDown className="h-4 w-4 shrink-0" />
          )}
        </button>
        {showTerminal && (
          <div
            ref={termRef}
            className="max-h-52 overflow-y-auto border-t border-white/10 p-3 font-mono text-[11px] leading-relaxed"
          >
            {events.length === 0 ? (
              <p className="text-zinc-500">
                Standing by — launch a campaign to stream live discovery, verification & sending logs.
              </p>
            ) : (
              events.map((ev) => (
                <div key={ev.id} className="flex flex-wrap gap-x-2 gap-y-0.5 py-0.5">
                  <span className="shrink-0 text-zinc-600">
                    {new Date(ev.createdAt).toLocaleTimeString()}
                  </span>
                  {ev.scope && (
                    <span className="shrink-0 text-zinc-500">[{ev.scope}]</span>
                  )}
                  <span
                    className={`min-w-0 break-words ${
                      ev.level === "success"
                        ? "text-emerald-400"
                        : ev.level === "warning"
                          ? "text-amber-400"
                          : ev.level === "error"
                            ? "text-red-400"
                            : "text-zinc-300"
                    }`}
                  >
                    {formatEventMessage(ev.message)}
                  </span>
                </div>
              ))
            )}
          </div>
        )}
      </div>

      {/* Campaigns List */}
      {loading ? (
        <div className="flex justify-center py-12">
          <Loader2 className="h-6 w-6 animate-spin text-emerald-500" />
        </div>
      ) : campaigns.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-zinc-300 bg-white p-12 text-center dark:border-white/15 dark:bg-[#111115]">
          <p className="text-sm font-medium text-zinc-700 dark:text-zinc-300">
            No campaigns yet
          </p>
          <p className="mt-1 text-xs text-zinc-500">
            Enter a domain above or sync your Afternic / Spaceship portfolio to get started.
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          {campaigns.map((camp) => {
            const expanded = expandedId === camp.id;
            const visibleJobs =
              jobFilter === "all"
                ? camp.domains
                : camp.domains.filter((j) => j.status === jobFilter);
            return (
              <div
                key={camp.id}
                className="overflow-hidden rounded-2xl border border-zinc-200 bg-white dark:border-white/10 dark:bg-[#111115]"
              >
                <div className="flex flex-col justify-between gap-4 p-4 sm:flex-row sm:items-center sm:p-5">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="text-base font-semibold text-zinc-900 dark:text-white">
                        {camp.sellDomain || camp.name}
                      </h3>
                      {statusBadge(camp.status)}
                      <span className="rounded border border-zinc-200 bg-zinc-50 px-1.5 py-0.5 text-[10px] font-medium uppercase text-zinc-600 dark:border-white/10 dark:bg-white/5 dark:text-zinc-300">
                        {camp.mode}
                      </span>
                      {(camp.discoveryRound || 1) > 1 && (
                        <span className="rounded border border-sky-500/30 bg-sky-500/10 px-1.5 py-0.5 text-[10px] font-medium text-sky-700 dark:text-sky-400">
                          Round {camp.discoveryRound}
                        </span>
                      )}
                      {(camp.phase === "analyzing" || camp.phase === "discovering") && (
                        <span className="inline-flex items-center gap-1 rounded border border-emerald-500/30 bg-emerald-500/10 px-1.5 py-0.5 text-[10px] font-medium text-emerald-700 dark:text-emerald-400">
                          <Loader2 className="h-2.5 w-2.5 animate-spin" />
                          Discovering R{camp.discoveryRound || 1}...
                        </span>
                      )}
                      {camp.outreachStyle && (
                        <span className="rounded border border-zinc-200 bg-zinc-50 px-1.5 py-0.5 text-[10px] font-medium text-zinc-600 dark:border-white/10 dark:bg-white/5 dark:text-zinc-300">
                          {getOutreachStyleMeta(camp.outreachStyle).badge}
                        </span>
                      )}
                      {camp.askingPrice ? (
                        <span className="text-xs font-medium text-emerald-500">
                          ${camp.askingPrice.toLocaleString("en-US")}
                        </span>
                      ) : null}
                    </div>
                    <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-zinc-500 dark:text-zinc-400">
                      <span>{camp.totalJobs} prospects</span>
                      {camp.draftReadyCount > 0 && (
                        <span className="font-medium text-amber-700 dark:text-amber-400">
                          {camp.draftReadyCount} drafts ready
                        </span>
                      )}
                      {camp.queuedCount > 0 && (
                        <span className="text-sky-700 dark:text-sky-400">{camp.queuedCount} queued</span>
                      )}
                      <span className="text-emerald-700 dark:text-emerald-400">
                        {camp.sentCount + camp.followedUpCount} sent
                      </span>
                      {camp.repliedCount > 0 && (
                        <span className="font-medium text-indigo-700 dark:text-indigo-400">
                          {camp.repliedCount} replied
                        </span>
                      )}
                      {camp.bouncedCount > 0 && (
                        <span className="text-red-700 dark:text-red-400">{camp.bouncedCount} bounced</span>
                      )}
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    {camp.draftReadyCount > 0 && (
                      <button
                        type="button"
                        onClick={() =>
                          patchCampaign({
                            campaignId: camp.id,
                            action: "approve_all_drafts",
                          })
                        }
                        className="inline-flex items-center gap-1 rounded-lg bg-amber-500 px-3 py-1.5 text-xs font-semibold text-zinc-950 hover:bg-amber-400"
                      >
                        <Check className="h-3.5 w-3.5" />
                        Approve All ({camp.draftReadyCount})
                      </button>
                    )}
                    {camp.retryableFailedCount > 0 && (
                      <button
                        type="button"
                        onClick={() =>
                          patchCampaign({
                            campaignId: camp.id,
                            action: "retry_failed",
                          })
                        }
                        className="inline-flex items-center gap-1 rounded-lg border border-zinc-200 px-2.5 py-1.5 text-xs font-medium text-zinc-700 hover:bg-zinc-100 dark:border-white/10 dark:text-zinc-300 dark:hover:bg-white/10"
                      >
                        <RotateCcw className="h-3.5 w-3.5" />
                        Retry
                      </button>
                    )}
                    {camp.sellDomain &&
                      camp.phase !== "analyzing" &&
                      camp.phase !== "discovering" &&
                      (camp.discoveryRound || 1) <
                        (system?.maxDiscoveryRounds ?? 5) && (
                        <button
                          type="button"
                          onClick={() =>
                            patchCampaign({
                              campaignId: camp.id,
                              action: "discover_more",
                            })
                          }
                          title="Search deeper pages, wave-2/3 domain variants & fresh keyword angles while excluding previously found businesses"
                          className="inline-flex items-center gap-1 rounded-lg border border-sky-500/30 bg-sky-500/10 px-2.5 py-1.5 text-xs font-medium text-sky-700 hover:bg-sky-500/20 dark:text-sky-400"
                        >
                          <Search className="h-3.5 w-3.5" />
                          Find More (R{(camp.discoveryRound || 1) + 1})
                        </button>
                      )}
                    {camp.status === "running" ? (
                      <button
                        type="button"
                        onClick={() =>
                          patchCampaign({ campaignId: camp.id, status: "paused" })
                        }
                        className="inline-flex items-center gap-1 rounded-lg border border-zinc-200 px-2.5 py-1.5 text-xs font-medium text-zinc-700 hover:bg-zinc-100 dark:border-white/10 dark:text-zinc-300 dark:hover:bg-white/10"
                      >
                        <Pause className="h-3.5 w-3.5" />
                        Pause
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() =>
                          patchCampaign({ campaignId: camp.id, status: "running" })
                        }
                        className="inline-flex items-center gap-1 rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-1.5 text-xs font-medium text-emerald-500 hover:bg-emerald-500/20"
                      >
                        <Play className="h-3.5 w-3.5" />
                        Resume
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => exportCsv(camp)}
                      className="rounded-lg border border-zinc-200 p-1.5 text-zinc-500 hover:bg-zinc-100 dark:border-white/10 dark:hover:bg-white/10"
                      title="Export CSV"
                    >
                      <Download className="h-4 w-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => deleteCampaign(camp.id)}
                      className="rounded-lg border border-zinc-200 p-1.5 text-zinc-500 hover:border-red-500/40 hover:text-red-400 dark:border-white/10"
                      title="Delete campaign"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setExpandedId(expanded ? null : camp.id)}
                      className="rounded-lg border border-zinc-200 px-2.5 py-1.5 text-xs font-medium text-zinc-700 hover:bg-zinc-100 dark:border-white/10 dark:text-zinc-300 dark:hover:bg-white/10"
                    >
                      {expanded ? "Hide" : "Prospects"}
                    </button>
                  </div>
                </div>

                {expanded && (
                  <div className="border-t border-zinc-200 dark:border-white/10">
                    <div className="no-scrollbar flex items-center gap-1.5 overflow-x-auto border-b border-zinc-200 px-4 py-2.5 sm:flex-wrap sm:px-5 dark:border-white/10">
                      {["all", "draft_ready", "queued", "sent", "replied", "bounced", "failed", "skipped"].map(
                        (f) => (
                          <button
                            key={f}
                            type="button"
                            onClick={() => setJobFilter(f)}
                            className={`shrink-0 rounded-md px-2.5 py-1 text-[11px] font-medium capitalize ${
                              jobFilter === f
                                ? "bg-emerald-500/15 text-emerald-500"
                                : "text-zinc-500 hover:bg-zinc-100 dark:hover:bg-white/5"
                            }`}
                          >
                            {f.replace("_", " ")}
                          </button>
                        )
                      )}
                    </div>

                    {/* Mobile prospect cards */}
                    <div className="divide-y divide-zinc-200 md:hidden dark:divide-white/5">
                      {visibleJobs.slice(0, 120).map((job) => (
                        <div key={job.id} className="space-y-2.5 p-4">
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0">
                              <div className="break-all text-sm font-semibold text-zinc-900 dark:text-white">
                                {job.domainName}
                              </div>
                              <div className="mt-0.5 text-[11px] text-zinc-500">
                                {job.source} {job.companyName ? `· ${job.companyName}` : ""}
                              </div>
                            </div>
                            <span className="shrink-0 rounded-md bg-zinc-100 px-2 py-0.5 font-mono text-xs font-semibold text-zinc-700 dark:bg-white/10 dark:text-zinc-300">
                              Fit {job.fitScore}
                            </span>
                          </div>
                          <div className="flex flex-wrap items-center gap-2">
                            {statusBadge(job.status)}
                            {job.targetEmail && (
                              <span className="min-w-0 break-all text-xs text-zinc-700 dark:text-zinc-300">
                                {job.targetEmail}
                              </span>
                            )}
                            {job.emailVerificationStatus && (
                              <span className="text-[10px] text-zinc-500">
                                ({job.emailVerificationStatus})
                              </span>
                            )}
                          </div>
                          {job.error && (
                            <p className="break-words text-[11px] text-red-600 dark:text-red-400">
                              {job.error}
                            </p>
                          )}
                          <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                            {(job.status === "draft_ready" || job.status === "queued") && (
                              <button
                                type="button"
                                onClick={() => openEditModal(job)}
                                className="rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-1.5 text-xs font-medium text-amber-700 dark:text-amber-400"
                              >
                                Review Draft
                              </button>
                            )}
                            {job.targetEmail && (
                              <button
                                type="button"
                                onClick={() =>
                                  patchCampaign({ jobId: job.id, action: "verify_job" })
                                }
                                className="inline-flex items-center gap-1 rounded-lg border border-zinc-200 px-2.5 py-1.5 text-xs text-zinc-600 dark:border-white/10 dark:text-zinc-300"
                              >
                                <ShieldCheck className="h-3.5 w-3.5" />
                                Verify
                              </button>
                            )}
                            {job.status === "failed" && (
                              <button
                                type="button"
                                onClick={() =>
                                  patchCampaign({ jobId: job.id, action: "retry_job" })
                                }
                                className="inline-flex items-center gap-1 rounded-lg border border-zinc-200 px-2.5 py-1.5 text-xs text-zinc-600 dark:border-white/10 dark:text-zinc-300"
                              >
                                <RotateCcw className="h-3.5 w-3.5" />
                                Retry
                              </button>
                            )}
                            {job.targetEmail && job.status !== "bounced" && (
                              <button
                                type="button"
                                onClick={() =>
                                  patchCampaign({ jobId: job.id, action: "mark_bounced" })
                                }
                                className="inline-flex items-center gap-1 rounded-lg border border-zinc-200 px-2.5 py-1.5 text-xs text-red-600 dark:border-white/10 dark:text-red-400"
                              >
                                <Ban className="h-3.5 w-3.5" />
                                Bounce
                              </button>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>

                    {/* Desktop table */}
                    <div className="hidden overflow-x-auto md:block">
                      <table className="w-full text-left text-xs">
                        <thead className="border-b border-zinc-200 text-[11px] uppercase text-zinc-500 dark:border-white/10">
                          <tr>
                            <th className="px-5 py-2.5">Prospect</th>
                            <th className="px-3 py-2.5">Fit</th>
                            <th className="px-3 py-2.5">Email</th>
                            <th className="px-3 py-2.5">Status</th>
                            <th className="px-5 py-2.5 text-right">Actions</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-zinc-200 dark:divide-white/5">
                          {visibleJobs.slice(0, 120).map((job) => (
                            <tr key={job.id} className="hover:bg-zinc-50 dark:hover:bg-white/[0.02]">
                              <td className="px-5 py-2.5">
                                <div className="font-medium text-zinc-900 dark:text-white">
                                  {job.domainName}
                                </div>
                                <div className="text-[11px] text-zinc-500">
                                  {job.source} {job.companyName ? `· ${job.companyName}` : ""}
                                </div>
                              </td>
                              <td className="px-3 py-2.5 font-mono font-semibold text-zinc-700 dark:text-zinc-300">
                                {job.fitScore}
                              </td>
                              <td className="px-3 py-2.5">
                                {job.targetEmail ? (
                                  <div>
                                    <div className="text-zinc-800 dark:text-zinc-200">
                                      {job.targetEmail}
                                    </div>
                                    {job.emailVerificationStatus && (
                                      <span className="text-[10px] text-zinc-500">
                                        {job.emailVerificationStatus}
                                      </span>
                                    )}
                                  </div>
                                ) : (
                                  <span className="text-zinc-500">—</span>
                                )}
                              </td>
                              <td className="px-3 py-2.5">
                                {statusBadge(job.status)}
                                {job.error && (
                                  <p className="mt-0.5 max-w-xs truncate text-[10px] text-zinc-500" title={job.error}>
                                    {job.error}
                                  </p>
                                )}
                              </td>
                              <td className="px-5 py-2.5 text-right">
                                <div className="inline-flex items-center gap-1">
                                  {(job.status === "draft_ready" || job.status === "queued") && (
                                    <button
                                      type="button"
                                      onClick={() => openEditModal(job)}
                                      className="rounded px-2 py-1 text-[11px] font-medium text-amber-700 hover:bg-amber-500/10 dark:text-amber-400"
                                    >
                                      Review
                                    </button>
                                  )}
                                  {job.targetEmail && (
                                    <button
                                      type="button"
                                      onClick={() =>
                                        patchCampaign({ jobId: job.id, action: "verify_job" })
                                      }
                                      className="rounded p-1 text-zinc-500 hover:bg-zinc-100 hover:text-emerald-400 dark:hover:bg-white/10"
                                      title="Re-verify email"
                                    >
                                      <ShieldCheck className="h-3.5 w-3.5" />
                                    </button>
                                  )}
                                  {job.status === "failed" && (
                                    <button
                                      type="button"
                                      onClick={() =>
                                        patchCampaign({ jobId: job.id, action: "retry_job" })
                                      }
                                      className="rounded p-1 text-zinc-500 hover:bg-zinc-100 hover:text-sky-400 dark:hover:bg-white/10"
                                      title="Retry"
                                    >
                                      <RotateCcw className="h-3.5 w-3.5" />
                                    </button>
                                  )}
                                  {job.targetEmail && job.status !== "bounced" && (
                                    <button
                                      type="button"
                                      onClick={() =>
                                        patchCampaign({ jobId: job.id, action: "mark_bounced" })
                                      }
                                      className="rounded p-1 text-zinc-500 hover:bg-zinc-100 hover:text-red-400 dark:hover:bg-white/10"
                                      title="Mark bounced & suppress"
                                    >
                                      <Ban className="h-3.5 w-3.5" />
                                    </button>
                                  )}
                                </div>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* Draft Review Modal */}
      {editingJob && (
        <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-black/60 p-4 backdrop-blur-xs sm:items-center">
          <div className="my-auto max-h-[90dvh] w-full max-w-xl overflow-y-auto rounded-2xl border border-zinc-200 bg-white p-4 shadow-2xl sm:p-6 dark:border-white/10 dark:bg-[#0f0f13]">
            <div className="flex items-center justify-between gap-2">
              <h3 className="truncate text-base font-semibold text-zinc-900 dark:text-white">
                Review Draft — {editingJob.domainName}
              </h3>
              <button
                type="button"
                onClick={() => setEditingJob(null)}
                className="shrink-0 rounded-lg p-1 text-zinc-500 hover:bg-zinc-100 hover:text-zinc-900 dark:text-zinc-400 dark:hover:bg-white/10 dark:hover:text-white"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="mt-4 space-y-3">
              <div>
                <label className="mb-1 block text-xs font-medium text-zinc-600 dark:text-zinc-400">Recipient</label>
                <input
                  value={editEmail}
                  onChange={(e) => setEditEmail(e.target.value)}
                  className="w-full rounded-lg border border-zinc-200 bg-zinc-50 px-3 py-2 text-base text-zinc-900 focus:border-emerald-500 focus:outline-none sm:text-sm dark:border-white/10 dark:bg-white/5 dark:text-white"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-zinc-600 dark:text-zinc-400">Subject</label>
                <input
                  value={editSubject}
                  onChange={(e) => setEditSubject(e.target.value)}
                  className="w-full rounded-lg border border-zinc-200 bg-zinc-50 px-3 py-2 text-base text-zinc-900 focus:border-emerald-500 focus:outline-none sm:text-sm dark:border-white/10 dark:bg-white/5 dark:text-white"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-zinc-600 dark:text-zinc-400">Body</label>
                <textarea
                  rows={8}
                  value={editBody}
                  onChange={(e) => setEditBody(e.target.value)}
                  className="w-full rounded-lg border border-zinc-200 bg-zinc-50 px-3 py-2 text-base text-zinc-900 focus:border-emerald-500 focus:outline-none sm:text-sm dark:border-white/10 dark:bg-white/5 dark:text-white"
                />
              </div>
            </div>
            <div className="mt-5 flex flex-wrap justify-end gap-2">
              <button
                type="button"
                onClick={async () => {
                  await patchCampaign({ jobId: editingJob.id, action: "skip_job" });
                  setEditingJob(null);
                }}
                className="rounded-lg border border-zinc-200 px-4 py-2 text-xs font-medium text-zinc-700 hover:bg-zinc-100 dark:border-white/10 dark:text-zinc-300 dark:hover:bg-white/5"
              >
                Skip
              </button>
              <button
                type="button"
                onClick={async () => {
                  await patchCampaign({
                    jobId: editingJob.id,
                    action: "approve_job",
                    targetEmail: editEmail,
                    subject: editSubject,
                    body: editBody,
                  });
                  setEditingJob(null);
                }}
                className="rounded-lg bg-emerald-500 px-4 py-2 text-xs font-semibold text-zinc-950 hover:bg-emerald-400"
              >
                Approve & Queue Send
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default function CampaignsPage() {
  return (
    <Suspense
      fallback={
        <div className="flex justify-center py-12">
          <Loader2 className="h-6 w-6 animate-spin text-emerald-500" />
        </div>
      }
    >
      <CampaignsInner />
    </Suspense>
  );
}
