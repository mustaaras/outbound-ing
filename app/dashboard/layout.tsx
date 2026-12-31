import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getAuthedUser } from "@/lib/auth-helper";
import { db } from "@/lib/db";
import {
  dailySentCountForUser,
  getEffectiveDailyCapForUser,
} from "@/lib/outbound/processor";
import { DashboardSidebar } from "@/components/dashboard-sidebar";
import { DynamicBackground } from "@/components/dynamic-background";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Dashboard",
  robots: { index: false, follow: false },
};

export default async function DashboardLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const user = await getAuthedUser();
  if (!user) {
    redirect("/login");
  }

  const [sentToday, autopilot, supportUnreadCount, adminSupportUnreadCount] =
    await Promise.all([
      dailySentCountForUser(user.id),
      db.autopilotConfig.findUnique({
        where: { userId: user.id },
        select: { enabled: true, dailySendCap: true },
      }),
      db.supportTicket
        .count({ where: { userId: user.id, userHasUnread: true } })
        .catch(() => 0),
      user.isAdmin
        ? db.supportTicket
            .count({ where: { adminHasUnread: true } })
            .catch(() => 0)
        : Promise.resolve(0),
    ]);

  const dailyCap = getEffectiveDailyCapForUser(
    user.plan.dailySendCap,
    autopilot?.dailySendCap
  );

  return (
    <div className="relative isolate min-h-dvh overflow-x-clip bg-zinc-50 dark:bg-[#0b0b0e]">
      <DynamicBackground variant="subtle" />
      <DashboardSidebar
        userEmail={user.email}
        planName={user.plan.name}
        planId={user.plan.id}
        sentToday={sentToday}
        dailyCap={dailyCap}
        isAdmin={user.isAdmin}
        autopilotActive={Boolean(autopilot?.enabled)}
        supportUnreadCount={supportUnreadCount}
        adminSupportUnreadCount={adminSupportUnreadCount}
      />
      <main className="relative z-10 lg:ml-64">
        <div className="mx-auto max-w-7xl px-4 pt-5 pb-24 sm:px-6 lg:px-8 lg:py-6">
          {children}
        </div>
      </main>
    </div>
  );
}
