"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { requireUserContext, writeAuditLog } from "@/lib/auth/context";
import { generateReference } from "@/lib/domain/business-logic";
import { orderSchema, paymentSchema } from "@/lib/validations/schemas";
import type { ActionResult, DocumentChecklist, OrderStatus } from "@/types/database";

export async function createOrderAction(input: unknown): Promise<ActionResult> {
  try {
    const ctx = await requireUserContext();
    const parsed = orderSchema.safeParse(input);
    if (!parsed.success) {
      return {
        success: false,
        error: "Données de commande invalides.",
        fieldErrors: parsed.error.flatten().fieldErrors,
      };
    }

    const supabase = await createClient();
    const reference = generateReference("CMD");
    const deposit = parsed.data.deposit_amount ?? 0;

    const { data: order, error } = await supabase
      .from("orders")
      .insert({
        dealership_id: ctx.dealership.id,
        reference,
        customer_id: parsed.data.customer_id,
        lead_id: parsed.data.lead_id || null,
        quotation_id: parsed.data.quotation_id || null,
        vehicle_id: parsed.data.vehicle_id,
        salesperson_id: ctx.userId,
        status: parsed.data.status,
        agreed_price: parsed.data.agreed_price,
        discount_amount: parsed.data.discount_amount,
        deposit_amount: deposit,
        paid_amount: 0,
        remaining_balance: parsed.data.agreed_price,
        payment_method: parsed.data.payment_method,
        financing_status: parsed.data.financing_status,
        order_date: parsed.data.order_date,
        estimated_delivery_date: parsed.data.estimated_delivery_date || null,
        chassis_number: parsed.data.chassis_number || null,
        notes: parsed.data.notes || null,
        created_by: ctx.userId,
      })
      .select()
      .single();

    if (error) return { success: false, error: error.message };

    // Si un acompte initial est renseigné, l'enregistrer comme règlement traçable
    if (deposit > 0) {
      await supabase.from("payments").insert({
        dealership_id: ctx.dealership.id,
        order_id: order.id,
        customer_id: parsed.data.customer_id,
        amount: deposit,
        payment_method: parsed.data.payment_method,
        status: "confirmed",
        payment_date: parsed.data.order_date,
        reference: `ACOMPTE-${reference}`,
        notes: "Acompte enregistré à la création de la commande",
        created_by: ctx.userId,
      });
    }

    await writeAuditLog({
      dealershipId: ctx.dealership.id,
      actorId: ctx.userId,
      action: "order.created",
      entityType: "order",
      entityId: order.id,
      newValues: { reference, agreed_price: parsed.data.agreed_price },
    });

    revalidatePath("/commandes");
    revalidatePath("/dashboard");
    revalidatePath(`/clients/${parsed.data.customer_id}`);
    return { success: true };
  } catch (err) {
    return { success: false, error: err instanceof Error ? err.message : "Erreur." };
  }
}

export async function updateOrderStatusAction(
  orderId: string,
  status: OrderStatus
): Promise<ActionResult> {
  try {
    const ctx = await requireUserContext();
    const supabase = await createClient();

    const { data: oldOrder } = await supabase
      .from("orders")
      .select("status, customer_id, reference, vehicle_id")
      .eq("id", orderId)
      .eq("dealership_id", ctx.dealership.id)
      .single();

    const patch: Record<string, unknown> = { status };
    if (status === "delivered") {
      patch.delivered_at = new Date().toISOString();
    }

    const { error } = await supabase
      .from("orders")
      .update(patch)
      .eq("id", orderId)
      .eq("dealership_id", ctx.dealership.id);

    if (error) return { success: false, error: error.message };

    if (oldOrder?.customer_id) {
      await supabase.from("lead_activities").insert({
        dealership_id: ctx.dealership.id,
        customer_id: oldOrder.customer_id,
        activity_type: "order",
        summary: `Commande ${oldOrder.reference} : statut -> ${status}`,
        created_by: ctx.userId,
      });
    }

    await writeAuditLog({
      dealershipId: ctx.dealership.id,
      actorId: ctx.userId,
      action: "order.status_changed",
      entityType: "order",
      entityId: orderId,
      oldValues: { status: oldOrder?.status },
      newValues: { status },
    });

    revalidatePath("/commandes");
    revalidatePath("/dashboard");
    revalidatePath("/rapports");
    return { success: true };
  } catch (err) {
    return { success: false, error: err instanceof Error ? err.message : "Erreur." };
  }
}

export async function updateOrderChecklistAction(
  orderId: string,
  checklist: DocumentChecklist
): Promise<ActionResult> {
  try {
    const ctx = await requireUserContext();
    const supabase = await createClient();
    const { error } = await supabase
      .from("orders")
      .update({ document_checklist: checklist })
      .eq("id", orderId)
      .eq("dealership_id", ctx.dealership.id);
    if (error) return { success: false, error: error.message };
    revalidatePath("/commandes");
    return { success: true };
  } catch (err) {
    return { success: false, error: err instanceof Error ? err.message : "Erreur." };
  }
}

export async function addPaymentAction(input: unknown): Promise<ActionResult> {
  try {
    const ctx = await requireUserContext();
    const parsed = paymentSchema.safeParse(input);
    if (!parsed.success) {
      return {
        success: false,
        error: "Données de paiement invalides.",
        fieldErrors: parsed.error.flatten().fieldErrors,
      };
    }

    const supabase = await createClient();
    const { data: order, error: oErr } = await supabase
      .from("orders")
      .select("id, customer_id, reference")
      .eq("id", parsed.data.order_id)
      .eq("dealership_id", ctx.dealership.id)
      .single();

    if (oErr || !order) return { success: false, error: "Commande introuvable." };

    const { error } = await supabase.from("payments").insert({
      dealership_id: ctx.dealership.id,
      order_id: order.id,
      customer_id: order.customer_id,
      amount: parsed.data.amount,
      payment_method: parsed.data.payment_method,
      status: parsed.data.status,
      payment_date: parsed.data.payment_date,
      reference: parsed.data.reference || generateReference("REG"),
      notes: parsed.data.notes || null,
      created_by: ctx.userId,
    });

    if (error) return { success: false, error: error.message };

    await writeAuditLog({
      dealershipId: ctx.dealership.id,
      actorId: ctx.userId,
      action: "payment.recorded",
      entityType: "payment",
      entityId: order.id,
      newValues: { amount: parsed.data.amount, method: parsed.data.payment_method },
    });

    revalidatePath("/commandes");
    revalidatePath("/dashboard");
    revalidatePath(`/clients/${order.customer_id}`);
    return { success: true };
  } catch (err) {
    return { success: false, error: err instanceof Error ? err.message : "Erreur." };
  }
}
