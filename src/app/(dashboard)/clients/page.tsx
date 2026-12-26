import { getOptionalUserContext } from "@/lib/auth/context";
import { createClient } from "@/lib/supabase/server";
import { Permissions } from "@/lib/domain/business-logic";
import { ClientsManager } from "@/components/clients/clients-manager";
import type { Customer, Profile } from "@/types/database";

export const dynamic = "force-dynamic";

export default async function ClientsPage() {
  const auth = await getOptionalUserContext();
  if (!auth.context) return null;

  const supabase = await createClient();
  const [customersRes, membersRes] = await Promise.all([
    supabase
      .from("customers")
      .select("*, assignee:profiles!customers_assigned_to_fkey(id, full_name, email)")
      .eq("dealership_id", auth.context.dealership.id)
      .order("created_at", { ascending: false }),
    supabase
      .from("dealership_members")
      .select("profiles!dealership_members_user_id_fkey(id, full_name)")
      .eq("dealership_id", auth.context.dealership.id)
      .eq("is_active", true),
  ]);

  const teamMembers = (membersRes.data ?? [])
    .map((m) => (Array.isArray(m.profiles) ? m.profiles[0] : m.profiles))
    .filter(Boolean) as Pick<Profile, "id" | "full_name">[];

  return (
    <ClientsManager
      initialCustomers={(customersRes.data as unknown as Customer[]) ?? []}
      teamMembers={teamMembers}
      canAssign={Permissions.canViewAllDealershipData(auth.context.role)}
    />
  );
}
