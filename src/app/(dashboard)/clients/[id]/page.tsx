import { notFound } from "next/navigation";
import { getOptionalUserContext } from "@/lib/auth/context";
import { createClient } from "@/lib/supabase/server";
import { ClientProfileView } from "@/components/clients/client-profile-view";
import type {
  Appointment,
  Customer,
  CustomerDocument,
  CustomerNote,
  CustomerVehicleInterest,
  FollowUp,
  LeadActivity,
  Order,
  Quotation,
  TestDrive,
  Vehicle,
} from "@/types/database";

export const dynamic = "force-dynamic";

export default async function ClientDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const auth = await getOptionalUserContext();
  if (!auth.context) return null;

  const { id } = await params;
  const supabase = await createClient();
  const dealershipId = auth.context.dealership.id;

  const { data: customer } = await supabase
    .from("customers")
    .select("*")
    .eq("id", id)
    .eq("dealership_id", dealershipId)
    .single();

  if (!customer) notFound();

  const [
    interestsRes,
    activitiesRes,
    appointmentsRes,
    testDrivesRes,
    quotationsRes,
    ordersRes,
    documentsRes,
    followUpsRes,
    notesRes,
    catalogRes,
  ] = await Promise.all([
    supabase
      .from("customer_vehicle_interests")
      .select("*, vehicle:vehicles(*)")
      .eq("customer_id", id)
      .order("created_at", { ascending: false }),
    supabase
      .from("lead_activities")
      .select("*")
      .eq("customer_id", id)
      .order("created_at", { ascending: false }),
    supabase
      .from("appointments")
      .select("*")
      .eq("customer_id", id)
      .order("starts_at", { ascending: false }),
    supabase
      .from("test_drives")
      .select("*, vehicle:vehicles(id, brand, model, version)")
      .eq("customer_id", id)
      .order("starts_at", { ascending: false }),
    supabase
      .from("quotations")
      .select("*")
      .eq("customer_id", id)
      .order("created_at", { ascending: false }),
    supabase
      .from("orders")
      .select("*")
      .eq("customer_id", id)
      .order("created_at", { ascending: false }),
    supabase
      .from("customer_documents")
      .select("*")
      .eq("customer_id", id)
      .order("created_at", { ascending: false }),
    supabase
      .from("follow_ups")
      .select("*")
      .eq("customer_id", id)
      .order("due_at", { ascending: false }),
    supabase
      .from("customer_notes")
      .select("*")
      .eq("customer_id", id)
      .order("created_at", { ascending: false }),
    supabase
      .from("vehicles")
      .select("*")
      .eq("dealership_id", dealershipId)
      .eq("is_archived", false)
      .order("brand"),
  ]);

  return (
    <ClientProfileView
      customer={customer as Customer}
      interests={(interestsRes.data as unknown as CustomerVehicleInterest[]) ?? []}
      activities={(activitiesRes.data as LeadActivity[]) ?? []}
      appointments={(appointmentsRes.data as Appointment[]) ?? []}
      testDrives={(testDrivesRes.data as unknown as TestDrive[]) ?? []}
      quotations={(quotationsRes.data as Quotation[]) ?? []}
      orders={(ordersRes.data as Order[]) ?? []}
      documents={(documentsRes.data as CustomerDocument[]) ?? []}
      followUps={(followUpsRes.data as FollowUp[]) ?? []}
      notes={(notesRes.data as CustomerNote[]) ?? []}
      catalogVehicles={(catalogRes.data as Vehicle[]) ?? []}
    />
  );
}
