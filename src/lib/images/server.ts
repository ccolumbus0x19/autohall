import type { SupabaseClient } from "@supabase/supabase-js";
import { SIGNED_URL_TTL_SECONDS, VEHICLE_IMAGES_BUCKET } from "./format-detection";
import type { VehicleImage } from "@/types/database";

/**
 * Génère en un seul appel batch des URLs signées éphémères pour un lot d'images véhicules.
 * Les URLs signées ne sont JAMAIS persistées en base de données.
 */
export async function attachSignedUrlsToVehicleImages(
  supabase: SupabaseClient,
  images: VehicleImage[],
  expiresIn = SIGNED_URL_TTL_SECONDS
): Promise<VehicleImage[]> {
  if (images.length === 0) return [];

  const paths = images.map((img) => img.storage_path);
  const { data: signedList, error } = await supabase.storage
    .from(VEHICLE_IMAGES_BUCKET)
    .createSignedUrls(paths, expiresIn);

  if (error || !signedList) {
    console.error("[vehicle-images] Erreur createSignedUrls:", error?.message);
    return images.map((img) => ({ ...img, signed_url: null }));
  }

  const urlByPath = new Map<string, string | null>();
  for (const item of signedList) {
    if (item.path) {
      urlByPath.set(item.path, item.signedUrl ?? null);
    }
  }

  return images.map((img) => ({
    ...img,
    signed_url: urlByPath.get(img.storage_path) ?? null,
  }));
}

/**
 * Charge toutes les images d'un ensemble de véhicules (une seule requête DB + un seul batch de URLs signées)
 * et retourne une Map keyed by vehicle_id.
 */
export async function loadVehicleImagesMap(
  supabase: SupabaseClient,
  dealershipId: string,
  vehicleIds: string[]
): Promise<Map<string, VehicleImage[]>> {
  const result = new Map<string, VehicleImage[]>();
  if (vehicleIds.length === 0) return result;

  const { data, error } = await supabase
    .from("vehicle_images")
    .select("*")
    .eq("dealership_id", dealershipId)
    .in("vehicle_id", vehicleIds)
    .order("display_order", { ascending: true })
    .order("created_at", { ascending: true });

  if (error) {
    // Tolère proprement le cas où la migration 00005 n'a pas encore été exécutée en base
    console.warn("[vehicle-images] Impossible de charger vehicle_images:", error.message);
    return result;
  }

  const rows = (data as VehicleImage[]) ?? [];
  if (rows.length === 0) return result;

  const withUrls = await attachSignedUrlsToVehicleImages(supabase, rows);

  for (const img of withUrls) {
    const bucket = result.get(img.vehicle_id) ?? [];
    bucket.push(img);
    result.set(img.vehicle_id, bucket);
  }

  return result;
}
