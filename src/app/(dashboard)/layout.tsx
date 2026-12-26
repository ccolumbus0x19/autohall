import { redirect } from "next/navigation";
import { getOptionalUserContext } from "@/lib/auth/context";
import { createClient } from "@/lib/supabase/server";
import { AppShell } from "@/components/layout/app-shell";
import { EnvSetupNotice } from "@/components/layout/env-setup-notice";
import type { Notification } from "@/types/database";

export default async function DashboardLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const auth = await getOptionalUserContext();

  if (auth.configured && !auth.authenticated) {
    redirect("/login");
  }

  let overdueCount = 0;
  let notifications: Notification[] = [];

  if (auth.context) {
    const supabase = await createClient();
    const [overdueRes, notifRes] = await Promise.all([
      supabase
        .from("follow_ups")
        .select("id", { count: "exact", head: true })
        .eq("dealership_id", auth.context.dealership.id)
        .eq("status", "pending")
        .lt("due_at", new Date().toISOString()),
      supabase
        .from("notifications")
        .select("id, type, title, body, href, is_read, created_at")
        .eq("user_id", auth.context.userId)
        .order("created_at", { ascending: false })
        .limit(10),
    ]);
    overdueCount = overdueRes.count ?? 0;
    notifications = (notifRes.data as Notification[]) ?? [];
  }

  return (
    <AppShell
      context={auth.context}
      overdueCount={overdueCount}
      notifications={notifications}
    >
      {!auth.configured ? (
        <EnvSetupNotice mode="unconfigured" />
      ) : auth.membershipMissing ? (
        <EnvSetupNotice mode="unassigned" userEmail={auth.userEmail} />
      ) : (
        children
      )}
    </AppShell>
  );
}
