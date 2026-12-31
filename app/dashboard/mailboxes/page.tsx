"use client";

import { useState, useEffect, useCallback } from "react";
import Link from "next/link";
import {
  Plus,
  Loader2,
  Trash2,
  RefreshCw,
  CheckCircle2,
  AlertCircle,
  AlertTriangle,
  ShieldCheck,
  X,
  Power,
  ChevronDown,
  ChevronUp,
  ExternalLink,
  Pencil,
} from "lucide-react";
import { MailboxGaugeIcon } from "@/components/icons/outbound-icons";
import { HIGH_VOLUME_DAILY_CAP_THRESHOLD } from "@/lib/plans";

interface MailboxItem {
  id: string;
  label: string;
  fromName: string;
  fromAddress: string;
  replyTo: string | null;
  provider: string;
  smtpHost: string;
  smtpPort: number;
  smtpSecure: boolean;
  smtpUser: string;
  imapHost: string | null;
  imapPort: number;
  imapEnabled: boolean;
  dailyCap: number;
  sentToday: number;
  isActive: boolean;
  lastVerifiedAt: string | null;
  lastError: string | null;
}

interface Preset {
  id: string;
  label: string;
  shortLabel?: string;
  passwordLabel?: string;
  smtpHost: string;
  smtpPort: number;
  smtpSecure: boolean;
  imapHost: string;
  imapPort: number;
  tip: string;
  steps?: string[];
  helpUrl?: string;
  helpLinkText?: string;
  secondaryHelpUrl?: string;
  secondaryHelpText?: string;
  workspaceTip?: string;
  hidden?: boolean;
}

export default function MailboxesPage() {
  const [mailboxes, setMailboxes] = useState<MailboxItem[]>([]);
  const [presets, setPresets] = useState<Record<string, Preset>>({});
  const [maxMailboxes, setMaxMailboxes] = useState(1);
  const [maxPerMailboxCap, setMaxPerMailboxCap] = useState(10);
  const [planDailyCap, setPlanDailyCap] = useState(10);
  const [planName, setPlanName] = useState("Free");
  const [loading, setLoading] = useState(true);
  const [syncing, setSyncing] = useState(false);
  const [testingId, setTestingId] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ type: "ok" | "err"; text: string } | null>(null);

  // Modal state
  const [showAdd, setShowAdd] = useState(false);
  const [provider, setProvider] = useState("gmail");
  const [fromName, setFromName] = useState("");
  const [fromAddress, setFromAddress] = useState("");
  const [smtpHost, setSmtpHost] = useState("smtp.gmail.com");
  const [smtpPort, setSmtpPort] = useState(587);
  const [smtpSecure, setSmtpSecure] = useState(false);
  const [smtpUser, setSmtpUser] = useState("");
  const [smtpPass, setSmtpPass] = useState("");
  const [imapHost, setImapHost] = useState("imap.gmail.com");
  const [imapPort, setImapPort] = useState(993);
  const [imapEnabled, setImapEnabled] = useState(true);
  const [dailyCap, setDailyCap] = useState(50);
  const [acceptHighVolumeRisk, setAcceptHighVolumeRisk] = useState(false);
  const [showAdvanced, setShowAdvanced] = useState(false);
  const [saving, setSaving] = useState(false);
  const [testingForm, setTestingForm] = useState(false);
  const [formTestResult, setFormTestResult] = useState<string | null>(null);

  // Inline daily cap editor state
  const [editingCapId, setEditingCapId] = useState<string | null>(null);
  const [editCapValue, setEditCapValue] = useState(50);
  const [editCapRiskAccepted, setEditCapRiskAccepted] = useState(false);
  const [savingCap, setSavingCap] = useState(false);

  // Inline password update state
  const [editingPassId, setEditingPassId] = useState<string | null>(null);
  const [editPassValue, setEditPassValue] = useState("");
  const [savingPass, setSavingPass] = useState(false);
  const [editPassError, setEditPassError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const res = await fetch("/api/mailboxes", { cache: "no-store" });
      if (!res.ok) throw new Error("Failed to load mailboxes");
      const data = await res.json();
      setMailboxes(data.mailboxes || []);
      setPresets(data.presets || {});
      if (data.plan?.maxMailboxes) setMaxMailboxes(data.plan.maxMailboxes);
      if (data.plan?.dailySendCap) setPlanDailyCap(data.plan.dailySendCap);
      if (data.plan?.name) setPlanName(data.plan.name);
      const perMailboxLimit =
        data.plan?.maxPerMailboxDailyCap ?? data.plan?.dailySendCap;
      if (perMailboxLimit) {
        setMaxPerMailboxCap(perMailboxLimit);
        setDailyCap(Math.min(HIGH_VOLUME_DAILY_CAP_THRESHOLD, perMailboxLimit));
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

  function applyPreset(id: string) {
    setProvider(id);
    const p = presets[id];
    if (!p) return;
    setSmtpHost(p.smtpHost);
    setSmtpPort(p.smtpPort);
    setSmtpSecure(p.smtpSecure);
    setImapHost(p.imapHost);
    setImapPort(p.imapPort);
    setImapEnabled(Boolean(p.imapHost));
    setShowAdvanced(id === "custom");
    setFormTestResult(null);
  }

  async function handleTestForm() {
    setTestingForm(true);
    setFormTestResult(null);
    try {
      const res = await fetch("/api/mailboxes/test", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          provider,
          smtpHost,
          smtpPort,
          smtpSecure,
          smtpUser: smtpUser || fromAddress,
          smtpPass,
          imapHost,
          imapPort,
          imapEnabled,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setFormTestResult(`Error: ${data?.error || "Test failed"}`);
      } else {
        const smtpMsg = data.smtp?.ok ? "SMTP OK" : `SMTP Failed (${data.smtp?.error})`;
        const imapMsg = data.imap
          ? data.imap.ok
            ? " · IMAP OK"
            : ` · IMAP Failed (${data.imap.error})`
          : "";
        setFormTestResult(`${smtpMsg}${imapMsg}`);
      }
    } catch {
      setFormTestResult("Network error during test.");
    } finally {
      setTestingForm(false);
    }
  }

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setNotice(null);
    try {
      const res = await fetch("/api/mailboxes", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          provider,
          label: fromAddress,
          fromName,
          fromAddress,
          smtpHost,
          smtpPort: Number(smtpPort),
          smtpSecure,
          smtpUser: smtpUser || fromAddress,
          smtpPass,
          imapHost,
          imapPort: Number(imapPort),
          imapEnabled,
          dailyCap: Number(dailyCap),
          acceptHighVolumeRisk,
          verified: formTestResult?.startsWith("SMTP OK") && !formTestResult.includes("Failed"),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        const errText = data?.error || "Failed to connect mailbox";
        setFormTestResult(`Error: ${errText}`);
        setNotice({ type: "err", text: errText });
      } else {
        setNotice({ type: "ok", text: `Connected ${fromAddress} (SMTP verified & credentials encrypted with AES-256-GCM).` });
        setShowAdd(false);
        setAcceptHighVolumeRisk(false);
        setFromAddress("");
        setSmtpUser("");
        setSmtpPass("");
        setFormTestResult(null);
        await load();
      }
    } catch {
      setFormTestResult("Error: Network error while saving.");
      setNotice({ type: "err", text: "Network error while saving." });
    } finally {
      setSaving(false);
    }
  }

  async function handleTestExisting(id: string) {
    setTestingId(id);
    setNotice(null);
    try {
      const res = await fetch("/api/mailboxes/test", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id }),
      });
      const data = await res.json();
      if (data.ok) {
        setNotice({ type: "ok", text: "SMTP & IMAP connection verified successfully." });
      } else {
        setNotice({
          type: "err",
          text: `Test failed: ${data.smtp?.error || data.imap?.error || data.error || "Unknown error"}`,
        });
      }
      await load();
    } finally {
      setTestingId(null);
    }
  }

  async function handleToggle(mb: MailboxItem) {
    setNotice(null);
    try {
      const res = await fetch("/api/mailboxes", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: mb.id, isActive: !mb.isActive }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setNotice({
          type: "err",
          text: data?.error || `Failed to ${mb.isActive ? "pause" : "enable"} mailbox.`,
        });
      } else {
        setNotice({
          type: "ok",
          text: mb.isActive
            ? `Paused ${mb.fromAddress}.`
            : `Verified & enabled ${mb.fromAddress}.`,
        });
      }
    } catch {
      setNotice({ type: "err", text: "Network error while updating mailbox." });
    } finally {
      await load();
    }
  }

  async function handleSavePass(mb: MailboxItem) {
    if (!editPassValue.trim()) {
      setEditPassError("Enter your SMTP / App Password.");
      return;
    }
    setSavingPass(true);
    setEditPassError(null);
    setNotice(null);
    try {
      const res = await fetch("/api/mailboxes", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id: mb.id,
          smtpPass: editPassValue,
          isActive: true,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setEditPassError(data?.error || "SMTP verification failed.");
      } else {
        setNotice({
          type: "ok",
          text: `Updated password, verified SMTP, and enabled ${mb.fromAddress}.`,
        });
        setEditingPassId(null);
        setEditPassValue("");
        setEditPassError(null);
        await load();
      }
    } catch {
      setEditPassError("Network error while verifying password.");
    } finally {
      setSavingPass(false);
    }
  }

  async function handleSaveCap(mbId: string) {
    setSavingCap(true);
    setNotice(null);
    try {
      const res = await fetch("/api/mailboxes", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id: mbId,
          dailyCap: Number(editCapValue),
          acceptHighVolumeRisk: editCapRiskAccepted,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setNotice({ type: "err", text: data?.error || "Failed to update daily cap" });
      } else {
        setNotice({
          type: "ok",
          text: `Updated daily send limit to ${data.mailbox?.dailyCap ?? editCapValue}/day.`,
        });
        setEditingCapId(null);
        setEditCapRiskAccepted(false);
        await load();
      }
    } catch {
      setNotice({ type: "err", text: "Network error while updating daily cap." });
    } finally {
      setSavingCap(false);
    }
  }

  async function handleDelete(id: string) {
    if (!confirm("Disconnect and delete this mailbox?")) return;
    await fetch(`/api/mailboxes?id=${encodeURIComponent(id)}`, { method: "DELETE" });
    await load();
  }

  async function handleSyncImap() {
    setSyncing(true);
    setNotice(null);
    try {
      const res = await fetch("/api/mailboxes/sync-imap", { method: "POST" });
      const data = await res.json();
      const s = data?.imapSync?.lastSummary || "Sync completed.";
      setNotice({ type: "ok", text: s });
    } catch {
      setNotice({ type: "err", text: "IMAP sync failed." });
    } finally {
      setSyncing(false);
    }
  }

  const currentPreset = presets[provider];

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-zinc-900 dark:text-white">
            Sending Mailboxes
          </h1>
          <p className="mt-1 text-sm text-zinc-500 dark:text-zinc-400">
            {mailboxes.length} / {maxMailboxes} connected · Encrypted at rest with AES-256-GCM.
          </p>
        </div>
        <div className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap sm:items-center">
          <button
            type="button"
            onClick={handleSyncImap}
            disabled={syncing || mailboxes.length === 0}
            className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-zinc-200 bg-white px-3 py-2 text-xs font-medium text-zinc-700 hover:bg-zinc-50 disabled:opacity-50 sm:px-3.5 dark:border-white/10 dark:bg-[#111115] dark:text-zinc-200 dark:hover:bg-[#18181f]"
          >
            <RefreshCw className={`h-3.5 w-3.5 shrink-0 ${syncing ? "animate-spin" : ""}`} />
            <span className="truncate">Sync Inbox</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setAcceptHighVolumeRisk(false);
              setShowAdd(true);
            }}
            className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-emerald-500 px-3 py-2 text-xs font-semibold text-zinc-950 hover:bg-emerald-400 sm:px-3.5"
          >
            <Plus className="h-3.5 w-3.5 shrink-0" />
            <span className="truncate">Connect Mailbox</span>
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
          {notice.type === "ok" ? <CheckCircle2 className="h-4 w-4" /> : <AlertCircle className="h-4 w-4" />}
          {notice.text}
        </div>
      )}

      {!loading &&
        mailboxes.length > 0 &&
        mailboxes.length < maxMailboxes &&
        mailboxes.some(
          (mb) =>
            mb.isActive &&
            mb.dailyCap >= maxPerMailboxCap &&
            mb.sentToday >= maxPerMailboxCap
        ) && (
          <div className="flex flex-col items-start justify-between gap-3 rounded-xl border border-amber-300 bg-amber-50 p-4 sm:flex-row sm:items-center dark:border-amber-500/35 dark:bg-[#1a150b]">
            <div className="flex items-start gap-3">
              <MailboxGaugeIcon className="mt-0.5 h-5 w-5 shrink-0" />
              <div>
                <p className="text-sm font-medium text-amber-900 dark:text-amber-300">
                  Daily mailbox limit reached
                </p>
                <p className="text-xs text-amber-800/80 dark:text-amber-200/75">
                  The {maxPerMailboxCap}/day per-mailbox limit is enforced for
                  sender safety. Connect a{" "}
                  {mailboxes.length === 1 ? "second" : "new"} mailbox (up to{" "}
                  {maxMailboxes} on {planName}, up to {planDailyCap}/day total)
                  to increase your daily sending rate.
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => {
                setAcceptHighVolumeRisk(false);
                setShowAdd(true);
              }}
              className="shrink-0 rounded-lg bg-amber-500 px-3.5 py-2 text-xs font-semibold text-zinc-950 hover:bg-amber-400"
            >
              Add Mailbox
            </button>
          </div>
        )}

      {loading ? (
        <div className="flex justify-center py-12">
          <Loader2 className="h-6 w-6 animate-spin text-emerald-500" />
        </div>
      ) : mailboxes.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-zinc-300 bg-white p-12 text-center dark:border-white/15 dark:bg-[#111115]">
          <span className="mx-auto inline-flex h-12 w-12 items-center justify-center rounded-xl border border-zinc-200/90 bg-zinc-50 dark:border-white/10 dark:bg-white/[0.04]">
            <MailboxGaugeIcon className="h-7 w-7" />
          </span>
          <p className="mt-3 text-sm font-medium text-zinc-700 dark:text-zinc-300">
            No mailboxes connected yet
          </p>
          <p className="mt-1 text-xs text-zinc-500">
            Connect Gmail/Workspace, Spacemail, Namecheap Private Email, Zoho, Fastmail, or custom SMTP/IMAP.
          </p>
        </div>
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {mailboxes.map((mb) => {
            const pct = mb.dailyCap > 0 ? Math.min(100, Math.round((mb.sentToday / mb.dailyCap) * 100)) : 0;
            return (
              <div
                key={mb.id}
                className="rounded-2xl border border-zinc-200 bg-white p-4 sm:p-5 dark:border-white/10 dark:bg-[#111115]"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="break-all font-semibold text-zinc-900 dark:text-white">
                        {mb.fromAddress}
                      </p>
                      <span
                        className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-medium uppercase ${
                          mb.isActive
                            ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-400"
                            : "bg-zinc-500/15 text-zinc-600 dark:text-zinc-400"
                        }`}
                      >
                        {mb.isActive ? "Active" : "Paused"}
                      </span>
                    </div>
                    <p className="mt-0.5 break-all text-xs text-zinc-500">
                      {mb.fromName} · {mb.provider} · {mb.smtpHost}:{mb.smtpPort}
                      {mb.imapEnabled ? " · IMAP ON" : ""}
                    </p>
                  </div>
                  <div className="flex shrink-0 items-center gap-1">
                    <button
                      type="button"
                      onClick={() => handleToggle(mb)}
                      className="rounded-lg p-1.5 text-zinc-500 hover:bg-zinc-100 hover:text-zinc-900 dark:hover:bg-white/10 dark:hover:text-white"
                      title={mb.isActive ? "Pause mailbox" : "Enable mailbox"}
                    >
                      <Power className="h-4 w-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleTestExisting(mb.id)}
                      disabled={testingId === mb.id}
                      className="rounded-lg p-1.5 text-zinc-500 hover:bg-zinc-100 hover:text-emerald-400 dark:hover:bg-white/10"
                      title="Test SMTP & IMAP"
                    >
                      {testingId === mb.id ? (
                        <Loader2 className="h-4 w-4 animate-spin" />
                      ) : (
                        <ShieldCheck className="h-4 w-4" />
                      )}
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDelete(mb.id)}
                      className="rounded-lg p-1.5 text-zinc-500 hover:text-red-400"
                      title="Delete mailbox"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                </div>

                <div className="mt-4">
                  <div className="flex items-center justify-between text-xs text-zinc-500">
                    <span>Sent today</span>
                    <div className="flex items-center gap-2">
                      <span className="font-medium text-zinc-800 dark:text-zinc-200">
                        {mb.sentToday} / {mb.dailyCap}
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          if (editingPassId === mb.id) {
                            setEditingPassId(null);
                            setEditPassValue("");
                            setEditPassError(null);
                          } else {
                            setEditingPassId(mb.id);
                            setEditPassValue("");
                            setEditPassError(null);
                            setEditingCapId(null);
                          }
                        }}
                        className={`inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[11px] font-medium ${
                          mb.lastError || !mb.isActive
                            ? "bg-amber-500/15 text-amber-700 hover:bg-amber-500/25 dark:text-amber-300"
                            : "text-zinc-600 hover:bg-zinc-100 dark:text-zinc-400 dark:hover:bg-white/10"
                        }`}
                      >
                        <Pencil className="h-3 w-3" />
                        Update password
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          if (editingCapId === mb.id) {
                            setEditingCapId(null);
                            setEditCapRiskAccepted(false);
                          } else {
                            setEditingCapId(mb.id);
                            setEditCapValue(mb.dailyCap);
                            setEditCapRiskAccepted(false);
                            setEditingPassId(null);
                            setEditPassError(null);
                          }
                        }}
                        className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[11px] font-medium text-emerald-600 hover:bg-emerald-500/10 dark:text-emerald-400"
                      >
                        <Pencil className="h-3 w-3" />
                        Edit cap
                      </button>
                    </div>
                  </div>
                  <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-zinc-200 dark:bg-white/10">
                    <div
                      className="h-full rounded-full bg-emerald-500"
                      style={{ width: `${pct}%` }}
                    />
                  </div>

                  {editingCapId === mb.id && (
                    <div className="mt-3 space-y-2.5 rounded-xl border border-zinc-200 bg-zinc-50 p-3 dark:border-white/10 dark:bg-white/[0.03]">
                      <div className="flex flex-wrap items-center gap-2">
                        <label className="text-xs font-medium text-zinc-600 dark:text-zinc-300">
                          Daily limit (max {maxPerMailboxCap}/mailbox)
                        </label>
                        <input
                          type="number"
                          min={1}
                          max={maxPerMailboxCap}
                          value={editCapValue}
                          onChange={(e) => {
                            const v = Number(e.target.value);
                            setEditCapValue(v);
                            if (v <= HIGH_VOLUME_DAILY_CAP_THRESHOLD) {
                              setEditCapRiskAccepted(false);
                            }
                          }}
                          className="w-24 rounded-lg border border-zinc-200 bg-white px-2.5 py-1.5 text-xs text-zinc-900 focus:border-emerald-500 focus:outline-none dark:border-white/10 dark:bg-white/5 dark:text-white"
                        />
                        <button
                          type="button"
                          disabled={
                            savingCap ||
                            (editCapValue > HIGH_VOLUME_DAILY_CAP_THRESHOLD &&
                              !editCapRiskAccepted)
                          }
                          onClick={() => handleSaveCap(mb.id)}
                          className="inline-flex items-center gap-1 rounded-lg bg-emerald-500 px-3 py-1.5 text-xs font-semibold text-zinc-950 hover:bg-emerald-400 disabled:opacity-50"
                        >
                          {savingCap && <Loader2 className="h-3 w-3 animate-spin" />}
                          Save
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setEditingCapId(null);
                            setEditCapRiskAccepted(false);
                          }}
                          className="rounded-lg border border-zinc-200 px-2.5 py-1.5 text-xs font-medium text-zinc-600 hover:bg-zinc-100 dark:border-white/10 dark:text-zinc-300 dark:hover:bg-white/5"
                        >
                          Cancel
                        </button>
                      </div>

                      {editCapValue > HIGH_VOLUME_DAILY_CAP_THRESHOLD && (
                        <div className="space-y-2 rounded-lg border border-amber-300 bg-amber-50 p-2.5 text-[11px] leading-relaxed text-amber-900 dark:border-amber-500/40 dark:bg-amber-500/10 dark:text-amber-200">
                          <div className="flex items-start gap-2">
                            <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-600 dark:text-amber-400" />
                            <p>
                              <strong>High-volume risk warning:</strong> Sending over{" "}
                              {HIGH_VOLUME_DAILY_CAP_THRESHOLD} emails/day from a single
                              mailbox significantly increases the risk of spam/junk
                              placement, SMTP rate limits, temporary or permanent account
                              suspension, and domain reputation damage.
                            </p>
                          </div>
                          <label className="flex cursor-pointer items-start gap-2 font-medium">
                            <input
                              type="checkbox"
                              checked={editCapRiskAccepted}
                              onChange={(e) => setEditCapRiskAccepted(e.target.checked)}
                              className="mt-0.5 accent-amber-500"
                            />
                            <span>
                              I understand the risks of sending over{" "}
                              {HIGH_VOLUME_DAILY_CAP_THRESHOLD} emails/day and accept the{" "}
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
                  )}
                </div>

                {editingPassId === mb.id && (
                  <div className="mt-3 space-y-2 rounded-xl border border-zinc-200 bg-zinc-50 p-3 dark:border-white/10 dark:bg-white/[0.03]">
                    <label className="block text-xs font-medium text-zinc-600 dark:text-zinc-300">
                      New {presets[mb.provider]?.passwordLabel || "SMTP / App Password"}
                    </label>
                    <div className="flex flex-wrap items-center gap-2">
                      <input
                        type="password"
                        value={editPassValue}
                        onChange={(e) => {
                          setEditPassValue(
                            mb.provider === "gmail"
                              ? e.target.value.replace(/\s+/g, "")
                              : e.target.value
                          );
                          if (editPassError) setEditPassError(null);
                        }}
                        placeholder="Paste new SMTP / App Password"
                        className="min-w-0 flex-1 rounded-lg border border-zinc-200 bg-white px-2.5 py-1.5 text-xs text-zinc-900 focus:border-emerald-500 focus:outline-none dark:border-white/10 dark:bg-white/5 dark:text-white"
                      />
                      <button
                        type="button"
                        disabled={savingPass || !editPassValue.trim()}
                        onClick={() => handleSavePass(mb)}
                        className="inline-flex items-center gap-1 rounded-lg bg-emerald-500 px-3 py-1.5 text-xs font-semibold text-zinc-950 hover:bg-emerald-400 disabled:opacity-50"
                      >
                        {savingPass && <Loader2 className="h-3 w-3 animate-spin" />}
                        Verify & Enable
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setEditingPassId(null);
                          setEditPassValue("");
                          setEditPassError(null);
                        }}
                        className="rounded-lg border border-zinc-200 px-2.5 py-1.5 text-xs font-medium text-zinc-600 hover:bg-zinc-100 dark:border-white/10 dark:text-zinc-300 dark:hover:bg-white/5"
                      >
                        Cancel
                      </button>
                    </div>
                    {mb.provider === "gmail" && (
                      <p className="text-[11px] text-zinc-500">
                        Spaces between the 4-character groups are removed automatically.
                      </p>
                    )}
                    {editPassError && (
                      <p className="rounded-lg bg-red-500/10 px-2.5 py-1.5 text-[11px] text-red-700 dark:text-red-400">
                        {editPassError}
                      </p>
                    )}
                  </div>
                )}

                {mb.lastError && (
                  <p className="mt-3 rounded-lg bg-red-500/10 px-2.5 py-1.5 text-[11px] text-red-700 dark:text-red-400">
                    {mb.lastError}
                  </p>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* Connect Mailbox Modal */}
      {showAdd && (
        <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-black/60 p-4 backdrop-blur-xs sm:items-center">
          <form
            onSubmit={handleSave}
            className="my-auto max-h-[92dvh] w-full max-w-lg overflow-y-auto rounded-2xl border border-zinc-200 bg-white p-4 shadow-2xl sm:p-6 dark:border-white/10 dark:bg-[#0f0f13]"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-semibold text-zinc-900 dark:text-white">
                Connect SMTP / IMAP Mailbox
              </h3>
              <button
                type="button"
                onClick={() => {
                  setShowAdd(false);
                  setAcceptHighVolumeRisk(false);
                }}
                className="rounded-lg p-1 text-zinc-500 hover:bg-zinc-100 hover:text-zinc-900 dark:text-zinc-400 dark:hover:bg-white/10 dark:hover:text-white"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="mt-4 flex flex-wrap gap-1.5">
              {Object.values(presets)
                .filter((p) => !p.hidden)
                .map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => applyPreset(p.id)}
                    className={`rounded-lg border px-2.5 py-1.5 text-xs font-medium ${
                      provider === p.id
                        ? "border-emerald-500/50 bg-emerald-500/15 text-emerald-700 dark:text-emerald-300"
                        : "border-zinc-200 text-zinc-600 hover:text-zinc-900 dark:border-white/10 dark:text-zinc-400 dark:hover:text-white"
                    }`}
                  >
                    {p.shortLabel || p.label.split(" / ")[0]}
                  </button>
                ))}
            </div>

            {(currentPreset?.tip || currentPreset?.steps?.length) && (
              <div className="mt-3 space-y-2 rounded-lg border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs text-emerald-900 dark:border-emerald-500/20 dark:bg-emerald-500/10 dark:text-emerald-200">
                {currentPreset.steps && currentPreset.steps.length > 0 ? (
                  <ol className="list-decimal space-y-1 pl-4 leading-relaxed">
                    {currentPreset.steps.map((step, i) => (
                      <li key={i}>{step}</li>
                    ))}
                  </ol>
                ) : (
                  <p>{currentPreset.tip}</p>
                )}

                {(currentPreset.secondaryHelpUrl || currentPreset.helpUrl) && (
                  <div className="flex flex-wrap gap-x-4 gap-y-1.5 pt-0.5">
                    {currentPreset.secondaryHelpUrl && (
                      <a
                        href={currentPreset.secondaryHelpUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 font-semibold text-emerald-700 underline hover:text-emerald-950 dark:text-emerald-300 dark:hover:text-white"
                      >
                        {currentPreset.secondaryHelpText || "Security settings"}
                        <ExternalLink className="h-3 w-3" />
                      </a>
                    )}
                    {currentPreset.helpUrl && (
                      <a
                        href={currentPreset.helpUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 font-semibold text-emerald-700 underline hover:text-emerald-950 dark:text-emerald-300 dark:hover:text-white"
                      >
                        {currentPreset.helpLinkText || "Open setup guide"}
                        <ExternalLink className="h-3 w-3" />
                      </a>
                    )}
                  </div>
                )}

                {currentPreset.workspaceTip && (
                  <p className="border-t border-emerald-200/80 pt-1.5 text-[11px] leading-relaxed text-emerald-800/90 dark:border-emerald-500/20 dark:text-emerald-200/80">
                    {currentPreset.workspaceTip}
                  </p>
                )}
              </div>
            )}

            <div className="mt-4 grid gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-medium text-zinc-600 dark:text-zinc-400">From Name</label>
                <input
                  required
                  value={fromName}
                  onChange={(e) => setFromName(e.target.value)}
                  placeholder="Alex Rivera"
                  className="w-full rounded-lg border border-zinc-200 bg-zinc-50 px-3 py-2 text-base text-zinc-900 focus:border-emerald-500 focus:outline-none sm:text-sm dark:border-white/10 dark:bg-white/5 dark:text-white"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-zinc-600 dark:text-zinc-400">Email Address</label>
                <input
                  type="email"
                  required
                  value={fromAddress}
                  onChange={(e) => setFromAddress(e.target.value)}
                  placeholder="alex@yourdomain.com"
                  className="w-full rounded-lg border border-zinc-200 bg-zinc-50 px-3 py-2 text-base text-zinc-900 focus:border-emerald-500 focus:outline-none sm:text-sm dark:border-white/10 dark:bg-white/5 dark:text-white"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-zinc-600 dark:text-zinc-400">
                  {currentPreset?.passwordLabel || "App Password / SMTP Pass"}
                </label>
                <input
                  type="password"
                  required
                  value={smtpPass}
                  onChange={(e) =>
                    setSmtpPass(
                      provider === "gmail"
                        ? e.target.value.replace(/\s+/g, "")
                        : e.target.value
                    )
                  }
                  placeholder="••••••••••••••••"
                  className="w-full rounded-lg border border-zinc-200 bg-zinc-50 px-3 py-2 text-base text-zinc-900 focus:border-emerald-500 focus:outline-none sm:text-sm dark:border-white/10 dark:bg-white/5 dark:text-white"
                />
                {provider === "gmail" && (
                  <p className="mt-1 text-[11px] text-zinc-500">
                    Google shows 4 groups of 4 letters — spaces are removed automatically when pasted.
                  </p>
                )}
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-zinc-600 dark:text-zinc-400">
                  Daily Send Limit (max {maxPerMailboxCap}/mailbox)
                </label>
                <input
                  type="number"
                  min={1}
                  max={maxPerMailboxCap}
                  value={dailyCap}
                  onChange={(e) => {
                    const v = Number(e.target.value);
                    setDailyCap(v);
                    if (v <= HIGH_VOLUME_DAILY_CAP_THRESHOLD) {
                      setAcceptHighVolumeRisk(false);
                    }
                  }}
                  className="w-full rounded-lg border border-zinc-200 bg-zinc-50 px-3 py-2 text-base text-zinc-900 focus:border-emerald-500 focus:outline-none sm:text-sm dark:border-white/10 dark:bg-white/5 dark:text-white"
                />
              </div>
              {dailyCap > HIGH_VOLUME_DAILY_CAP_THRESHOLD && (
                <div className="sm:col-span-2 space-y-2 rounded-xl border border-amber-300 bg-amber-50 p-3 text-xs leading-relaxed text-amber-900 dark:border-amber-500/40 dark:bg-amber-500/10 dark:text-amber-200">
                  <div className="flex items-start gap-2">
                    <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
                    <p>
                      <strong>High-volume risk warning:</strong> Sending over{" "}
                      {HIGH_VOLUME_DAILY_CAP_THRESHOLD} emails/day from a single
                      mailbox increases the risk of spam/junk placement, SMTP rate
                      limits, temporary or permanent mailbox suspension, and domain
                      reputation damage.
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
                      {HIGH_VOLUME_DAILY_CAP_THRESHOLD} emails/day and accept the{" "}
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

            <div className="mt-4">
              <button
                type="button"
                onClick={() => setShowAdvanced((v) => !v)}
                className="inline-flex items-center gap-1.5 text-xs font-medium text-zinc-500 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-white"
              >
                {showAdvanced ? (
                  <ChevronUp className="h-3.5 w-3.5" />
                ) : (
                  <ChevronDown className="h-3.5 w-3.5" />
                )}
                {provider === "custom"
                  ? "SMTP / IMAP server settings"
                  : "Advanced SMTP / IMAP settings (auto-filled)"}
              </button>

              {showAdvanced && (
                <div className="mt-3 grid gap-3 rounded-xl border border-zinc-200 bg-zinc-50/70 p-3 sm:grid-cols-2 dark:border-white/10 dark:bg-white/[0.02]">
                  <div className="sm:col-span-2">
                    <label className="mb-1 block text-xs font-medium text-zinc-600 dark:text-zinc-400">
                      SMTP Username (optional if same as email)
                    </label>
                    <input
                      value={smtpUser}
                      onChange={(e) => setSmtpUser(e.target.value)}
                      placeholder={fromAddress || "username"}
                      className="w-full rounded-lg border border-zinc-200 bg-white px-3 py-2 text-base text-zinc-900 focus:border-emerald-500 focus:outline-none sm:text-sm dark:border-white/10 dark:bg-white/5 dark:text-white"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-medium text-zinc-600 dark:text-zinc-400">SMTP Host</label>
                    <input
                      required
                      value={smtpHost}
                      onChange={(e) => setSmtpHost(e.target.value)}
                      placeholder="smtp.example.com"
                      className="w-full rounded-lg border border-zinc-200 bg-white px-3 py-2 text-base text-zinc-900 focus:border-emerald-500 focus:outline-none sm:text-sm dark:border-white/10 dark:bg-white/5 dark:text-white"
                    />
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="mb-1 block text-xs font-medium text-zinc-600 dark:text-zinc-400">Port</label>
                      <input
                        type="number"
                        required
                        value={smtpPort}
                        onChange={(e) => {
                          const p = Number(e.target.value);
                          setSmtpPort(p);
                          setSmtpSecure(p === 465);
                        }}
                        className="w-full rounded-lg border border-zinc-200 bg-white px-3 py-2 text-base text-zinc-900 focus:border-emerald-500 focus:outline-none sm:text-sm dark:border-white/10 dark:bg-white/5 dark:text-white"
                      />
                    </div>
                    <div className="flex items-end pb-2">
                      <label className="inline-flex items-center gap-2 text-xs text-zinc-700 dark:text-zinc-300">
                        <input
                          type="checkbox"
                          checked={smtpSecure}
                          onChange={(e) => setSmtpSecure(e.target.checked)}
                          className="accent-emerald-500"
                        />
                        SSL/TLS
                      </label>
                    </div>
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-medium text-zinc-600 dark:text-zinc-400">
                      IMAP Host (for replies/bounces)
                    </label>
                    <input
                      value={imapHost}
                      onChange={(e) => setImapHost(e.target.value)}
                      placeholder="imap.example.com"
                      className="w-full rounded-lg border border-zinc-200 bg-white px-3 py-2 text-base text-zinc-900 focus:border-emerald-500 focus:outline-none sm:text-sm dark:border-white/10 dark:bg-white/5 dark:text-white"
                    />
                  </div>
                  <div className="flex items-end pb-2">
                    <label className="inline-flex items-center gap-2 text-xs text-zinc-700 dark:text-zinc-300">
                      <input
                        type="checkbox"
                        checked={imapEnabled}
                        onChange={(e) => setImapEnabled(e.target.checked)}
                        className="accent-emerald-500"
                      />
                      Enable read-only IMAP sync
                    </label>
                  </div>
                </div>
              )}
            </div>

            {formTestResult && (
              <p
                className={`mt-3 rounded-lg px-3 py-2 text-xs ${
                  formTestResult.includes("Failed") || formTestResult.startsWith("Error")
                    ? "bg-red-500/10 text-red-700 dark:text-red-400"
                    : "bg-emerald-500/10 text-emerald-700 dark:text-emerald-400"
                }`}
              >
                {formTestResult}
              </p>
            )}

            <div className="mt-5 flex flex-col-reverse gap-2 sm:flex-row sm:items-center sm:justify-between">
              <button
                type="button"
                onClick={handleTestForm}
                disabled={testingForm || !smtpPass}
                className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-zinc-200 bg-zinc-50 px-3.5 py-2 text-xs font-medium text-zinc-700 hover:bg-zinc-100 disabled:opacity-50 dark:border-white/15 dark:bg-white/5 dark:text-zinc-200 dark:hover:bg-white/10"
              >
                {testingForm && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                Test Connection
              </button>
              <div className="grid grid-cols-2 gap-2 sm:flex">
                <button
                  type="button"
                  onClick={() => {
                    setShowAdd(false);
                    setAcceptHighVolumeRisk(false);
                  }}
                  className="rounded-lg border border-zinc-200 px-4 py-2 text-xs font-medium text-zinc-700 hover:bg-zinc-100 dark:border-white/10 dark:text-zinc-300 dark:hover:bg-white/5"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={
                    saving ||
                    (dailyCap > HIGH_VOLUME_DAILY_CAP_THRESHOLD &&
                      !acceptHighVolumeRisk)
                  }
                  className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-emerald-500 px-4 py-2 text-xs font-semibold text-zinc-950 hover:bg-emerald-400 disabled:opacity-60"
                >
                  {saving && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                  Save Mailbox
                </button>
              </div>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
