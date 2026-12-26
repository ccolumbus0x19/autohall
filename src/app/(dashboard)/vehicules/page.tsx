import { getOptionalUserContext } from "@/lib/auth/context";
import { createClient } from "@/lib/supabase/server";
import { Permissions } from "@/lib/domain/business-logic";
import { loadVehicleImagesMap } from "@/lib/images/server";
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

  const vehicles = (data as Vehicle[]) ?? [];
  const imagesMap = await loadVehicleImagesMap(
    supabase,
    auth.context.dealership.id,
    vehicles.map((v) => v.id)
  );

  const enrichedVehicles: Vehicle[] = vehicles.map((v) => ({
    ...v,
    images: imagesMap.get(v.id) ?? [],
  }));

  return (
    <VehicleCatalog
      dealershipId={auth.context.dealership.id}
      initialVehicles={enrichedVehicles}
      canManage={Permissions.canManageVehicles(auth.context.role)}
    />
  );
}
