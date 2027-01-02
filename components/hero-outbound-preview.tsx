"use client";

import { useEffect, useState } from "react";
import {
  CheckCircle2,
  Mail,
  Pause,
  Play,
  ShieldCheck,
  Sparkles,
  XCircle,
} from "lucide-react";
import {
  AutopilotOrbIcon,
  DraftPenIcon,
  EnvelopeVerifyIcon,
  OutboundTrackIcon,
  RadarScopeIcon,
} from "@/components/icons/outbound-icons";
import { cn } from "@/lib/utils";

interface ProspectItem {
  domain: string;
  company: string;
  fit: number;
  angle: string;
  email: string;
}

interface VerificationStep {
  label: string;
  detail: string;
  status: "pass" | "fallback" | "verified";
}

type ActivityLogTag =
  | "autopilot"
  | "scout"
  | "ai"
  | "verifier"
  | "mailer"
  | "bounce"
  | "imap";

interface ActivityLogEntry {
  id: string;
  time: string;
  tag: ActivityLogTag;
  tone: "muted" | "emerald" | "amber";
  message: string;
}

interface HeroScenario {
  domain: string;
  price: string;
  style: string;
  sender: string;
  scopes: string[];
  prospects: ProspectItem[];
  verification: VerificationStep[];
  subject: string;
  subjectBadge: string;
  pitchBody: string;
  replyDelay: string;
  replyQuote: string;
  logs: ActivityLogEntry[];
}

const SCENARIOS: HeroScenario[] = [
  {
    domain: "cloudpulse.com",
    price: "$4,800 BIN",
    style: "Direct Owner",
    sender: "you@yourdomain.com",
    scopes: [
      "TLD Variants",
      "SSL Scans",
      "Funded Startups",
      "GitHub & Apps",
      "Directories",
    ],
    prospects: [
      {
        domain: "cloudpulse.io",
        company: "CloudPulse Labs",
        fit: 94,
        angle: "TLD Upgrade",
        email: "founders@cloudpulse.io",
      },
      {
        domain: "getcloudpulse.com",
        company: "CloudPulse Monitor",
        fit: 88,
        angle: "Workaround",
        email: "hello@getcloudpulse.com",
      },
      {
        domain: "cloudpulse.dev",
        company: "Pulse Observability",
        fit: 81,
        angle: "SSL & GitHub",
        email: "ops@cloudpulse.dev",
      },
    ],
    verification: [
      {
        label: "MX record valid",
        detail: "aspmx.l.google.com",
        status: "pass",
      },
      {
        label: "Disposable & trap guard",
        detail: "Passed role & blocklist check",
        status: "pass",
      },
      {
        label: "Skipped info@cloudpulse.io",
        detail: "Catch-all / low reply signal",
        status: "fallback",
      },
      {
        label: "Verified founders@cloudpulse.io",
        detail: "SMTP Valid · Deliverable",
        status: "verified",
      },
    ],
    subject: "Brief note on cloudpulse .com",
    subjectBadge: "Unique subject #4/22",
    pitchBody:
      "Hi CloudPulse Labs team,\n\nI own cloudpulse.com and noticed you operate on cloudpulse.io. Upgrading to the .com can eliminate type-in traffic leakage and strengthen direct brand trust.\n\nI have it listed at $4,800. You can visit cloudpulse.com directly in your browser to buy it now, or reply here with any questions.\n\nBest,\nAlex",
    replyDelay: "2h 14m after send",
    replyQuote:
      "Hey Alex — great timing, we're prepping our Series A rebrand next month. Would love to lock down cloudpulse.com. Can we wrap this up this week?",
    logs: [
      {
        id: "cp-1",
        time: "5:23:41 PM",
        tag: "autopilot",
        tone: "muted",
        message: 'Launched "cloudpulse.com" ($4,800) · 12m pacing · min fit 70.',
      },
      {
        id: "cp-2",
        time: "5:23:48 PM",
        tag: "scout",
        tone: "muted",
        message: "Scanning 8 scopes across 20+ live sources for cloudpulse.com...",
      },
      {
        id: "cp-3",
        time: "5:24:06 PM",
        tag: "scout",
        tone: "muted",
        message: "Round 1: queued 38 brand-new prospect domains. Starting enrichment...",
      },
      {
        id: "cp-4",
        time: "5:24:19 PM",
        tag: "ai",
        tone: "muted",
        message: "Skipped runtimewire.com (AI filter): News publisher, not a potential buyer.",
      },
      {
        id: "cp-5",
        time: "5:24:28 PM",
        tag: "verifier",
        tone: "amber",
        message: "Skipped info@cloudpulse.io [catch_all] — trying candidate fallback.",
      },
      {
        id: "cp-6",
        time: "5:24:40 PM",
        tag: "verifier",
        tone: "muted",
        message: "Draft ready cloudpulse.io -> founders@cloudpulse.io [smtp_valid] (AI, fit 94/100).",
      },
      {
        id: "cp-7",
        time: "5:24:51 PM",
        tag: "ai",
        tone: "muted",
        message: 'Assigned unique subject #4/22: "Brief note on cloudpulse .com"',
      },
      {
        id: "cp-8",
        time: "5:29:46 PM",
        tag: "mailer",
        tone: "emerald",
        message: "Pitch sent to founders@cloudpulse.io (cloudpulse.io, fit 94/100) via SMTP.",
      },
      {
        id: "cp-9",
        time: "5:34:12 PM",
        tag: "bounce",
        tone: "amber",
        message: "Hard bounce for old@pulse-app.net — cancelled follow-ups & auto-suppressed.",
      },
      {
        id: "cp-10",
        time: "7:43:18 PM",
        tag: "imap",
        tone: "emerald",
        message: "Buyer reply detected from founders@cloudpulse.io — follow-ups auto-paused.",
      },
    ],
  },
  {
    domain: "payflow.ai",
    price: "$6,500 BIN",
    style: "Brand Upgrade",
    sender: "you@yourdomain.com",
    scopes: [
      "TLD Variants",
      "SSL Scans",
      "Funded Startups",
      "GitHub & Apps",
      "Directories",
    ],
    prospects: [
      {
        domain: "payflow.io",
        company: "PayFlow Treasury",
        fit: 96,
        angle: "Funded Startup",
        email: "ceo@payflow.io",
      },
      {
        domain: "usepayflow.com",
        company: "PayFlow Billing",
        fit: 89,
        angle: "App & Web",
        email: "team@usepayflow.com",
      },
      {
        domain: "payflowhq.com",
        company: "PayFlow Systems",
        fit: 84,
        angle: "Exact Variant",
        email: "hello@payflowhq.com",
      },
    ],
    verification: [
      {
        label: "MX record valid",
        detail: "mail.payflow.io (Google Workspace)",
        status: "pass",
      },
      {
        label: "Disposable & trap guard",
        detail: "Clean corporate domain",
        status: "pass",
      },
      {
        label: "Skipped press@payflow.io",
        detail: "Non-buyer alias detected",
        status: "fallback",
      },
      {
        label: "Verified ceo@payflow.io",
        detail: "SMTP Valid · Deliverable",
        status: "verified",
      },
    ],
    subject: "payflow .ai — brand upgrade for payflow .io?",
    subjectBadge: "Unique subject #11/22",
    pitchBody:
      "Hi PayFlow Treasury team,\n\nI'm the owner of payflow.ai. Since you're building AI-assisted treasury workflows on payflow.io, owning the matching .ai could keep brand traffic and customer emails clean as you scale.\n\nIt's listed at $6,500. Feel free to visit payflow.ai directly or simply reply here to talk through a smooth transfer.\n\nBest regards,\nAlex",
    replyDelay: "47m after send",
    replyQuote:
      "Thanks for reaching out directly. We actually discussed buying the .ai for our copilot launch. Let's move forward at $6,500 if we can transfer quickly.",
    logs: [
      {
        id: "pf-1",
        time: "2:10:09 PM",
        tag: "autopilot",
        tone: "muted",
        message: 'Launched "payflow.ai" ($6,500) · 12m pacing · min fit 70.',
      },
      {
        id: "pf-2",
        time: "2:10:15 PM",
        tag: "scout",
        tone: "muted",
        message: "Scanning TLD variants, SSL certs, funded startups & app stores...",
      },
      {
        id: "pf-3",
        time: "2:10:34 PM",
        tag: "scout",
        tone: "muted",
        message: "Round 1: queued 44 brand-new prospect domains. Starting enrichment...",
      },
      {
        id: "pf-4",
        time: "2:10:48 PM",
        tag: "ai",
        tone: "muted",
        message: "Skipped huddlekit.com (AI filter): Blog listicle, not a company decision-maker.",
      },
      {
        id: "pf-5",
        time: "2:11:02 PM",
        tag: "verifier",
        tone: "amber",
        message: "Skipped press@payflow.io [role_alias] — trying candidate fallback.",
      },
      {
        id: "pf-6",
        time: "2:11:14 PM",
        tag: "verifier",
        tone: "muted",
        message: "Draft ready payflow.io -> ceo@payflow.io [smtp_valid] (AI, fit 96/100).",
      },
      {
        id: "pf-7",
        time: "2:11:25 PM",
        tag: "ai",
        tone: "muted",
        message: 'Assigned unique subject #11/22: "payflow .ai — brand upgrade for payflow .io?"',
      },
      {
        id: "pf-8",
        time: "2:16:04 PM",
        tag: "mailer",
        tone: "emerald",
        message: "Pitch sent to ceo@payflow.io (payflow.io, fit 96/100) via SMTP.",
      },
      {
        id: "pf-9",
        time: "2:29:18 PM",
        tag: "mailer",
        tone: "emerald",
        message: "Pitch sent to team@usepayflow.com (usepayflow.com, fit 89/100) via SMTP.",
      },
      {
        id: "pf-10",
        time: "3:03:22 PM",
        tag: "imap",
        tone: "emerald",
        message: "Buyer reply detected from ceo@payflow.io — follow-ups auto-paused.",
      },
    ],
  },
  {
    domain: "novagrid.io",
    price: "$2,400 BIN",
    style: "Ultra-Short",
    sender: "you@yourdomain.com",
    scopes: [
      "TLD Variants",
      "SSL Scans",
      "Funded Startups",
      "GitHub & Apps",
      "Directories",
    ],
    prospects: [
      {
        domain: "novagrid.dev",
        company: "NovaGrid Energy",
        fit: 92,
        angle: "SSL & Web",
        email: "alex@novagrid.dev",
      },
      {
        domain: "getnovagrid.com",
        company: "NovaGrid Storage",
        fit: 86,
        angle: "Directory",
        email: "founders@getnovagrid.com",
      },
      {
        domain: "novagrid.app",
        company: "NovaGrid Control",
        fit: 82,
        angle: "App Store",
        email: "hi@novagrid.app",
      },
    ],
    verification: [
      {
        label: "MX record valid",
        detail: "mx1.fastmail.com",
        status: "pass",
      },
      {
        label: "Disposable & trap guard",
        detail: "Passed role & blocklist check",
        status: "pass",
      },
      {
        label: "Skipped noreply@novagrid.dev",
        detail: "No-reply pattern excluded",
        status: "fallback",
      },
      {
        label: "Verified alex@novagrid.dev",
        detail: "SMTP Valid · Deliverable",
        status: "verified",
      },
    ],
    subject: "novagrid .io — quick note",
    subjectBadge: "Unique subject #7/22",
    pitchBody:
      "Hi NovaGrid Energy team,\n\nI own novagrid.io and it's currently available at $2,400. Let me know if upgrading from novagrid.dev is relevant for your brand — happy to chat.\n\nAlex",
    replyDelay: "1h 08m after send",
    replyQuote:
      "Short and clear — appreciate that. We're interested in novagrid.io for our public API docs. How do you prefer to handle the transfer?",
    logs: [
      {
        id: "ng-1",
        time: "11:04:18 AM",
        tag: "autopilot",
        tone: "muted",
        message: 'Launched "novagrid.io" ($2,400) · 12m pacing · min fit 70.',
      },
      {
        id: "ng-2",
        time: "11:04:24 AM",
        tag: "scout",
        tone: "muted",
        message: "Scanning 8 discovery scopes for matching active businesses...",
      },
      {
        id: "ng-3",
        time: "11:04:41 AM",
        tag: "scout",
        tone: "muted",
        message: "Round 1: queued 31 brand-new prospect domains. Starting enrichment...",
      },
      {
        id: "ng-4",
        time: "11:04:55 AM",
        tag: "ai",
        tone: "muted",
        message: "Skipped foss-grid.org (AI filter): Open-source directory, not a buyer.",
      },
      {
        id: "ng-5",
        time: "11:05:09 AM",
        tag: "verifier",
        tone: "amber",
        message: "Skipped noreply@novagrid.dev [no_reply] — trying candidate fallback.",
      },
      {
        id: "ng-6",
        time: "11:05:22 AM",
        tag: "verifier",
        tone: "muted",
        message: "Draft ready novagrid.dev -> alex@novagrid.dev [smtp_valid] (AI, fit 92/100).",
      },
      {
        id: "ng-7",
        time: "11:05:31 AM",
        tag: "ai",
        tone: "muted",
        message: 'Assigned unique subject #7/22: "novagrid .io — quick note"',
      },
      {
        id: "ng-8",
        time: "11:10:05 AM",
        tag: "mailer",
        tone: "emerald",
        message: "Pitch sent to alex@novagrid.dev (novagrid.dev, fit 92/100) via SMTP.",
      },
      {
        id: "ng-9",
        time: "11:18:47 AM",
        tag: "bounce",
        tone: "amber",
        message: "Hard bounce for hi@grid-demo.co — cancelled follow-ups & auto-suppressed.",
      },
      {
        id: "ng-10",
        time: "12:18:19 PM",
        tag: "imap",
        tone: "emerald",
        message: "Buyer reply detected from alex@novagrid.dev — follow-ups auto-paused.",
      },
    ],
  },
];

const STAGES = [
  { id: 0, label: "Discover", icon: RadarScopeIcon },
  { id: 1, label: "Verify", icon: EnvelopeVerifyIcon },
  { id: 2, label: "Pitch", icon: DraftPenIcon },
  { id: 3, label: "Reply", icon: OutboundTrackIcon },
] as const;

const TOTAL_STEPS = STAGES.length * 2;
const AUTO_TICK_MS = 1900;

export function HeroOutboundPreview() {
  const [{ scenarioIdx, stepIdx }, setCursor] = useState({
    scenarioIdx: 0,
    stepIdx: 0,
  });
  const [paused, setPaused] = useState(false);
  const [hovered, setHovered] = useState(false);

  const scenario = SCENARIOS[scenarioIdx];
  const stageIdx = Math.floor(stepIdx / 2);
  const topProspect = scenario.prospects[0];
  const visibleLogs = scenario.logs.slice(stepIdx, stepIdx + 3);
  const isAnimating = !paused && !hovered;

  useEffect(() => {
    if (!isAnimating) return;
    if (
      typeof window !== "undefined" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches
    ) {
      return;
    }

    const timer = window.setInterval(() => {
      setCursor((prev) => {
        if (prev.stepIdx < TOTAL_STEPS - 1) {
          return { scenarioIdx: prev.scenarioIdx, stepIdx: prev.stepIdx + 1 };
        }
        return {
          scenarioIdx: (prev.scenarioIdx + 1) % SCENARIOS.length,
          stepIdx: 0,
        };
      });
    }, AUTO_TICK_MS);

    return () => window.clearInterval(timer);
  }, [isAnimating]);

  function handleSelectScenario(index: number) {
    setCursor({ scenarioIdx: index, stepIdx: 0 });
  }

  function handleSelectStage(stageIndex: number) {
    setCursor((prev) => ({
      scenarioIdx: prev.scenarioIdx,
      stepIdx: stageIndex * 2 + 1,
    }));
    setPaused(true);
  }

  return (
    <div
      className="relative mx-auto min-w-0 w-full max-w-3xl text-left"
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
    >
      {/* Ambient emerald glow */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 rounded-none bg-gradient-to-br from-emerald-500/20 via-teal-500/5 to-transparent opacity-80 blur-2xl sm:-inset-3 dark:from-emerald-500/18 dark:via-teal-400/6"
      />

      <div className="relative overflow-hidden rounded-none border border-zinc-300/90 bg-white/95 shadow-2xl shadow-zinc-900/10 backdrop-blur-xl dark:border-white/15 dark:bg-[#0d0d12]/95 dark:shadow-black/50">
        {/* Top bar: Sample domain switcher + Play/Pause */}
        <div className="flex items-center justify-between gap-1.5 border-b border-zinc-200/90 bg-zinc-50/90 px-2.5 py-2 sm:gap-2 sm:px-4 sm:py-2.5 dark:border-white/10 dark:bg-white/[0.025]">
          <div
            className="no-scrollbar flex min-w-0 flex-1 items-center gap-1 overflow-x-auto sm:gap-1.5"
            role="group"
            aria-label="Sample domain campaigns"
          >
            {SCENARIOS.map((item, idx) => {
              const active = idx === scenarioIdx;
              return (
                <button
                  key={item.domain}
                  type="button"
                  onClick={() => handleSelectScenario(idx)}
                  aria-pressed={active}
                  className={cn(
                    "shrink-0 rounded-none px-2 py-1 text-[11px] font-medium transition-colors sm:px-2.5 sm:text-xs",
                    active
                      ? "bg-zinc-900 text-white shadow-xs dark:bg-emerald-500/15 dark:text-emerald-300 dark:ring-1 dark:ring-emerald-500/35"
                      : "text-zinc-600 hover:bg-zinc-200/70 hover:text-zinc-900 dark:text-zinc-400 dark:hover:bg-white/[0.06] dark:hover:text-zinc-200"
                  )}
                >
                  {item.domain}
                </button>
              );
            })}
          </div>

          <div className="flex shrink-0 items-center gap-1.5">
            <span className="hidden rounded-none border border-emerald-500/25 bg-emerald-500/10 px-2 py-0.5 text-[10px] font-semibold text-emerald-700 sm:inline-block dark:text-emerald-300">
              {scenario.price}
            </span>
            <button
              type="button"
              onClick={() => setPaused((v) => !v)}
              aria-label={paused ? "Resume preview autoplay" : "Pause preview autoplay"}
              title={paused ? "Resume preview" : "Pause preview"}
              className="inline-flex h-7 items-center gap-1.5 rounded-none border border-zinc-200 bg-white px-2 text-[11px] font-medium text-zinc-600 transition hover:bg-zinc-100 hover:text-zinc-900 dark:border-white/10 dark:bg-white/[0.04] dark:text-zinc-300 dark:hover:bg-white/10 dark:hover:text-white"
            >
              <span
                className={cn(
                  "h-1.5 w-1.5 rounded-none",
                  isAnimating
                    ? "animate-pulse bg-emerald-500"
                    : "bg-zinc-400 dark:bg-zinc-500"
                )}
              />
              {paused ? (
                <Play className="h-3 w-3" />
              ) : (
                <Pause className="h-3 w-3" />
              )}
            </button>
          </div>
        </div>

        {/* 4-step pipeline stepper */}
        <div
          role="tablist"
          aria-label="Outbound pipeline stages"
          className="grid grid-cols-4 border-b border-zinc-200/80 bg-white/70 dark:border-white/10 dark:bg-white/[0.015]"
        >
          {STAGES.map((stage, idx) => {
            const Icon = stage.icon;
            const active = idx === stageIdx;
            const completed = idx < stageIdx;
            return (
              <button
                key={stage.label}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => handleSelectStage(idx)}
                className={cn(
                  "relative flex flex-col items-center justify-center gap-1 px-1 py-2 text-[10px] font-medium transition-colors sm:flex-row sm:gap-1.5 sm:px-2 sm:py-2.5 sm:text-xs",
                  active
                    ? "text-emerald-700 dark:text-emerald-300"
                    : completed
                      ? "text-zinc-700 hover:text-zinc-900 dark:text-zinc-300 dark:hover:text-white"
                      : "text-zinc-400 hover:text-zinc-700 dark:text-zinc-500 dark:hover:text-zinc-300"
                )}
              >
                <Icon
                  className={cn(
                    "h-4 w-4 shrink-0 transition-opacity",
                    active ? "opacity-100" : completed ? "opacity-80" : "opacity-50"
                  )}
                />
                <span>{stage.label}</span>
                {active && (
                  <span className="absolute inset-x-0 bottom-0 h-[2px] rounded-none bg-emerald-500" />
                )}
              </button>
            );
          })}
        </div>

        {/* Stage viewport (fixed min-height prevents layout shift) */}
        <div className="min-h-[328px] p-3 sm:min-h-[308px] sm:p-5">
          <div
            key={`${scenario.domain}-${stageIdx}`}
            className="animate-hero-stage"
          >
            {stageIdx === 0 && (
              <div className="space-y-3 sm:space-y-3.5">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="text-[11px] font-semibold uppercase tracking-wider text-emerald-600 dark:text-emerald-400">
                      8-Scope Buyer Discovery
                    </p>
                    <p className="mt-0.5 text-xs text-zinc-500 dark:text-zinc-400">
                      Matched live end-user brands for{" "}
                      <strong className="font-semibold text-zinc-800 dark:text-zinc-200">
                        {scenario.domain}
                      </strong>
                    </p>
                  </div>
                  <span className="shrink-0 rounded-none border border-emerald-500/25 bg-emerald-500/10 px-2 py-0.5 text-[10px] font-semibold text-emerald-700 dark:text-emerald-300">
                    3 top fits
                  </span>
                </div>

                <div className="flex flex-wrap gap-1.5">
                  {scenario.scopes.map((scope) => (
                    <span
                      key={scope}
                      className="rounded-none border border-zinc-200 bg-zinc-50 px-2 py-0.5 text-[10px] font-medium text-zinc-600 dark:border-white/10 dark:bg-white/[0.04] dark:text-zinc-300"
                    >
                      {scope}
                    </span>
                  ))}
                </div>

                <div className="divide-y divide-zinc-200 border border-zinc-200 dark:divide-white/10 dark:border-white/10">
                  {scenario.prospects.map((prospect, idx) => (
                    <div
                      key={prospect.domain}
                      className={cn(
                        "flex items-center justify-between gap-2 rounded-none px-2.5 py-2 sm:gap-3 sm:px-3 sm:py-2.5",
                        idx === 0
                          ? "bg-emerald-50/75 dark:bg-emerald-500/[0.08]"
                          : "bg-zinc-50/60 dark:bg-white/[0.02]"
                      )}
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
                          <span className="break-all text-xs font-semibold text-zinc-900 sm:truncate sm:text-sm dark:text-white">
                            {prospect.domain}
                          </span>
                          <span className="hidden rounded-none border border-zinc-200 bg-white px-1.5 py-0.5 text-[10px] font-medium text-zinc-600 sm:inline-block dark:border-white/10 dark:bg-white/[0.06] dark:text-zinc-300">
                            {prospect.angle}
                          </span>
                        </div>
                        <p className="mt-0.5 truncate text-[11px] text-zinc-500 dark:text-zinc-400">
                          {prospect.company} · {prospect.email}
                        </p>
                      </div>
                      <span
                        className={cn(
                          "shrink-0 rounded-none px-2 py-1 text-[11px] font-bold tabular-nums",
                          idx === 0
                            ? "bg-emerald-500 text-zinc-950"
                            : "border border-zinc-200 bg-zinc-200/70 text-zinc-700 dark:border-white/10 dark:bg-white/10 dark:text-zinc-200"
                        )}
                      >
                        {prospect.fit} fit
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {stageIdx === 1 && (
              <div className="space-y-3 sm:space-y-3.5">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="min-w-0 flex-1">
                    <p className="text-[11px] font-semibold uppercase tracking-wider text-emerald-600 dark:text-emerald-400">
                      Deliverability Guard
                    </p>
                    <p className="mt-0.5 text-xs text-zinc-500 dark:text-zinc-400">
                      Verifying decision-maker mailbox at{" "}
                      <strong className="font-semibold text-zinc-800 dark:text-zinc-200">
                        {topProspect.domain}
                      </strong>
                    </p>
                  </div>
                  <ShieldCheck className="h-5 w-5 shrink-0 text-emerald-500" />
                </div>

                <div className="divide-y divide-zinc-200 border border-zinc-200 dark:divide-white/10 dark:border-white/10">
                  {scenario.verification.map((step) => (
                    <div
                      key={step.label}
                      className={cn(
                        "flex items-center justify-between gap-2 rounded-none px-2.5 py-2 sm:gap-3 sm:px-3 sm:py-2.5",
                        step.status === "verified"
                          ? "bg-emerald-50/75 dark:bg-emerald-500/[0.08]"
                          : step.status === "fallback"
                            ? "bg-amber-50/70 dark:bg-amber-500/[0.06]"
                            : "bg-zinc-50/60 dark:bg-white/[0.02]"
                      )}
                    >
                      <div className="flex min-w-0 flex-1 items-center gap-2 sm:gap-2.5">
                        {step.status === "fallback" ? (
                          <XCircle className="h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
                        ) : (
                          <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
                        )}
                        <div className="min-w-0 flex-1">
                          <p className="break-words text-xs font-semibold text-zinc-900 sm:truncate dark:text-white">
                            {step.label}
                          </p>
                          <p className="truncate text-[11px] text-zinc-500 dark:text-zinc-400">
                            {step.detail}
                          </p>
                        </div>
                      </div>
                      <span
                        className={cn(
                          "shrink-0 rounded-none px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide",
                          step.status === "verified"
                            ? "bg-emerald-500 text-zinc-950"
                            : step.status === "fallback"
                              ? "border border-amber-500/30 bg-amber-500/15 text-amber-800 dark:text-amber-300"
                              : "border border-zinc-200 bg-zinc-200/70 text-zinc-600 dark:border-white/10 dark:bg-white/10 dark:text-zinc-300"
                        )}
                      >
                        {step.status === "verified"
                          ? "Ready"
                          : step.status === "fallback"
                            ? "Skipped"
                            : "Pass"}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {stageIdx === 2 && (
              <div className="space-y-3">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="min-w-0 flex-1">
                    <p className="text-[11px] font-semibold uppercase tracking-wider text-emerald-600 dark:text-emerald-400">
                      1-to-1 Plain-Text Pitch
                    </p>
                    <p className="mt-0.5 text-xs text-zinc-500 dark:text-zinc-400">
                      From {scenario.sender} · Encrypted SMTP · 12m pacing
                    </p>
                  </div>
                  <span className="inline-flex shrink-0 items-center gap-1 rounded-none border border-emerald-500/25 bg-emerald-500/10 px-2 py-0.5 text-[10px] font-semibold text-emerald-700 dark:text-emerald-300">
                    <Sparkles className="h-3 w-3" />
                    {scenario.subjectBadge}
                  </span>
                </div>

                <div className="rounded-none border border-zinc-200 bg-zinc-50/70 p-3 sm:p-3.5 dark:border-white/10 dark:bg-white/[0.025]">
                  <div className="space-y-1 border-b border-zinc-200 pb-2.5 text-[11px] dark:border-white/10">
                    <div className="flex gap-2">
                      <span className="w-12 shrink-0 text-zinc-400">To</span>
                      <span className="min-w-0 break-all font-medium text-zinc-800 dark:text-zinc-200">
                        {topProspect.email}
                      </span>
                    </div>
                    <div className="flex gap-2">
                      <span className="w-12 shrink-0 text-zinc-400">Subject</span>
                      <span className="min-w-0 break-words font-semibold text-zinc-900 dark:text-white">
                        {scenario.subject}
                      </span>
                    </div>
                  </div>
                  <p className="mt-2.5 break-words whitespace-pre-line text-[12px] leading-relaxed text-zinc-700 dark:text-zinc-200">
                    {scenario.pitchBody}
                  </p>
                </div>
              </div>
            )}

            {stageIdx === 3 && (
              <div className="space-y-3 sm:space-y-3.5">
                <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1 rounded-none border border-zinc-200 bg-zinc-50/70 px-3 py-2 text-[11px] text-zinc-600 dark:border-white/10 dark:bg-white/[0.025] dark:text-zinc-300">
                  <span className="flex min-w-0 items-center gap-1.5">
                    <Mail className="h-3.5 w-3.5 shrink-0 text-emerald-500" />
                    <span>Sent via SMTP · Read-only IMAP watching</span>
                  </span>
                  <span className="shrink-0 font-medium text-zinc-500 dark:text-zinc-400">
                    {scenario.replyDelay}
                  </span>
                </div>

                <div className="rounded-none border border-emerald-500/35 bg-emerald-50/80 p-3 sm:p-4 dark:border-emerald-500/35 dark:bg-emerald-500/[0.08]">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex min-w-0 flex-1 items-center gap-2">
                      <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-none bg-emerald-500 text-zinc-950">
                        <CheckCircle2 className="h-4 w-4" />
                      </span>
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-xs font-semibold text-zinc-900 dark:text-white">
                          Buyer Reply Detected
                        </p>
                        <p className="truncate text-[11px] text-zinc-600 dark:text-zinc-300">
                          {topProspect.company} · {topProspect.email}
                        </p>
                      </div>
                    </div>
                    <span className="shrink-0 rounded-none border border-emerald-500/30 bg-emerald-500/20 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-emerald-800 dark:text-emerald-200">
                      Replied
                    </span>
                  </div>

                  <p className="mt-3 break-words border-l-2 border-emerald-500/60 pl-3 text-[12px] leading-relaxed text-zinc-800 sm:text-[13px] dark:text-zinc-100">
                    &ldquo;{scenario.replyQuote}&rdquo;
                  </p>

                  <div className="mt-3.5 flex flex-wrap items-center gap-2 text-[11px] font-medium text-emerald-800 dark:text-emerald-300">
                    <span className="rounded-none border border-emerald-500/25 bg-white/80 px-2.5 py-0.5 dark:bg-zinc-950/50">
                      Follow-up auto-paused
                    </span>
                    <span className="rounded-none border border-emerald-500/25 bg-white/80 px-2.5 py-0.5 dark:bg-zinc-950/50">
                      Instant alert sent
                    </span>
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 rounded-none border border-zinc-200 bg-white px-3 py-2 text-[11px] text-zinc-600 dark:border-white/10 dark:bg-white/[0.02] dark:text-zinc-400">
                  <span className="flex items-center gap-1.5">
                    <AutopilotOrbIcon className="h-4 w-4" />
                    Next domain rotates automatically
                  </span>
                  <span className="font-semibold text-zinc-900 dark:text-white">
                    {scenario.price}
                  </span>
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Pinned Live Activity Console */}
        <div className="border-t border-zinc-200/90 bg-white text-zinc-700 dark:border-white/10 dark:bg-[#09090d] dark:text-zinc-300">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-zinc-200/80 bg-zinc-50/70 px-3 py-1.5 sm:px-4 dark:border-white/10 dark:bg-transparent">
            <span className="inline-flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wider text-zinc-700 dark:text-zinc-300">
              <span
                className={cn(
                  "h-1.5 w-1.5 rounded-none",
                  isAnimating
                    ? "animate-pulse bg-emerald-500 dark:bg-emerald-400"
                    : "bg-zinc-400 dark:bg-zinc-500"
                )}
              />
              Live Activity
            </span>
            <span className="text-[10px] font-medium text-zinc-500 dark:text-zinc-400">
              {scenario.style} · {scenario.price}
            </span>
          </div>
          <div className="min-h-[96px] space-y-1 px-3 py-2.5 font-mono text-[10px] leading-relaxed sm:min-h-[86px] sm:px-4 sm:text-[11px]">
            {visibleLogs.map((entry, idx) => {
              const isNewest = idx === visibleLogs.length - 1;
              const toneClass =
                entry.tone === "emerald"
                  ? "text-emerald-700 dark:text-emerald-400"
                  : entry.tone === "amber"
                    ? "text-amber-700 dark:text-amber-400"
                    : isNewest
                      ? "text-zinc-900 dark:text-zinc-100"
                      : "text-zinc-600 dark:text-zinc-400";
              return (
                <p
                  key={`${scenario.domain}-${entry.id}`}
                  className={cn(
                    "break-words",
                    isNewest && "animate-hero-stage"
                  )}
                >
                  <span className="text-zinc-400 dark:text-zinc-500">
                    {entry.time} [{entry.tag}]
                  </span>{" "}
                  <span className={toneClass}>{entry.message}</span>
                  {isNewest && isAnimating && (
                    <span
                      aria-hidden="true"
                      className="ml-1 inline-block h-2.5 w-1.5 animate-pulse align-middle bg-emerald-600 dark:bg-emerald-400"
                    />
                  )}
                </p>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}
