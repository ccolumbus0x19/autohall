import { getOptionalUserContext } from "@/lib/auth/context";
import { createClient } from "@/lib/supabase/server";
import { OrdersModule } from "@/components/commandes/orders-module";
import type { Customer, Order, Vehicle } from "@/types/database";

export const dynamic = "force-dynamic";

export default async function OrdersPage() {
  const auth = await getOptionalUserContext();
  if (!auth.context) return null;

  const supabase = await createClient();
  const dealershipId = auth.context.dealership.id;

  const [ordersRes, customersRes, vehiclesRes] = await Promise.all([
    supabase
      .from("orders")
      .select(
        "*, customer:customers(id, full_name, phone, email, city), vehicle:vehicles(id, brand, model, version, exterior_color), payments(*)"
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
    <OrdersModule
      orders={(ordersRes.data as unknown as Order[]) ?? []}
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
