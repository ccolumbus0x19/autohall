"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { requireUserContext } from "@/lib/auth/context";
import { findVehicleConflict } from "@/lib/domain/business-logic";
import { appointmentSchema, testDriveSchema } from "@/lib/validations/schemas";
import type { ActionResult, AppointmentStatus } from "@/types/database";

export async function createAppointmentAction(input: unknown): Promise<ActionResult> {
  try {
    const ctx = await requireUserContext();
    const parsed = appointmentSchema.safeParse(input);
    if (!parsed.success) {
      return {
        success: false,
        error: "Informations de rendez-vous invalides.",
        fieldErrors: parsed.error.flatten().fieldErrors,
      };
    }

    const supabase = await createClient();

    // Prévention des conflits véhicule pour les essais / livraisons
    if (
      parsed.data.vehicle_id &&
      (parsed.data.type === "test_drive" || parsed.data.type === "vehicle_delivery")
    ) {
      const { data: existing } = await supabase
        .from("appointments")
        .select("id, vehicle_id, starts_at, ends_at, status")
        .eq("dealership_id", ctx.dealership.id)
        .eq("vehicle_id", parsed.data.vehicle_id)
        .not("status", "in", "(cancelled,no_show)");

      if (
        findVehicleConflict(
          parsed.data.vehicle_id,
          parsed.data.starts_at,
          parsed.data.ends_at,
          existing ?? []
        )
      ) {
        return {
          success: false,
          error:
            "Conflit d'agenda : ce véhicule est déjà réservé sur ce créneau horaire.",
        };
      }
    }

    const { error } = await supabase.from("appointments").insert({
      dealership_id: ctx.dealership.id,
      customer_id: parsed.data.customer_id,
      lead_id: parsed.data.lead_id || null,
      vehicle_id: parsed.data.vehicle_id || null,
      assigned_to: parsed.data.assigned_to || ctx.userId,
      type: parsed.data.type,
      status: parsed.data.status,
      title: parsed.data.title,
      starts_at: parsed.data.starts_at,
      ends_at: parsed.data.ends_at,
      location: parsed.data.location || null,
      notes: parsed.data.notes || null,
      created_by: ctx.userId,
    });

    if (error) return { success: false, error: error.message };

    await supabase.from("lead_activities").insert({
      dealership_id: ctx.dealership.id,
      lead_id: parsed.data.lead_id || null,
      customer_id: parsed.data.customer_id,
      activity_type: "appointment",
      summary: `Rendez-vous planifié : ${parsed.data.title}`,
      created_by: ctx.userId,
    });

    revalidatePath("/rendez-vous");
    revalidatePath("/dashboard");
    revalidatePath(`/clients/${parsed.data.customer_id}`);
    return { success: true };
  } catch (err) {
    return { success: false, error: err instanceof Error ? err.message : "Erreur." };
  }
}

export async function updateAppointmentStatusAction(
  id: string,
  status: AppointmentStatus
): Promise<ActionResult> {
  try {
    const ctx = await requireUserContext();
    const supabase = await createClient();
    const { error } = await supabase
      .from("appointments")
      .update({ status })
      .eq("id", id)
      .eq("dealership_id", ctx.dealership.id);
    if (error) return { success: false, error: error.message };
    revalidatePath("/rendez-vous");
    revalidatePath("/dashboard");
    return { success: true };
  } catch (err) {
    return { success: false, error: err instanceof Error ? err.message : "Erreur." };
  }
}

export async function createTestDriveAction(input: unknown): Promise<ActionResult> {
  try {
    const ctx = await requireUserContext();
    const parsed = testDriveSchema.safeParse(input);
    if (!parsed.success) {
      return {
        success: false,
        error: "Informations d'essai invalides.",
        fieldErrors: parsed.error.flatten().fieldErrors,
      };
    }

    const supabase = await createClient();
    const { data: existing } = await supabase
      .from("test_drives")
      .select("id, vehicle_id, starts_at, ends_at, status")
      .eq("dealership_id", ctx.dealership.id)
      .eq("vehicle_id", parsed.data.vehicle_id)
      .not("status", "in", "(cancelled,no_show)");

    if (
      findVehicleConflict(
        parsed.data.vehicle_id,
        parsed.data.starts_at,
        parsed.data.ends_at,
        existing ?? []
      )
    ) {
      return {
        success: false,
        error:
          "Conflit de réservation : ce véhicule est déjà planifié pour un essai sur ce créneau.",
      };
    }

    const { error } = await supabase.from("test_drives").insert({
      dealership_id: ctx.dealership.id,
      customer_id: parsed.data.customer_id,
      lead_id: parsed.data.lead_id || null,
      vehicle_id: parsed.data.vehicle_id,
      assigned_to: parsed.data.assigned_to || ctx.userId,
      starts_at: parsed.data.starts_at,
      ends_at: parsed.data.ends_at,
      driving_license_status: parsed.data.driving_license_status,
      driving_license_number: parsed.data.driving_license_number || null,
      status: parsed.data.status,
      customer_feedback: parsed.data.customer_feedback || null,
      rating: parsed.data.rating ?? null,
      comments: parsed.data.comments || null,
      created_by: ctx.userId,
    });

    if (error) return { success: false, error: error.message };

    await supabase.from("lead_activities").insert({
      dealership_id: ctx.dealership.id,
      lead_id: parsed.data.lead_id || null,
      customer_id: parsed.data.customer_id,
      activity_type: "test_drive",
      summary: "Essai routier planifié",
      created_by: ctx.userId,
    });

    revalidatePath("/rendez-vous");
    revalidatePath(`/clients/${parsed.data.customer_id}`);
    return { success: true };
  } catch (err) {
    return { success: false, error: err instanceof Error ? err.message : "Erreur." };
  }
}

export async function updateTestDriveAction(
  id: string,
  updates: {
    status?: string;
    driving_license_status?: string;
    customer_feedback?: string;
    rating?: number | null;
    comments?: string;
  }
): Promise<ActionResult> {
  try {
    const ctx = await requireUserContext();
    const supabase = await createClient();
    const { error } = await supabase
      .from("test_drives")
      .update(updates)
      .eq("id", id)
      .eq("dealership_id", ctx.dealership.id);
    if (error) return { success: false, error: error.message };
    revalidatePath("/rendez-vous");
    return { success: true };
  } catch (err) {
    return { success: false, error: err instanceof Error ? err.message : "Erreur." };
  }
}
