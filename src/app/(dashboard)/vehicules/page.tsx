import { getOptionalUserContext } from "@/lib/auth/context";
import { createClient } from "@/lib/supabase/server";
import { Permissions } from "@/lib/domain/business-logic";
import { VehicleCatalog } from "@/components/vehicules/vehicle-catalog";
import type { Vehicle } from "@/types/database";

export const dynamic = "force-dynamic";

export default async function VehiclesPage() {
  const auth = await getOptionalUserContext();
  if (!auth.context) return null;

  const supabase = await createClient();
  const { data } = await supabase
    .from("vehicles")
    .select("*")
    .eq("dealership_id", auth.context.dealership.id)
    .eq("is_archived", false)
    .order("created_at", { ascending: false });

  return (
    <VehicleCatalog
      initialVehicles={(data as Vehicle[]) ?? []}
      canManage={Permissions.canManageVehicles(auth.context.role)}
    />
  );
}
