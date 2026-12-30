import { redirect } from "next/navigation";
import { getAdminUser } from "@/lib/auth-helper";
import { AdminPortalClient } from "@/components/admin-portal-client";

export const dynamic = "force-dynamic";

export default async function AdminPage() {
  const admin = await getAdminUser();
  if (!admin) {
    redirect("/dashboard");
  }

  return <AdminPortalClient adminEmail={admin.email} adminId={admin.id} />;
}
