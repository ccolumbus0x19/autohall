import { getOptionalUserContext } from "@/lib/auth/context";
import { createClient } from "@/lib/supabase/server";
import { SettingsModule } from "@/components/parametres/settings-module";
import type { AuditLog, DealershipMember, SalesTarget } from "@/types/database";

export const dynamic = "force-dynamic";

export default async function SettingsPage() {
  const auth = await getOptionalUserContext();
  if (!auth.context) return null;

  const supabase = await createClient();
  const dealershipId = auth.context.dealership.id;

  const [membersRes, targetsRes, auditRes] = await Promise.all([
    supabase
      .from("dealership_members")
      .select("*, profile:profiles!dealership_members_user_id_fkey(id, full_name, email, phone)")
      .eq("dealership_id", dealershipId)
      .order("joined_at", { ascending: true }),
    supabase
      .from("sales_targets")
      .select("*")
      .eq("dealership_id", dealershipId)
      .order("period_month", { ascending: false }),
    auth.context.role === "admin" || auth.context.role === "sales_manager"
      ? supabase
          .from("audit_logs")
          .select("*, actor:profiles(id, full_name, email)")
          .eq("dealership_id", dealershipId)
          .order("created_at", { ascending: false })
          .limit(50)
      : Promise.resolve({ data: [] }),
  ]);

  return (
    <SettingsModule
      dealership={auth.context.dealership}
      role={auth.context.role}
      members={(membersRes.data as unknown as DealershipMember[]) ?? []}
      targets={(targetsRes.data as SalesTarget[]) ?? []}
      auditLogs={(auditRes.data as unknown as AuditLog[]) ?? []}
    />
  );
}
