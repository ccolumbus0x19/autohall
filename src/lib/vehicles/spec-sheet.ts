/**
 * Utilitaires purs pour la validation (magic bytes %PDF-) et le stockage
 * des fiches techniques PDF de véhicules.
 */

export const VEHICLE_SPEC_SHEETS_BUCKET = "vehicle-spec-sheets";
export const MAX_SPEC_SHEET_BYTES = 15 * 1024 * 1024; // 15 Mo max
export const SPEC_SHEET_SIGNED_URL_TTL_SECONDS = 300; // 5 minutes

const UUID_REGEX = /^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$/;

/**
 * Vérifie strictement la signature binaire d'un fichier PDF (%PDF-).
 * Ne se fie pas uniquement à l'extension ou au MIME déclaré.
 */
export function isValidPdfBytes(bytes: Uint8Array): boolean {
  if (!bytes || bytes.length < 5) return false;
  // Tolère un éventuel BOM UTF-8 ou espaces initiaux dans les 16 premiers octets
  const limit = Math.min(bytes.length - 5, 16);
  for (let i = 0; i <= limit; i++) {
    if (
      bytes[i] === 0x25 && // %
      bytes[i + 1] === 0x50 && // P
      bytes[i + 2] === 0x44 && // D
      bytes[i + 3] === 0x46 && // F
      bytes[i + 4] === 0x2d // -
    ) {
      return true;
    }
  }
  return false;
}

export async function isValidPdfFile(file: Blob): Promise<boolean> {
  if (!file || file.size < 5) return false;
  const header = await file.slice(0, 32).arrayBuffer();
  return isValidPdfBytes(new Uint8Array(header));
}

export function sanitizePdfOriginalFilename(name: string): string {
  const base = name.split(/[/\\]/).pop() ?? "fiche-technique.pdf";
  const cleaned = base.replace(/[\u0000-\u001f\u007f]/g, "").trim();
  const safe = cleaned || "fiche-technique.pdf";
  return safe.toLowerCase().endsWith(".pdf") ? safe.slice(0, 255) : `${safe.slice(0, 251)}.pdf`;
}

function generateShortId(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID().replace(/-/g, "").slice(0, 10);
  }
  return Math.random().toString(36).slice(2, 12);
}

/**
 * Génère un chemin unique et isolé par concession et véhicule :
 * vehicles/{dealership_id}/{vehicle_id}/spec_{timestamp}_{random}.pdf
 */
export function generateVehicleSpecSheetPath(params: {
  dealershipId: string;
  vehicleId: string;
}): string {
  const ts = Date.now().toString(36);
  const rand = generateShortId();
  return `vehicles/${params.dealershipId}/${params.vehicleId}/spec_${ts}_${rand}.pdf`;
}

/**
 * Valide qu'un chemin Storage correspond strictement à la concession et au véhicule.
 */
export function isValidVehicleSpecSheetPath(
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
  return /^spec_[a-zA-Z0-9._-]+\.pdf$/.test(filename);
}
