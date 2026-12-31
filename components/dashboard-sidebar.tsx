"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { signOut } from "next-auth/react";
import { useTheme } from "next-themes";
import {
  LogOut,
  Sun,
  Moon,
  Menu,
  X,
  MoreHorizontal,
} from "lucide-react";
import { useEffect, useState } from "react";
import { BrandLogo } from "@/components/brand-logo";
import {
  AdminConsoleIcon,
  BillingCardIcon,
  IntegrationsNodeIcon,
  MailboxGaugeIcon,
  OutboundTrackIcon,
  PortfolioSyncIcon,
  SupportDeskIcon,
} from "@/components/icons/outbound-icons";
import { cn } from "@/lib/utils";

const NAV_ITEMS = [
  { href: "/dashboard", label: "Campaigns", icon: OutboundTrackIcon },
  { href: "/dashboard/portfolio", label: "Portfolio", icon: PortfolioSyncIcon },
  { href: "/dashboard/mailboxes", label: "Mailboxes", icon: MailboxGaugeIcon },
  { href: "/dashboard/integrations", label: "Integrations", icon: IntegrationsNodeIcon },
  { href: "/dashboard/billing", label: "Billing & Settings", icon: BillingCardIcon },
  { href: "/dashboard/support", label: "Support", icon: SupportDeskIcon },
];

const MOBILE_PRIMARY_TABS = NAV_ITEMS.slice(0, 4);

export function DashboardSidebar({
  userEmail,
  planName,
  planId,
  sentToday,
  dailyCap,
  isAdmin = false,
  autopilotActive = false,
  supportUnreadCount = 0,
  adminSupportUnreadCount = 0,
}: {
  userEmail: string;
  planName: string;
  planId: string;
  sentToday: number;
  dailyCap: number;
  isAdmin?: boolean;
  autopilotActive?: boolean;
  supportUnreadCount?: number;
  adminSupportUnreadCount?: number;
}) {
  const pathname = usePathname();
  const { resolvedTheme, setTheme } = useTheme();
  const [open, setOpen] = useState(false);

  const pct = dailyCap > 0 ? Math.min(100, Math.round((sentToday / dailyCap) * 100)) : 0;

  const isActive = (href: string) =>
    href === "/dashboard" ? pathname === "/dashboard" : pathname.startsWith(href);

  const isMoreActive =
    pathname.startsWith("/dashboard/billing") ||
    pathname.startsWith("/dashboard/support") ||
    pathname.startsWith("/dashboard/admin");

  const navItems = isAdmin
    ? [
        ...NAV_ITEMS,
        { href: "/dashboard/admin", label: "Admin", icon: AdminConsoleIcon },
      ]
    : NAV_ITEMS;

  useEffect(() => {
    if (!open) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [open]);

  const content = (
    <div className="flex h-full flex-col bg-white pb-[env(safe-area-inset-bottom)] dark:bg-[#0f0f13]">
      <div className="flex h-16 shrink-0 items-center justify-between border-b border-zinc-200 px-5 dark:border-white/10">
        <Link href="/" onClick={() => setOpen(false)}>
          <BrandLogo size="sm" />
        </Link>
        <button
          type="button"
          onClick={() => setOpen(false)}
          aria-label="Close navigation menu"
          className="flex h-10 w-10 items-center justify-center rounded-lg text-zinc-500 hover:bg-zinc-100 lg:hidden dark:hover:bg-white/5"
        >
          <X className="h-5 w-5" />
        </button>
      </div>

      <nav className="flex-1 space-y-1 overflow-y-auto p-3">
        {navItems.map((item) => {
          const Icon = item.icon;
          const active = isActive(item.href);
          const isAdminLink = item.href === "/dashboard/admin";
          const isSupportLink = item.href === "/dashboard/support";
          const isCampaignsLink = item.href === "/dashboard";
          return (
            <Link
              key={item.href}
              href={item.href}
              onClick={() => setOpen(false)}
              className={cn(
                "group flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition-colors",
                active
                  ? "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400"
                  : "text-zinc-600 hover:bg-zinc-100 hover:text-zinc-900 dark:text-zinc-400 dark:hover:bg-white/5 dark:hover:text-white"
              )}
            >
              <Icon
                className={cn(
                  "h-5 w-5 shrink-0 transition-opacity",
                  active ? "opacity-100" : "opacity-75 group-hover:opacity-100"
                )}
              />
              <span className="flex-1">{item.label}</span>
              {isCampaignsLink && autopilotActive && (
                <span
                  title="24/7 Portfolio Autopilot active"
                  aria-label="Autopilot active"
                  className="h-1.5 w-1.5 rounded-full bg-emerald-500"
                />
              )}
              {isSupportLink && supportUnreadCount > 0 && (
                <span className="rounded-full bg-emerald-500 px-1.5 py-0.5 text-[10px] font-bold leading-none text-zinc-950">
                  {supportUnreadCount}
                </span>
              )}
              {isAdminLink && (
                <span className="flex items-center gap-1">
                  {adminSupportUnreadCount > 0 && (
                    <span className="rounded-full bg-emerald-500 px-1.5 py-0.5 text-[10px] font-bold leading-none text-zinc-950">
                      {adminSupportUnreadCount}
                    </span>
                  )}
                  <span className="rounded bg-amber-500/15 px-1.5 py-0.5 text-[9px] font-semibold uppercase tracking-wide text-amber-700 dark:text-amber-400">
                    Admin
                  </span>
                </span>
              )}
            </Link>
          );
        })}
      </nav>

      <div className="shrink-0 space-y-3 border-t border-zinc-200 p-4 dark:border-white/10">
        <div className="rounded-lg border border-zinc-200 bg-zinc-50 p-3 dark:border-white/10 dark:bg-white/[0.03]">
          <div className="flex items-center justify-between text-xs">
            <span className="font-medium text-zinc-600 dark:text-zinc-400">
              Daily Sends
            </span>
            <span className="font-semibold text-zinc-900 dark:text-white">
              {sentToday} / {dailyCap}
            </span>
          </div>
          <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-zinc-200 dark:bg-white/10">
            <div
              className="h-full rounded-full bg-emerald-500 transition-all"
              style={{ width: `${pct}%` }}
            />
          </div>
        </div>

        <div className="flex items-center justify-between gap-2 px-1">
          <div className="min-w-0">
            <p className="truncate text-xs font-medium text-zinc-900 dark:text-white">
              {userEmail}
            </p>
            <span
              className={cn(
                "mt-0.5 inline-block rounded px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide",
                planId === "pro"
                  ? "bg-amber-500/15 text-amber-700 dark:text-amber-400"
                  : planId === "starter"
                    ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-400"
                    : "bg-zinc-200 text-zinc-600 dark:bg-white/10 dark:text-zinc-300"
              )}
            >
              {planName} Plan
            </span>
          </div>
          <button
            type="button"
            onClick={() => setTheme(resolvedTheme === "dark" ? "light" : "dark")}
            aria-label="Toggle theme"
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-zinc-500 hover:bg-zinc-100 hover:text-zinc-900 dark:hover:bg-white/5 dark:hover:text-white"
            title="Toggle theme"
          >
            <Sun className="hidden h-4 w-4 dark:block" />
            <Moon className="block h-4 w-4 dark:hidden" />
          </button>
        </div>

        <button
          type="button"
          onClick={() => signOut({ callbackUrl: "/" })}
          className="flex w-full items-center justify-center gap-2 rounded-lg border border-zinc-200 px-3 py-2 text-xs font-medium text-zinc-600 transition-colors hover:bg-zinc-100 hover:text-zinc-900 dark:border-white/10 dark:text-zinc-400 dark:hover:bg-white/5 dark:hover:text-white"
        >
          <LogOut className="h-3.5 w-3.5" />
          Sign Out
        </button>
      </div>
    </div>
  );

  return (
    <>
      {/* Mobile top bar */}
      <header className="sticky top-0 z-30 flex h-14 items-center justify-between border-b border-zinc-200 bg-white/95 px-3 backdrop-blur lg:hidden dark:border-white/10 dark:bg-[#0f0f13]/95">
        <Link href="/" className="px-1">
          <BrandLogo size="sm" />
        </Link>
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => setTheme(resolvedTheme === "dark" ? "light" : "dark")}
            aria-label="Toggle theme"
            className="flex h-10 w-10 items-center justify-center rounded-lg text-zinc-600 hover:bg-zinc-100 dark:text-zinc-300 dark:hover:bg-white/5"
          >
            <Sun className="hidden h-4 w-4 dark:block" />
            <Moon className="block h-4 w-4 dark:hidden" />
          </button>
          <button
            type="button"
            onClick={() => setOpen(true)}
            aria-label="Open navigation menu"
            className="flex h-10 w-10 items-center justify-center rounded-lg text-zinc-600 hover:bg-zinc-100 dark:text-zinc-300 dark:hover:bg-white/5"
          >
            <Menu className="h-5 w-5" />
          </button>
        </div>
      </header>

      {/* Mobile slide-over drawer */}
      {open && (
        <div className="fixed inset-0 z-50 lg:hidden">
          <div
            className="absolute inset-0 bg-black/60 backdrop-blur-xs"
            onClick={() => setOpen(false)}
          />
          <aside className="absolute inset-y-0 left-0 w-72 max-w-[85vw] border-r border-zinc-200 shadow-2xl dark:border-white/10">
            {content}
          </aside>
        </div>
      )}

      {/* Mobile bottom tab navigation */}
      <nav
        aria-label="Mobile dashboard navigation"
        className="fixed inset-x-0 bottom-0 z-30 border-t border-zinc-200 bg-white/95 pb-[env(safe-area-inset-bottom)] backdrop-blur lg:hidden dark:border-white/10 dark:bg-[#0f0f13]/95"
      >
        <div className="grid h-16 grid-cols-5 items-stretch">
          {MOBILE_PRIMARY_TABS.map((item) => {
            const Icon = item.icon;
            const active = isActive(item.href);
            return (
              <Link
                key={item.href}
                href={item.href}
                className={cn(
                  "flex flex-col items-center justify-center gap-1 text-[10px] font-medium transition-colors",
                  active
                    ? "text-emerald-600 dark:text-emerald-400"
                    : "text-zinc-500 dark:text-zinc-400"
                )}
              >
                <Icon
                  className={cn(
                    "h-5 w-5 shrink-0 transition-opacity",
                    active ? "opacity-100" : "opacity-65"
                  )}
                />
                <span className="truncate">{item.label}</span>
              </Link>
            );
          })}
          <button
            type="button"
            onClick={() => setOpen(true)}
            className={cn(
              "flex flex-col items-center justify-center gap-1 text-[10px] font-medium transition-colors",
              isMoreActive || open
                ? "text-emerald-600 dark:text-emerald-400"
                : "text-zinc-500 dark:text-zinc-400"
            )}
          >
            <MoreHorizontal className="h-5 w-5 shrink-0" />
            <span>More</span>
          </button>
        </div>
      </nav>

      {/* Desktop fixed sidebar */}
      <aside className="hidden lg:fixed lg:inset-y-0 lg:left-0 lg:z-20 lg:flex lg:w-64 lg:flex-col lg:border-r lg:border-zinc-200 dark:lg:border-white/10">
        {content}
      </aside>
    </>
  );
}
