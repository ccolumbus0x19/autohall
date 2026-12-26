import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { getOptionalUserContext } from "@/lib/auth/context";
import { generateQuotationPdf } from "@/lib/exports/quotation-pdf";
import type { Quotation } from "@/types/database";

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const auth = await getOptionalUserContext();
  if (!auth.context) {
    return NextResponse.json({ error: "Non autorisé" }, { status: 401 });
  }

  const { id } = await params;
  const supabase = await createClient();

  const { data: quote, error } = await supabase
    .from("quotations")
    .select(
      "*, customer:customers(*), vehicle:vehicles(*), salesperson:profiles!quotations_salesperson_id_fkey(id, full_name, email, phone), items:quotation_items(*)"
    )
    .eq("id", id)
    .eq("dealership_id", auth.context.dealership.id)
    .single();

  if (error || !quote) {
    if (error) {
      console.error("[quotation-pdf] Erreur Supabase:", error.code, error.message);
    }
    return NextResponse.json({ error: "Devis introuvable" }, { status: 404 });
  }

  const pdfBytes = await generateQuotationPdf(
    quote as unknown as Quotation,
    auth.context.dealership
  );

  return new NextResponse(Buffer.from(pdfBytes), {
    status: 200,
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `attachment; filename="${quote.reference}.pdf"`,
      "Cache-Control": "no-store",
    },
  });
}
