"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { requireUserContext, writeAuditLog } from "@/lib/auth/context";
import { Permissions } from "@/lib/domain/business-logic";
import {
  changePasswordSchema,
  dealershipSettingsSchema,
  salesTargetSchema,
} from "@/lib/validations/schemas";
import type { ActionResult, UserRole } from "@/types/database";

export async function updateDealershipSettingsAction(
  input: unknown
): Promise<ActionResult> {
  try {
    const ctx = await requireUserContext();
    if (!Permissions.canManageDealership(ctx.role)) {
      return { success: false, error: "Réservé aux administrateurs." };
    }
    const parsed = dealershipSettingsSchema.safeParse(input);
    if (!parsed.success) {
      return {
        success: false,
        error: "Paramètres invalides.",
        fieldErrors: parsed.error.flatten().fieldErrors,
      };
    }

    const supabase = await createClient();
    const { error } = await supabase
      .from("dealerships")
      .update({
        name: parsed.data.name,
        city: parsed.data.city,
        address: parsed.data.address || null,
        phone: parsed.data.phone || null,
        email: parsed.data.email || null,
        tax_id: parsed.data.tax_id || null,
        rc_number: parsed.data.rc_number || null,
        default_vat_rate: parsed.data.default_vat_rate,
      })
      .eq("id", ctx.dealership.id);

    if (error) return { success: false, error: error.message };

    await writeAuditLog({
      dealershipId: ctx.dealership.id,
      actorId: ctx.userId,
      action: "dealership.updated",
      entityType: "dealership",
      entityId: ctx.dealership.id,
      newValues: { name: parsed.data.name, city: parsed.data.city },
    });

    revalidatePath("/parametres");
    revalidatePath("/", "layout");
    return { success: true };
  } catch (err) {
    return { success: false, error: err instanceof Error ? err.message : "Erreur." };
  }
}

export async function updateMemberRoleAction(
  memberId: string,
  role: UserRole,
  isActive: boolean
): Promise<ActionResult> {
  try {
    const ctx = await requireUserContext();
    if (!Permissions.canManageUsers(ctx.role)) {
      return { success: false, error: "Réservé aux administrateurs." };
    }
    const supabase = await createClient();
    const { error } = await supabase
      .from("dealership_members")
      .update({ role, is_active: isActive })
      .eq("id", memberId)
      .eq("dealership_id", ctx.dealership.id);

    if (error) return { success: false, error: error.message };

    await writeAuditLog({
      dealershipId: ctx.dealership.id,
      actorId: ctx.userId,
      action: "member.role_updated",
      entityType: "dealership_member",
      entityId: memberId,
      newValues: { role, is_active: isActive },
    });

    revalidatePath("/parametres");
    return { success: true };
  } catch (err) {
    return { success: false, error: err instanceof Error ? err.message : "Erreur." };
  }
}

export async function upsertSalesTargetAction(input: unknown): Promise<ActionResult> {
  try {
    const ctx = await requireUserContext();
    if (!Permissions.canManageTargets(ctx.role)) {
      return { success: false, error: "Permission insuffisante." };
    }
    const parsed = salesTargetSchema.safeParse(input);
    if (!parsed.success) {
      return {
        success: false,
        error: "Objectif invalide.",
        fieldErrors: parsed.error.flatten().fieldErrors,
      };
    }

    const supabase = await createClient();
    const targetUserId = parsed.data.user_id || null;

    // Recherche existant puis update/insert (compatible index COALESCE)
    let query = supabase
      .from("sales_targets")
      .select("id")
      .eq("dealership_id", ctx.dealership.id)
      .eq("period_month", parsed.data.period_month);

    query = targetUserId
      ? query.eq("user_id", targetUserId)
      : query.is("user_id", null);

    const { data: existing } = await query.maybeSingle();

    if (existing) {
      const { error } = await supabase
        .from("sales_targets")
        .update({
          target_units: parsed.data.target_units,
          target_revenue: parsed.data.target_revenue,
        })
        .eq("id", existing.id);
      if (error) return { success: false, error: error.message };
    } else {
      const { error } = await supabase.from("sales_targets").insert({
        dealership_id: ctx.dealership.id,
        user_id: targetUserId,
        period_month: parsed.data.period_month,
        target_units: parsed.data.target_units,
        target_revenue: parsed.data.target_revenue,
        created_by: ctx.userId,
      });
      if (error) return { success: false, error: error.message };
    }

    revalidatePath("/rapports");
    revalidatePath("/dashboard");
    revalidatePath("/parametres");
    return { success: true };
  } catch (err) {
    return { success: false, error: err instanceof Error ? err.message : "Erreur." };
  }
}

export async function markNotificationReadAction(id: string): Promise<ActionResult> {
  try {
    const ctx = await requireUserContext();
    const supabase = await createClient();
    await supabase
      .from("notifications")
      .update({ is_read: true })
      .eq("id", id)
      .eq("user_id", ctx.userId);
    revalidatePath("/", "layout");
    return { success: true };
  } catch (err) {
    return { success: false, error: err instanceof Error ? err.message : "Erreur." };
  }
}

const RESET_CONFIRMATION_WORDS = new Set(["RÉINITIALISER", "REINITIALISER", "RESET"]);

export async function resetDealershipDataAction(
  confirmationText: string
): Promise<ActionResult> {
  try {
    const ctx = await requireUserContext();
    if (!Permissions.canManageDealership(ctx.role)) {
      return { success: false, error: "Réservé aux administrateurs." };
    }

    if (!RESET_CONFIRMATION_WORDS.has(confirmationText.trim().toUpperCase())) {
      return {
        success: false,
        error: "Veuillez saisir RÉINITIALISER pour confirmer l'opération.",
      };
    }

    const supabase = await createClient();
    const dealershipId = ctx.dealership.id;

    // 1. Nettoyage des fichiers Storage liés à la concession avant suppression des métadonnées
    const [docsRes, imagesRes, vehiclesRes] = await Promise.all([
      supabase
        .from("customer_documents")
        .select("storage_bucket, storage_path")
        .eq("dealership_id", dealershipId),
      supabase
        .from("vehicle_images")
        .select("storage_path")
        .eq("dealership_id", dealershipId),
      supabase
        .from("vehicles")
        .select("spec_sheet_path")
        .eq("dealership_id", dealershipId)
        .not("spec_sheet_path", "is", null),
    ]);

    const pathsByBucket = new Map<string, string[]>();
    for (const doc of docsRes.data ?? []) {
      if (!doc.storage_path) continue;
      const bucket = doc.storage_bucket || "customer-documents";
      const list = pathsByBucket.get(bucket) ?? [];
      list.push(doc.storage_path);
      pathsByBucket.set(bucket, list);
    }

    const vehicleImagePaths = (imagesRes.data ?? [])
      .map((img) => img.storage_path)
      .filter((p): p is string => Boolean(p));
    if (vehicleImagePaths.length > 0) {
      pathsByBucket.set("vehicle-images", vehicleImagePaths);
    }

    const specSheetPaths = (vehiclesRes.data ?? [])
      .map((v) => v.spec_sheet_path)
      .filter((p): p is string => Boolean(p));
    if (specSheetPaths.length > 0) {
      pathsByBucket.set("vehicle-spec-sheets", specSheetPaths);
    }

    for (const [bucket, paths] of pathsByBucket.entries()) {
      for (let i = 0; i < paths.length; i += 100) {
        const chunk = paths.slice(i, i + 100);
        await supabase.storage.from(bucket).remove(chunk);
      }
    }

    // 2. Suppression en ordre strict pour respecter les clés étrangères (ON DELETE RESTRICT)
    const tablesInOrder = [
      "payments",
      "orders",
      "quotation_items",
      "quotations",
      "test_drives",
      "appointments",
      "follow_ups",
      "leads",
      "customer_documents",
      "customer_notes",
      "customer_vehicle_interests",
      "customers",
      "vehicle_images",
      "vehicles",
      "sales_targets",
      "notifications",
      "audit_logs",
    ] as const;

    for (const table of tablesInOrder) {
      const { error } = await supabase
        .from(table)
        .delete()
        .eq("dealership_id", dealershipId);
      if (error) {
        return {
          success: false,
          error: `Erreur lors de la suppression (${table}) : ${error.message}`,
        };
      }
    }

    await writeAuditLog({
      dealershipId,
      actorId: ctx.userId,
      action: "dealership.data_reset",
      entityType: "dealership",
      entityId: dealershipId,
      newValues: { reset_at: new Date().toISOString() },
    });

    const pathsToRevalidate = [
      "/dashboard",
      "/clients",
      "/prospects",
      "/vehicules",
      "/devis",
      "/commandes",
      "/rendez-vous",
      "/relances",
      "/documents",
      "/rapports",
      "/parametres",
    ];
    for (const path of pathsToRevalidate) {
      revalidatePath(path);
    }
    revalidatePath("/", "layout");

    return { success: true };
  } catch (err) {
    return { success: false, error: err instanceof Error ? err.message : "Erreur." };
  }
}

export async function changePasswordAction(input: unknown): Promise<ActionResult> {
  try {
    const ctx = await requireUserContext();
    const parsed = changePasswordSchema.safeParse(input);
    if (!parsed.success) {
      return {
        success: false,
        error:
          parsed.error.issues[0]?.message ?? "Veuillez vérifier les champs saisis.",
        fieldErrors: parsed.error.flatten().fieldErrors,
      };
    }

    const supabase = await createClient();
    const {
      data: { user },
      error: userError,
    } = await supabase.auth.getUser();

    if (userError || !user?.email) {
      return { success: false, error: "Session invalide. Veuillez vous reconnecter." };
    }

    // Vérification du mot de passe actuel
    const { error: verifyError } = await supabase.auth.signInWithPassword({
      email: user.email,
      password: parsed.data.currentPassword,
    });

    if (verifyError) {
      return {
        success: false,
        error: "Le mot de passe actuel est incorrect.",
        fieldErrors: { currentPassword: ["Le mot de passe actuel est incorrect."] },
      };
    }

    const { error: updateError } = await supabase.auth.updateUser({
      password: parsed.data.newPassword,
    });

    if (updateError) {
      return {
        success: false,
        error: updateError.message,
      };
    }

    await writeAuditLog({
      dealershipId: ctx.dealership.id,
      actorId: ctx.userId,
      action: "user.password_changed",
      entityType: "user",
      entityId: ctx.userId,
    });

    return { success: true };
  } catch (err) {
    return {
      success: false,
      error: err instanceof Error ? err.message : "Erreur lors du changement de mot de passe.",
    };
  }
}
