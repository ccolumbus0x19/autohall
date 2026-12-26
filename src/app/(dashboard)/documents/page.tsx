import { getOptionalUserContext } from "@/lib/auth/context";
import { createClient } from "@/lib/supabase/server";
import { DocumentsModule } from "@/components/documents/documents-module";
import type { Customer, CustomerDocument } from "@/types/database";

export const dynamic = "force-dynamic";

export default async function DocumentsPage() {
  const auth = await getOptionalUserContext();
  if (!auth.context) return null;

  const supabase = await createClient();
  const dealershipId = auth.context.dealership.id;

  const [docsRes, customersRes] = await Promise.all([
    supabase
      .from("customer_documents")
      .select("*, customer:customers(id, full_name)")
      .eq("dealership_id", dealershipId)
      .order("created_at", { ascending: false }),
    supabase
      .from("customers")
      .select("id, full_name")
      .eq("dealership_id", dealershipId)
      .eq("is_archived", false)
      .order("full_name"),
  ]);

  return (
    <DocumentsModule
      documents={(docsRes.data as unknown as CustomerDocument[]) ?? []}
      customers={(customersRes.data as Pick<Customer, "id" | "full_name">[]) ?? []}
    />
  );
}
