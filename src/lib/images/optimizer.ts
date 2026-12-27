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

const WASM_ENCODER_URL = "/wasm/webp_enc.wasm";
let nativeWebPEncodeSupportPromise: Promise<boolean> | null = null;
let wasmEncoderModulePromise: Promise<
  import("@jsquash/webp/codec/enc/webp_enc.js").WebPEncoderModule
> | null = null;

async function blobStartsWithWebP(blob: Blob): Promise<boolean> {
  if (blob.size < 12) return false;
  const header = await blob.slice(0, 16).arrayBuffer();
  return isValidWebPBytes(new Uint8Array(header));
}

/**
 * Teste une seule fois si le navigateur sait réellement encoder en WebP via Canvas.
 * Sur iOS Safari et Chrome/Firefox iOS (tous basés sur WebKit), canvas.toBlob("image/webp")
 * retourne silencieusement du PNG : ce test le détecte immédiatement.
 */
function supportsNativeWebPEncoding(): Promise<boolean> {
  if (nativeWebPEncodeSupportPromise) return nativeWebPEncodeSupportPromise;
  nativeWebPEncodeSupportPromise = (async () => {
    try {
      const canvas = document.createElement("canvas");
      canvas.width = 2;
      canvas.height = 2;
      const ctx = canvas.getContext("2d");
      if (!ctx) return false;
      ctx.fillStyle = "#1d4ed8";
      ctx.fillRect(0, 0, 2, 2);
      const blob = await canvasToWebPBlob(canvas, 0.8);
      canvas.width = 0;
      canvas.height = 0;
      if (!blob) return false;
      return await blobStartsWithWebP(blob);
    } catch {
      return false;
    }
  })();
  return nativeWebPEncodeSupportPromise;
}

/**
 * Charge l'encodeur libwebp WebAssembly (public/wasm/webp_enc.wasm) une seule fois.
 * N'est téléchargé QUE sur les navigateurs sans encodage WebP natif (ex : iOS Safari, Chrome iOS).
 */
function loadWasmWebPEncoder() {
  if (wasmEncoderModulePromise) return wasmEncoderModulePromise;
  wasmEncoderModulePromise = (async () => {
    const [response, factoryMod] = await Promise.all([
      fetch(WASM_ENCODER_URL, { cache: "force-cache" }),
      import("@jsquash/webp/codec/enc/webp_enc.js"),
    ]);

    if (!response.ok) {
      throw new Error(`Impossible de charger le module WebP (${response.status}).`);
    }

    const wasmBytes = await response.arrayBuffer();
    const createEncoder = factoryMod.default;
    return await createEncoder({
      noInitialRun: true,
      wasmBinary: new Uint8Array(wasmBytes),
      locateFile: () => WASM_ENCODER_URL,
    });
  })().catch((err) => {
    wasmEncoderModulePromise = null;
    throw err;
  });
  return wasmEncoderModulePromise;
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

function drawResizedToImageData(
  source: ImageBitmap | HTMLImageElement,
  targetWidth: number,
  targetHeight: number
): ImageData {
  const canvas = document.createElement("canvas");
  canvas.width = targetWidth;
  canvas.height = targetHeight;

  const ctx = canvas.getContext("2d", { alpha: true });
  if (!ctx) {
    canvas.width = 0;
    canvas.height = 0;
    throw new ImageOptimizationError(
      "Le navigateur ne permet pas la préparation Canvas de cette image.",
      "DECODE_FAILED"
    );
  }

  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(source, 0, 0, targetWidth, targetHeight);
  const imageData = ctx.getImageData(0, 0, targetWidth, targetHeight);

  // Libère immédiatement la mémoire GPU/RAM (crucial sur iOS Safari)
  canvas.width = 0;
  canvas.height = 0;

  return imageData;
}

function encodeImageDataWithWasm(
  encoder: import("@jsquash/webp/codec/enc/webp_enc.js").WebPEncoderModule,
  imageData: ImageData,
  qualityFloat: number
): Blob | null {
  const raw = encoder.encode(imageData.data, imageData.width, imageData.height, {
    quality: Math.max(10, Math.min(100, Math.round(qualityFloat * 100))),
    target_size: 0,
    target_PSNR: 0,
    method: 4,
    sns_strength: 50,
    filter_strength: 60,
    filter_sharpness: 0,
    filter_type: 1,
    partitions: 0,
    segments: 4,
    pass: 1,
    show_compressed: 0,
    preprocessing: 0,
    autofilter: 0,
    partition_limit: 0,
    alpha_compression: 1,
    alpha_filtering: 1,
    alpha_quality: 90,
    lossless: 0,
    exact: 0,
    image_hint: 0,
    emulate_jpeg_size: 0,
    thread_level: 0,
    low_memory: 1,
    near_lossless: 100,
    use_delta_palette: 0,
    use_sharp_yuv: 0,
  });

  if (!raw || raw.byteLength < 12) return null;

  // Copie dans un ArrayBuffer indépendant (le heap Emscripten peut être réalloué)
  const copy = new Uint8Array(raw.byteLength);
  copy.set(raw);

  if (!isValidWebPBytes(copy)) return null;
  return new Blob([copy.buffer], { type: "image/webp" });
}

/**
 * Encodeur WebP WebAssembly (libwebp) — produit de VRAIS fichiers RIFF....WEBP
 * sur iOS Safari, Chrome iOS, Firefox iOS et tout navigateur dépourvu d'encodage WebP natif.
 */
async function encodeViaWasmWebP(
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
  opts.onProgress?.(38);

  const [decoded, encoder] = await Promise.all([
    decodeToImageSource(inputBlob).catch(() => {
      throw new ImageOptimizationError(
        "Impossible de décoder cette image. Le fichier est peut-être corrompu ou non supporté.",
        "DECODE_FAILED"
      );
    }),
    loadWasmWebPEncoder().catch((err) => {
      console.error("[image-optimizer] Échec chargement WASM WebP:", err);
      throw new ImageOptimizationError(
        "Impossible d'initialiser l'encodeur WebP sur votre appareil. Vérifiez votre connexion et réessayez.",
        "WEBP_NOT_SUPPORTED"
      );
    }),
  ]);

  try {
    const dimensionCapSteps = [
      Math.max(opts.maxWidth, opts.maxHeight),
      1600,
      1280,
      1024,
    ];
    const qualitySteps = [
      opts.initialQuality,
      Math.max(0.58, opts.initialQuality - 0.1),
      Math.max(0.48, opts.initialQuality - 0.2),
      0.46,
    ];

    let bestBlob: Blob | null = null;
    let bestWidth = decoded.width;
    let bestHeight = decoded.height;
    let bestSize = 0;

    for (let dIdx = 0; dIdx < dimensionCapSteps.length; dIdx++) {
      const dimCap = dimensionCapSteps[dIdx];
      const maxW = Math.min(opts.maxWidth, dimCap);
      const maxH = Math.min(opts.maxHeight, dimCap);
      const target = computeTargetDimensions(decoded.width, decoded.height, maxW, maxH);

      const imageData = drawResizedToImageData(decoded.source, target.width, target.height);

      // Sur la première dimension on vise 300-500 Ko en ajustant la qualité
      const qualities = dIdx === 0 ? qualitySteps : [0.68, 0.56, 0.45];

      for (let qIdx = 0; qIdx < qualities.length; qIdx++) {
        // Laisse le navigateur peindre la barre de progression entre chaque passe WASM
        await new Promise((r) => setTimeout(r, 0));

        const candidate = encodeImageDataWithWasm(encoder, imageData, qualities[qIdx]);
        if (!candidate) continue;

        if (!bestBlob || candidate.size < bestSize) {
          bestBlob = candidate;
          bestSize = candidate.size;
          bestWidth = target.width;
          bestHeight = target.height;
        }

        const pct = Math.min(92, 46 + dIdx * 14 + qIdx * 6);
        opts.onProgress?.(pct);

        if (candidate.size <= opts.targetMaxBytes) {
          return { blob: candidate, width: target.width, height: target.height };
        }
      }

      if (bestBlob && bestSize <= opts.maxBytes) {
        return { blob: bestBlob, width: bestWidth, height: bestHeight };
      }
    }

    throw new ImageOptimizationError(
      `L'image reste trop volumineuse après compression (${formatBytesCompact(bestSize)} > ${formatBytesCompact(opts.maxBytes)}).`,
      "STILL_TOO_LARGE"
    );
  } finally {
    decoded.cleanup();
  }
}

/**
 * Fallback Canvas natif : rapide sur Android Chrome / Desktop Chrome / Firefox.
 * Retourne null si le navigateur ne sait pas produire un vrai fichier WebP (pour basculer vers WASM).
 */
async function tryEncodeViaNativeCanvasWebP(
  inputBlob: Blob,
  opts: {
    maxWidth: number;
    maxHeight: number;
    initialQuality: number;
    targetMaxBytes: number;
    maxBytes: number;
    onProgress?: (pct: number) => void;
  }
): Promise<{ blob: Blob; width: number; height: number } | null> {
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
        return null;
      }

      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = "high";
      ctx.drawImage(decoded.source, 0, 0, target.width, target.height);

      const qualities = dIdx === 0 ? qualitySteps : [0.68, 0.56, 0.45];

      for (let qIdx = 0; qIdx < qualities.length; qIdx++) {
        const candidate = await canvasToWebPBlob(canvas, qualities[qIdx]);
        if (!candidate || candidate.size === 0 || !(await blobStartsWithWebP(candidate))) {
          canvas.width = 0;
          canvas.height = 0;
          return null; // Bascule proprement vers WASM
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

      canvas.width = 0;
      canvas.height = 0;

      if (bestBlob && bestBlob.size <= opts.maxBytes) {
        return { blob: bestBlob, width: bestWidth, height: bestHeight };
      }
    }

    if (bestBlob && bestBlob.size <= opts.maxBytes) {
      return { blob: bestBlob, width: bestWidth, height: bestHeight };
    }

    return null;
  } finally {
    decoded.cleanup();
  }
}

/**
 * Convertit un fichier HEIC/HEIF en JPEG compatible navigateur avant encodage WebP.
 * Essaie d'abord le décodage natif (iOS Safari 17+ très rapide), sinon utilise heic2any.
 */
async function convertHeicIfNeeded(file: File): Promise<{ blob: Blob; converted: boolean }> {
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
 * 2. Conversion HEIC/HEIF si nécessaire (natif Safari ou heic2any).
 * 3. Redimensionnement <= 1920x1920 px en préservant le ratio et l'orientation EXIF.
 * 4. Compression en VRAI WebP (qualité initiale 0.80, cible 300-500 Ko, max strict 1 Mo) :
 *    - Voie rapide native : browser-image-compression -> Canvas natif (Android Chrome / Desktop).
 *    - Voie universelle WASM : libwebp WebAssembly (@jsquash/webp) pour iOS Safari, Chrome iOS, etc.
 * 5. Vérification stricte de la signature binaire RIFF....WEBP en sortie.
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

  report?.("compressing", 30);

  let finalBlob: Blob | null = null;
  let finalWidth = 0;
  let finalHeight = 0;
  let usedFallback = false;

  const hasNativeWebP = await supportsNativeWebPEncoding();

  // Stratégie 1 (navigateurs avec encodage WebP natif : Android Chrome, Desktop Chrome/Edge/Firefox)
  if (hasNativeWebP) {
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

      if ((await blobStartsWithWebP(compressed)) && compressed.size <= maxBytes) {
        finalBlob = compressed;
      } else {
        usedFallback = true;
      }
    } catch (err) {
      console.warn("[image-optimizer] Bascule vers encodeur Canvas/WASM WebP:", err);
      usedFallback = true;
    }

    // Repli 2a : Canvas WebP natif (utile si le Web Worker est bloqué ou dépasse 1 Mo)
    if (!finalBlob) {
      const nativeCanvasRes = await tryEncodeViaNativeCanvasWebP(workingBlob, {
        maxWidth,
        maxHeight,
        initialQuality: quality,
        targetMaxBytes,
        maxBytes,
        onProgress: (pct) => report?.("compressing", pct),
      });
      if (nativeCanvasRes) {
        finalBlob = nativeCanvasRes.blob;
        finalWidth = nativeCanvasRes.width;
        finalHeight = nativeCanvasRes.height;
        usedFallback = true;
      }
    }
  }

  // Stratégie universelle (iOS Safari, Chrome iOS, Firefox iOS, ou si le repli natif a échoué) :
  // encodage libwebp WebAssembly 100% côté client, produit un vrai RIFF....WEBP.
  if (!finalBlob) {
    const wasmRes = await encodeViaWasmWebP(workingBlob, {
      maxWidth,
      maxHeight,
      initialQuality: quality,
      targetMaxBytes,
      maxBytes,
      onProgress: (pct) => report?.("compressing", pct),
    });
    finalBlob = wasmRes.blob;
    finalWidth = wasmRes.width;
    finalHeight = wasmRes.height;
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

  // Lecture des dimensions finales si non fournies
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

  // Toujours garantir l'extension .webp et le type MIME image/webp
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
