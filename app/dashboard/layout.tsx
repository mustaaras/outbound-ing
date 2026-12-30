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

export default async function DashboardLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const user = await getAuthedUser();
  if (!user) {
    redirect("/login");
  }

  const [sentToday, autopilot] = await Promise.all([
    dailySentCountForUser(user.id),
    db.autopilotConfig.findUnique({
      where: { userId: user.id },
      select: { dailySendCap: true },
    }),
  ]);

  const dailyCap = getEffectiveDailyCapForUser(
    user.plan.dailySendCap,
    autopilot?.dailySendCap
  );

  return (
    <div className="relative isolate min-h-screen bg-zinc-50 dark:bg-[#0b0b0e]">
      <DynamicBackground variant="subtle" />
      <DashboardSidebar
        userEmail={user.email}
        planName={user.plan.name}
        planId={user.plan.id}
        sentToday={sentToday}
        dailyCap={dailyCap}
      />
      <main className="relative z-10 lg:pl-64">
        <div className="mx-auto max-w-7xl px-4 py-6 sm:px-6 lg:px-8">
          {children}
        </div>
      </main>
    </div>
  );
}
