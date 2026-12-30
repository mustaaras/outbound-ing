"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  AlertCircle,
  CheckCircle2,
  Loader2,
  Plus,
  RefreshCw,
  Send,
} from "lucide-react";
import { SupportDeskIcon } from "@/components/icons/outbound-icons";

interface SupportMessageItem {
  id: string;
  senderRole: "user" | "admin" | string;
  senderEmail: string;
  senderName: string | null;
  body: string;
  createdAt: string;
}

interface SupportTicketItem {
  id: string;
  shortId: string;
  subject: string;
  category: string;
  status: "open" | "answered" | "closed" | string;
  userHasUnread: boolean;
  adminHasUnread: boolean;
  lastMessageAt: string;
  createdAt: string;
  updatedAt: string;
  messages: SupportMessageItem[];
}

const CATEGORIES = [
  { value: "general", label: "General Question" },
  { value: "billing", label: "Billing & Plan" },
  { value: "deliverability", label: "Mailboxes & Deliverability" },
  { value: "bug", label: "Bug Report" },
  { value: "feature", label: "Feature Request" },
];

function categoryLabel(value: string): string {
  return CATEGORIES.find((c) => c.value === value)?.label ?? value;
}

function statusPill(status: string): string {
  if (status === "answered") {
    return "border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-400";
  }
  if (status === "closed") {
    return "border-zinc-300 bg-zinc-100 text-zinc-600 dark:border-white/10 dark:bg-white/5 dark:text-zinc-400";
  }
  return "border-amber-500/30 bg-amber-500/10 text-amber-700 dark:text-amber-400";
}

function formatLocalTime(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return new Intl.DateTimeFormat(undefined, {
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  }).format(d);
}

export default function SupportPage() {
  const [tickets, setTickets] = useState<SupportTicketItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState<"all" | "open" | "answered" | "closed">(
    "all"
  );
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);

  // New ticket form
  const [category, setCategory] = useState("general");
  const [subject, setSubject] = useState("");
  const [messageBody, setMessageBody] = useState("");
  const [submitting, setSubmitting] = useState(false);

  // Reply form
  const [replyBody, setReplyBody] = useState("");
  const [replying, setReplying] = useState(false);
  const [updatingStatus, setUpdatingStatus] = useState(false);

  const [notice, setNotice] = useState<{
    type: "ok" | "err";
    text: string;
  } | null>(null);

  const initialTicketParamRef = useRef<string | null>(null);
  const hasAppliedInitialParamRef = useRef(false);

  const markTicketRead = useCallback(async (ticketId: string) => {
    try {
      const res = await fetch("/api/support", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ticketId, action: "mark_read" }),
      });
      if (!res.ok) return;
      setTickets((prev) =>
        prev.map((t) =>
          t.id === ticketId ? { ...t, userHasUnread: false } : t
        )
      );
    } catch {
      // Non-critical background read-state sync
    }
  }, []);

  const loadTickets = useCallback(async () => {
    try {
      const res = await fetch("/api/support", { cache: "no-store" });
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        throw new Error(body?.error || "Failed to load support tickets");
      }
      const data = await res.json();
      const rows: SupportTicketItem[] = data.tickets || [];
      setTickets(rows);

      if (!hasAppliedInitialParamRef.current) {
        hasAppliedInitialParamRef.current = true;
        const paramId = initialTicketParamRef.current;
        if (paramId && rows.some((t) => t.id === paramId)) {
          setSelectedId(paramId);
          setCreating(false);
          const match = rows.find((t) => t.id === paramId);
          if (match?.userHasUnread) void markTicketRead(match.id);
        } else if (rows.length > 0) {
          setSelectedId(rows[0].id);
          setCreating(false);
        } else {
          setCreating(true);
        }
      }
    } catch (err: unknown) {
      setNotice({
        type: "err",
        text: err instanceof Error ? err.message : "Could not load tickets.",
      });
    } finally {
      setLoading(false);
    }
  }, [markTicketRead]);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    initialTicketParamRef.current = params.get("ticket");
    const run = async () => {
      await loadTickets();
    };
    void run();
    const interval = setInterval(() => {
      void loadTickets();
    }, 20_000);
    return () => clearInterval(interval);
  }, [loadTickets]);

  const filteredTickets = useMemo(() => {
    if (filter === "all") return tickets;
    return tickets.filter((t) => t.status === filter);
  }, [tickets, filter]);

  const selectedTicket = useMemo(
    () => tickets.find((t) => t.id === selectedId) ?? null,
    [tickets, selectedId]
  );

  const unreadCount = useMemo(
    () => tickets.filter((t) => t.userHasUnread).length,
    [tickets]
  );

  function selectTicket(ticket: SupportTicketItem) {
    setSelectedId(ticket.id);
    setCreating(false);
    setNotice(null);
    if (ticket.userHasUnread) {
      void markTicketRead(ticket.id);
    }
  }

  async function handleCreateTicket(e: React.FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    setNotice(null);
    try {
      const res = await fetch("/api/support", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          category,
          subject,
          body: messageBody,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setNotice({
          type: "err",
          text: data?.error || "Could not submit ticket.",
        });
        return;
      }
      const created: SupportTicketItem = data.ticket;
      setTickets((prev) => [created, ...prev]);
      setSelectedId(created.id);
      setCreating(false);
      setSubject("");
      setMessageBody("");
      setCategory("general");
      setNotice({
        type: "ok",
        text: `Ticket #${created.shortId} submitted. We will reply right here and notify you by email.`,
      });
    } catch {
      setNotice({ type: "err", text: "Network error submitting ticket." });
    } finally {
      setSubmitting(false);
    }
  }

  async function handleSendReply(e?: React.FormEvent) {
    if (e) e.preventDefault();
    if (!selectedTicket || !replyBody.trim()) return;
    setReplying(true);
    setNotice(null);
    try {
      const res = await fetch("/api/support", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ticketId: selectedTicket.id,
          body: replyBody,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setNotice({
          type: "err",
          text: data?.error || "Could not send reply.",
        });
        return;
      }
      const updated: SupportTicketItem = data.ticket;
      setTickets((prev) => [
        updated,
        ...prev.filter((t) => t.id !== updated.id),
      ]);
      setReplyBody("");
      setNotice({
        type: "ok",
        text: "Reply sent to our support team.",
      });
    } catch {
      setNotice({ type: "err", text: "Network error sending reply." });
    } finally {
      setReplying(false);
    }
  }

  async function handleStatusAction(action: "close" | "reopen") {
    if (!selectedTicket) return;
    setUpdatingStatus(true);
    setNotice(null);
    try {
      const res = await fetch("/api/support", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ticketId: selectedTicket.id, action }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setNotice({
          type: "err",
          text: data?.error || "Could not update ticket status.",
        });
        return;
      }
      const updated: SupportTicketItem = data.ticket;
      setTickets((prev) =>
        prev.map((t) => (t.id === updated.id ? updated : t))
      );
      setNotice({
        type: "ok",
        text:
          action === "close"
            ? `Ticket #${updated.shortId} closed.`
            : `Ticket #${updated.shortId} reopened.`,
      });
    } catch {
      setNotice({ type: "err", text: "Network error updating ticket." });
    } finally {
      setUpdatingStatus(false);
    }
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div className="flex items-start gap-3">
          <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-zinc-200 bg-white dark:border-white/10 dark:bg-[#111115]">
            <SupportDeskIcon className="h-6 w-6" />
          </span>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-2xl font-bold tracking-tight text-zinc-900 dark:text-white">
                Support
              </h1>
              {unreadCount > 0 && (
                <span className="rounded-full bg-emerald-500 px-2 py-0.5 text-[10px] font-bold text-zinc-950">
                  {unreadCount} new
                </span>
              )}
            </div>
            <p className="mt-0.5 text-sm text-zinc-500 dark:text-zinc-400">
              Send a message to the outbound.ing team — replies appear right here and in your email.
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => void loadTickets()}
            className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-200 bg-white px-3.5 py-2 text-xs font-medium text-zinc-700 hover:bg-zinc-50 dark:border-white/10 dark:bg-[#111115] dark:text-zinc-200 dark:hover:bg-[#18181f]"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            Refresh
          </button>
          <button
            type="button"
            onClick={() => {
              setCreating(true);
              setSelectedId(null);
              setNotice(null);
            }}
            className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-500 px-3.5 py-2 text-xs font-semibold text-zinc-950 hover:bg-emerald-400"
          >
            <Plus className="h-3.5 w-3.5" />
            New Ticket
          </button>
        </div>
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

      {/* Filter pills */}
      <div className="no-scrollbar flex items-center gap-1.5 overflow-x-auto">
        {(
          [
            { id: "all", label: `All (${tickets.length})` },
            {
              id: "open",
              label: `Open (${tickets.filter((t) => t.status === "open").length})`,
            },
            {
              id: "answered",
              label: `Answered (${tickets.filter((t) => t.status === "answered").length})`,
            },
            {
              id: "closed",
              label: `Closed (${tickets.filter((t) => t.status === "closed").length})`,
            },
          ] as Array<{ id: typeof filter; label: string }>
        ).map((pill) => (
          <button
            key={pill.id}
            type="button"
            onClick={() => setFilter(pill.id)}
            className={`shrink-0 rounded-lg px-3 py-1.5 text-xs font-medium transition ${
              filter === pill.id
                ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-400"
                : "text-zinc-600 hover:bg-zinc-100 dark:text-zinc-400 dark:hover:bg-white/5"
            }`}
          >
            {pill.label}
          </button>
        ))}
      </div>

      {loading ? (
        <div className="flex justify-center py-12">
          <Loader2 className="h-6 w-6 animate-spin text-emerald-500" />
        </div>
      ) : (
        <div className="grid gap-4 lg:grid-cols-12">
          {/* Ticket list */}
          <div className="overflow-hidden rounded-2xl border border-zinc-200 bg-white lg:col-span-5 dark:border-white/10 dark:bg-[#111115]">
            {filteredTickets.length === 0 ? (
              <div className="p-8 text-center">
                <p className="text-sm font-medium text-zinc-700 dark:text-zinc-300">
                  {tickets.length === 0
                    ? "No support tickets yet"
                    : "No tickets match this filter"}
                </p>
                <p className="mt-1 text-xs text-zinc-500">
                  {tickets.length === 0
                    ? "Open a ticket on the right to reach our team directly."
                    : "Try switching back to All tickets."}
                </p>
              </div>
            ) : (
              <div className="divide-y divide-zinc-200 dark:divide-white/5">
                {filteredTickets.map((t) => {
                  const isSelected = !creating && t.id === selectedId;
                  return (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => selectTicket(t)}
                      className={`block w-full px-4 py-3.5 text-left transition ${
                        isSelected
                          ? "bg-emerald-500/10"
                          : "hover:bg-zinc-50 dark:hover:bg-white/[0.03]"
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex min-w-0 items-center gap-2">
                          {t.userHasUnread && (
                            <span
                              className="h-2 w-2 shrink-0 rounded-full bg-emerald-500"
                              title="New reply"
                            />
                          )}
                          <p className="truncate text-sm font-semibold text-zinc-900 dark:text-white">
                            {t.subject}
                          </p>
                        </div>
                        <span
                          className={`shrink-0 rounded-full border px-2 py-0.5 text-[10px] font-semibold capitalize ${statusPill(
                            t.status
                          )}`}
                        >
                          {t.status}
                        </span>
                      </div>
                      <div className="mt-1.5 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[11px] text-zinc-500">
                        <span className="font-mono">#{t.shortId}</span>
                        <span>{categoryLabel(t.category)}</span>
                        <span>
                          {t.messages.length}{" "}
                          {t.messages.length === 1 ? "msg" : "msgs"}
                        </span>
                        <span className="ml-auto">
                          {formatLocalTime(t.lastMessageAt)}
                        </span>
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {/* Composer or active ticket thread */}
          <div className="rounded-2xl border border-zinc-200 bg-white lg:col-span-7 dark:border-white/10 dark:bg-[#111115]">
            {creating || !selectedTicket ? (
              <form onSubmit={handleCreateTicket} className="space-y-4 p-5">
                <div>
                  <h2 className="text-base font-semibold text-zinc-900 dark:text-white">
                    New Support Ticket
                  </h2>
                  <p className="mt-0.5 text-xs text-zinc-500 dark:text-zinc-400">
                    Include relevant domains or mailbox details if you are reporting a campaign issue.
                  </p>
                </div>

                <div className="grid gap-3 sm:grid-cols-3">
                  <div className="sm:col-span-1">
                    <label
                      htmlFor="support-category"
                      className="mb-1.5 block text-xs font-medium text-zinc-700 dark:text-zinc-300"
                    >
                      Category
                    </label>
                    <select
                      id="support-category"
                      value={category}
                      onChange={(e) => setCategory(e.target.value)}
                      className="w-full rounded-lg border border-zinc-200 bg-zinc-50 px-3 py-2 text-sm text-zinc-900 focus:border-emerald-500 focus:outline-none dark:border-white/10 dark:bg-white/5 dark:text-white"
                    >
                      {CATEGORIES.map((c) => (
                        <option key={c.value} value={c.value}>
                          {c.label}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="sm:col-span-2">
                    <label
                      htmlFor="support-subject"
                      className="mb-1.5 block text-xs font-medium text-zinc-700 dark:text-zinc-300"
                    >
                      Subject
                    </label>
                    <input
                      id="support-subject"
                      type="text"
                      required
                      minLength={3}
                      maxLength={140}
                      value={subject}
                      onChange={(e) => setSubject(e.target.value)}
                      placeholder="Brief summary of your question or issue"
                      className="w-full rounded-lg border border-zinc-200 bg-zinc-50 px-3 py-2 text-sm text-zinc-900 placeholder:text-zinc-500 focus:border-emerald-500 focus:outline-none dark:border-white/10 dark:bg-white/5 dark:text-white"
                    />
                  </div>
                </div>

                <div>
                  <label
                    htmlFor="support-body"
                    className="mb-1.5 block text-xs font-medium text-zinc-700 dark:text-zinc-300"
                  >
                    Message
                  </label>
                  <textarea
                    id="support-body"
                    required
                    minLength={5}
                    maxLength={4000}
                    rows={6}
                    value={messageBody}
                    onChange={(e) => setMessageBody(e.target.value)}
                    placeholder="Describe how we can help..."
                    className="w-full rounded-lg border border-zinc-200 bg-zinc-50 px-3 py-2.5 text-sm text-zinc-900 placeholder:text-zinc-500 focus:border-emerald-500 focus:outline-none dark:border-white/10 dark:bg-white/5 dark:text-white"
                  />
                </div>

                <div className="flex items-center justify-end gap-2">
                  {tickets.length > 0 && (
                    <button
                      type="button"
                      onClick={() => {
                        setCreating(false);
                        if (!selectedId && tickets[0]) {
                          setSelectedId(tickets[0].id);
                        }
                      }}
                      className="rounded-lg border border-zinc-200 px-3.5 py-2 text-xs font-medium text-zinc-600 hover:bg-zinc-50 dark:border-white/10 dark:text-zinc-300 dark:hover:bg-white/5"
                    >
                      Cancel
                    </button>
                  )}
                  <button
                    type="submit"
                    disabled={submitting}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-500 px-4 py-2 text-xs font-semibold text-zinc-950 hover:bg-emerald-400 disabled:opacity-50"
                  >
                    {submitting ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Send className="h-3.5 w-3.5" />
                    )}
                    Submit Ticket
                  </button>
                </div>
              </form>
            ) : (
              <div className="flex h-full flex-col">
                {/* Thread header */}
                <div className="flex flex-wrap items-start justify-between gap-3 border-b border-zinc-200 p-5 dark:border-white/10">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <h2 className="text-base font-semibold text-zinc-900 dark:text-white">
                        {selectedTicket.subject}
                      </h2>
                      <span
                        className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold capitalize ${statusPill(
                          selectedTicket.status
                        )}`}
                      >
                        {selectedTicket.status}
                      </span>
                    </div>
                    <p className="mt-1 text-xs text-zinc-500">
                      <span className="font-mono">#{selectedTicket.shortId}</span>{" "}
                      · {categoryLabel(selectedTicket.category)} · Opened{" "}
                      {formatLocalTime(selectedTicket.createdAt)}
                    </p>
                  </div>
                  <button
                    type="button"
                    disabled={updatingStatus}
                    onClick={() =>
                      void handleStatusAction(
                        selectedTicket.status === "closed" ? "reopen" : "close"
                      )
                    }
                    className="shrink-0 rounded-lg border border-zinc-200 px-3 py-1.5 text-xs font-medium text-zinc-700 hover:bg-zinc-50 disabled:opacity-50 dark:border-white/10 dark:text-zinc-300 dark:hover:bg-white/5"
                  >
                    {selectedTicket.status === "closed"
                      ? "Reopen Ticket"
                      : "Close Ticket"}
                  </button>
                </div>

                {/* Messages */}
                <div className="max-h-[460px] flex-1 space-y-3 overflow-y-auto p-5">
                  {selectedTicket.messages.map((msg) => {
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
                            {isAdminMsg ? "outbound.ing Support" : "You"}
                          </span>
                          <span className="text-[11px] text-zinc-500">
                            {formatLocalTime(msg.createdAt)}
                          </span>
                        </div>
                        <p className="mt-2 whitespace-pre-wrap text-sm leading-relaxed text-zinc-700 dark:text-zinc-200">
                          {msg.body}
                        </p>
                      </div>
                    );
                  })}
                </div>

                {/* Reply box */}
                <form
                  onSubmit={handleSendReply}
                  className="space-y-2.5 border-t border-zinc-200 p-4 dark:border-white/10"
                >
                  <textarea
                    value={replyBody}
                    onChange={(e) => setReplyBody(e.target.value)}
                    onKeyDown={(e) => {
                      if ((e.metaKey || e.ctrlKey) && e.key === "Enter") {
                        e.preventDefault();
                        void handleSendReply();
                      }
                    }}
                    rows={3}
                    maxLength={4000}
                    placeholder={
                      selectedTicket.status === "closed"
                        ? "Send a reply to reopen this ticket..."
                        : "Write a reply... (Cmd/Ctrl+Enter to send)"
                    }
                    className="w-full rounded-lg border border-zinc-200 bg-zinc-50 px-3 py-2 text-sm text-zinc-900 placeholder:text-zinc-500 focus:border-emerald-500 focus:outline-none dark:border-white/10 dark:bg-white/5 dark:text-white"
                  />
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] text-zinc-500">
                      Replies also notify our team by email.
                    </span>
                    <button
                      type="submit"
                      disabled={replying || !replyBody.trim()}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-500 px-3.5 py-2 text-xs font-semibold text-zinc-950 hover:bg-emerald-400 disabled:opacity-50"
                    >
                      {replying ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <Send className="h-3.5 w-3.5" />
                      )}
                      Send Reply
                    </button>
                  </div>
                </form>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
