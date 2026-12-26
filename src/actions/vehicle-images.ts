"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { requireUserContext, writeAuditLog } from "@/lib/auth/context";
import { Permissions } from "@/lib/domain/business-logic";
import {
  MAX_OPTIMIZED_BYTES,
  MAX_VEHICLE_IMAGES,
  SIGNED_URL_TTL_SECONDS,
  VEHICLE_IMAGES_BUCKET,
  isValidVehicleImagePath,
  sanitizeOriginalFilename,
} from "@/lib/images/format-detection";
import { attachSignedUrlsToVehicleImages } from "@/lib/images/server";
import {
  vehicleImageRegisterSchema,
  vehicleImageReorderSchema,
} from "@/lib/validations/schemas";
import type { ActionResult, VehicleImage } from "@/types/database";

async function cleanupOrphanFile(storagePath: string) {
  try {
    const supabase = await createClient();
    await supabase.storage.from(VEHICLE_IMAGES_BUCKET).remove([storagePath]);
  } catch (err) {
    console.error("[vehicle-images] Échec nettoyage fichier orphelin:", storagePath, err);
  }
}

async function verifyUploadedWebPInStorage(
  supabase: Awaited<ReturnType<typeof createClient>>,
  storagePath: string
): Promise<{ ok: true; size: number } | { ok: false; error: string }> {
  const parts = storagePath.split("/");
  const filename = parts.pop();
  const folder = parts.join("/");
  if (!filename || !folder) {
    return { ok: false, error: "Chemin Storage invalide." };
  }

  const { data: items, error } = await supabase.storage
    .from(VEHICLE_IMAGES_BUCKET)
    .list(folder, { limit: 100, search: filename });

  if (error) {
    return { ok: false, error: "Impossible de vérifier le fichier téléversé dans Storage." };
  }

  const found = (items ?? []).find((item) => item.name === filename);
  if (!found) {
    return { ok: false, error: "Fichier WebP introuvable dans Storage après envoi." };
  }

  const metadata = found.metadata as { size?: number; mimetype?: string } | null;
  const realSize = typeof metadata?.size === "number" ? metadata.size : null;
  const realMime = typeof metadata?.mimetype === "string" ? metadata.mimetype : null;

  if (realMime && realMime !== "image/webp") {
    return {
      ok: false,
      error: `Type MIME invalide détecté dans Storage (${realMime}). Seul image/webp est accepté.`,
    };
  }

  if (realSize !== null && realSize > MAX_OPTIMIZED_BYTES) {
    return {
      ok: false,
      error: "Le fichier stocké dépasse la taille maximale autorisée de 1 Mo.",
    };
  }

  return { ok: true, size: realSize ?? 0 };
}

/**
 * Retourne les photos d'un véhicule accompagnées d'URLs signées éphémères.
 */
export async function getVehicleImagesAction(
  vehicleId: string
): Promise<ActionResult<VehicleImage[]>> {
  try {
    const ctx = await requireUserContext();
    const supabase = await createClient();

    const { data, error } = await supabase
      .from("vehicle_images")
      .select("*")
      .eq("dealership_id", ctx.dealership.id)
      .eq("vehicle_id", vehicleId)
      .order("display_order", { ascending: true })
      .order("created_at", { ascending: true });

    if (error) return { success: false, error: error.message };

    const withUrls = await attachSignedUrlsToVehicleImages(
      supabase,
      (data as VehicleImage[]) ?? [],
      SIGNED_URL_TTL_SECONDS
    );
    return { success: true, data: withUrls };
  } catch (err) {
    return { success: false, error: err instanceof Error ? err.message : "Erreur." };
  }
}

/**
 * Enregistre en base une photo WebP déjà téléversée dans Supabase Storage.
 * Supprime automatiquement le fichier Storage si une validation ou l'insertion DB échoue.
 */
export async function registerVehicleImageAction(
  input: unknown
): Promise<ActionResult<VehicleImage>> {
  let uploadedPath: string | null = null;
  try {
    const ctx = await requireUserContext();
    if (!Permissions.canManageVehicles(ctx.role)) {
      return {
        success: false,
        error: "Seuls les administrateurs et directeurs commerciaux peuvent ajouter des photos.",
      };
    }

    const parsed = vehicleImageRegisterSchema.safeParse(input);
    if (!parsed.success) {
      return {
        success: false,
        error: parsed.error.issues[0]?.message ?? "Métadonnées d'image invalides.",
        fieldErrors: parsed.error.flatten().fieldErrors,
      };
    }

    const payload = parsed.data;
    uploadedPath = payload.storage_path;

    // Isolation stricte : le chemin doit appartenir à la concession et au véhicule
    if (!isValidVehicleImagePath(payload.storage_path, ctx.dealership.id, payload.vehicle_id)) {
      await cleanupOrphanFile(payload.storage_path);
      return { success: false, error: "Chemin Storage non autorisé pour ce véhicule." };
    }

    const supabase = await createClient();

    // Vérifie que le véhicule appartient bien à la concession
    const { data: vehicle, error: vehicleErr } = await supabase
      .from("vehicles")
      .select("id, dealership_id")
      .eq("id", payload.vehicle_id)
      .eq("dealership_id", ctx.dealership.id)
      .maybeSingle();

    if (vehicleErr || !vehicle) {
      await cleanupOrphanFile(payload.storage_path);
      return { success: false, error: "Véhicule introuvable dans votre concession." };
    }

    // Vérifie réellement l'objet dans Storage (mimetype image/webp et taille <= 1 Mo)
    const storageCheck = await verifyUploadedWebPInStorage(supabase, payload.storage_path);
    if (!storageCheck.ok) {
      await cleanupOrphanFile(payload.storage_path);
      return { success: false, error: storageCheck.error };
    }

    // Vérifie le nombre maximal d'images pour ce véhicule
    const { data: existingRows, error: countErr } = await supabase
      .from("vehicle_images")
      .select("id, is_primary, display_order")
      .eq("vehicle_id", payload.vehicle_id)
      .eq("dealership_id", ctx.dealership.id)
      .order("display_order", { ascending: false });

    if (countErr) {
      await cleanupOrphanFile(payload.storage_path);
      return { success: false, error: countErr.message };
    }

    const existing = existingRows ?? [];
    if (existing.length >= MAX_VEHICLE_IMAGES) {
      await cleanupOrphanFile(payload.storage_path);
      return {
        success: false,
        error: `Limite atteinte : maximum ${MAX_VEHICLE_IMAGES} photos par véhicule.`,
      };
    }

    const shouldBePrimary = existing.length === 0 || Boolean(payload.is_primary);
    const maxOrder = existing.length > 0 ? Math.max(...existing.map((r) => r.display_order)) : -1;
    const displayOrder = payload.display_order ?? maxOrder + 1;
    const effectiveOptimizedSize =
      storageCheck.size > 0 ? storageCheck.size : payload.optimized_size;

    // Si cette nouvelle image devient principale, libère l'index unique partiel avant insert
    const hadPrimary = existing.some((r) => r.is_primary);
    if (shouldBePrimary && hadPrimary) {
      const { error: resetErr } = await supabase
        .from("vehicle_images")
        .update({ is_primary: false })
        .eq("vehicle_id", payload.vehicle_id)
        .eq("dealership_id", ctx.dealership.id)
        .eq("is_primary", true);

      if (resetErr) {
        await cleanupOrphanFile(payload.storage_path);
        return { success: false, error: resetErr.message };
      }
    }

    const { data: inserted, error: insertErr } = await supabase
      .from("vehicle_images")
      .insert({
        dealership_id: ctx.dealership.id,
        vehicle_id: payload.vehicle_id,
        storage_path: payload.storage_path,
        original_filename: sanitizeOriginalFilename(payload.original_filename),
        optimized_size: effectiveOptimizedSize,
        original_size: payload.original_size,
        mime_type: "image/webp",
        width: payload.width ?? null,
        height: payload.height ?? null,
        is_primary: shouldBePrimary,
        display_order: displayOrder,
        uploaded_by: ctx.userId,
      })
      .select("*")
      .single();

    if (insertErr || !inserted) {
      // Nettoyage impératif du fichier orphelin si l'insertion DB échoue
      await cleanupOrphanFile(payload.storage_path);
      return {
        success: false,
        error: insertErr?.message ?? "Échec de l'enregistrement de la photo en base.",
      };
    }

    await writeAuditLog({
      dealershipId: ctx.dealership.id,
      actorId: ctx.userId,
      action: "vehicle_image.uploaded",
      entityType: "vehicle_image",
      entityId: inserted.id,
      newValues: {
        vehicle_id: payload.vehicle_id,
        storage_path: payload.storage_path,
        original_size: payload.original_size,
        optimized_size: effectiveOptimizedSize,
        is_primary: shouldBePrimary,
      },
    });

    const [withUrl] = await attachSignedUrlsToVehicleImages(
      supabase,
      [inserted as VehicleImage],
      SIGNED_URL_TTL_SECONDS
    );

    revalidatePath("/vehicules");
    return { success: true, data: withUrl };
  } catch (err) {
    if (uploadedPath) {
      await cleanupOrphanFile(uploadedPath);
    }
    return { success: false, error: err instanceof Error ? err.message : "Erreur." };
  }
}

/**
 * Remplace une image existante par une nouvelle image WebP déjà téléversée.
 * L'ancien fichier Storage n'est supprimé qu'après réussite de la mise à jour DB.
 */
export async function replaceVehicleImageAction(
  imageId: string,
  input: unknown
): Promise<ActionResult<VehicleImage>> {
  let newPath: string | null = null;
  try {
    const ctx = await requireUserContext();
    if (!Permissions.canManageVehicles(ctx.role)) {
      return { success: false, error: "Permission insuffisante." };
    }

    const parsed = vehicleImageRegisterSchema.safeParse(input);
    if (!parsed.success) {
      return {
        success: false,
        error: parsed.error.issues[0]?.message ?? "Métadonnées invalides.",
      };
    }

    const payload = parsed.data;
    newPath = payload.storage_path;

    if (!isValidVehicleImagePath(payload.storage_path, ctx.dealership.id, payload.vehicle_id)) {
      await cleanupOrphanFile(payload.storage_path);
      return { success: false, error: "Chemin Storage non autorisé." };
    }

    const supabase = await createClient();

    const { data: existing, error: fetchErr } = await supabase
      .from("vehicle_images")
      .select("*")
      .eq("id", imageId)
      .eq("vehicle_id", payload.vehicle_id)
      .eq("dealership_id", ctx.dealership.id)
      .maybeSingle();

    if (fetchErr || !existing) {
      await cleanupOrphanFile(payload.storage_path);
      return { success: false, error: "Image d'origine introuvable." };
    }

    const storageCheck = await verifyUploadedWebPInStorage(supabase, payload.storage_path);
    if (!storageCheck.ok) {
      await cleanupOrphanFile(payload.storage_path);
      return { success: false, error: storageCheck.error };
    }

    const effectiveSize = storageCheck.size > 0 ? storageCheck.size : payload.optimized_size;

    const { data: updated, error: updateErr } = await supabase
      .from("vehicle_images")
      .update({
        storage_path: payload.storage_path,
        original_filename: sanitizeOriginalFilename(payload.original_filename),
        optimized_size: effectiveSize,
        original_size: payload.original_size,
        mime_type: "image/webp",
        width: payload.width ?? null,
        height: payload.height ?? null,
        uploaded_by: ctx.userId,
      })
      .eq("id", imageId)
      .eq("dealership_id", ctx.dealership.id)
      .select("*")
      .single();

    if (updateErr || !updated) {
      await cleanupOrphanFile(payload.storage_path);
      return {
        success: false,
        error: updateErr?.message ?? "Impossible de remplacer la photo.",
      };
    }

    // Supprime l'ancien fichier uniquement après mise à jour réussie
    if (existing.storage_path && existing.storage_path !== payload.storage_path) {
      await cleanupOrphanFile(existing.storage_path);
    }

    await writeAuditLog({
      dealershipId: ctx.dealership.id,
      actorId: ctx.userId,
      action: "vehicle_image.replaced",
      entityType: "vehicle_image",
      entityId: imageId,
      oldValues: { storage_path: existing.storage_path },
      newValues: {
        storage_path: payload.storage_path,
        original_size: payload.original_size,
        optimized_size: effectiveSize,
      },
    });

    const [withUrl] = await attachSignedUrlsToVehicleImages(
      supabase,
      [updated as VehicleImage],
      SIGNED_URL_TTL_SECONDS
    );

    revalidatePath("/vehicules");
    return { success: true, data: withUrl };
  } catch (err) {
    if (newPath) {
      await cleanupOrphanFile(newPath);
    }
    return { success: false, error: err instanceof Error ? err.message : "Erreur." };
  }
}

/**
 * Définit l'image principale d'un véhicule de façon atomique.
 */
export async function setPrimaryVehicleImageAction(
  vehicleId: string,
  imageId: string
): Promise<ActionResult> {
  try {
    const ctx = await requireUserContext();
    if (!Permissions.canManageVehicles(ctx.role)) {
      return { success: false, error: "Permission insuffisante." };
    }

    const supabase = await createClient();
    const { error } = await supabase.rpc("set_primary_vehicle_image", {
      p_vehicle_id: vehicleId,
      p_image_id: imageId,
    });

    if (error) return { success: false, error: error.message };

    await writeAuditLog({
      dealershipId: ctx.dealership.id,
      actorId: ctx.userId,
      action: "vehicle_image.primary_changed",
      entityType: "vehicle_image",
      entityId: imageId,
      newValues: { vehicle_id: vehicleId, is_primary: true },
    });

    revalidatePath("/vehicules");
    return { success: true };
  } catch (err) {
    return { success: false, error: err instanceof Error ? err.message : "Erreur." };
  }
}

/**
 * Réordonne la galerie d'un véhicule de façon atomique.
 */
export async function reorderVehicleImagesAction(input: unknown): Promise<ActionResult> {
  try {
    const ctx = await requireUserContext();
    if (!Permissions.canManageVehicles(ctx.role)) {
      return { success: false, error: "Permission insuffisante." };
    }

    const parsed = vehicleImageReorderSchema.safeParse(input);
    if (!parsed.success) {
      return {
        success: false,
        error: parsed.error.issues[0]?.message ?? "Ordre invalide.",
      };
    }

    const supabase = await createClient();
    const { error } = await supabase.rpc("reorder_vehicle_images", {
      p_vehicle_id: parsed.data.vehicle_id,
      p_image_ids: parsed.data.image_ids,
    });

    if (error) return { success: false, error: error.message };

    await writeAuditLog({
      dealershipId: ctx.dealership.id,
      actorId: ctx.userId,
      action: "vehicle_image.reordered",
      entityType: "vehicle",
      entityId: parsed.data.vehicle_id,
      newValues: { image_ids: parsed.data.image_ids },
    });

    revalidatePath("/vehicules");
    return { success: true };
  } catch (err) {
    return { success: false, error: err instanceof Error ? err.message : "Erreur." };
  }
}

/**
 * Supprime une photo véhicule (contrôle permissions + promotion automatique si principale).
 */
export async function deleteVehicleImageAction(
  imageId: string
): Promise<ActionResult<{ promotedPrimaryId: string | null }>> {
  try {
    const ctx = await requireUserContext();
    if (!Permissions.canManageVehicles(ctx.role)) {
      return {
        success: false,
        error: "Seuls les administrateurs et directeurs commerciaux peuvent supprimer des photos.",
      };
    }

    const supabase = await createClient();
    const { data: image, error: fetchErr } = await supabase
      .from("vehicle_images")
      .select("id, vehicle_id, storage_path, is_primary")
      .eq("id", imageId)
      .eq("dealership_id", ctx.dealership.id)
      .maybeSingle();

    if (fetchErr || !image) {
      return { success: false, error: "Photo introuvable." };
    }

    const { error: deleteErr } = await supabase
      .from("vehicle_images")
      .delete()
      .eq("id", imageId)
      .eq("dealership_id", ctx.dealership.id);

    if (deleteErr) return { success: false, error: deleteErr.message };

    // Supprime le fichier Storage après confirmation de la suppression DB
    await cleanupOrphanFile(image.storage_path);

    let promotedPrimaryId: string | null = null;
    if (image.is_primary) {
      const { data: nextImg } = await supabase
        .from("vehicle_images")
        .select("id")
        .eq("vehicle_id", image.vehicle_id)
        .eq("dealership_id", ctx.dealership.id)
        .order("display_order", { ascending: true })
        .order("created_at", { ascending: true })
        .limit(1)
        .maybeSingle();

      if (nextImg?.id) {
        const { error: promoErr } = await supabase.rpc("set_primary_vehicle_image", {
          p_vehicle_id: image.vehicle_id,
          p_image_id: nextImg.id,
        });
        if (!promoErr) promotedPrimaryId = nextImg.id;
      }
    }

    await writeAuditLog({
      dealershipId: ctx.dealership.id,
      actorId: ctx.userId,
      action: "vehicle_image.deleted",
      entityType: "vehicle_image",
      entityId: imageId,
      oldValues: { vehicle_id: image.vehicle_id, storage_path: image.storage_path },
    });

    revalidatePath("/vehicules");
    return { success: true, data: { promotedPrimaryId } };
  } catch (err) {
    return { success: false, error: err instanceof Error ? err.message : "Erreur." };
  }
}
