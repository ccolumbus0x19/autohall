import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { getOptionalUserContext } from "@/lib/auth/context";
import {
  SPEC_SHEET_SIGNED_URL_TTL_SECONDS,
  VEHICLE_SPEC_SHEETS_BUCKET,
} from "@/lib/vehicles/spec-sheet";

export async function GET(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const auth = await getOptionalUserContext();
  if (!auth.context) {
    return NextResponse.json({ error: "Non autorisé" }, { status: 401 });
  }

  const { id } = await params;
  const supabase = await createClient();

  const { data: vehicle, error } = await supabase
    .from("vehicles")
    .select("id, spec_sheet_path, spec_sheet_filename")
    .eq("id", id)
    .eq("dealership_id", auth.context.dealership.id)
    .maybeSingle();

  if (error || !vehicle || !vehicle.spec_sheet_path) {
    return NextResponse.json({ error: "Fiche technique introuvable" }, { status: 404 });
  }

  const url = new URL(request.url);
  const forceDownload = url.searchParams.get("download") === "1";

  const { data: signed, error: signErr } = await supabase.storage
    .from(VEHICLE_SPEC_SHEETS_BUCKET)
    .createSignedUrl(
      vehicle.spec_sheet_path,
      SPEC_SHEET_SIGNED_URL_TTL_SECONDS,
      forceDownload
        ? { download: vehicle.spec_sheet_filename || "fiche-technique.pdf" }
        : undefined
    );

  if (signErr || !signed?.signedUrl) {
    return NextResponse.json(
      { error: "Impossible de générer le lien sécurisé" },
      { status: 500 }
    );
  }

  return NextResponse.redirect(signed.signedUrl);
}
