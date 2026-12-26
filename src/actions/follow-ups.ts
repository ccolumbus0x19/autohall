"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { requireUserContext } from "@/lib/auth/context";
import { followUpSchema } from "@/lib/validations/schemas";
import type { ActionResult, FollowUpStatus } from "@/types/database";

export async function createFollowUpAction(input: unknown): Promise<ActionResult> {
  try {
    const ctx = await requireUserContext();
    const parsed = followUpSchema.safeParse(input);
    if (!parsed.success) {
      return {
        success: false,
        error: "Données de relance invalides.",
        fieldErrors: parsed.error.flatten().fieldErrors,
      };
    }

    const supabase = await createClient();
    const { error } = await supabase.from("follow_ups").insert({
      dealership_id: ctx.dealership.id,
      customer_id: parsed.data.customer_id,
      lead_id: parsed.data.lead_id || null,
      assigned_to: parsed.data.assigned_to || ctx.userId,
      channel: parsed.data.channel,
      priority: parsed.data.priority,
      status: parsed.data.status,
      due_at: parsed.data.due_at,
      call_result: parsed.data.call_result || null,
      next_contact_at: parsed.data.next_contact_at || null,
      notes: parsed.data.notes || null,
      created_by: ctx.userId,
    });

    if (error) return { success: false, error: error.message };

    revalidatePath("/relances");
    revalidatePath("/dashboard");
    revalidatePath(`/clients/${parsed.data.customer_id}`);
    return { success: true };
  } catch (err) {
    return { success: false, error: err instanceof Error ? err.message : "Erreur." };
  }
}

export async function completeFollowUpAction(params: {
  id: string;
  status: FollowUpStatus;
  callResult?: string;
  nextContactAt?: string | null;
}): Promise<ActionResult> {
  try {
    const ctx = await requireUserContext();
    const supabase = await createClient();

    const { data: existing } = await supabase
      .from("follow_ups")
      .select("customer_id, lead_id, channel, priority")
      .eq("id", params.id)
      .eq("dealership_id", ctx.dealership.id)
      .single();

    const { error } = await supabase
      .from("follow_ups")
      .update({
        status: params.status,
        completed_at: params.status === "completed" ? new Date().toISOString() : null,
        call_result: params.callResult ?? null,
        next_contact_at: params.nextContactAt ?? null,
      })
      .eq("id", params.id)
      .eq("dealership_id", ctx.dealership.id);

    if (error) return { success: false, error: error.message };

    if (existing) {
      await supabase.from("lead_activities").insert({
        dealership_id: ctx.dealership.id,
        lead_id: existing.lead_id,
        customer_id: existing.customer_id,
        activity_type: existing.channel,
        summary: params.callResult
          ? `Relance (${params.status}) : ${params.callResult}`
          : `Relance marquée : ${params.status}`,
        created_by: ctx.userId,
      });

      // Si une prochaine date de contact est définie, créer automatiquement le rappel suivant
      if (params.nextContactAt && params.status === "completed") {
        await supabase.from("follow_ups").insert({
          dealership_id: ctx.dealership.id,
          customer_id: existing.customer_id,
          lead_id: existing.lead_id,
          assigned_to: ctx.userId,
          channel: existing.channel,
          priority: existing.priority,
          status: "pending",
          due_at: params.nextContactAt,
          notes: "Relance programmée automatiquement suite au contact précédent.",
          created_by: ctx.userId,
        });
      }
    }

    revalidatePath("/relances");
    revalidatePath("/dashboard");
    if (existing?.customer_id) revalidatePath(`/clients/${existing.customer_id}`);
    return { success: true };
  } catch (err) {
    return { success: false, error: err instanceof Error ? err.message : "Erreur." };
  }
}
