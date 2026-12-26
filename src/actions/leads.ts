"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { requireUserContext, writeAuditLog } from "@/lib/auth/context";
import { Permissions } from "@/lib/domain/business-logic";
import { leadSchema } from "@/lib/validations/schemas";
import type { ActionResult, Lead, LeadStatus } from "@/types/database";

export async function createLeadAction(input: unknown): Promise<ActionResult<Lead>> {
  try {
    const ctx = await requireUserContext();
    const parsed = leadSchema.safeParse(input);
    if (!parsed.success) {
      return {
        success: false,
        error: "Données prospect invalides.",
        fieldErrors: parsed.error.flatten().fieldErrors,
      };
    }

    const supabase = await createClient();
    const assignedTo = Permissions.canViewAllDealershipData(ctx.role)
      ? parsed.data.assigned_to || ctx.userId
      : ctx.userId;

    const { data, error } = await supabase
      .from("leads")
      .insert({
        dealership_id: ctx.dealership.id,
        customer_id: parsed.data.customer_id,
        vehicle_id: parsed.data.vehicle_id || null,
        title: parsed.data.title || null,
        status: parsed.data.status,
        source: parsed.data.source,
        priority: parsed.data.priority,
        estimated_budget: parsed.data.estimated_budget ?? null,
        purchase_timeline: parsed.data.purchase_timeline || null,
        financing_preference: parsed.data.financing_preference || null,
        assigned_to: assignedTo,
        next_follow_up_at: parsed.data.next_follow_up_at || null,
        lost_reason: parsed.data.lost_reason || null,
        notes: parsed.data.notes || null,
        created_by: ctx.userId,
      })
      .select()
      .single();

    if (error) return { success: false, error: error.message };

    await writeAuditLog({
      dealershipId: ctx.dealership.id,
      actorId: ctx.userId,
      action: "lead.created",
      entityType: "lead",
      entityId: data.id,
      newValues: { status: data.status, source: data.source },
    });

    revalidatePath("/prospects");
    revalidatePath("/dashboard");
    revalidatePath(`/clients/${parsed.data.customer_id}`);
    return { success: true, data: data as Lead };
  } catch (err) {
    return { success: false, error: err instanceof Error ? err.message : "Erreur." };
  }
}

export async function updateLeadAction(
  id: string,
  input: unknown
): Promise<ActionResult<Lead>> {
  try {
    const ctx = await requireUserContext();
    const parsed = leadSchema.safeParse(input);
    if (!parsed.success) {
      return {
        success: false,
        error: "Données prospect invalides.",
        fieldErrors: parsed.error.flatten().fieldErrors,
      };
    }

    const supabase = await createClient();
    const { data, error } = await supabase
      .from("leads")
      .update({
        customer_id: parsed.data.customer_id,
        vehicle_id: parsed.data.vehicle_id || null,
        title: parsed.data.title || null,
        status: parsed.data.status,
        source: parsed.data.source,
        priority: parsed.data.priority,
        estimated_budget: parsed.data.estimated_budget ?? null,
        purchase_timeline: parsed.data.purchase_timeline || null,
        financing_preference: parsed.data.financing_preference || null,
        assigned_to: Permissions.canViewAllDealershipData(ctx.role)
          ? parsed.data.assigned_to || null
          : undefined,
        next_follow_up_at: parsed.data.next_follow_up_at || null,
        lost_reason: parsed.data.lost_reason || null,
        notes: parsed.data.notes || null,
      })
      .eq("id", id)
      .eq("dealership_id", ctx.dealership.id)
      .select()
      .single();

    if (error) return { success: false, error: error.message };

    revalidatePath("/prospects");
    revalidatePath("/dashboard");
    return { success: true, data: data as Lead };
  } catch (err) {
    return { success: false, error: err instanceof Error ? err.message : "Erreur." };
  }
}

export async function updateLeadStatusAction(
  leadId: string,
  newStatus: LeadStatus,
  position?: number,
  lostReason?: string
): Promise<ActionResult> {
  try {
    const ctx = await requireUserContext();
    const supabase = await createClient();

    const { data: oldLead } = await supabase
      .from("leads")
      .select("status")
      .eq("id", leadId)
      .eq("dealership_id", ctx.dealership.id)
      .single();

    const { error } = await supabase
      .from("leads")
      .update({
        status: newStatus,
        ...(position !== undefined ? { position } : {}),
        ...(lostReason !== undefined ? { lost_reason: lostReason } : {}),
      })
      .eq("id", leadId)
      .eq("dealership_id", ctx.dealership.id);

    if (error) return { success: false, error: error.message };

    await writeAuditLog({
      dealershipId: ctx.dealership.id,
      actorId: ctx.userId,
      action: "lead.status_changed",
      entityType: "lead",
      entityId: leadId,
      oldValues: { status: oldLead?.status },
      newValues: { status: newStatus },
    });

    revalidatePath("/prospects");
    revalidatePath("/dashboard");
    return { success: true };
  } catch (err) {
    return { success: false, error: err instanceof Error ? err.message : "Erreur." };
  }
}

export async function logLeadInteractionAction(params: {
  leadId?: string | null;
  customerId: string;
  activityType: string;
  summary: string;
}): Promise<ActionResult> {
  try {
    const ctx = await requireUserContext();
    const supabase = await createClient();
    const { error } = await supabase.from("lead_activities").insert({
      dealership_id: ctx.dealership.id,
      lead_id: params.leadId ?? null,
      customer_id: params.customerId,
      activity_type: params.activityType,
      summary: params.summary,
      created_by: ctx.userId,
    });
    if (error) return { success: false, error: error.message };
    revalidatePath(`/clients/${params.customerId}`);
    revalidatePath("/prospects");
    return { success: true };
  } catch (err) {
    return { success: false, error: err instanceof Error ? err.message : "Erreur." };
  }
}
