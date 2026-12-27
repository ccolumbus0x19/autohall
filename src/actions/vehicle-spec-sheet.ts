"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { requireUserContext, writeAuditLog } from "@/lib/auth/context";
import { Permissions } from "@/lib/domain/business-logic";
import {
  MAX_SPEC_SHEET_BYTES,
  VEHICLE_SPEC_SHEETS_BUCKET,
  isValidVehicleSpecSheetPath,
  sanitizePdfOriginalFilename,
} from "@/lib/vehicles/spec-sheet";
import { vehicleSpecSheetRegisterSchema } from "@/lib/validations/schemas";
import type { ActionResult } from "@/types/database";

async function cleanupOrphanSpecSheet(storagePath: string) {
  try {
    const supabase = await createClient();
    await supabase.storage.from(VEHICLE_SPEC_SHEETS_BUCKET).remove([storagePath]);
  } catch (err) {
    console.error("[vehicle-spec-sheet] Échec nettoyage fichier orphelin:", storagePath, err);
  }
}

async function verifyUploadedPdfInStorage(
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
    .from(VEHICLE_SPEC_SHEETS_BUCKET)
    .list(folder, { limit: 100, search: filename });

  if (error) {
    return { ok: false, error: "Impossible de vérifier la fiche PDF dans Storage." };
  }

  const found = (items ?? []).find((item) => item.name === filename);
  if (!found) {
    return { ok: false, error: "Fichier PDF introuvable dans Storage après envoi." };
  }

  const metadata = found.metadata as { size?: number; mimetype?: string } | null;
  const realSize = typeof metadata?.size === "number" ? metadata.size : null;
  const realMime = typeof metadata?.mimetype === "string" ? metadata.mimetype : null;

  if (realMime && realMime !== "application/pdf") {
    return {
      ok: false,
      error: `Type MIME invalide (${realMime}). Seul application/pdf est autorisé.`,
    };
  }

  if (realSize !== null && realSize > MAX_SPEC_SHEET_BYTES) {
    return {
      ok: false,
      error: "La fiche technique dépasse la limite maximale de 15 Mo.",
    };
  }

  return { ok: true, size: realSize ?? 0 };
}

export interface VehicleSpecSheetMeta {
  spec_sheet_path: string;
  spec_sheet_filename: string;
  spec_sheet_size: number;
  spec_sheet_updated_at: string;
  spec_sheet_share_token?: string | null;
}

/**
 * Associe une fiche technique PDF (déjà téléversée dans Storage) à un véhicule.
 * Nettoie automatiquement le fichier orphelin si la validation ou la mise à jour DB échoue.
 */
export async function registerVehicleSpecSheetAction(
  input: unknown
): Promise<ActionResult<VehicleSpecSheetMeta>> {
  let uploadedPath: string | null = null;
  try {
    const ctx = await requireUserContext();
    if (!Permissions.canManageVehicles(ctx.role)) {
      return {
        success: false,
        error: "Seuls les administrateurs et directeurs commerciaux peuvent gérer la fiche technique.",
      };
    }

    const parsed = vehicleSpecSheetRegisterSchema.safeParse(input);
    if (!parsed.success) {
      return {
        success: false,
        error: parsed.error.issues[0]?.message ?? "Métadonnées PDF invalides.",
      };
    }

    const payload = parsed.data;
    uploadedPath = payload.storage_path;

    if (!isValidVehicleSpecSheetPath(payload.storage_path, ctx.dealership.id, payload.vehicle_id)) {
      await cleanupOrphanSpecSheet(payload.storage_path);
      return { success: false, error: "Chemin Storage non autorisé pour ce véhicule." };
    }

    const supabase = await createClient();

    const { data: vehicle, error: vehicleErr } = await supabase
      .from("vehicles")
      .select("id, spec_sheet_path")
      .eq("id", payload.vehicle_id)
      .eq("dealership_id", ctx.dealership.id)
      .maybeSingle();

    if (vehicleErr || !vehicle) {
      await cleanupOrphanSpecSheet(payload.storage_path);
      return { success: false, error: "Véhicule introuvable dans votre concession." };
    }

    const storageCheck = await verifyUploadedPdfInStorage(supabase, payload.storage_path);
    if (!storageCheck.ok) {
      await cleanupOrphanSpecSheet(payload.storage_path);
      return { success: false, error: storageCheck.error };
    }

    const effectiveSize = storageCheck.size > 0 ? storageCheck.size : payload.file_size;
    const sanitizedName = sanitizePdfOriginalFilename(payload.original_filename);
    const updatedAt = new Date().toISOString();

    const { data: updatedRow, error: updateErr } = await supabase
      .from("vehicles")
      .update({
        spec_sheet_path: payload.storage_path,
        spec_sheet_filename: sanitizedName,
        spec_sheet_size: effectiveSize,
        spec_sheet_updated_at: updatedAt,
      })
      .eq("id", payload.vehicle_id)
      .eq("dealership_id", ctx.dealership.id)
      .select("spec_sheet_share_token")
      .single();

    if (updateErr) {
      await cleanupOrphanSpecSheet(payload.storage_path);
      return { success: false, error: updateErr.message };
    }

    // Supprime l'ancienne fiche uniquement après succès de la mise à jour DB
    if (vehicle.spec_sheet_path && vehicle.spec_sheet_path !== payload.storage_path) {
      await cleanupOrphanSpecSheet(vehicle.spec_sheet_path);
    }

    await writeAuditLog({
      dealershipId: ctx.dealership.id,
      actorId: ctx.userId,
      action: "vehicle.spec_sheet_uploaded",
      entityType: "vehicle",
      entityId: payload.vehicle_id,
      newValues: {
        spec_sheet_filename: sanitizedName,
        spec_sheet_size: effectiveSize,
      },
    });

    revalidatePath("/vehicules");
    return {
      success: true,
      data: {
        spec_sheet_path: payload.storage_path,
        spec_sheet_filename: sanitizedName,
        spec_sheet_size: effectiveSize,
        spec_sheet_updated_at: updatedAt,
        spec_sheet_share_token: updatedRow?.spec_sheet_share_token ?? null,
      },
    };
  } catch (err) {
    if (uploadedPath) {
      await cleanupOrphanSpecSheet(uploadedPath);
    }
    return { success: false, error: err instanceof Error ? err.message : "Erreur." };
  }
}

/**
 * Supprime la fiche technique PDF d'un véhicule (DB + Storage privé).
 */
export async function deleteVehicleSpecSheetAction(vehicleId: string): Promise<ActionResult> {
  try {
    const ctx = await requireUserContext();
    if (!Permissions.canManageVehicles(ctx.role)) {
      return {
        success: false,
        error: "Permission insuffisante pour supprimer la fiche technique.",
      };
    }

    const supabase = await createClient();
    const { data: vehicle, error: fetchErr } = await supabase
      .from("vehicles")
      .select("id, spec_sheet_path, spec_sheet_filename")
      .eq("id", vehicleId)
      .eq("dealership_id", ctx.dealership.id)
      .maybeSingle();

    if (fetchErr || !vehicle) {
      return { success: false, error: "Véhicule introuvable." };
    }

    if (!vehicle.spec_sheet_path) {
      return { success: true };
    }

    const { error: updateErr } = await supabase
      .from("vehicles")
      .update({
        spec_sheet_path: null,
        spec_sheet_filename: null,
        spec_sheet_size: null,
        spec_sheet_updated_at: null,
      })
      .eq("id", vehicleId)
      .eq("dealership_id", ctx.dealership.id);

    if (updateErr) return { success: false, error: updateErr.message };

    await cleanupOrphanSpecSheet(vehicle.spec_sheet_path);

    await writeAuditLog({
      dealershipId: ctx.dealership.id,
      actorId: ctx.userId,
      action: "vehicle.spec_sheet_deleted",
      entityType: "vehicle",
      entityId: vehicleId,
      oldValues: { spec_sheet_filename: vehicle.spec_sheet_filename },
    });

    revalidatePath("/vehicules");
    return { success: true };
  } catch (err) {
    return { success: false, error: err instanceof Error ? err.message : "Erreur." };
  }
}
