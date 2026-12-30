"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  AlertCircle,
  CheckCircle2,
  Loader2,
  Pause,
  Play,
  Plus,
  RefreshCw,
  Search,
  Send,
  Trash2,
  Zap,
} from "lucide-react";
import type { AdminSupportTicket } from "@/lib/support-admin";
import {
  AdminConsoleIcon,
  AutopilotOrbIcon,
  EncryptedVaultIcon,
  MailboxGaugeIcon,
  OutboundTrackIcon,
  PortfolioSyncIcon,
  RadarScopeIcon,
  SupportDeskIcon,
} from "@/components/icons/outbound-icons";

interface AdminData {
  kpis: {
    totalUsers: number;
    planBreakdown: { free: number; starter: number; pro: number };
    estimatedMrr: number;
    totalDomains: number;
    totalMailboxes: number;
    activeMailboxes: number;
    totalCampaigns: number;
    runningCampaigns: number;
    autopilotActiveCount: number;
    sentTodayTotal: number;
    allTimeSent: number;
    allTimeReplied: number;
    allTimeBounced: number;
    replyRate: number;
    bounceRate: number;
    totalOptOuts: number;
    digestOptedInCount: number;
    totalSupportTickets?: number;
    openSupportTickets?: number;
    unreadSupportTickets?: number;
  };
  health: {
    dbOk: boolean;
    worker: {
      running: boolean;
      disabled: boolean;
      isTickInFlight: boolean;
      lastTickAt: string | null;
      lastResult: string | null;
      lastMessage: string | null;
      intervalMs: number;
    };
    nextQuotaResetAt: string;
    stripe: {
      keyConfigured: boolean;
      pricesConfigured: boolean;
      webhookConfigured: boolean;
    };
    brevoConfigured: boolean;
    llm: { provider: string; model: string } | null;
    llmStats: { calls?: number; fallbacks?: number; failures?: number } | null;
    googleOAuthConfigured: boolean;
    turnstileEnabled: boolean;
    verifier: { mode?: string; provider?: string } | null;
  };
  users: Array<{
    id: string;
    email: string;
    name: string | null;
    planTier: string;
    effectivePlan: string;
    effectivePlanName: string;
    isAdmin: boolean;
    subscriptionStatus: string | null;
    hasStripeCustomer: boolean;
    hasStripeSubscription: boolean;
    currentPeriodEnd: string | null;
    createdAt: string;
    domainsCount: number;
    mailboxesCount: number;
    activeMailboxesCount: number;
    campaignsCount: number;
    runningCampaignsCount: number;
    autopilotEnabled: boolean;
    sentToday: number;
    totalSent: number;
    totalReplied: number;
    totalBounced: number;
  }>;
  events: Array<{
    id: string;
    campaignId: string;
    level: string;
    scope: string | null;
    message: string;
    createdAt: string;
    userEmail: string;
    sellDomain: string;
  }>;
  optOuts: Array<{
    id: string;
    email: string;
    reason: string | null;
    userId: string | null;
    createdAt: string;
  }>;
}

type Tab = "overview" | "support" | "users" | "events" | "suppression";

function supportStatusPill(status: string): string {
  if (status === "answered") {
    return "border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-400";
  }
  if (status === "closed") {
    return "border-zinc-300 bg-zinc-100 text-zinc-600 dark:border-white/10 dark:bg-white/5 dark:text-zinc-400";
  }
  return "border-amber-500/30 bg-amber-500/10 text-amber-700 dark:text-amber-400";
}

function formatLocalTimestamp(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return new Intl.DateTimeFormat(undefined, {
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
    timeZoneName: "short",
  }).format(d);
}

function formatEventMessage(message: string): string {
  return message.replace(/\[\[ts:([^\]]+)\]\]/g, (_m, iso: string) =>
    formatLocalTimestamp(iso)
  );
}

function HealthBadge({ ok, label }: { ok: boolean; label?: string }) {
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-medium ${
        ok
          ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-400"
          : "border-zinc-300 bg-zinc-100 text-zinc-600 dark:border-white/10 dark:bg-white/5 dark:text-zinc-400"
      }`}
    >
      <span
        className={`h-1.5 w-1.5 rounded-full ${
          ok ? "bg-emerald-500" : "bg-zinc-400"
        }`}
      />
      {label ?? (ok ? "Ready" : "Off")}
    </span>
  );
}

export function AdminPortalClient({
  adminEmail,
  adminId,
  initialSupportTickets = [],
  initialSupportError = null,
}: {
  adminEmail: string;
  adminId: string;
  initialSupportTickets?: AdminSupportTicket[];
  initialSupportError?: string | null;
}) {
  const [tab, setTab] = useState<Tab>("overview");
  const [data, setData] = useState<AdminData | null>(null);
  const [loading, setLoading] = useState(true);
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ type: "ok" | "err"; text: string } | null>(
    null
  );

  // Filters
  const [userSearch, setUserSearch] = useState("");
  const [planFilter, setPlanFilter] = useState("all");
  const [eventLevel, setEventLevel] = useState("all");

  // Global suppression form
  const [optOutEmail, setOptOutEmail] = useState("");
  const [optOutReason, setOptOutReason] = useState("");

  // Support Desk state
  const [supportTickets, setSupportTickets] = useState<AdminSupportTicket[]>(
    initialSupportTickets
  );
  const [supportError, setSupportError] = useState<string | null>(
    initialSupportError
  );
  const [supportFilter, setSupportFilter] = useState<
    "all" | "unread" | "open" | "answered" | "closed"
  >("all");
  const [supportSearch, setSupportSearch] = useState("");
  const [selectedTicketId, setSelectedTicketId] = useState<string | null>(
    initialSupportTickets[0]?.id ?? null
  );
  const [adminReplyBody, setAdminReplyBody] = useState("");
  const [closeAfterReply, setCloseAfterReply] = useState(false);
  const [sendingSupportReply, setSendingSupportReply] = useState(false);
  const [updatingTicketStatus, setUpdatingTicketStatus] = useState(false);
  const initialSupportTicketRef = useRef<string | null>(null);
  const appliedSupportParamRef = useRef(false);

  const markAdminTicketRead = useCallback(async (ticketId: string) => {
    try {
      const res = await fetch("/api/admin/support", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ticketId, action: "mark_read" }),
      });
      if (!res.ok) return;
      setSupportTickets((prev) =>
        prev.map((t) =>
          t.id === ticketId ? { ...t, adminHasUnread: false } : t
        )
      );
    } catch {
      // Non-critical background sync
    }
  }, []);

  const load = useCallback(async () => {
    try {
      const [adminRes, supportFetchResult] = await Promise.all([
        fetch("/api/admin", { cache: "no-store" }),
        fetch("/api/admin/support", { cache: "no-store" }).then(
          (res) => ({ ok: true as const, res }),
          (err: unknown) => ({ ok: false as const, err })
        ),
      ]);
      if (!adminRes.ok) {
        const body = await adminRes.json().catch(() => ({}));
        throw new Error(body?.error || "Failed to load admin portal");
      }
      setData(await adminRes.json());

      if (!supportFetchResult.ok) {
        const msg =
          supportFetchResult.err instanceof Error
            ? supportFetchResult.err.message
            : "Network error";
        setSupportError(`Failed to load support tickets: ${msg}`);
      } else if (supportFetchResult.res.ok) {
        const supportData = await supportFetchResult.res.json();
        const rows: AdminSupportTicket[] = supportData.tickets || [];
        setSupportTickets(rows);
        setSupportError(null);
        if (!appliedSupportParamRef.current) {
          appliedSupportParamRef.current = true;
          const targetId = initialSupportTicketRef.current;
          if (targetId && rows.some((t) => t.id === targetId)) {
            setSelectedTicketId(targetId);
            const match = rows.find((t) => t.id === targetId);
            if (match?.adminHasUnread) void markAdminTicketRead(match.id);
          } else {
            setSelectedTicketId((prev) =>
              prev && rows.some((t) => t.id === prev)
                ? prev
                : (rows[0]?.id ?? null)
            );
          }
        } else {
          setSelectedTicketId((prev) =>
            prev && rows.some((t) => t.id === prev)
              ? prev
              : (rows[0]?.id ?? null)
          );
        }
      } else {
        const body = await supportFetchResult.res.json().catch(() => ({}));
        setSupportError(
          `Failed to load support tickets (HTTP ${supportFetchResult.res.status}): ${body?.error || "Unknown error"}`
        );
      }
    } catch (err: unknown) {
      setNotice({
        type: "err",
        text: err instanceof Error ? err.message : "Failed to load",
      });
    } finally {
      setLoading(false);
    }
  }, [markAdminTicketRead]);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const paramTab = params.get("tab");
    const paramTicket = params.get("ticket");
    if (paramTicket) initialSupportTicketRef.current = paramTicket;
    if (
      paramTab === "support" ||
      paramTab === "users" ||
      paramTab === "events" ||
      paramTab === "suppression"
    ) {
      setTab(paramTab);
    }
    void load();
  }, [load]);

  async function handleAdminSendReply(e?: React.FormEvent) {
    if (e) e.preventDefault();
    if (!selectedTicketId || !adminReplyBody.trim()) return;
    setSendingSupportReply(true);
    setNotice(null);
    try {
      const res = await fetch("/api/admin/support", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ticketId: selectedTicketId,
          body: adminReplyBody,
          closeAfterReply,
        }),
      });
      const resData = await res.json().catch(() => ({}));
      if (!res.ok) {
        setNotice({
          type: "err",
          text: resData?.error || "Failed to send reply.",
        });
        return;
      }
      const updated: AdminSupportTicket = resData.ticket;
      setSupportTickets((prev) => [
        updated,
        ...prev.filter((t) => t.id !== updated.id),
      ]);
      setAdminReplyBody("");
      setCloseAfterReply(false);
      setNotice({
        type: "ok",
        text: resData.emailSent
          ? `Reply saved to #${updated.shortId} and emailed to ${updated.user.email}.`
          : `Reply saved to #${updated.shortId} (email notification skipped: ${resData.emailSkippedReason || "not configured"}).`,
      });
    } catch {
      setNotice({ type: "err", text: "Network error sending reply." });
    } finally {
      setSendingSupportReply(false);
    }
  }

  async function handleAdminTicketStatus(
    ticketId: string,
    status: "open" | "answered" | "closed"
  ) {
    setUpdatingTicketStatus(true);
    setNotice(null);
    try {
      const res = await fetch("/api/admin/support", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ticketId, action: "set_status", status }),
      });
      const resData = await res.json().catch(() => ({}));
      if (!res.ok) {
        setNotice({
          type: "err",
          text: resData?.error || "Could not update status.",
        });
        return;
      }
      const updated: AdminSupportTicket = resData.ticket;
      setSupportTickets((prev) =>
        prev.map((t) => (t.id === updated.id ? updated : t))
      );
      setNotice({
        type: "ok",
        text: `Ticket #${updated.shortId} marked as ${status}.`,
      });
    } catch {
      setNotice({ type: "err", text: "Network error updating ticket." });
    } finally {
      setUpdatingTicketStatus(false);
    }
  }

  async function runAction(
    key: string,
    payload: Record<string, unknown>
  ): Promise<boolean> {
    setBusyAction(key);
    setNotice(null);
    try {
      const res = await fetch("/api/admin", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const resData = await res.json().catch(() => ({}));
      if (!res.ok) {
        setNotice({ type: "err", text: resData?.error || "Action failed." });
        return false;
      }
      setNotice({ type: "ok", text: resData?.message || "Done." });
      await load();
      return true;
    } catch {
      setNotice({ type: "err", text: "Network error." });
      return false;
    } finally {
      setBusyAction(null);
    }
  }

  if (loading) {
    return (
      <div className="flex justify-center py-16">
        <Loader2 className="h-6 w-6 animate-spin text-emerald-500" />
      </div>
    );
  }

  if (!data) {
    return (
      <div className="rounded-2xl border border-red-500/30 bg-white p-6 text-sm text-red-700 dark:bg-[#111115] dark:text-red-400">
        {notice?.text || "Unable to load Admin Portal."}
      </div>
    );
  }

  const filteredUsers = data.users.filter((u) => {
    const q = userSearch.trim().toLowerCase();
    const matchQ =
      !q ||
      u.email.toLowerCase().includes(q) ||
      (u.name || "").toLowerCase().includes(q);
    const matchPlan = planFilter === "all" || u.effectivePlan === planFilter;
    return matchQ && matchPlan;
  });

  const filteredEvents = data.events.filter(
    (e) => eventLevel === "all" || e.level === eventLevel
  );

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div className="flex items-start gap-3">
          <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-zinc-200 bg-white dark:border-white/10 dark:bg-[#111115]">
            <AdminConsoleIcon className="h-6 w-6" />
          </span>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-2xl font-bold tracking-tight text-zinc-900 dark:text-white">
                Admin Portal
              </h1>
              <span className="rounded-full border border-amber-500/30 bg-amber-500/10 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-amber-700 dark:text-amber-400">
                Owner Only
              </span>
            </div>
            <p className="mt-0.5 text-xs text-zinc-500 dark:text-zinc-400">
              Signed in as {adminEmail} · Platform controls, users, health &amp; global safety.
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => void load()}
          className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-zinc-200 bg-white px-3.5 py-2 text-xs font-medium text-zinc-700 hover:bg-zinc-50 dark:border-white/10 dark:bg-[#111115] dark:text-zinc-200 dark:hover:bg-[#18181f]"
        >
          <RefreshCw className="h-3.5 w-3.5" />
          Refresh
        </button>
      </div>

      {notice && (
        <div
          className={`flex items-center gap-2 rounded-xl border px-4 py-3 text-sm ${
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
          <span>{notice.text}</span>
        </div>
      )}

      {/* Tabs */}
      <div className="no-scrollbar flex items-center gap-1.5 overflow-x-auto border-b border-zinc-200 pb-2 dark:border-white/10">
        {(
          [
            { id: "overview", label: "Overview & Health" },
            {
              id: "support",
              label: `Support (${supportTickets.length})`,
              badge: supportTickets.filter((t) => t.adminHasUnread).length,
            },
            { id: "users", label: `Users (${data.kpis.totalUsers})` },
            { id: "events", label: `Activity & Errors (${data.events.length})` },
            { id: "suppression", label: `Global Suppression (${data.kpis.totalOptOuts})` },
          ] as Array<{ id: Tab; label: string; badge?: number }>
        ).map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setTab(t.id)}
            className={`inline-flex shrink-0 items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-medium transition ${
              tab === t.id
                ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-400"
                : "text-zinc-600 hover:bg-zinc-100 dark:text-zinc-400 dark:hover:bg-white/5"
            }`}
          >
            <span>{t.label}</span>
            {t.badge && t.badge > 0 ? (
              <span className="rounded-full bg-emerald-500 px-1.5 py-0.5 text-[10px] font-bold leading-none text-zinc-950">
                {t.badge}
              </span>
            ) : null}
          </button>
        ))}
      </div>

      {/* OVERVIEW TAB */}
      {tab === "overview" && (
        <div className="space-y-6">
          <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
            <div className="rounded-2xl border border-zinc-200 bg-white p-4 dark:border-white/10 dark:bg-[#111115]">
              <p className="text-xs text-zinc-500">Total Users &amp; MRR</p>
              <p className="mt-1 text-2xl font-bold text-zinc-900 dark:text-white">
                {data.kpis.totalUsers}
                <span className="ml-2 text-sm font-semibold text-emerald-600 dark:text-emerald-400">
                  ${data.kpis.estimatedMrr}/mo
                </span>
              </p>
              <p className="mt-1 text-[11px] text-zinc-500">
                Free {data.kpis.planBreakdown.free} · Starter{" "}
                {data.kpis.planBreakdown.starter} · Pro{" "}
                {data.kpis.planBreakdown.pro}
              </p>
            </div>

            <div className="rounded-2xl border border-zinc-200 bg-white p-4 dark:border-white/10 dark:bg-[#111115]">
              <div className="flex items-center justify-between">
                <p className="text-xs text-zinc-500">Emails Sent</p>
                <OutboundTrackIcon className="h-4 w-4 opacity-80" />
              </div>
              <p className="mt-1 text-2xl font-bold text-zinc-900 dark:text-white">
                {data.kpis.allTimeSent.toLocaleString()}
              </p>
              <p className="mt-1 text-[11px] text-zinc-500">
                {data.kpis.sentTodayTotal} today · {data.kpis.replyRate}% reply ·{" "}
                {data.kpis.bounceRate}% bounce
              </p>
            </div>

            <div className="rounded-2xl border border-zinc-200 bg-white p-4 dark:border-white/10 dark:bg-[#111115]">
              <div className="flex items-center justify-between">
                <p className="text-xs text-zinc-500">Campaigns &amp; Autopilot</p>
                <AutopilotOrbIcon className="h-4 w-4 opacity-80" />
              </div>
              <p className="mt-1 text-2xl font-bold text-zinc-900 dark:text-white">
                {data.kpis.runningCampaigns}
                <span className="ml-1 text-sm font-normal text-zinc-500">
                  / {data.kpis.totalCampaigns}
                </span>
              </p>
              <p className="mt-1 text-[11px] text-zinc-500">
                {data.kpis.autopilotActiveCount} user(s) on Autopilot
              </p>
            </div>

            <div className="rounded-2xl border border-zinc-200 bg-white p-4 dark:border-white/10 dark:bg-[#111115]">
              <div className="flex items-center justify-between">
                <p className="text-xs text-zinc-500">Mailboxes &amp; Domains</p>
                <PortfolioSyncIcon className="h-4 w-4 opacity-80" />
              </div>
              <p className="mt-1 text-2xl font-bold text-zinc-900 dark:text-white">
                {data.kpis.activeMailboxes}
                <span className="ml-1 text-sm font-normal text-zinc-500">
                  / {data.kpis.totalMailboxes} MB
                </span>
              </p>
              <p className="mt-1 text-[11px] text-zinc-500">
                {data.kpis.totalDomains.toLocaleString()} portfolio domains
              </p>
            </div>
          </div>

          {/* Worker Control */}
          <div className="rounded-2xl border border-zinc-200 bg-white p-5 dark:border-white/10 dark:bg-[#111115]">
            <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
              <div className="flex items-start gap-3">
                <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-zinc-200 bg-zinc-50 dark:border-white/10 dark:bg-white/[0.04]">
                  <RadarScopeIcon className="h-5 w-5" />
                </span>
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="text-sm font-semibold text-zinc-900 dark:text-white">
                      Background Outbound Worker
                    </h2>
                    <HealthBadge
                      ok={data.health.worker.running}
                      label={
                        data.health.worker.disabled
                          ? "Disabled (env)"
                          : data.health.worker.running
                            ? data.health.worker.isTickInFlight
                              ? "Ticking"
                              : "Running"
                            : "Paused"
                      }
                    />
                  </div>
                  <p className="mt-1 text-xs text-zinc-500 dark:text-zinc-400">
                    {data.health.worker.lastMessage || "No tick recorded yet."}
                    {data.health.worker.lastTickAt
                      ? ` · Last tick ${formatLocalTimestamp(data.health.worker.lastTickAt)}`
                      : ""}
                  </p>
                  <p className="mt-0.5 text-[11px] text-zinc-500">
                    Next daily quota reset:{" "}
                    {formatLocalTimestamp(data.health.nextQuotaResetAt)}
                  </p>
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={
                    busyAction !== null || data.health.worker.disabled
                  }
                  onClick={() =>
                    void runAction("worker_trigger", { action: "worker_trigger" })
                  }
                  className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-500 px-3 py-1.5 text-xs font-semibold text-zinc-950 hover:bg-emerald-400 disabled:opacity-50"
                >
                  <Zap className="h-3.5 w-3.5" />
                  Trigger Tick
                </button>
                {data.health.worker.running ? (
                  <button
                    type="button"
                    disabled={busyAction !== null}
                    onClick={() =>
                      void runAction("worker_pause", { action: "worker_pause" })
                    }
                    className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-200 px-3 py-1.5 text-xs font-medium text-zinc-700 hover:bg-zinc-50 disabled:opacity-50 dark:border-white/10 dark:text-zinc-200 dark:hover:bg-white/5"
                  >
                    <Pause className="h-3.5 w-3.5" />
                    Pause
                  </button>
                ) : (
                  <button
                    type="button"
                    disabled={
                      busyAction !== null || data.health.worker.disabled
                    }
                    onClick={() =>
                      void runAction("worker_resume", { action: "worker_resume" })
                    }
                    className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-3 py-1.5 text-xs font-medium text-emerald-700 hover:bg-emerald-500/20 disabled:opacity-50 dark:text-emerald-400"
                  >
                    <Play className="h-3.5 w-3.5" />
                    Resume
                  </button>
                )}
              </div>
            </div>
          </div>

          {/* Weekly Campaign Dispatch */}
          <div className="rounded-2xl border border-zinc-200 bg-white p-5 dark:border-white/10 dark:bg-[#111115]">
            <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
              <div className="flex items-start gap-3">
                <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-zinc-200 bg-zinc-50 dark:border-white/10 dark:bg-white/[0.04]">
                  <OutboundTrackIcon className="h-5 w-5" />
                </span>
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="text-sm font-semibold text-zinc-900 dark:text-white">
                      Weekly Campaign Dispatch
                    </h2>
                    <HealthBadge
                      ok={data.health.brevoConfigured}
                      label={data.health.brevoConfigured ? "Brevo Ready" : "Brevo Off"}
                    />
                  </div>
                  <p className="mt-1 text-xs text-zinc-500 dark:text-zinc-400">
                    Sends every Monday (07:00–12:00 UTC) via the worker ·{" "}
                    <strong className="text-zinc-800 dark:text-zinc-200">
                      {data.kpis.digestOptedInCount}
                    </strong>{" "}
                    user(s) opted in.
                  </p>
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={busyAction !== null || !data.health.brevoConfigured}
                  onClick={() =>
                    void runAction("send_test_digest", {
                      action: "send_test_digest",
                    })
                  }
                  className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-200 px-3 py-1.5 text-xs font-medium text-zinc-700 hover:bg-zinc-50 disabled:opacity-50 dark:border-white/10 dark:text-zinc-200 dark:hover:bg-white/5"
                >
                  Send Test to Me
                </button>
                <button
                  type="button"
                  disabled={busyAction !== null || !data.health.brevoConfigured}
                  onClick={() => {
                    if (
                      !confirm(
                        "Send the Weekly Campaign Dispatch to all due opted-in users right now?"
                      )
                    ) {
                      return;
                    }
                    void runAction("run_weekly_digest", {
                      action: "run_weekly_digest",
                    });
                  }}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-500 px-3 py-1.5 text-xs font-semibold text-zinc-950 hover:bg-emerald-400 disabled:opacity-50"
                >
                  Run Weekly Dispatch
                </button>
              </div>
            </div>
          </div>

          {/* Support Desk */}
          <div className="rounded-2xl border border-zinc-200 bg-white p-5 dark:border-white/10 dark:bg-[#111115]">
            <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
              <div className="flex items-start gap-3">
                <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-zinc-200 bg-zinc-50 dark:border-white/10 dark:bg-white/[0.04]">
                  <SupportDeskIcon className="h-5 w-5" />
                </span>
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="text-sm font-semibold text-zinc-900 dark:text-white">
                      Support Desk
                    </h2>
                    {supportTickets.filter((t) => t.adminHasUnread).length > 0 ? (
                      <span className="inline-flex items-center gap-1 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2 py-0.5 text-[11px] font-medium text-emerald-700 dark:text-emerald-400">
                        <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
                        {supportTickets.filter((t) => t.adminHasUnread).length} unread
                      </span>
                    ) : (
                      <HealthBadge
                        ok={!supportError}
                        label={supportError ? "Error" : "Up to date"}
                      />
                    )}
                  </div>
                  <p className="mt-1 text-xs text-zinc-500 dark:text-zinc-400">
                    {supportTickets.length} total ticket
                    {supportTickets.length === 1 ? "" : "s"} ·{" "}
                    {
                      supportTickets.filter(
                        (t) => t.status === "open" || t.status === "answered"
                      ).length
                    }{" "}
                    open/answered ·{" "}
                    {supportTickets.filter((t) => t.status === "closed").length}{" "}
                    closed
                    {supportTickets.filter((t) => t.adminHasUnread).length > 0
                      ? ` · ${supportTickets.filter((t) => t.adminHasUnread).length} awaiting reply`
                      : ""}
                  </p>
                  {supportError && (
                    <p className="mt-1 text-xs font-medium text-red-600 dark:text-red-400">
                      {supportError}
                    </p>
                  )}
                </div>
              </div>
              <button
                type="button"
                onClick={() => setTab("support")}
                className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-lg border border-zinc-200 px-3 py-1.5 text-xs font-medium text-zinc-700 hover:bg-zinc-50 dark:border-white/10 dark:text-zinc-200 dark:hover:bg-white/5"
              >
                Open Support Inbox
              </button>
            </div>
          </div>

          {/* System Readiness */}
          <div className="rounded-2xl border border-zinc-200 bg-white p-5 dark:border-white/10 dark:bg-[#111115]">
            <div className="mb-4 flex items-center gap-2">
              <EncryptedVaultIcon className="h-5 w-5" />
              <h2 className="text-sm font-semibold text-zinc-900 dark:text-white">
                System &amp; Integration Health
              </h2>
            </div>
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {[
                { label: "PostgreSQL Database", ok: data.health.dbOk },
                {
                  label: "Stripe Secret Key",
                  ok: data.health.stripe.keyConfigured,
                },
                {
                  label: "Stripe Price IDs",
                  ok: data.health.stripe.pricesConfigured,
                },
                {
                  label: "Stripe Webhook Secret",
                  ok: data.health.stripe.webhookConfigured,
                },
                { label: "Brevo SMTP Email", ok: data.health.brevoConfigured },
                {
                  label: "Google OAuth",
                  ok: data.health.googleOAuthConfigured,
                },
                {
                  label: "Cloudflare Turnstile",
                  ok: data.health.turnstileEnabled,
                },
                {
                  label: data.health.llm
                    ? `LLM: ${data.health.llm.provider} (${data.health.llm.model})`
                    : "LLM Provider",
                  ok: Boolean(data.health.llm),
                },
                {
                  label: data.health.verifier?.provider
                    ? `Verifier: ${data.health.verifier.provider}`
                    : "Email Verifier (Built-in MX)",
                  ok: true,
                },
              ].map((item) => (
                <div
                  key={item.label}
                  className="flex items-center justify-between gap-2 rounded-xl border border-zinc-200 bg-zinc-50 px-3.5 py-2.5 text-xs dark:border-white/10 dark:bg-white/[0.02]"
                >
                  <span className="truncate font-medium text-zinc-700 dark:text-zinc-300">
                    {item.label}
                  </span>
                  <HealthBadge ok={item.ok} />
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* SUPPORT TAB */}
      {tab === "support" &&
        (() => {
          const q = supportSearch.trim().toLowerCase();
          const filteredSupport = supportTickets.filter((t) => {
            if (supportFilter === "unread" && !t.adminHasUnread) return false;
            if (
              (supportFilter === "open" ||
                supportFilter === "answered" ||
                supportFilter === "closed") &&
              t.status !== supportFilter
            ) {
              return false;
            }
            if (!q) return true;
            return (
              t.subject.toLowerCase().includes(q) ||
              t.user.email.toLowerCase().includes(q) ||
              (t.user.name || "").toLowerCase().includes(q) ||
              t.shortId.toLowerCase().includes(q)
            );
          });
          const activeTicket =
            supportTickets.find((t) => t.id === selectedTicketId) ?? null;

          return (
            <div className="space-y-4">
              {supportError && (
                <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-red-500/30 bg-red-500/10 px-4 py-3 text-sm text-red-700 dark:text-red-400">
                  <div className="flex items-center gap-2">
                    <AlertCircle className="h-4 w-4 shrink-0" />
                    <span>{supportError}</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => void load()}
                    className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-red-500/30 bg-white/80 px-3 py-1.5 text-xs font-medium text-red-700 hover:bg-white dark:bg-red-950/40 dark:text-red-300 dark:hover:bg-red-950/60"
                  >
                    <RefreshCw className="h-3.5 w-3.5" />
                    Retry
                  </button>
                </div>
              )}

              <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <div className="relative flex-1 sm:max-w-sm">
                  <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-500" />
                  <input
                    type="search"
                    name="support-ticket-search"
                    autoComplete="off"
                    value={supportSearch}
                    onChange={(e) => setSupportSearch(e.target.value)}
                    placeholder="Search email, subject, or #ID..."
                    className="w-full rounded-lg border border-zinc-200 bg-white py-2 pl-9 pr-3 text-sm text-zinc-900 placeholder:text-zinc-500 focus:border-emerald-500 focus:outline-none dark:border-white/10 dark:bg-[#111115] dark:text-white"
                  />
                </div>
                <div className="no-scrollbar flex items-center gap-1.5 overflow-x-auto">
                  {(
                    [
                      { id: "all", label: `All (${supportTickets.length})` },
                      {
                        id: "unread",
                        label: `Needs Reply (${supportTickets.filter((t) => t.adminHasUnread).length})`,
                      },
                      {
                        id: "open",
                        label: `Open (${supportTickets.filter((t) => t.status === "open").length})`,
                      },
                      {
                        id: "answered",
                        label: `Answered (${supportTickets.filter((t) => t.status === "answered").length})`,
                      },
                      {
                        id: "closed",
                        label: `Closed (${supportTickets.filter((t) => t.status === "closed").length})`,
                      },
                    ] as Array<{ id: typeof supportFilter; label: string }>
                  ).map((p) => (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => setSupportFilter(p.id)}
                      className={`shrink-0 rounded-lg px-3 py-1.5 text-xs font-medium transition ${
                        supportFilter === p.id
                          ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-400"
                          : "text-zinc-600 hover:bg-zinc-100 dark:text-zinc-400 dark:hover:bg-white/5"
                      }`}
                    >
                      {p.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid gap-4 lg:grid-cols-12">
                {/* Inbox list */}
                <div className="overflow-hidden rounded-2xl border border-zinc-200 bg-white lg:col-span-5 dark:border-white/10 dark:bg-[#111115]">
                  {filteredSupport.length === 0 ? (
                    <div className="p-8 text-center">
                      <SupportDeskIcon className="mx-auto h-7 w-7 opacity-60" />
                      <p className="mt-2 text-sm font-medium text-zinc-700 dark:text-zinc-300">
                        {supportTickets.length === 0
                          ? "No support tickets yet"
                          : "No tickets match your filter"}
                      </p>
                      {supportTickets.length > 0 && (
                        <button
                          type="button"
                          onClick={() => {
                            setSupportFilter("all");
                            setSupportSearch("");
                          }}
                          className="mt-3 inline-flex items-center rounded-lg border border-zinc-200 px-3 py-1.5 text-xs font-medium text-zinc-700 hover:bg-zinc-50 dark:border-white/10 dark:text-zinc-300 dark:hover:bg-white/5"
                        >
                          Reset filters
                        </button>
                      )}
                    </div>
                  ) : (
                    <div className="divide-y divide-zinc-200 dark:divide-white/5">
                      {filteredSupport.map((t) => {
                        const isSelected = t.id === selectedTicketId;
                        return (
                          <button
                            key={t.id}
                            type="button"
                            onClick={() => {
                              setSelectedTicketId(t.id);
                              if (t.adminHasUnread) {
                                void markAdminTicketRead(t.id);
                              }
                            }}
                            className={`block w-full px-4 py-3.5 text-left transition ${
                              isSelected
                                ? "bg-emerald-500/10"
                                : "hover:bg-zinc-50 dark:hover:bg-white/[0.03]"
                            }`}
                          >
                            <div className="flex items-start justify-between gap-2">
                              <div className="flex min-w-0 items-center gap-2">
                                {t.adminHasUnread && (
                                  <span
                                    className="h-2 w-2 shrink-0 rounded-full bg-emerald-500"
                                    title="Unread"
                                  />
                                )}
                                <p className="truncate text-sm font-semibold text-zinc-900 dark:text-white">
                                  {t.subject}
                                </p>
                              </div>
                              <span
                                className={`shrink-0 rounded-full border px-2 py-0.5 text-[10px] font-semibold capitalize ${supportStatusPill(
                                  t.status
                                )}`}
                              >
                                {t.status}
                              </span>
                            </div>
                            <p className="mt-1 truncate text-xs text-zinc-600 dark:text-zinc-400">
                              {t.user.email}{" "}
                              <span className="ml-1 rounded bg-zinc-100 px-1.5 py-0.5 text-[10px] font-medium uppercase text-zinc-600 dark:bg-white/10 dark:text-zinc-300">
                                {t.user.effectivePlanName}
                              </span>
                            </p>
                            <div className="mt-1.5 flex items-center justify-between text-[11px] text-zinc-500">
                              <span className="font-mono">
                                #{t.shortId} · {t.category}
                              </span>
                              <span>{formatLocalTimestamp(t.lastMessageAt)}</span>
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>

                {/* Thread & reply composer */}
                <div className="rounded-2xl border border-zinc-200 bg-white lg:col-span-7 dark:border-white/10 dark:bg-[#111115]">
                  {!activeTicket ? (
                    <div className="flex h-full min-h-[280px] flex-col items-center justify-center p-8 text-center">
                      <SupportDeskIcon className="h-8 w-8 opacity-60" />
                      <p className="mt-3 text-sm font-medium text-zinc-700 dark:text-zinc-300">
                        Select a ticket to read and reply
                      </p>
                      <p className="mt-1 text-xs text-zinc-500">
                        Replies appear immediately in the user&apos;s dashboard and trigger an email notification.
                      </p>
                    </div>
                  ) : (
                    <div className="flex h-full flex-col">
                      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-zinc-200 p-5 dark:border-white/10">
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <h2 className="text-base font-semibold text-zinc-900 dark:text-white">
                              {activeTicket.subject}
                            </h2>
                            <span
                              className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold capitalize ${supportStatusPill(
                                activeTicket.status
                              )}`}
                            >
                              {activeTicket.status}
                            </span>
                          </div>
                          <p className="mt-1 text-xs text-zinc-500">
                            <span className="font-mono">
                              #{activeTicket.shortId}
                            </span>{" "}
                            · {activeTicket.user.name ? `${activeTicket.user.name} · ` : ""}
                            {activeTicket.user.email} ({activeTicket.user.effectivePlanName} Plan) ·{" "}
                            {activeTicket.category}
                          </p>
                        </div>
                        <div className="flex shrink-0 items-center gap-1.5">
                          {(["open", "answered", "closed"] as const).map((s) => (
                            <button
                              key={s}
                              type="button"
                              disabled={
                                updatingTicketStatus ||
                                activeTicket.status === s
                              }
                              onClick={() =>
                                void handleAdminTicketStatus(activeTicket.id, s)
                              }
                              className={`rounded-lg border px-2.5 py-1 text-[11px] font-medium capitalize transition disabled:opacity-50 ${
                                activeTicket.status === s
                                  ? supportStatusPill(s)
                                  : "border-zinc-200 text-zinc-600 hover:bg-zinc-50 dark:border-white/10 dark:text-zinc-400 dark:hover:bg-white/5"
                              }`}
                            >
                              {s}
                            </button>
                          ))}
                        </div>
                      </div>

                      <div className="max-h-[420px] flex-1 space-y-3 overflow-y-auto p-5">
                        {activeTicket.messages.map((msg) => {
                          const isAdminMsg = msg.senderRole === "admin";
                          return (
                            <div
                              key={msg.id}
                              className={`rounded-xl border p-4 ${
                                isAdminMsg
                                  ? "border-emerald-500/30 bg-emerald-50/70 dark:border-emerald-500/30 dark:bg-[#0e1a17]"
                                  : "border-zinc-200 bg-zinc-50 dark:border-white/10 dark:bg-white/[0.03]"
                              }`}
                            >
                              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                                <span
                                  className={`font-semibold ${
                                    isAdminMsg
                                      ? "text-emerald-700 dark:text-emerald-400"
                                      : "text-zinc-900 dark:text-white"
                                  }`}
                                >
                                  {isAdminMsg
                                    ? "outbound.ing Support (You)"
                                    : `${msg.senderName || msg.senderEmail}`}
                                </span>
                                <span className="text-[11px] text-zinc-500">
                                  {formatLocalTimestamp(msg.createdAt)}
                                </span>
                              </div>
                              <p className="mt-2 whitespace-pre-wrap text-sm leading-relaxed text-zinc-700 dark:text-zinc-200">
                                {msg.body}
                              </p>
                            </div>
                          );
                        })}
                      </div>

                      <form
                        onSubmit={handleAdminSendReply}
                        className="space-y-3 border-t border-zinc-200 p-4 dark:border-white/10"
                      >
                        <textarea
                          value={adminReplyBody}
                          onChange={(e) => setAdminReplyBody(e.target.value)}
                          onKeyDown={(e) => {
                            if ((e.metaKey || e.ctrlKey) && e.key === "Enter") {
                              e.preventDefault();
                              void handleAdminSendReply();
                            }
                          }}
                          rows={4}
                          maxLength={4000}
                          placeholder={`Reply to ${activeTicket.user.email}... (Cmd/Ctrl+Enter to send)`}
                          className="w-full rounded-lg border border-zinc-200 bg-zinc-50 px-3 py-2 text-sm text-zinc-900 placeholder:text-zinc-500 focus:border-emerald-500 focus:outline-none dark:border-white/10 dark:bg-white/5 dark:text-white"
                        />
                        <div className="flex flex-wrap items-center justify-between gap-3">
                          <label className="inline-flex cursor-pointer items-center gap-2 text-xs text-zinc-600 dark:text-zinc-400">
                            <input
                              type="checkbox"
                              checked={closeAfterReply}
                              onChange={(e) =>
                                setCloseAfterReply(e.target.checked)
                              }
                              className="h-3.5 w-3.5 rounded border-zinc-300 accent-emerald-500"
                            />
                            Close ticket after sending
                          </label>
                          <button
                            type="submit"
                            disabled={
                              sendingSupportReply || !adminReplyBody.trim()
                            }
                            className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-500 px-4 py-2 text-xs font-semibold text-zinc-950 hover:bg-emerald-400 disabled:opacity-50"
                          >
                            {sendingSupportReply ? (
                              <Loader2 className="h-3.5 w-3.5 animate-spin" />
                            ) : (
                              <Send className="h-3.5 w-3.5" />
                            )}
                            Send Reply &amp; Email User
                          </button>
                        </div>
                      </form>
                    </div>
                  )}
                </div>
              </div>
            </div>
          );
        })()}

      {/* USERS TAB */}
      {tab === "users" && (
        <div className="space-y-4">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="relative flex-1 sm:max-w-sm">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-500" />
              <input
                value={userSearch}
                onChange={(e) => setUserSearch(e.target.value)}
                placeholder="Search by email or name..."
                className="w-full rounded-lg border border-zinc-200 bg-white py-2 pl-9 pr-3 text-sm text-zinc-900 placeholder:text-zinc-500 focus:border-emerald-500 focus:outline-none dark:border-white/10 dark:bg-[#111115] dark:text-white"
              />
            </div>
            <div className="flex items-center gap-1.5">
              {["all", "free", "starter", "pro"].map((p) => (
                <button
                  key={p}
                  type="button"
                  onClick={() => setPlanFilter(p)}
                  className={`rounded-lg px-3 py-1.5 text-xs font-medium capitalize ${
                    planFilter === p
                      ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-400"
                      : "text-zinc-500 hover:bg-zinc-100 dark:hover:bg-white/5"
                  }`}
                >
                  {p}
                </button>
              ))}
            </div>
          </div>

          <div className="overflow-hidden rounded-2xl border border-zinc-200 bg-white dark:border-white/10 dark:bg-[#111115]">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-zinc-200 text-[11px] uppercase text-zinc-500 dark:border-white/10">
                  <tr>
                    <th className="px-4 py-3">User</th>
                    <th className="px-3 py-3">Plan</th>
                    <th className="px-3 py-3">Domains / MB</th>
                    <th className="px-3 py-3">Campaigns</th>
                    <th className="px-3 py-3">Sent (Today / All)</th>
                    <th className="px-3 py-3">Replies / Bounces</th>
                    <th className="px-4 py-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-200 dark:divide-white/5">
                  {filteredUsers.map((u) => (
                    <tr
                      key={u.id}
                      className="hover:bg-zinc-50 dark:hover:bg-white/[0.02]"
                    >
                      <td className="px-4 py-3">
                        <div className="flex flex-wrap items-center gap-1.5 font-medium text-zinc-900 dark:text-white">
                          <span>{u.email}</span>
                          {u.isAdmin && (
                            <span className="rounded bg-amber-500/15 px-1.5 py-0.5 text-[9px] font-semibold uppercase text-amber-700 dark:text-amber-400">
                              Admin
                            </span>
                          )}
                        </div>
                        <div className="text-[11px] text-zinc-500">
                          {u.name || "—"} · Joined{" "}
                          {new Date(u.createdAt).toLocaleDateString()}
                        </div>
                      </td>
                      <td className="px-3 py-3">
                        <select
                          value={u.planTier}
                          disabled={busyAction !== null}
                          onChange={(e) =>
                            void runAction(`plan:${u.id}`, {
                              action: "set_plan",
                              userId: u.id,
                              planTier: e.target.value,
                            })
                          }
                          className="rounded-lg border border-zinc-200 bg-zinc-50 px-2 py-1 text-xs font-medium text-zinc-900 focus:border-emerald-500 focus:outline-none dark:border-white/10 dark:bg-zinc-900 dark:text-white"
                        >
                          <option value="free">Free</option>
                          <option value="starter">Starter</option>
                          <option value="pro">Pro</option>
                        </select>
                        {u.subscriptionStatus && (
                          <div className="mt-0.5 text-[10px] capitalize text-zinc-500">
                            {u.subscriptionStatus}
                          </div>
                        )}
                      </td>
                      <td className="px-3 py-3 text-zinc-700 dark:text-zinc-300">
                        {u.domainsCount} dom · {u.activeMailboxesCount}/
                        {u.mailboxesCount} MB
                      </td>
                      <td className="px-3 py-3 text-zinc-700 dark:text-zinc-300">
                        {u.runningCampaignsCount}/{u.campaignsCount}
                        {u.autopilotEnabled && (
                          <span className="ml-1.5 rounded bg-emerald-500/15 px-1.5 py-0.5 text-[10px] font-medium text-emerald-700 dark:text-emerald-400">
                            Auto
                          </span>
                        )}
                      </td>
                      <td className="px-3 py-3 font-mono text-zinc-700 dark:text-zinc-300">
                        {u.sentToday} / {u.totalSent}
                      </td>
                      <td className="px-3 py-3 font-mono text-zinc-700 dark:text-zinc-300">
                        <span className="text-emerald-600 dark:text-emerald-400">
                          {u.totalReplied}
                        </span>{" "}
                        /{" "}
                        <span className="text-red-600 dark:text-red-400">
                          {u.totalBounced}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-right">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            disabled={busyAction !== null}
                            onClick={() => {
                              if (
                                !confirm(
                                  `Pause all campaigns, mailboxes, and Autopilot for ${u.email}?`
                                )
                              ) {
                                return;
                              }
                              void runAction(`pause:${u.id}`, {
                                action: "pause_user",
                                userId: u.id,
                              });
                            }}
                            className="rounded-lg border border-zinc-200 px-2.5 py-1 text-[11px] font-medium text-amber-700 hover:bg-amber-500/10 dark:border-white/10 dark:text-amber-400"
                            title="Pause all sending for this user"
                          >
                            Pause All
                          </button>
                          <button
                            type="button"
                            disabled={busyAction !== null || u.id === adminId}
                            onClick={() => {
                              if (
                                !confirm(
                                  `Permanently delete ${u.email} and ALL their domains, mailboxes, and campaigns?`
                                )
                              ) {
                                return;
                              }
                              void runAction(`del:${u.id}`, {
                                action: "delete_user",
                                userId: u.id,
                              });
                            }}
                            className="rounded p-1.5 text-zinc-500 hover:text-red-500 disabled:opacity-30"
                            title="Delete user"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                  {filteredUsers.length === 0 && (
                    <tr>
                      <td
                        colSpan={7}
                        className="px-4 py-8 text-center text-xs text-zinc-500"
                      >
                        No users match your filter.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* EVENTS TAB */}
      {tab === "events" && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center gap-1.5">
            {["all", "error", "warning", "success", "info"].map((lvl) => (
              <button
                key={lvl}
                type="button"
                onClick={() => setEventLevel(lvl)}
                className={`rounded-lg px-3 py-1.5 text-xs font-medium capitalize ${
                  eventLevel === lvl
                    ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-400"
                    : "text-zinc-500 hover:bg-zinc-100 dark:hover:bg-white/5"
                }`}
              >
                {lvl}
              </button>
            ))}
          </div>

          <div className="overflow-hidden rounded-2xl border border-zinc-200 bg-zinc-950 font-mono text-[11px] leading-relaxed dark:border-white/10">
            <div className="max-h-[540px] divide-y divide-white/5 overflow-y-auto p-3">
              {filteredEvents.length === 0 ? (
                <p className="py-6 text-center text-zinc-500">
                  No events at this level.
                </p>
              ) : (
                filteredEvents.map((ev) => (
                  <div key={ev.id} className="flex flex-wrap gap-x-2 gap-y-0.5 py-2">
                    <span className="shrink-0 text-zinc-500">
                      {formatLocalTimestamp(ev.createdAt)}
                    </span>
                    <span className="shrink-0 text-sky-400">
                      {ev.userEmail}
                    </span>
                    <span className="shrink-0 text-zinc-500">
                      ({ev.sellDomain})
                    </span>
                    {ev.scope && (
                      <span className="shrink-0 text-zinc-400">
                        [{ev.scope}]
                      </span>
                    )}
                    <span
                      className={`min-w-0 break-words ${
                        ev.level === "success"
                          ? "text-emerald-400"
                          : ev.level === "warning"
                            ? "text-amber-400"
                            : ev.level === "error"
                              ? "text-red-400"
                              : "text-zinc-200"
                      }`}
                    >
                      {formatEventMessage(ev.message)}
                    </span>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {/* SUPPRESSION TAB */}
      {tab === "suppression" && (
        <div className="space-y-4">
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              if (!optOutEmail.trim()) return;
              const ok = await runAction("add_optout", {
                action: "add_global_optout",
                email: optOutEmail.trim(),
                reason: optOutReason.trim() || "Global admin suppression",
              });
              if (ok) {
                setOptOutEmail("");
                setOptOutReason("");
              }
            }}
            className="rounded-2xl border border-zinc-200 bg-white p-5 dark:border-white/10 dark:bg-[#111115]"
          >
            <div className="mb-3 flex items-center gap-2">
              <MailboxGaugeIcon className="h-5 w-5" />
              <h2 className="text-sm font-semibold text-zinc-900 dark:text-white">
                Add Global Suppression Entry
              </h2>
            </div>
            <p className="mb-3 text-xs text-zinc-500">
              Emails added here are blocked platform-wide across every user&apos;s campaigns.
            </p>
            <div className="grid gap-2.5 sm:grid-cols-12">
              <input
                type="email"
                required
                value={optOutEmail}
                onChange={(e) => setOptOutEmail(e.target.value)}
                placeholder="spamtrap-or-optout@example.com"
                className="rounded-lg border border-zinc-200 bg-zinc-50 px-3 py-2 text-sm text-zinc-900 focus:border-emerald-500 focus:outline-none sm:col-span-5 dark:border-white/10 dark:bg-white/5 dark:text-white"
              />
              <input
                type="text"
                value={optOutReason}
                onChange={(e) => setOptOutReason(e.target.value)}
                placeholder="Reason (optional)"
                className="rounded-lg border border-zinc-200 bg-zinc-50 px-3 py-2 text-sm text-zinc-900 focus:border-emerald-500 focus:outline-none sm:col-span-5 dark:border-white/10 dark:bg-white/5 dark:text-white"
              />
              <button
                type="submit"
                disabled={busyAction !== null}
                className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-emerald-500 px-4 py-2 text-xs font-semibold text-zinc-950 hover:bg-emerald-400 disabled:opacity-50 sm:col-span-2"
              >
                <Plus className="h-3.5 w-3.5" />
                Block
              </button>
            </div>
          </form>

          <div className="overflow-hidden rounded-2xl border border-zinc-200 bg-white dark:border-white/10 dark:bg-[#111115]">
            <div className="divide-y divide-zinc-200 dark:divide-white/5">
              {data.optOuts.length === 0 ? (
                <p className="p-8 text-center text-xs text-zinc-500">
                  No suppression entries yet.
                </p>
              ) : (
                data.optOuts.map((o) => (
                  <div
                    key={o.id}
                    className="flex items-center justify-between gap-3 px-4 py-3 text-xs"
                  >
                    <div className="min-w-0 break-all">
                      <span className="font-medium text-zinc-900 dark:text-white">
                        {o.email}
                      </span>
                      <span className="ml-2 rounded bg-zinc-100 px-1.5 py-0.5 text-[10px] font-medium text-zinc-600 dark:bg-white/10 dark:text-zinc-300">
                        {o.userId ? "User" : "Global"}
                      </span>
                      {o.reason && (
                        <span className="ml-2 text-zinc-500">{o.reason}</span>
                      )}
                    </div>
                    <button
                      type="button"
                      disabled={busyAction !== null}
                      onClick={() =>
                        void runAction(`rm_opt:${o.id}`, {
                          action: "remove_optout",
                          id: o.id,
                        })
                      }
                      className="shrink-0 rounded p-1 text-zinc-500 hover:text-red-500"
                      title="Remove"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
