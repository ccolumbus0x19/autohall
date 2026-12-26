import { getOptionalUserContext } from "@/lib/auth/context";
import { createClient } from "@/lib/supabase/server";
import { QuotationsModule } from "@/components/devis/quotations-module";
import type { Customer, Quotation, Vehicle } from "@/types/database";

export const dynamic = "force-dynamic";

export default async function QuotationsPage() {
  const auth = await getOptionalUserContext();
  if (!auth.context) return null;

  const supabase = await createClient();
  const dealershipId = auth.context.dealership.id;

  const [quotesRes, customersRes, vehiclesRes] = await Promise.all([
    supabase
      .from("quotations")
      .select(
        "*, customer:customers(id, full_name, phone), vehicle:vehicles(id, brand, model, version, selling_price)"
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
    <QuotationsModule
      quotations={(quotesRes.data as unknown as Quotation[]) ?? []}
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
