import { redirect } from "next/navigation";
import { getAdminUser } from "@/lib/auth-helper";
import {
  fetchAdminSupportTickets,
  type AdminSupportTicket,
} from "@/lib/support-admin";
import { AdminPortalClient } from "@/components/admin-portal-client";

export const dynamic = "force-dynamic";

export default async function AdminPage() {
  const admin = await getAdminUser();
  if (!admin) {
    redirect("/dashboard");
  }

  let initialSupportTickets: AdminSupportTicket[] = [];
  let initialSupportError: string | null = null;
  try {
    const res = await fetchAdminSupportTickets();
    initialSupportTickets = res.tickets;
  } catch (err: unknown) {
    console.error("[AdminPage] Initial support load failed:", err);
    initialSupportError =
      err instanceof Error ? err.message : "Could not load support tickets.";
  }

  return (
    <AdminPortalClient
      adminEmail={admin.email}
      adminId={admin.id}
      initialSupportTickets={initialSupportTickets}
      initialSupportError={initialSupportError}
    />
  );
}
