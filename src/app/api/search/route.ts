import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { getOptionalUserContext } from "@/lib/auth/context";

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const q = (searchParams.get("q") ?? "").trim();
  if (q.length < 2) {
    return NextResponse.json({ customers: [], leads: [], vehicles: [], orders: [] });
  }

  const auth = await getOptionalUserContext();
  if (!auth.context) {
    return NextResponse.json({ error: "Non autorisé" }, { status: 401 });
  }

  const supabase = await createClient();
  const dealershipId = auth.context.dealership.id;
  const pattern = `%${q.replace(/[%_]/g, "")}%`;

  const [customers, vehicles, orders] = await Promise.all([
    supabase
      .from("customers")
      .select("id, full_name, phone, city, email")
      .eq("dealership_id", dealershipId)
      .eq("is_archived", false)
      .or(`full_name.ilike.${pattern},phone.ilike.${pattern},email.ilike.${pattern},cin.ilike.${pattern}`)
      .limit(6),
    supabase
      .from("vehicles")
      .select("id, brand, model, version, model_year, selling_price")
      .eq("dealership_id", dealershipId)
      .eq("is_archived", false)
      .or(`brand.ilike.${pattern},model.ilike.${pattern},version.ilike.${pattern}`)
      .limit(5),
    supabase
      .from("orders")
      .select("id, reference, status, agreed_price, customers(full_name)")
      .eq("dealership_id", dealershipId)
      .ilike("reference", pattern)
      .limit(5),
  ]);

  return NextResponse.json({
    customers: customers.data ?? [],
    vehicles: vehicles.data ?? [],
    orders: orders.data ?? [],
  });
}
