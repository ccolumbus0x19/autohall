"use client";

import {
  DEFAULT_WEBP_QUALITY,
  MAX_IMAGE_HEIGHT,
  MAX_IMAGE_WIDTH,
  MAX_OPTIMIZED_BYTES,
  MAX_ORIGINAL_BYTES,
  TARGET_MAX_OPTIMIZED_BYTES,
  computeCompressionStats,
  computeTargetDimensions,
  detectImageFormat,
  formatBytesCompact,
  isValidWebPBytes,
  sanitizeOriginalFilename,
  toWebPFilename,
  type DetectedImageFormat,
} from "./format-detection";

export type OptimizationStage =
  | "inspecting"
  | "converting_heic"
  | "compressing"
  | "validating";

export interface OptimizedImageResult {
  file: File;
  blob: Blob;
  previewUrl: string;
  originalFilename: string;
  originalFormat: DetectedImageFormat;
  originalFormatLabel: string;
  originalSize: number;
  optimizedSize: number;
  savedBytes: number;
  savedPercent: number;
  width: number;
  height: number;
  mimeType: "image/webp";
  convertedFromHeic: boolean;
  usedFallback: boolean;
}

export interface OptimizeImageOptions {
  maxWidth?: number;
  maxHeight?: number;
  quality?: number;
  targetMaxBytes?: number;
  maxBytes?: number;
  onStageChange?: (stage: OptimizationStage, progress: number) => void;
}

export class ImageOptimizationError extends Error {
  constructor(
    message: string,
    public readonly code:
      | "EMPTY_FILE"
      | "FILE_TOO_LARGE"
      | "UNSUPPORTED_FORMAT"
      | "HEIC_CONVERSION_FAILED"
      | "DECODE_FAILED"
      | "WEBP_NOT_SUPPORTED"
      | "STILL_TOO_LARGE"
  ) {
    super(message);
    this.name = "ImageOptimizationError";
  }
}

async function blobStartsWithWebP(blob: Blob): Promise<boolean> {
  if (blob.size < 12) return false;
  const header = await blob.slice(0, 16).arrayBuffer();
  return isValidWebPBytes(new Uint8Array(header));
}

async function decodeToImageSource(blob: Blob): Promise<{
  source: ImageBitmap | HTMLImageElement;
  width: number;
  height: number;
  cleanup: () => void;
}> {
  // Voie rapide moderne : respecte automatiquement l'orientation EXIF
  if (typeof createImageBitmap === "function") {
    try {
      const bitmap = await createImageBitmap(blob, { imageOrientation: "from-image" });
      return {
        source: bitmap,
        width: bitmap.width,
        height: bitmap.height,
        cleanup: () => {
          try {
            bitmap.close();
          } catch {
            // Ignoré
          }
        },
      };
    } catch {
      // Fallback HTMLImageElement ci-dessous
    }
  }

  const objectUrl = URL.createObjectURL(blob);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.decoding = "async";
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error("Décodage impossible"));
      el.src = objectUrl;
    });
    return {
      source: img,
      width: img.naturalWidth || img.width,
      height: img.naturalHeight || img.height,
      cleanup: () => URL.revokeObjectURL(objectUrl),
    };
  } catch (err) {
    URL.revokeObjectURL(objectUrl);
    throw err;
  }
}

function canvasToWebPBlob(canvas: HTMLCanvasElement, quality: number): Promise<Blob | null> {
  return new Promise((resolve) => {
    try {
      canvas.toBlob((blob) => resolve(blob), "image/webp", quality);
    } catch {
      resolve(null);
    }
  });
}

/**
 * Fallback Canvas robuste : redimensionne en préservant le ratio d'aspect,
 * convertit en vrai WebP et ajuste la qualité/taille pour atteindre la cible (300-500 Ko, max 1 Mo).
 */
async function encodeViaCanvasWebP(
  inputBlob: Blob,
  opts: {
    maxWidth: number;
    maxHeight: number;
    initialQuality: number;
    targetMaxBytes: number;
    maxBytes: number;
    onProgress?: (pct: number) => void;
  }
): Promise<{ blob: Blob; width: number; height: number }> {
  const decoded = await decodeToImageSource(inputBlob).catch(() => {
    throw new ImageOptimizationError(
      "Impossible de décoder cette image. Le fichier est peut-être corrompu ou non supporté.",
      "DECODE_FAILED"
    );
  });

  try {
    const qualitySteps = [
      opts.initialQuality,
      Math.max(0.55, opts.initialQuality - 0.1),
      Math.max(0.45, opts.initialQuality - 0.2),
      0.5,
      0.42,
    ];
    const dimensionCapSteps = [
      Math.max(opts.maxWidth, opts.maxHeight),
      1600,
      1280,
      1024,
    ];

    let bestBlob: Blob | null = null;
    let bestWidth = decoded.width;
    let bestHeight = decoded.height;

    for (let dIdx = 0; dIdx < dimensionCapSteps.length; dIdx++) {
      const dimCap = dimensionCapSteps[dIdx];
      const maxW = Math.min(opts.maxWidth, dimCap);
      const maxH = Math.min(opts.maxHeight, dimCap);
      const target = computeTargetDimensions(decoded.width, decoded.height, maxW, maxH);

      const canvas = document.createElement("canvas");
      canvas.width = target.width;
      canvas.height = target.height;

      const ctx = canvas.getContext("2d", { alpha: true });
      if (!ctx) {
        canvas.width = 0;
        canvas.height = 0;
        throw new ImageOptimizationError(
          "Le navigateur ne permet pas la conversion Canvas en WebP.",
          "WEBP_NOT_SUPPORTED"
        );
      }

      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = "high";
      ctx.drawImage(decoded.source, 0, 0, target.width, target.height);

      // Sur la première passe de dimension, on essaie plusieurs qualités pour atteindre 300-500 Ko
      const qualities = dIdx === 0 ? qualitySteps : [0.68, 0.56, 0.45];

      for (let qIdx = 0; qIdx < qualities.length; qIdx++) {
        const quality = qualities[qIdx];
        const candidate = await canvasToWebPBlob(canvas, quality);

        if (!candidate || candidate.size === 0) {
          canvas.width = 0;
          canvas.height = 0;
          throw new ImageOptimizationError(
            "Votre navigateur ne prend pas en charge l'encodage WebP. Utilisez une version récente de Safari, Chrome ou Edge.",
            "WEBP_NOT_SUPPORTED"
          );
        }

        const isGenuineWebP = await blobStartsWithWebP(candidate);
        if (!isGenuineWebP) {
          canvas.width = 0;
          canvas.height = 0;
          throw new ImageOptimizationError(
            "Votre navigateur n'a pas produit un fichier WebP valide (repli PNG/JPEG détecté). Veuillez mettre à jour votre navigateur.",
            "WEBP_NOT_SUPPORTED"
          );
        }

        bestBlob = candidate;
        bestWidth = target.width;
        bestHeight = target.height;

        const pct = Math.min(92, 40 + (dIdx * 15 + qIdx * 6));
        opts.onProgress?.(pct);

        if (candidate.size <= opts.targetMaxBytes) {
          canvas.width = 0;
          canvas.height = 0;
          return { blob: candidate, width: target.width, height: target.height };
        }
      }

      // Libère la mémoire GPU/RAM immédiatement (crucial sur iOS Safari)
      canvas.width = 0;
      canvas.height = 0;

      if (bestBlob && bestBlob.size <= opts.maxBytes) {
        return { blob: bestBlob, width: bestWidth, height: bestHeight };
      }
    }

    if (bestBlob && bestBlob.size <= opts.maxBytes) {
      return { blob: bestBlob, width: bestWidth, height: bestHeight };
    }

    throw new ImageOptimizationError(
      `L'image reste trop volumineuse après compression (${formatBytesCompact(bestBlob?.size ?? 0)} > ${formatBytesCompact(opts.maxBytes)}).`,
      "STILL_TOO_LARGE"
    );
  } finally {
    decoded.cleanup();
  }
}

/**
 * Convertit un fichier HEIC/HEIF en JPEG compatible navigateur avant encodage WebP.
 * Essaie d'abord le décodage natif (iOS Safari 17+ très rapide), sinon utilise heic2any.
 */
async function convertHeicIfNeeded(file: File): Promise<{ blob: Blob; converted: boolean }> {
  // Fast path : certains navigateurs (Safari 17+) décodent HEIC nativement
  if (typeof createImageBitmap === "function") {
    try {
      const testBitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
      testBitmap.close();
      return { blob: file, converted: false };
    } catch {
      // Poursuit avec heic2any
    }
  }

  try {
    const heicModule = await import("heic2any");
    const heic2any = heicModule.default ?? heicModule;
    const output = await heic2any({
      blob: file,
      toType: "image/jpeg",
      quality: 0.92,
    });
    const convertedBlob = Array.isArray(output) ? output[0] : output;
    if (!convertedBlob || convertedBlob.size === 0) {
      throw new Error("Résultat vide");
    }
    return { blob: convertedBlob, converted: true };
  } catch (err) {
    console.error("[image-optimizer] Échec conversion HEIC:", err);
    throw new ImageOptimizationError(
      "Impossible de convertir cette photo HEIC/HEIF. Vérifiez que le fichier n'est pas corrompu ou exportez-le en JPEG.",
      "HEIC_CONVERSION_FAILED"
    );
  }
}

/**
 * Pipeline complet d'optimisation d'une image véhicule côté client AVANT upload :
 * 1. Détection réelle par magic bytes (JPEG, PNG, HEIC, HEIF, WebP, AVIF, GIF, BMP, TIFF).
 * 2. Conversion HEIC/HEIF si nécessaire (heic2any en import dynamique).
 * 3. Redimensionnement <= 1920x1920 px en préservant le ratio.
 * 4. Compression WebP (qualité initiale 0.80, cible 300-500 Ko, max strict 1 Mo).
 * 5. Vérification stricte de la signature binaire WebP en sortie.
 */
export async function optimizeVehicleImage(
  inputFile: File,
  options: OptimizeImageOptions = {}
): Promise<OptimizedImageResult> {
  if (typeof window === "undefined") {
    throw new Error("L'optimisation d'image doit s'exécuter dans le navigateur.");
  }

  const maxWidth = options.maxWidth ?? MAX_IMAGE_WIDTH;
  const maxHeight = options.maxHeight ?? MAX_IMAGE_HEIGHT;
  const quality = options.quality ?? DEFAULT_WEBP_QUALITY;
  const targetMaxBytes = options.targetMaxBytes ?? TARGET_MAX_OPTIMIZED_BYTES;
  const maxBytes = options.maxBytes ?? MAX_OPTIMIZED_BYTES;
  const report = options.onStageChange;

  if (!inputFile || inputFile.size === 0) {
    throw new ImageOptimizationError("Le fichier sélectionné est vide.", "EMPTY_FILE");
  }

  if (inputFile.size > MAX_ORIGINAL_BYTES) {
    throw new ImageOptimizationError(
      `Fichier trop volumineux (${formatBytesCompact(inputFile.size)}). Taille maximale acceptée avant optimisation : ${formatBytesCompact(MAX_ORIGINAL_BYTES)}.`,
      "FILE_TOO_LARGE"
    );
  }

  report?.("inspecting", 8);
  const inspection = await detectImageFormat(inputFile);

  if (!inspection.isSupported) {
    const detail =
      inspection.format === "svg"
        ? "Les fichiers SVG ne sont pas autorisés pour les photos de véhicules."
        : `Format non supporté (${inspection.label}). Formats acceptés : JPEG, PNG, HEIC/HEIF, WebP, AVIF, GIF, BMP.`;
    throw new ImageOptimizationError(detail, "UNSUPPORTED_FORMAT");
  }

  let workingBlob: Blob = inputFile;
  let convertedFromHeic = false;

  if (inspection.needsHeicConversion) {
    report?.("converting_heic", 18);
    const heicRes = await convertHeicIfNeeded(inputFile);
    workingBlob = heicRes.blob;
    convertedFromHeic = heicRes.converted;
  }

  report?.("compressing", 32);

  let finalBlob: Blob | null = null;
  let finalWidth = 0;
  let finalHeight = 0;
  let usedFallback = false;

  // Stratégie principale : browser-image-compression (exécuté en Web Worker sans bloquer l'UI)
  try {
    const imageCompressionModule = await import("browser-image-compression");
    const imageCompression = imageCompressionModule.default ?? imageCompressionModule;

    const workingFile =
      workingBlob instanceof File
        ? workingBlob
        : new File([workingBlob], toWebPFilename(inputFile.name).replace(/\.webp$/, ".jpg"), {
            type: workingBlob.type || "image/jpeg",
          });

    const compressed = await imageCompression(workingFile, {
      maxWidthOrHeight: Math.max(maxWidth, maxHeight),
      maxSizeMB: Math.min(targetMaxBytes, maxBytes) / (1024 * 1024),
      initialQuality: quality,
      fileType: "image/webp",
      useWebWorker: true,
      preserveExif: false,
      onProgress: (pct) => {
        report?.("compressing", 32 + Math.round(pct * 0.55));
      },
    });

    const isGenuine = await blobStartsWithWebP(compressed);
    if (isGenuine && compressed.size <= maxBytes) {
      finalBlob = compressed;
    } else {
      usedFallback = true;
    }
  } catch (err) {
    console.warn("[image-optimizer] Bascule vers encodeur Canvas WebP:", err);
    usedFallback = true;
  }

  // Fallback Canvas WebP si browser-image-compression échoue, dépasse 1 Mo ou n'a pas produit un vrai WebP
  if (!finalBlob) {
    const sourceForCanvas = workingBlob;
    const canvasRes = await encodeViaCanvasWebP(sourceForCanvas, {
      maxWidth,
      maxHeight,
      initialQuality: quality,
      targetMaxBytes,
      maxBytes,
      onProgress: (pct) => report?.("compressing", pct),
    });
    finalBlob = canvasRes.blob;
    finalWidth = canvasRes.width;
    finalHeight = canvasRes.height;
    usedFallback = true;
  }

  report?.("validating", 94);

  // Double sécurité : vérifier la signature binaire WebP et la taille finale
  const isFinalWebP = await blobStartsWithWebP(finalBlob);
  if (!isFinalWebP) {
    throw new ImageOptimizationError(
      "Le fichier converti n'est pas un WebP valide. Opération annulée pour garantir la qualité du catalogue.",
      "WEBP_NOT_SUPPORTED"
    );
  }

  if (finalBlob.size > maxBytes) {
    throw new ImageOptimizationError(
      `L'image optimisée dépasse ${formatBytesCompact(maxBytes)} (${formatBytesCompact(finalBlob.size)}).`,
      "STILL_TOO_LARGE"
    );
  }

  // Lecture des dimensions finales si non fournies par le fallback Canvas
  if (finalWidth === 0 || finalHeight === 0) {
    try {
      const info = await decodeToImageSource(finalBlob);
      finalWidth = info.width;
      finalHeight = info.height;
      info.cleanup();
    } catch {
      // Non bloquant
    }
  }

  // Toujours s'assurer que le File final a l'extension .webp et le type image/webp
  const webpFile = new File([finalBlob], toWebPFilename(inputFile.name), {
    type: "image/webp",
    lastModified: Date.now(),
  });

  const stats = computeCompressionStats(inputFile.size, webpFile.size);
  const previewUrl = URL.createObjectURL(webpFile);

  report?.("validating", 100);

  return {
    file: webpFile,
    blob: webpFile,
    previewUrl,
    originalFilename: sanitizeOriginalFilename(inputFile.name),
    originalFormat: inspection.format,
    originalFormatLabel: inspection.label,
    originalSize: stats.originalSize,
    optimizedSize: stats.optimizedSize,
    savedBytes: stats.savedBytes,
    savedPercent: stats.savedPercent,
    width: finalWidth,
    height: finalHeight,
    mimeType: "image/webp",
    convertedFromHeic,
    usedFallback,
  };
}
