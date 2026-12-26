"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { requireUserContext, writeAuditLog } from "@/lib/auth/context";
import { findDuplicateCustomer, Permissions } from "@/lib/domain/business-logic";
import { normalizeEmail, normalizeMoroccanPhone } from "@/lib/domain/formatters";
import { customerSchema } from "@/lib/validations/schemas";
import type { ActionResult, Customer, PriorityLevel } from "@/types/database";

export async function createCustomerAction(
  input: unknown
): Promise<ActionResult<Customer>> {
  try {
    const ctx = await requireUserContext();
    const parsed = customerSchema.safeParse(input);
    if (!parsed.success) {
      return {
        success: false,
        error: "Données client invalides.",
        fieldErrors: parsed.error.flatten().fieldErrors,
      };
    }

    const supabase = await createClient();
    const phoneNormalized = normalizeMoroccanPhone(parsed.data.phone);
    const emailNormalized = normalizeEmail(parsed.data.email);

    // Détection de doublons (téléphone / e-mail) dans la concession
    const { data: candidates } = await supabase
      .from("customers")
      .select("id, full_name, phone, phone_normalized, email, email_normalized, is_archived")
      .eq("dealership_id", ctx.dealership.id)
      .eq("is_archived", false)
      .or(
        emailNormalized
          ? `phone_normalized.eq.${phoneNormalized},email_normalized.eq.${emailNormalized}`
          : `phone_normalized.eq.${phoneNormalized}`
      );

    const dup = findDuplicateCustomer(
      { phone: parsed.data.phone, email: parsed.data.email },
      candidates ?? []
    );
    if (dup) {
      return {
        success: false,
        error:
          dup.matchField === "phone"
            ? `Un client existe déjà avec ce numéro de téléphone : ${dup.customer.full_name}.`
            : `Un client existe déjà avec cette adresse e-mail : ${dup.customer.full_name}.`,
        duplicate: {
          id: dup.customer.id,
          full_name: dup.customer.full_name,
          phone: dup.customer.phone,
          email: dup.customer.email,
          matchField: dup.matchField,
        },
      };
    }

    const assignedTo = Permissions.canViewAllDealershipData(ctx.role)
      ? parsed.data.assigned_to || ctx.userId
      : ctx.userId;

    const { data, error } = await supabase
      .from("customers")
      .insert({
        dealership_id: ctx.dealership.id,
        full_name: parsed.data.full_name,
        phone: parsed.data.phone,
        phone_normalized: phoneNormalized,
        secondary_phone: parsed.data.secondary_phone || null,
        email: parsed.data.email || null,
        email_normalized: emailNormalized,
        cin: parsed.data.cin || null,
        city: parsed.data.city,
        address: parsed.data.address || null,
        profession: parsed.data.profession || null,
        company_name: parsed.data.company_name || null,
        customer_type: parsed.data.customer_type,
        preferred_channel: parsed.data.preferred_channel,
        source: parsed.data.source,
        assigned_to: assignedTo,
        notes: parsed.data.notes || null,
        created_by: ctx.userId,
      })
      .select()
      .single();

    if (error) {
      return { success: false, error: error.message };
    }

    await writeAuditLog({
      dealershipId: ctx.dealership.id,
      actorId: ctx.userId,
      action: "customer.created",
      entityType: "customer",
      entityId: data.id,
      newValues: { full_name: data.full_name, phone: data.phone_normalized },
    });

    revalidatePath("/clients");
    revalidatePath("/dashboard");
    return { success: true, data: data as Customer };
  } catch (err) {
    return {
      success: false,
      error: err instanceof Error ? err.message : "Erreur inattendue.",
    };
  }
}

export async function updateCustomerAction(
  id: string,
  input: unknown
): Promise<ActionResult<Customer>> {
  try {
    const ctx = await requireUserContext();
    const parsed = customerSchema.safeParse(input);
    if (!parsed.success) {
      return {
        success: false,
        error: "Données client invalides.",
        fieldErrors: parsed.error.flatten().fieldErrors,
      };
    }

    const supabase = await createClient();
    const phoneNormalized = normalizeMoroccanPhone(parsed.data.phone);
    const emailNormalized = normalizeEmail(parsed.data.email);

    const { data: candidates } = await supabase
      .from("customers")
      .select("id, full_name, phone, phone_normalized, email, email_normalized, is_archived")
      .eq("dealership_id", ctx.dealership.id)
      .eq("is_archived", false)
      .neq("id", id)
      .or(
        emailNormalized
          ? `phone_normalized.eq.${phoneNormalized},email_normalized.eq.${emailNormalized}`
          : `phone_normalized.eq.${phoneNormalized}`
      );

    const dup = findDuplicateCustomer(
      { phone: parsed.data.phone, email: parsed.data.email, excludeId: id },
      candidates ?? []
    );
    if (dup) {
      return {
        success: false,
        error: `Doublon détecté (${dup.matchField === "phone" ? "téléphone" : "e-mail"}) : ${dup.customer.full_name}.`,
        duplicate: {
          id: dup.customer.id,
          full_name: dup.customer.full_name,
          phone: dup.customer.phone,
          email: dup.customer.email,
          matchField: dup.matchField,
        },
      };
    }

    const { data, error } = await supabase
      .from("customers")
      .update({
        full_name: parsed.data.full_name,
        phone: parsed.data.phone,
        phone_normalized: phoneNormalized,
        secondary_phone: parsed.data.secondary_phone || null,
        email: parsed.data.email || null,
        email_normalized: emailNormalized,
        cin: parsed.data.cin || null,
        city: parsed.data.city,
        address: parsed.data.address || null,
        profession: parsed.data.profession || null,
        company_name: parsed.data.company_name || null,
        customer_type: parsed.data.customer_type,
        preferred_channel: parsed.data.preferred_channel,
        source: parsed.data.source,
        assigned_to: Permissions.canViewAllDealershipData(ctx.role)
          ? parsed.data.assigned_to || null
          : undefined,
        notes: parsed.data.notes || null,
      })
      .eq("id", id)
      .eq("dealership_id", ctx.dealership.id)
      .select()
      .single();

    if (error) return { success: false, error: error.message };

    await writeAuditLog({
      dealershipId: ctx.dealership.id,
      actorId: ctx.userId,
      action: "customer.updated",
      entityType: "customer",
      entityId: id,
      newValues: { full_name: data.full_name },
    });

    revalidatePath("/clients");
    revalidatePath(`/clients/${id}`);
    return { success: true, data: data as Customer };
  } catch (err) {
    return { success: false, error: err instanceof Error ? err.message : "Erreur." };
  }
}

export async function toggleArchiveCustomerAction(
  id: string,
  archive: boolean
): Promise<ActionResult> {
  try {
    const ctx = await requireUserContext();
    const supabase = await createClient();
    const { error } = await supabase
      .from("customers")
      .update({
        is_archived: archive,
        archived_at: archive ? new Date().toISOString() : null,
      })
      .eq("id", id)
      .eq("dealership_id", ctx.dealership.id);

    if (error) return { success: false, error: error.message };

    await writeAuditLog({
      dealershipId: ctx.dealership.id,
      actorId: ctx.userId,
      action: archive ? "customer.archived" : "customer.restored",
      entityType: "customer",
      entityId: id,
    });

    revalidatePath("/clients");
    revalidatePath(`/clients/${id}`);
    revalidatePath("/dashboard");
    return { success: true };
  } catch (err) {
    return { success: false, error: err instanceof Error ? err.message : "Erreur." };
  }
}

export async function addCustomerNoteAction(
  customerId: string,
  content: string
): Promise<ActionResult> {
  try {
    const ctx = await requireUserContext();
    if (!content.trim()) {
      return { success: false, error: "La note ne peut pas être vide." };
    }
    const supabase = await createClient();
    const { error } = await supabase.from("customer_notes").insert({
      dealership_id: ctx.dealership.id,
      customer_id: customerId,
      content: content.trim(),
      created_by: ctx.userId,
    });
    if (error) return { success: false, error: error.message };

    await supabase.from("lead_activities").insert({
      dealership_id: ctx.dealership.id,
      customer_id: customerId,
      activity_type: "note",
      summary: content.trim().slice(0, 140),
      created_by: ctx.userId,
    });

    revalidatePath(`/clients/${customerId}`);
    return { success: true };
  } catch (err) {
    return { success: false, error: err instanceof Error ? err.message : "Erreur." };
  }
}

export async function addCustomerVehicleInterestAction(params: {
  customerId: string;
  vehicleId: string;
  interestLevel: PriorityLevel;
  notes?: string;
}): Promise<ActionResult> {
  try {
    const ctx = await requireUserContext();
    const supabase = await createClient();
    const { error } = await supabase.from("customer_vehicle_interests").upsert(
      {
        dealership_id: ctx.dealership.id,
        customer_id: params.customerId,
        vehicle_id: params.vehicleId,
        interest_level: params.interestLevel,
        notes: params.notes?.trim() || null,
        created_by: ctx.userId,
      },
      { onConflict: "customer_id,vehicle_id" }
    );
    if (error) return { success: false, error: error.message };
    revalidatePath(`/clients/${params.customerId}`);
    return { success: true };
  } catch (err) {
    return { success: false, error: err instanceof Error ? err.message : "Erreur." };
  }
}

export async function removeCustomerVehicleInterestAction(
  customerId: string,
  interestId: string
): Promise<ActionResult> {
  try {
    const ctx = await requireUserContext();
    const supabase = await createClient();
    const { error } = await supabase
      .from("customer_vehicle_interests")
      .delete()
      .eq("id", interestId)
      .eq("dealership_id", ctx.dealership.id);
    if (error) return { success: false, error: error.message };
    revalidatePath(`/clients/${customerId}`);
    return { success: true };
  } catch (err) {
    return { success: false, error: err instanceof Error ? err.message : "Erreur." };
  }
}
