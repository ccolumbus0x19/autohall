import { getOptionalUserContext } from "@/lib/auth/context";
import { createClient } from "@/lib/supabase/server";
import { FollowUpsModule } from "@/components/relances/follow-ups-module";
import type { Customer, FollowUp } from "@/types/database";

export const dynamic = "force-dynamic";

export default async function FollowUpsPage() {
  const auth = await getOptionalUserContext();
  if (!auth.context) return null;

  const supabase = await createClient();
  const dealershipId = auth.context.dealership.id;

  const [followUpsRes, customersRes] = await Promise.all([
    supabase
      .from("follow_ups")
      .select(
        "*, customer:customers(id, full_name, phone, phone_normalized, email), lead:leads(id, title, status)"
      )
      .eq("dealership_id", dealershipId)
      .order("due_at", { ascending: true }),
    supabase
      .from("customers")
      .select("id, full_name, phone")
      .eq("dealership_id", dealershipId)
      .eq("is_archived", false)
      .order("full_name"),
  ]);

  return (
    <FollowUpsModule
      followUps={(followUpsRes.data as unknown as FollowUp[]) ?? []}
      customers={(customersRes.data as Pick<Customer, "id" | "full_name" | "phone">[]) ?? []}
    />
  );
}
