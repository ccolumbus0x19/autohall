import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { getOptionalUserContext } from "@/lib/auth/context";
import { escapeCsvCell } from "@/lib/domain/business-logic";
import { formatDateFR, formatMoroccanPhone } from "@/lib/domain/formatters";
import { CHANNEL_LABELS, CUSTOMER_TYPE_LABELS, LEAD_SOURCE_LABELS } from "@/lib/constants";
import type { CommunicationChannel, CustomerType, LeadSource } from "@/types/database";

export async function GET() {
  const auth = await getOptionalUserContext();
  if (!auth.context) {
    return NextResponse.json({ error: "Non autorisé" }, { status: 401 });
  }

  const supabase = await createClient();
  const { data: customers, error } = await supabase
    .from("customers")
    .select("*")
    .eq("dealership_id", auth.context.dealership.id)
    .eq("is_archived", false)
    .order("created_at", { ascending: false });

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  const header = [
    "Nom complet",
    "Type",
    "Téléphone",
    "Téléphone secondaire",
    "E-mail",
    "CIN",
    "Ville",
    "Société",
    "Profession",
    "Canal préféré",
    "Source",
    "Date de création",
  ].join(";");

  const lines = (customers ?? []).map((c) =>
    [
      escapeCsvCell(c.full_name),
      escapeCsvCell(CUSTOMER_TYPE_LABELS[c.customer_type as CustomerType] ?? c.customer_type),
      escapeCsvCell(formatMoroccanPhone(c.phone)),
      escapeCsvCell(c.secondary_phone ? formatMoroccanPhone(c.secondary_phone) : ""),
      escapeCsvCell(c.email ?? ""),
      escapeCsvCell(c.cin ?? ""),
      escapeCsvCell(c.city),
      escapeCsvCell(c.company_name ?? ""),
      escapeCsvCell(c.profession ?? ""),
      escapeCsvCell(CHANNEL_LABELS[c.preferred_channel as CommunicationChannel] ?? c.preferred_channel),
      escapeCsvCell(LEAD_SOURCE_LABELS[c.source as LeadSource] ?? c.source),
      escapeCsvCell(formatDateFR(c.created_at)),
    ].join(";")
  );

  const bom = "\uFEFF";
  return new NextResponse(bom + [header, ...lines].join("\r\n"), {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": 'attachment; filename="clients-auto-hall.csv"',
      "Cache-Control": "no-store",
    },
  });
}
