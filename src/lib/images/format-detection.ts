/**
 * Détection robuste des formats d'image par signature binaire (magic bytes),
 * calcul des dimensions/compression et génération de chemins Supabase Storage sécurisés.
 * Module pur (compatible Node.js / Vitest et navigateur).
 */

export const VEHICLE_IMAGES_BUCKET = "vehicle-images";
export const MAX_IMAGE_WIDTH = 1920;
export const MAX_IMAGE_HEIGHT = 1920;
export const DEFAULT_WEBP_QUALITY = 0.8;
export const TARGET_MIN_OPTIMIZED_BYTES = 300 * 1024; // 300 Ko
export const TARGET_MAX_OPTIMIZED_BYTES = 500 * 1024; // 500 Ko
export const MAX_OPTIMIZED_BYTES = 1024 * 1024; // 1 Mo max après optimisation
export const MAX_ORIGINAL_BYTES = 25 * 1024 * 1024; // 25 Mo max en entrée (accepte les photos 10-20 Mo)
export const MAX_VEHICLE_IMAGES = 15;
export const SIGNED_URL_TTL_SECONDS = 3600; // 1 heure

export type DetectedImageFormat =
  | "jpeg"
  | "png"
  | "webp"
  | "heic"
  | "heif"
  | "avif"
  | "gif"
  | "bmp"
  | "tiff"
  | "svg"
  | "unknown";

export interface ImageFormatInspection {
  format: DetectedImageFormat;
  label: string;
  mimeType: string;
  declaredMime: string;
  extension: string;
  isSupported: boolean;
  needsHeicConversion: boolean;
  isAlreadyWebP: boolean;
}

const HEIC_BRANDS = new Set(["heic", "heix", "hevc", "hevx", "heim", "heis", "hevm", "hevs"]);
const HEIF_BRANDS = new Set(["mif1", "msf1", "heif"]);
const AVIF_BRANDS = new Set(["avif", "avis"]);

function ascii(bytes: Uint8Array, start: number, end: number): string {
  let out = "";
  const limit = Math.min(end, bytes.length);
  for (let i = start; i < limit; i++) {
    out += String.fromCharCode(bytes[i]);
  }
  return out;
}

/**
 * Identifie le format réel d'un fichier à partir de ses premiers octets (magic bytes).
 * Ne se fie jamais uniquement à l'extension du fichier.
 */
export function detectImageFormatFromBytes(bytes: Uint8Array): DetectedImageFormat {
  if (!bytes || bytes.length < 2) return "unknown";

  // JPEG : FF D8 FF
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return "jpeg";
  }

  // PNG : 89 50 4E 47 0D 0A 1A 0A
  if (
    bytes.length >= 8 &&
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47 &&
    bytes[4] === 0x0d &&
    bytes[5] === 0x0a &&
    bytes[6] === 0x1a &&
    bytes[7] === 0x0a
  ) {
    return "png";
  }

  // WebP : RIFF....WEBP
  if (
    bytes.length >= 12 &&
    ascii(bytes, 0, 4) === "RIFF" &&
    ascii(bytes, 8, 12) === "WEBP"
  ) {
    return "webp";
  }

  // GIF : GIF87a ou GIF89a
  if (bytes.length >= 6) {
    const header = ascii(bytes, 0, 6);
    if (header === "GIF87a" || header === "GIF89a") {
      return "gif";
    }
  }

  // BMP : BM
  if (bytes[0] === 0x42 && bytes[1] === 0x4d) {
    return "bmp";
  }

  // TIFF : II*\0 (little endian) ou MM\0* (big endian)
  if (
    bytes.length >= 4 &&
    ((bytes[0] === 0x49 && bytes[1] === 0x49 && bytes[2] === 0x2a && bytes[3] === 0x00) ||
      (bytes[0] === 0x4d && bytes[1] === 0x4d && bytes[2] === 0x00 && bytes[3] === 0x2a))
  ) {
    return "tiff";
  }

  // ISO BMFF (HEIC / HEIF / AVIF) : "ftyp" à l'offset 4
  if (bytes.length >= 12 && ascii(bytes, 4, 8) === "ftyp") {
    const brands: string[] = [];
    const majorBrand = ascii(bytes, 8, 12).toLowerCase();
    brands.push(majorBrand);

    // Compatible brands à partir de l'offset 16 (par blocs de 4 octets)
    const boxSize =
      ((bytes[0] << 24) | (bytes[1] << 16) | (bytes[2] << 8) | bytes[3]) >>> 0;
    const scanLimit = Math.min(bytes.length, boxSize >= 16 ? boxSize : bytes.length, 64);
    for (let offset = 16; offset + 4 <= scanLimit; offset += 4) {
      brands.push(ascii(bytes, offset, offset + 4).toLowerCase());
    }

    if (brands.some((b) => AVIF_BRANDS.has(b))) return "avif";
    if (brands.some((b) => HEIC_BRANDS.has(b))) return "heic";
    if (brands.some((b) => HEIF_BRANDS.has(b))) return "heif";
  }

  // Détection explicite de SVG (rejeté pour raisons de sécurité XSS)
  const sampleText = ascii(bytes, 0, Math.min(bytes.length, 256))
    .replace(/^\uFEFF/, "")
    .trimStart()
    .toLowerCase();
  if (sampleText.startsWith("<svg") || (sampleText.startsWith("<?xml") && sampleText.includes("<svg"))) {
    return "svg";
  }

  return "unknown";
}

/**
 * Vérifie strictement qu'un flux binaire est un vrai fichier WebP (RIFF....WEBP).
 */
export function isValidWebPBytes(bytes: Uint8Array): boolean {
  return detectImageFormatFromBytes(bytes) === "webp";
}

export function getFormatLabel(format: DetectedImageFormat): string {
  switch (format) {
    case "jpeg":
      return "JPEG";
    case "png":
      return "PNG";
    case "webp":
      return "WebP";
    case "heic":
      return "HEIC";
    case "heif":
      return "HEIF";
    case "avif":
      return "AVIF";
    case "gif":
      return "GIF";
    case "bmp":
      return "BMP";
    case "tiff":
      return "TIFF";
    case "svg":
      return "SVG (non autorisé)";
    default:
      return "Format inconnu";
  }
}

export function getFormatMimeType(format: DetectedImageFormat): string {
  switch (format) {
    case "jpeg":
      return "image/jpeg";
    case "png":
      return "image/png";
    case "webp":
      return "image/webp";
    case "heic":
      return "image/heic";
    case "heif":
      return "image/heif";
    case "avif":
      return "image/avif";
    case "gif":
      return "image/gif";
    case "bmp":
      return "image/bmp";
    case "tiff":
      return "image/tiff";
    case "svg":
      return "image/svg+xml";
    default:
      return "application/octet-stream";
  }
}

export function isSupportedInputFormat(format: DetectedImageFormat): boolean {
  return (
    format === "jpeg" ||
    format === "png" ||
    format === "webp" ||
    format === "heic" ||
    format === "heif" ||
    format === "avif" ||
    format === "gif" ||
    format === "bmp" ||
    format === "tiff"
  );
}

/**
 * Lit l'en-tête binaire d'un File/Blob et retourne l'analyse complète du format.
 */
export async function detectImageFormat(file: Blob): Promise<ImageFormatInspection> {
  const headerSlice = file.slice(0, 256);
  const buffer = await headerSlice.arrayBuffer();
  const bytes = new Uint8Array(buffer);
  const format = detectImageFormatFromBytes(bytes);

  const fileName = file instanceof File ? file.name : "";
  const extMatch = fileName.match(/\.([a-zA-Z0-9]+)$/);
  const extension = extMatch ? extMatch[1].toLowerCase() : "";

  return {
    format,
    label: getFormatLabel(format),
    mimeType: getFormatMimeType(format),
    declaredMime: file.type || "",
    extension,
    isSupported: isSupportedInputFormat(format),
    needsHeicConversion: format === "heic" || format === "heif",
    isAlreadyWebP: format === "webp",
  };
}

/**
 * Calcule les nouvelles dimensions en préservant strictement le ratio d'aspect.
 * Ne jamais agrandir une image plus petite que les dimensions maximales.
 */
export function computeTargetDimensions(
  width: number,
  height: number,
  maxWidth = MAX_IMAGE_WIDTH,
  maxHeight = MAX_IMAGE_HEIGHT
): { width: number; height: number; resized: boolean } {
  if (width <= 0 || height <= 0) {
    return { width: 0, height: 0, resized: false };
  }
  const scale = Math.min(1, maxWidth / width, maxHeight / height);
  const newWidth = Math.max(1, Math.round(width * scale));
  const newHeight = Math.max(1, Math.round(height * scale));
  return {
    width: newWidth,
    height: newHeight,
    resized: scale < 1,
  };
}

export interface CompressionStats {
  originalSize: number;
  optimizedSize: number;
  savedBytes: number;
  savedPercent: number;
}

/**
 * Calcule les statistiques de compression (ex : 5.2 Mo -> 420 Ko = 91.9%).
 */
export function computeCompressionStats(
  originalSize: number,
  optimizedSize: number
): CompressionStats {
  const safeOriginal = Math.max(0, originalSize);
  const safeOptimized = Math.max(0, optimizedSize);
  const savedBytes = Math.max(0, safeOriginal - safeOptimized);
  const savedPercent =
    safeOriginal > 0 ? Math.round(((safeOriginal - safeOptimized) / safeOriginal) * 1000) / 10 : 0;
  return {
    originalSize: safeOriginal,
    optimizedSize: safeOptimized,
    savedBytes,
    savedPercent,
  };
}

/**
 * Formate une taille de fichier de façon concise et lisible (ex : 5.2 Mo, 420 Ko).
 */
export function formatBytesCompact(bytes: number | null | undefined): string {
  if (bytes === null || bytes === undefined || !Number.isFinite(bytes) || bytes <= 0) {
    return "0 Ko";
  }
  if (bytes < 1024) return `${Math.round(bytes)} o`;
  if (bytes < 1024 * 1024) {
    const kb = bytes / 1024;
    return kb >= 100 ? `${Math.round(kb)} Ko` : `${kb.toFixed(1)} Ko`;
  }
  return `${(bytes / (1024 * 1024)).toFixed(1)} Mo`;
}

/**
 * Nettoie un nom de fichier original pour le stockage en métadonnées PostgreSQL.
 */
export function sanitizeOriginalFilename(name: string): string {
  const base = name.split(/[/\\]/).pop() ?? "photo";
  const cleaned = base.replace(/[\u0000-\u001f\u007f]/g, "").trim();
  return (cleaned || "photo").slice(0, 255);
}

/**
 * Remplace l'extension d'un nom de fichier par .webp.
 */
export function toWebPFilename(originalName: string): string {
  const base = sanitizeOriginalFilename(originalName).replace(/\.[^.]+$/, "");
  const safeBase = base.replace(/[^a-zA-Z0-9_-]/g, "_").replace(/_+/g, "_").replace(/^_|_$/g, "");
  return `${safeBase || "vehicle"}.webp`;
}

function generateShortRandomId(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID().replace(/-/g, "").slice(0, 10);
  }
  return Math.random().toString(36).slice(2, 12);
}

/**
 * Génère un chemin unique et organisé pour Supabase Storage :
 * vehicles/{dealership_id}/{vehicle_id}/{prefix}_{timestamp}_{random}.webp
 */
export function generateVehicleImageStoragePath(params: {
  dealershipId: string;
  vehicleId: string;
  index?: number;
  isPrimary?: boolean;
}): string {
  const prefix = params.isPrimary
    ? "main"
    : `image_${String((params.index ?? 0) + 1).padStart(2, "0")}`;
  const ts = Date.now().toString(36);
  const rand = generateShortRandomId();
  return `vehicles/${params.dealershipId}/${params.vehicleId}/${prefix}_${ts}_${rand}.webp`;
}

const UUID_REGEX = /^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$/;

/**
 * Valide qu'un chemin Storage correspond strictement au véhicule et à la concession.
 */
export function isValidVehicleImagePath(
  storagePath: string,
  dealershipId: string,
  vehicleId: string
): boolean {
  if (!UUID_REGEX.test(dealershipId) || !UUID_REGEX.test(vehicleId)) return false;
  if (storagePath.includes("..") || storagePath.includes("\\")) return false;
  const parts = storagePath.split("/");
  if (parts.length !== 4) return false;
  const [root, dId, vId, filename] = parts;
  if (root !== "vehicles") return false;
  if (dId.toLowerCase() !== dealershipId.toLowerCase()) return false;
  if (vId.toLowerCase() !== vehicleId.toLowerCase()) return false;
  return /^[a-zA-Z0-9._-]+\.webp$/.test(filename);
}
