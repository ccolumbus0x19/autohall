"use client";

import { createClient } from "@/lib/supabase/client";
import { getSupabaseEnv } from "@/lib/supabase/env";
import { VEHICLE_IMAGES_BUCKET } from "./format-detection";

export interface UploadWebPProgressOptions {
  storagePath: string;
  file: Blob | File;
  onProgress?: (percent: number) => void;
  signal?: AbortSignal;
}

/**
 * Téléverse un fichier WebP optimisé vers le bucket privé Supabase Storage
 * en utilisant la session authentifiée de l'utilisateur (respect strict des RLS).
 * Utilise XMLHttpRequest pour rapporter la progression réelle (0-100%),
 * avec repli automatique sur supabase.storage.upload si nécessaire.
 */
export async function uploadOptimizedWebPToStorage({
  storagePath,
  file,
  onProgress,
  signal,
}: UploadWebPProgressOptions): Promise<{ storagePath: string }> {
  const supabase = createClient();

  if (file.type && file.type !== "image/webp") {
    throw new Error("Seuls les fichiers WebP (image/webp) peuvent être téléversés.");
  }

  if (!storagePath.toLowerCase().endsWith(".webp")) {
    throw new Error("Le chemin de stockage doit se terminer par .webp.");
  }

  // Vérifie la session active (aucune clé service_role côté client)
  const {
    data: { session },
    error: sessionError,
  } = await supabase.auth.getSession();

  if (sessionError || !session?.access_token) {
    throw new Error("Session expirée. Veuillez vous reconnecter pour envoyer des photos.");
  }

  const { url, anonKey } = getSupabaseEnv();
  const encodedPath = storagePath
    .split("/")
    .map((segment) => encodeURIComponent(segment))
    .join("/");
  const endpoint = `${url}/storage/v1/object/${VEHICLE_IMAGES_BUCKET}/${encodedPath}`;

  try {
    await new Promise<void>((resolve, reject) => {
      const xhr = new XMLHttpRequest();
      xhr.open("POST", endpoint, true);
      xhr.setRequestHeader("Authorization", `Bearer ${session.access_token}`);
      xhr.setRequestHeader("apikey", anonKey);
      xhr.setRequestHeader("Content-Type", "image/webp");
      xhr.setRequestHeader("x-upsert", "false");
      xhr.setRequestHeader("cache-control", "max-age=3600");
      xhr.timeout = 60_000;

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
          const pct = Math.min(99, Math.round((evt.loaded / evt.total) * 100));
          onProgress?.(pct);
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
        reject(new Error("Erreur réseau pendant l'envoi. Vérifiez votre connexion."));
      };

      xhr.ontimeout = () => {
        cleanup();
        reject(new Error("Délai d'envoi dépassé. Veuillez réessayer."));
      };

      xhr.send(file);
    });

    return { storagePath };
  } catch (xhrErr) {
    // Ne pas faire de repli si l'utilisateur a annulé
    if (signal?.aborted) {
      throw xhrErr;
    }

    // Repli standard via le SDK Supabase (gère automatiquement certains edge-cases de proxy)
    const message = xhrErr instanceof Error ? xhrErr.message : "";
    const shouldFallback = message.includes("Erreur réseau");
    if (!shouldFallback) {
      throw xhrErr;
    }

    const { error } = await supabase.storage
      .from(VEHICLE_IMAGES_BUCKET)
      .upload(storagePath, file, {
        contentType: "image/webp",
        cacheControl: "3600",
        upsert: false,
      });

    if (error) {
      throw new Error(error.message);
    }

    onProgress?.(100);
    return { storagePath };
  }
}

/**
 * Supprime un fichier orphelin côté client si l'enregistrement en base échoue immédiatement.
 * (Le serveur effectue également son propre nettoyage en cas d'échec DB.)
 */
export async function removeStorageObjectBestEffort(storagePath: string): Promise<void> {
  try {
    const supabase = createClient();
    await supabase.storage.from(VEHICLE_IMAGES_BUCKET).remove([storagePath]);
  } catch {
    // Silencieux : le nettoyage serveur reste la garantie principale
  }
}
