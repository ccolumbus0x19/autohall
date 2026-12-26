"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { requireUserContext, writeAuditLog } from "@/lib/auth/context";
import { Permissions } from "@/lib/domain/business-logic";
import { vehicleSchema } from "@/lib/validations/schemas";
import type { ActionResult, Vehicle } from "@/types/database";

export async function createVehicleAction(input: unknown): Promise<ActionResult<Vehicle>> {
  try {
    const ctx = await requireUserContext();
    if (!Permissions.canManageVehicles(ctx.role)) {
      return {
        success: false,
        error: "Seuls les administrateurs et directeurs commerciaux peuvent modifier le catalogue.",
      };
    }

    const parsed = vehicleSchema.safeParse(input);
    if (!parsed.success) {
      return {
        success: false,
        error: "Informations véhicule invalides.",
        fieldErrors: parsed.error.flatten().fieldErrors,
      };
    }

    const supabase = await createClient();
    const { data, error } = await supabase
      .from("vehicles")
      .insert({
        dealership_id: ctx.dealership.id,
        ...parsed.data,
        engine: parsed.data.engine || null,
        horsepower: parsed.data.horsepower ?? null,
        exterior_color: parsed.data.exterior_color || null,
        interior_color: parsed.data.interior_color || null,
        image_url: parsed.data.image_url || null,
        stock_reference: parsed.data.stock_reference || null,
        specs: parsed.data.specs ?? {},
        created_by: ctx.userId,
      })
      .select()
      .single();

    if (error) return { success: false, error: error.message };

    await writeAuditLog({
      dealershipId: ctx.dealership.id,
      actorId: ctx.userId,
      action: "vehicle.created",
      entityType: "vehicle",
      entityId: data.id,
      newValues: { brand: data.brand, model: data.model, version: data.version },
    });

    revalidatePath("/vehicules");
    return { success: true, data: data as Vehicle };
  } catch (err) {
    return { success: false, error: err instanceof Error ? err.message : "Erreur." };
  }
}

export async function updateVehicleAction(
  id: string,
  input: unknown
): Promise<ActionResult<Vehicle>> {
  try {
    const ctx = await requireUserContext();
    if (!Permissions.canManageVehicles(ctx.role)) {
      return { success: false, error: "Permission insuffisante." };
    }

    const parsed = vehicleSchema.safeParse(input);
    if (!parsed.success) {
      return {
        success: false,
        error: "Informations véhicule invalides.",
        fieldErrors: parsed.error.flatten().fieldErrors,
      };
    }

    const supabase = await createClient();
    const { data, error } = await supabase
      .from("vehicles")
      .update({
        ...parsed.data,
        engine: parsed.data.engine || null,
        horsepower: parsed.data.horsepower ?? null,
        exterior_color: parsed.data.exterior_color || null,
        interior_color: parsed.data.interior_color || null,
        image_url: parsed.data.image_url || null,
        stock_reference: parsed.data.stock_reference || null,
        specs: parsed.data.specs ?? {},
      })
      .eq("id", id)
      .eq("dealership_id", ctx.dealership.id)
      .select()
      .single();

    if (error) return { success: false, error: error.message };

    await writeAuditLog({
      dealershipId: ctx.dealership.id,
      actorId: ctx.userId,
      action: "vehicle.updated",
      entityType: "vehicle",
      entityId: id,
      newValues: { availability: data.availability, selling_price: data.selling_price },
    });

    revalidatePath("/vehicules");
    return { success: true, data: data as Vehicle };
  } catch (err) {
    return { success: false, error: err instanceof Error ? err.message : "Erreur." };
  }
}

export async function archiveVehicleAction(id: string): Promise<ActionResult> {
  try {
    const ctx = await requireUserContext();
    if (!Permissions.canManageVehicles(ctx.role)) {
      return { success: false, error: "Permission insuffisante." };
    }
    const supabase = await createClient();
    const { error } = await supabase
      .from("vehicles")
      .update({ is_archived: true })
      .eq("id", id)
      .eq("dealership_id", ctx.dealership.id);
    if (error) return { success: false, error: error.message };
    revalidatePath("/vehicules");
    return { success: true };
  } catch (err) {
    return { success: false, error: err instanceof Error ? err.message : "Erreur." };
  }
}
