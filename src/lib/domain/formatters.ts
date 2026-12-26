import { format, parseISO, isValid } from "date-fns";
import { fr } from "date-fns/locale";

/**
 * Formate un montant en Dirhams marocains (MAD / DH).
 * Exemple : 245000 -> "245 000 DH"
 */
export function formatMAD(amount: number | string | null | undefined, showDecimals = false): string {
  const num = Number(amount ?? 0);
  if (!Number.isFinite(num)) return "0 DH";
  const formatted = new Intl.NumberFormat("fr-FR", {
    minimumFractionDigits: showDecimals ? 2 : 0,
    maximumFractionDigits: showDecimals ? 2 : 0,
  }).format(num);
  return `${formatted.replace(/\u202f|\u00a0/g, " ")} DH`;
}

/**
 * Formate une date au format marocain / français DD/MM/YYYY.
 */
export function formatDateFR(value: string | Date | null | undefined): string {
  if (!value) return "—";
  const date = typeof value === "string" ? parseISO(value) : value;
  if (!isValid(date)) return "—";
  return format(date, "dd/MM/yyyy", { locale: fr });
}

/**
 * Formate une date et heure : DD/MM/YYYY à HH:mm.
 */
export function formatDateTimeFR(value: string | Date | null | undefined): string {
  if (!value) return "—";
  const date = typeof value === "string" ? parseISO(value) : value;
  if (!isValid(date)) return "—";
  return format(date, "dd/MM/yyyy 'à' HH:mm", { locale: fr });
}

/**
 * Formate une heure : HH:mm.
 */
export function formatTimeFR(value: string | Date | null | undefined): string {
  if (!value) return "—";
  const date = typeof value === "string" ? parseISO(value) : value;
  if (!isValid(date)) return "—";
  return format(date, "HH:mm", { locale: fr });
}

/**
 * Normalise un numéro marocain vers le format international E.164 (+212XXXXXXXXX).
 */
export function normalizeMoroccanPhone(raw: string): string {
  const digits = raw.replace(/\D/g, "");
  if (!digits) return "";
  if (digits.startsWith("00212") && digits.length >= 14) {
    return `+212${digits.slice(5)}`;
  }
  if (digits.startsWith("212") && digits.length >= 12) {
    return `+${digits}`;
  }
  if (digits.startsWith("0") && digits.length === 10) {
    return `+212${digits.slice(1)}`;
  }
  if (digits.length === 9 && /^[567]/.test(digits)) {
    return `+212${digits}`;
  }
  return `+${digits}`;
}

/**
 * Affichage lisible d'un numéro marocain : +212 6 12 34 56 78.
 */
export function formatMoroccanPhone(raw: string | null | undefined): string {
  if (!raw) return "—";
  const norm = normalizeMoroccanPhone(raw);
  const match = norm.match(/^\+212(\d)(\d{2})(\d{2})(\d{2})(\d{2})$/);
  if (match) {
    return `+212 ${match[1]} ${match[2]} ${match[3]} ${match[4]} ${match[5]}`;
  }
  return norm || raw;
}

/**
 * Construit un lien wa.me conforme (sans '+' ni espaces).
 * Ne prétend jamais que le message a été envoyé.
 */
export function buildWhatsAppLink(phone: string, message?: string): string {
  const normalized = normalizeMoroccanPhone(phone).replace(/\D/g, "");
  if (!normalized) return "#";
  const base = `https://wa.me/${normalized}`;
  if (!message) return base;
  return `${base}?text=${encodeURIComponent(message)}`;
}

/**
 * Normalise une adresse e-mail pour détection de doublons.
 */
export function normalizeEmail(email: string | null | undefined): string | null {
  if (!email) return null;
  const trimmed = email.trim().toLowerCase();
  return trimmed.length > 0 ? trimmed : null;
}

/**
 * Formate une taille de fichier en Ko / Mo.
 */
export function formatFileSize(bytes: number | null | undefined): string {
  if (!bytes || bytes <= 0) return "—";
  if (bytes < 1024) return `${bytes} o`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} Ko`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} Mo`;
}

/**
 * Génère les initiales (max 2 lettres) d'un nom complet.
 */
export function getInitials(name: string | null | undefined): string {
  if (!name) return "AH";
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}
