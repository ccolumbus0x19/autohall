import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { getOptionalUserContext } from "@/lib/auth/context";
import { VEHICLE_IMAGES_BUCKET } from "@/lib/images/format-detection";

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

  const { data: image, error } = await supabase
    .from("vehicle_images")
    .select("id, storage_path, dealership_id")
    .eq("id", id)
    .eq("dealership_id", auth.context.dealership.id)
    .maybeSingle();

  if (error || !image) {
    return NextResponse.json({ error: "Image introuvable" }, { status: 404 });
  }

  const { data: signed, error: signErr } = await supabase.storage
    .from(VEHICLE_IMAGES_BUCKET)
    .createSignedUrl(image.storage_path, 300);

  if (signErr || !signed?.signedUrl) {
    return NextResponse.json(
      { error: "Impossible de générer le lien sécurisé" },
      { status: 500 }
    );
  }

  return NextResponse.redirect(signed.signedUrl);
}
