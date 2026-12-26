import type {
  Appointment,
  Customer,
  Order,
  OrderStatus,
  Payment,
  QuotationItem,
  TestDrive,
  UserRole,
} from "@/types/database";
import { normalizeEmail, normalizeMoroccanPhone } from "./formatters";

/**
 * Calcule les totaux d'un devis commercial.
 * - accessoriesTotal = somme des lignes de type accessory/option
 * - feesTotal = somme des lignes fee/insurance/registration + frais saisis manuellement
 * - totalPrice = max(0, vehiclePrice - discount + accessoriesTotal + feesTotal)
 */
export interface QuotationCalculationInput {
  vehiclePrice: number;
  discountAmount: number;
  manualFeesAmount: number;
  items: Pick<QuotationItem, "item_type" | "quantity" | "unit_price">[];
}

export interface QuotationCalculationResult {
  accessoriesTotal: number;
  feesTotal: number;
  totalPrice: number;
  normalizedItems: { line_total: number }[];
}

export function calculateQuotationTotals(
  input: QuotationCalculationInput
): QuotationCalculationResult {
  const vehiclePrice = Math.max(0, Number(input.vehiclePrice) || 0);
  const discountAmount = Math.max(0, Number(input.discountAmount) || 0);
  const manualFeesAmount = Math.max(0, Number(input.manualFeesAmount) || 0);

  let accessoriesTotal = 0;
  let itemFeesTotal = 0;
  const normalizedItems = input.items.map((item) => {
    const qty = Math.max(1, Math.floor(Number(item.quantity) || 1));
    const unit = Math.max(0, Number(item.unit_price) || 0);
    const lineTotal = round2(qty * unit);
    if (item.item_type === "accessory" || item.item_type === "option") {
      accessoriesTotal += lineTotal;
    } else {
      itemFeesTotal += lineTotal;
    }
    return { line_total: lineTotal };
  });

  const feesTotal = round2(manualFeesAmount + itemFeesTotal);
  const accTotal = round2(accessoriesTotal);
  const totalPrice = round2(Math.max(0, vehiclePrice - discountAmount + feesTotal + accTotal));

  return {
    accessoriesTotal: accTotal,
    feesTotal,
    totalPrice,
    normalizedItems,
  };
}

/**
 * Calcule la mensualité estimée d'un financement auto (formule d'annuité constante).
 */
export function calculateMonthlyFinancing(
  totalPrice: number,
  downPayment: number,
  durationMonths: number,
  annualRatePercent: number
): number {
  const principal = Math.max(0, totalPrice - downPayment);
  const months = Math.max(1, Math.floor(durationMonths));
  if (principal <= 0) return 0;
  const monthlyRate = Math.max(0, annualRatePercent) / 100 / 12;
  if (monthlyRate === 0) return round2(principal / months);
  const factor = Math.pow(1 + monthlyRate, months);
  return round2((principal * monthlyRate * factor) / (factor - 1));
}

/**
 * Calcule le total payé confirmé et le solde restant d'une commande.
 */
export function calculateOrderBalance(
  agreedPrice: number,
  payments: Pick<Payment, "amount" | "status">[]
): { paidAmount: number; remainingBalance: number; isFullyPaid: boolean } {
  const agreed = Math.max(0, Number(agreedPrice) || 0);
  const paidAmount = round2(
    payments
      .filter((p) => p.status === "confirmed")
      .reduce((sum, p) => sum + Math.max(0, Number(p.amount) || 0), 0)
  );
  const remainingBalance = round2(Math.max(0, agreed - paidAmount));
  return {
    paidAmount,
    remainingBalance,
    isFullyPaid: remainingBalance === 0 && agreed > 0,
  };
}

/**
 * Règle métier : une vente n'est considérée comme finalisée QUE lorsque
 * le statut de commande est "delivered" (livré et confirmé).
 */
export function isCompletedSale(order: Pick<Order, "status" | "delivered_at">): boolean {
  return order.status === "delivered" && Boolean(order.delivered_at);
}

/**
 * Vérifie si un statut de commande compte comme "en attente de livraison".
 */
export function isAwaitingDelivery(status: OrderStatus): boolean {
  return (
    status === "pending" ||
    status === "documents_required" ||
    status === "financing_pending" ||
    status === "confirmed" ||
    status === "vehicle_allocated" ||
    status === "ready_for_delivery"
  );
}

/**
 * Détecte les doublons potentiels par numéro de téléphone normalisé (+212) ou e-mail.
 */
export function findDuplicateCustomer(
  candidate: { phone?: string | null; email?: string | null; excludeId?: string },
  existing: Pick<Customer, "id" | "full_name" | "phone" | "phone_normalized" | "email" | "email_normalized" | "is_archived">[]
): { customer: Pick<Customer, "id" | "full_name" | "phone" | "email">; matchField: "phone" | "email" } | null {
  const candidatePhone = candidate.phone ? normalizeMoroccanPhone(candidate.phone) : "";
  const candidateEmail = normalizeEmail(candidate.email);

  for (const row of existing) {
    if (row.is_archived) continue;
    if (candidate.excludeId && row.id === candidate.excludeId) continue;

    if (candidatePhone && row.phone_normalized === candidatePhone) {
      return { customer: row, matchField: "phone" };
    }
    if (candidateEmail && row.email_normalized && row.email_normalized === candidateEmail) {
      return { customer: row, matchField: "email" };
    }
  }
  return null;
}

/**
 * Détecte un conflit de créneau horaire pour un même véhicule (essais / RDV).
 */
export function hasTimeOverlap(
  aStart: Date | string,
  aEnd: Date | string,
  bStart: Date | string,
  bEnd: Date | string
): boolean {
  const s1 = new Date(aStart).getTime();
  const e1 = new Date(aEnd).getTime();
  const s2 = new Date(bStart).getTime();
  const e2 = new Date(bEnd).getTime();
  if ([s1, e1, s2, e2].some((v) => Number.isNaN(v))) return false;
  return s1 < e2 && s2 < e1;
}

export function findVehicleConflict(
  vehicleId: string,
  startsAt: string,
  endsAt: string,
  existing: (Pick<TestDrive, "id" | "vehicle_id" | "starts_at" | "ends_at" | "status"> | Pick<Appointment, "id" | "vehicle_id" | "starts_at" | "ends_at" | "status">)[],
  excludeId?: string
): boolean {
  return existing.some((item) => {
    if (excludeId && item.id === excludeId) return false;
    if (item.vehicle_id !== vehicleId) return false;
    if (item.status === "cancelled" || item.status === "no_show") return false;
    return hasTimeOverlap(startsAt, endsAt, item.starts_at, item.ends_at);
  });
}

/**
 * Vérification d'un suivi en retard.
 */
export function isFollowUpOverdue(status: string, dueAt: string, now = new Date()): boolean {
  if (status !== "pending") return false;
  const due = new Date(dueAt).getTime();
  if (Number.isNaN(due)) return false;
  return due < now.getTime();
}

/**
 * Permissions RBAC (utilisées côté serveur ET côté UI pour masquer les actions).
 * Ne jamais se fier uniquement à la vérification frontend.
 */
export const Permissions = {
  canManageDealership: (role: UserRole) => role === "admin",
  canManageUsers: (role: UserRole) => role === "admin",
  canManageVehicles: (role: UserRole) => role === "admin" || role === "sales_manager",
  canDeleteVehicles: (role: UserRole) => role === "admin",
  canManageTargets: (role: UserRole) => role === "admin" || role === "sales_manager",
  canViewAllDealershipData: (role: UserRole) => role === "admin" || role === "sales_manager",
  canViewAuditLogs: (role: UserRole) => role === "admin" || role === "sales_manager",
  canConfirmPayments: (role: UserRole) => role === "admin" || role === "sales_manager",
  canDeleteCustomer: (role: UserRole) => role === "admin",
  canExportReports: (_role: UserRole) => true,
};

/**
 * Génère une référence lisible (ex: DEV-2026-0482, CMD-2026-1029).
 */
export function generateReference(prefix: "DEV" | "CMD" | "REG"): string {
  const year = new Date().getFullYear();
  const rand = Math.floor(1000 + Math.random() * 9000);
  const ts = String(Date.now()).slice(-3);
  return `${prefix}-${year}-${rand}${ts}`;
}

function round2(n: number): number {
  return Math.round((n + Number.EPSILON) * 100) / 100;
}

/**
 * Calcule un taux en pourcentage sûr (évite la division par zéro).
 */
export function safePercent(numerator: number, denominator: number, decimals = 1): number {
  if (!denominator || denominator <= 0) return 0;
  const factor = Math.pow(10, decimals);
  return Math.round((numerator / denominator) * 100 * factor) / factor;
}

/**
 * Échappe une cellule CSV (protection contre l'injection de formules Excel).
 */
export function escapeCsvCell(value: unknown): string {
  let str = String(value ?? "");
  if (/^[=+\-@\t\r]/.test(str)) {
    str = `'${str}`;
  }
  if (/[",\n\r;]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}
