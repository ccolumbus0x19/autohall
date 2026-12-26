"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { requireUserContext, writeAuditLog } from "@/lib/auth/context";
import { Permissions } from "@/lib/domain/business-logic";
import { dealershipSettingsSchema, salesTargetSchema } from "@/lib/validations/schemas";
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
