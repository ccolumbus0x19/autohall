import { getOptionalUserContext } from "@/lib/auth/context";
import { createClient } from "@/lib/supabase/server";
import { AppointmentsModule } from "@/components/rendez-vous/appointments-module";
import type { Appointment, Customer, TestDrive, Vehicle } from "@/types/database";

export const dynamic = "force-dynamic";

export default async function AppointmentsPage() {
  const auth = await getOptionalUserContext();
  if (!auth.context) return null;

  const supabase = await createClient();
  const dealershipId = auth.context.dealership.id;

  const [aptRes, tdRes, custRes, vehRes] = await Promise.all([
    supabase
      .from("appointments")
      .select(
        "*, customer:customers(id, full_name, phone), vehicle:vehicles(id, brand, model, version)"
      )
      .eq("dealership_id", dealershipId)
      .order("starts_at", { ascending: true }),
    supabase
      .from("test_drives")
      .select(
        "*, customer:customers(id, full_name, phone), vehicle:vehicles(id, brand, model, version)"
      )
      .eq("dealership_id", dealershipId)
      .order("starts_at", { ascending: false }),
    supabase
      .from("customers")
      .select("id, full_name, phone")
      .eq("dealership_id", dealershipId)
      .eq("is_archived", false)
      .order("full_name"),
    supabase
      .from("vehicles")
      .select("id, brand, model, version")
      .eq("dealership_id", dealershipId)
      .eq("is_archived", false)
      .order("brand"),
  ]);

  return (
    <AppointmentsModule
      appointments={(aptRes.data as unknown as Appointment[]) ?? []}
      testDrives={(tdRes.data as unknown as TestDrive[]) ?? []}
      customers={(custRes.data as Pick<Customer, "id" | "full_name" | "phone">[]) ?? []}
      vehicles={
        (vehRes.data as Pick<Vehicle, "id" | "brand" | "model" | "version">[]) ?? []
      }
    />
  );
}
