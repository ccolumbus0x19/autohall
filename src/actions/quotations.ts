"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { requireUserContext, writeAuditLog } from "@/lib/auth/context";
import {
  calculateMonthlyFinancing,
  calculateQuotationTotals,
  generateReference,
} from "@/lib/domain/business-logic";
import { quotationSchema } from "@/lib/validations/schemas";
import type { ActionResult, Quotation, QuotationStatus } from "@/types/database";

export async function createQuotationAction(input: unknown): Promise<ActionResult<Quotation>> {
  try {
    const ctx = await requireUserContext();
    const parsed = quotationSchema.safeParse(input);
    if (!parsed.success) {
      return {
        success: false,
        error: "Informations de devis invalides.",
        fieldErrors: parsed.error.flatten().fieldErrors,
      };
    }

    const totals = calculateQuotationTotals({
      vehiclePrice: parsed.data.vehicle_price,
      discountAmount: parsed.data.discount_amount,
      manualFeesAmount: parsed.data.fees_amount,
      items: parsed.data.items,
    });

    const financingDetails = { ...(parsed.data.financing_details ?? {}) };
    if (
      (parsed.data.payment_method === "financing" || parsed.data.payment_method === "leasing") &&
      financingDetails.duration_months
    ) {
      financingDetails.monthly_estimate = calculateMonthlyFinancing(
        totals.totalPrice,
        financingDetails.down_payment ?? 0,
        financingDetails.duration_months,
        financingDetails.interest_rate ?? 0
      );
    }

    const supabase = await createClient();
    const reference = generateReference("DEV");

    const { data: quote, error } = await supabase
      .from("quotations")
      .insert({
        dealership_id: ctx.dealership.id,
        reference,
        revision: 1,
        customer_id: parsed.data.customer_id,
        lead_id: parsed.data.lead_id || null,
        vehicle_id: parsed.data.vehicle_id,
        salesperson_id: ctx.userId,
        status: "draft",
        vehicle_price: parsed.data.vehicle_price,
        discount_amount: parsed.data.discount_amount,
        fees_amount: totals.feesTotal,
        accessories_total: totals.accessoriesTotal,
        total_price: totals.totalPrice,
        payment_method: parsed.data.payment_method,
        financing_details: financingDetails,
        valid_until: parsed.data.valid_until,
        notes: parsed.data.notes || null,
        created_by: ctx.userId,
      })
      .select()
      .single();

    if (error) return { success: false, error: error.message };

    if (parsed.data.items.length > 0) {
      const rows = parsed.data.items.map((item, idx) => ({
        dealership_id: ctx.dealership.id,
        quotation_id: quote.id,
        item_type: item.item_type,
        label: item.label,
        quantity: item.quantity,
        unit_price: item.unit_price,
        line_total: totals.normalizedItems[idx].line_total,
      }));
      await supabase.from("quotation_items").insert(rows);
    }

    await supabase.from("quotation_revisions").insert({
      dealership_id: ctx.dealership.id,
      quotation_id: quote.id,
      revision: 1,
      snapshot: { ...quote, items: parsed.data.items },
      change_summary: "Création initiale du devis",
      created_by: ctx.userId,
    });

    await supabase.from("lead_activities").insert({
      dealership_id: ctx.dealership.id,
      lead_id: parsed.data.lead_id || null,
      customer_id: parsed.data.customer_id,
      activity_type: "quotation",
      summary: `Devis créé : ${reference} (${totals.totalPrice} MAD)`,
      created_by: ctx.userId,
    });

    await writeAuditLog({
      dealershipId: ctx.dealership.id,
      actorId: ctx.userId,
      action: "quotation.created",
      entityType: "quotation",
      entityId: quote.id,
      newValues: { reference, total_price: totals.totalPrice },
    });

    revalidatePath("/devis");
    revalidatePath(`/clients/${parsed.data.customer_id}`);
    return { success: true, data: quote as Quotation };
  } catch (err) {
    return { success: false, error: err instanceof Error ? err.message : "Erreur." };
  }
}

export async function updateQuotationStatusAction(
  id: string,
  status: QuotationStatus
): Promise<ActionResult> {
  try {
    const ctx = await requireUserContext();
    const supabase = await createClient();

    const patch: Record<string, unknown> = { status };
    if (status === "sent") patch.sent_at = new Date().toISOString();
    if (status === "accepted") patch.accepted_at = new Date().toISOString();

    const { data, error } = await supabase
      .from("quotations")
      .update(patch)
      .eq("id", id)
      .eq("dealership_id", ctx.dealership.id)
      .select("id, reference, customer_id, lead_id, revision, total_price")
      .single();

    if (error) return { success: false, error: error.message };

    await supabase.from("quotation_revisions").insert({
      dealership_id: ctx.dealership.id,
      quotation_id: id,
      revision: (data.revision ?? 1) + 1,
      snapshot: { ...data, status },
      change_summary: `Statut mis à jour : ${status}`,
      created_by: ctx.userId,
    });
    await supabase
      .from("quotations")
      .update({ revision: (data.revision ?? 1) + 1 })
      .eq("id", id);

    await writeAuditLog({
      dealershipId: ctx.dealership.id,
      actorId: ctx.userId,
      action: "quotation.status_changed",
      entityType: "quotation",
      entityId: id,
      newValues: { status },
    });

    revalidatePath("/devis");
    revalidatePath(`/clients/${data.customer_id}`);
    return { success: true };
  } catch (err) {
    return { success: false, error: err instanceof Error ? err.message : "Erreur." };
  }
}

export async function convertQuotationToOrderAction(
  quotationId: string
): Promise<ActionResult<{ orderId: string; reference: string }>> {
  try {
    const ctx = await requireUserContext();
    const supabase = await createClient();

    const { data: quote, error: qErr } = await supabase
      .from("quotations")
      .select("*")
      .eq("id", quotationId)
      .eq("dealership_id", ctx.dealership.id)
      .single();

    if (qErr || !quote) {
      return { success: false, error: "Devis introuvable." };
    }
    if (quote.status !== "accepted") {
      return {
        success: false,
        error: "Seul un devis accepté peut être converti en commande.",
      };
    }

    const reference = generateReference("CMD");
    const { data: order, error: oErr } = await supabase
      .from("orders")
      .insert({
        dealership_id: ctx.dealership.id,
        reference,
        customer_id: quote.customer_id,
        lead_id: quote.lead_id,
        quotation_id: quote.id,
        vehicle_id: quote.vehicle_id,
        salesperson_id: quote.salesperson_id ?? ctx.userId,
        status: "pending",
        agreed_price: quote.total_price,
        discount_amount: quote.discount_amount,
        deposit_amount: 0,
        paid_amount: 0,
        remaining_balance: quote.total_price,
        payment_method: quote.payment_method,
        financing_status:
          quote.payment_method === "financing" || quote.payment_method === "leasing"
            ? "pending"
            : "not_applicable",
        order_date: new Date().toISOString().slice(0, 10),
        notes: `Générée depuis le devis ${quote.reference}`,
        created_by: ctx.userId,
      })
      .select("id, reference")
      .single();

    if (oErr) return { success: false, error: oErr.message };

    if (quote.lead_id) {
      await supabase
        .from("leads")
        .update({ status: "won" })
        .eq("id", quote.lead_id)
        .eq("dealership_id", ctx.dealership.id);
    }

    await writeAuditLog({
      dealershipId: ctx.dealership.id,
      actorId: ctx.userId,
      action: "order.created_from_quotation",
      entityType: "order",
      entityId: order.id,
      newValues: { quotation_id: quotationId, reference: order.reference },
    });

    revalidatePath("/devis");
    revalidatePath("/commandes");
    revalidatePath("/prospects");
    revalidatePath("/dashboard");
    return { success: true, data: { orderId: order.id, reference: order.reference } };
  } catch (err) {
    return { success: false, error: err instanceof Error ? err.message : "Erreur." };
  }
}
