"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { requireUserContext, writeAuditLog } from "@/lib/auth/context";
import type { ActionResult, DocumentCategory } from "@/types/database";

const ALLOWED_TYPES = new Set([
  "application/pdf",
  "image/jpeg",
  "image/png",
  "image/webp",
]);
const MAX_SIZE_BYTES = 10 * 1024 * 1024; // 10 Mo

export async function uploadCustomerDocumentAction(
  formData: FormData
): Promise<ActionResult> {
  try {
    const ctx = await requireUserContext();
    const file = formData.get("file") as File | null;
    const customerId = String(formData.get("customer_id") ?? "").trim();
    const orderId = String(formData.get("order_id") ?? "").trim() || null;
    const category = String(formData.get("category") ?? "other") as DocumentCategory;
    const title = String(formData.get("title") ?? "").trim();
    const notes = String(formData.get("notes") ?? "").trim() || null;

    if (!file || file.size === 0) {
      return { success: false, error: "Veuillez sélectionner un fichier." };
    }
    if (!customerId) {
      return { success: false, error: "Veuillez sélectionner un client." };
    }
    if (!ALLOWED_TYPES.has(file.type)) {
      return {
        success: false,
        error: "Format non autorisé. Formats acceptés : PDF, JPG, PNG, WebP.",
      };
    }
    if (file.size > MAX_SIZE_BYTES) {
      return { success: false, error: "Taille maximale dépassée (10 Mo)." };
    }

    const sanitizedName = file.name.replace(/[^a-zA-Z0-9._-]/g, "_");
    const storagePath = `${ctx.dealership.id}/${customerId}/${crypto.randomUUID()}-${sanitizedName}`;

    const supabase = await createClient();
    const arrayBuffer = await file.arrayBuffer();
    const { error: uploadErr } = await supabase.storage
      .from("customer-documents")
      .upload(storagePath, arrayBuffer, {
        contentType: file.type,
        upsert: false,
      });

    if (uploadErr) return { success: false, error: uploadErr.message };

    const { data: doc, error: dbErr } = await supabase
      .from("customer_documents")
      .insert({
        dealership_id: ctx.dealership.id,
        customer_id: customerId,
        order_id: orderId,
        category,
        title: title || file.name,
        storage_bucket: "customer-documents",
        storage_path: storagePath,
        mime_type: file.type,
        file_size: file.size,
        uploaded_by: ctx.userId,
        notes,
      })
      .select("id")
      .single();

    if (dbErr) {
      await supabase.storage.from("customer-documents").remove([storagePath]);
      return { success: false, error: dbErr.message };
    }

    await writeAuditLog({
      dealershipId: ctx.dealership.id,
      actorId: ctx.userId,
      action: "document.uploaded",
      entityType: "customer_document",
      entityId: doc.id,
      newValues: { category, title: title || file.name, customer_id: customerId },
    });

    revalidatePath("/documents");
    revalidatePath(`/clients/${customerId}`);
    return { success: true };
  } catch (err) {
    return { success: false, error: err instanceof Error ? err.message : "Erreur." };
  }
}

export async function deleteCustomerDocumentAction(
  documentId: string
): Promise<ActionResult> {
  try {
    const ctx = await requireUserContext();
    const supabase = await createClient();
    const { data: doc } = await supabase
      .from("customer_documents")
      .select("id, storage_bucket, storage_path, customer_id")
      .eq("id", documentId)
      .eq("dealership_id", ctx.dealership.id)
      .single();

    if (!doc) return { success: false, error: "Document introuvable." };

    const { error: dbErr } = await supabase
      .from("customer_documents")
      .delete()
      .eq("id", documentId)
      .eq("dealership_id", ctx.dealership.id);

    if (dbErr) return { success: false, error: dbErr.message };

    await supabase.storage.from(doc.storage_bucket).remove([doc.storage_path]);

    await writeAuditLog({
      dealershipId: ctx.dealership.id,
      actorId: ctx.userId,
      action: "document.deleted",
      entityType: "customer_document",
      entityId: documentId,
    });

    revalidatePath("/documents");
    revalidatePath(`/clients/${doc.customer_id}`);
    return { success: true };
  } catch (err) {
    return { success: false, error: err instanceof Error ? err.message : "Erreur." };
  }
}
