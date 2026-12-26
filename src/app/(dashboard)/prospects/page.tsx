import { getOptionalUserContext } from "@/lib/auth/context";
import { createClient } from "@/lib/supabase/server";
import { ProspectsManager } from "@/components/prospects/prospects-manager";
import type { Customer, Lead, Vehicle } from "@/types/database";

export const dynamic = "force-dynamic";

export default async function ProspectsPage() {
  const auth = await getOptionalUserContext();
  if (!auth.context) return null;

  const supabase = await createClient();
  const dealershipId = auth.context.dealership.id;

  const [leadsRes, customersRes, vehiclesRes] = await Promise.all([
    supabase
      .from("leads")
      .select(
        "*, customer:customers(id, full_name, phone, phone_normalized, email, city), vehicle:vehicles(id, brand, model, version, selling_price), assignee:profiles!leads_assigned_to_fkey(id, full_name)"
      )
      .eq("dealership_id", dealershipId)
      .order("created_at", { ascending: false }),
    supabase
      .from("customers")
      .select("id, full_name, phone")
      .eq("dealership_id", dealershipId)
      .eq("is_archived", false)
      .order("full_name"),
    supabase
      .from("vehicles")
      .select("id, brand, model, version, selling_price")
      .eq("dealership_id", dealershipId)
      .eq("is_archived", false)
      .order("brand"),
  ]);

  return (
    <ProspectsManager
      initialLeads={(leadsRes.data as unknown as Lead[]) ?? []}
      customers={(customersRes.data as Pick<Customer, "id" | "full_name" | "phone">[]) ?? []}
      vehicles={
        (vehiclesRes.data as Pick<
          Vehicle,
          "id" | "brand" | "model" | "version" | "selling_price"
        >[]) ?? []
      }
    />
  );
}
