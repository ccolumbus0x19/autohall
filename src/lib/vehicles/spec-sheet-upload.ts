"use client";

import { createClient } from "@/lib/supabase/client";
import { getSupabaseEnv } from "@/lib/supabase/env";
import { VEHICLE_SPEC_SHEETS_BUCKET } from "./spec-sheet";

export interface UploadSpecSheetOptions {
  storagePath: string;
  file: Blob | File;
  onProgress?: (percent: number) => void;
  signal?: AbortSignal;
}

/**
 * Téléverse une fiche technique PDF vers le bucket privé Supabase Storage
 * avec progression réelle (0-100%) et session authentifiée (respect RLS).
 */
export async function uploadVehicleSpecSheetToStorage({
  storagePath,
  file,
  onProgress,
  signal,
}: UploadSpecSheetOptions): Promise<{ storagePath: string }> {
  const supabase = createClient();

  if (!storagePath.toLowerCase().endsWith(".pdf")) {
    throw new Error("Le fichier doit avoir l'extension .pdf.");
  }

  const {
    data: { session },
    error: sessionError,
  } = await supabase.auth.getSession();

  if (sessionError || !session?.access_token) {
    throw new Error("Session expirée. Veuillez vous reconnecter pour envoyer la fiche technique.");
  }

  const { url, anonKey } = getSupabaseEnv();
  const encodedPath = storagePath
    .split("/")
    .map((segment) => encodeURIComponent(segment))
    .join("/");
  const endpoint = `${url}/storage/v1/object/${VEHICLE_SPEC_SHEETS_BUCKET}/${encodedPath}`;

  try {
    await new Promise<void>((resolve, reject) => {
      const xhr = new XMLHttpRequest();
      xhr.open("POST", endpoint, true);
      xhr.setRequestHeader("Authorization", `Bearer ${session.access_token}`);
      xhr.setRequestHeader("apikey", anonKey);
      xhr.setRequestHeader("Content-Type", "application/pdf");
      xhr.setRequestHeader("x-upsert", "false");
      xhr.setRequestHeader("cache-control", "max-age=3600");
      xhr.timeout = 90_000;

      const handleAbort = () => {
        xhr.abort();
        reject(new Error("Envoi annulé."));
      };

      if (signal) {
        if (signal.aborted) {
          reject(new Error("Envoi annulé."));
          return;
        }
        signal.addEventListener("abort", handleAbort, { once: true });
      }

      const cleanup = () => {
        if (signal) signal.removeEventListener("abort", handleAbort);
      };

      xhr.upload.onprogress = (evt) => {
        if (evt.lengthComputable && evt.total > 0) {
          onProgress?.(Math.min(99, Math.round((evt.loaded / evt.total) * 100)));
        }
      };

      xhr.onload = () => {
        cleanup();
        if (xhr.status >= 200 && xhr.status < 300) {
          onProgress?.(100);
          resolve();
          return;
        }
        let message = `Échec du téléversement (HTTP ${xhr.status}).`;
        try {
          const parsed = JSON.parse(xhr.responseText);
          if (parsed?.message || parsed?.error) {
            message = parsed.message || parsed.error;
          }
        } catch {
          // Ignore JSON parse error
        }
        reject(new Error(message));
      };

      xhr.onerror = () => {
        cleanup();
        reject(new Error("Erreur réseau pendant l'envoi de la fiche technique."));
      };

      xhr.ontimeout = () => {
        cleanup();
        reject(new Error("Délai d'envoi dépassé. Veuillez réessayer."));
      };

      xhr.send(file);
    });

    return { storagePath };
  } catch (xhrErr) {
    if (signal?.aborted) throw xhrErr;

    const message = xhrErr instanceof Error ? xhrErr.message : "";
    if (!message.includes("Erreur réseau")) {
      throw xhrErr;
    }

    const { error } = await supabase.storage
      .from(VEHICLE_SPEC_SHEETS_BUCKET)
      .upload(storagePath, file, {
        contentType: "application/pdf",
        cacheControl: "3600",
        upsert: false,
      });

    if (error) throw new Error(error.message);
    onProgress?.(100);
    return { storagePath };
  }
}

export async function removeSpecSheetBestEffort(storagePath: string): Promise<void> {
  try {
    const supabase = createClient();
    await supabase.storage.from(VEHICLE_SPEC_SHEETS_BUCKET).remove([storagePath]);
  } catch {
    // Le nettoyage serveur reste la garantie principale
  }
}
