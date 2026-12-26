import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { getOptionalUserContext } from "@/lib/auth/context";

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

  const { data: doc, error } = await supabase
    .from("customer_documents")
    .select("*")
    .eq("id", id)
    .eq("dealership_id", auth.context.dealership.id)
    .single();

  if (error || !doc) {
    return NextResponse.json({ error: "Document introuvable" }, { status: 404 });
  }

  const { data: signed, error: signErr } = await supabase.storage
    .from(doc.storage_bucket)
    .createSignedUrl(doc.storage_path, 120);

  if (signErr || !signed?.signedUrl) {
    return NextResponse.json(
      { error: "Impossible de générer le lien sécurisé" },
      { status: 500 }
    );
  }

  return NextResponse.redirect(signed.signedUrl);
}
