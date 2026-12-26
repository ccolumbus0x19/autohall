import { describe, expect, it } from "vitest";
import {
  calculateMonthlyFinancing,
  calculateOrderBalance,
  calculateQuotationTotals,
  escapeCsvCell,
  findDuplicateCustomer,
  findVehicleConflict,
  isAwaitingDelivery,
  isCompletedSale,
  isFollowUpOverdue,
  Permissions,
  safePercent,
} from "@/lib/domain/business-logic";
import {
  buildWhatsAppLink,
  formatDateFR,
  formatMAD,
  formatMoroccanPhone,
  normalizeMoroccanPhone,
} from "@/lib/domain/formatters";
import { customerSchema, quotationSchema } from "@/lib/validations/schemas";

describe("Formatters Maroc (MAD, DD/MM/YYYY, +212, WhatsApp)", () => {
  it("normalise correctement les numéros de téléphone marocains", () => {
    expect(normalizeMoroccanPhone("0612345678")).toBe("+212612345678");
    expect(normalizeMoroccanPhone("+212 6 12 34 56 78")).toBe("+212612345678");
    expect(normalizeMoroccanPhone("00212712345678")).toBe("+212712345678");
    expect(normalizeMoroccanPhone("612345678")).toBe("+212612345678");
  });

  it("affiche les numéros au format lisible +212", () => {
    expect(formatMoroccanPhone("0612345678")).toBe("+212 6 12 34 56 78");
  });

  it("construit un lien wa.me conforme sans '+' ni espaces", () => {
    const link = buildWhatsAppLink("06 12 34 56 78", "Bonjour !");
    expect(link).toBe("https://wa.me/212612345678?text=Bonjour%20!");
  });

  it("formate les montants en DH", () => {
    expect(formatMAD(245000)).toMatch(/245\s?000\sDH/);
    expect(formatMAD(null)).toBe("0 DH");
  });

  it("formate les dates en DD/MM/YYYY", () => {
    expect(formatDateFR("2026-12-26T10:00:00Z")).toBe("26/12/2026");
  });
});

describe("Logique commerciale automobile", () => {
  it("calcule les totaux d'un devis avec remise, frais et accessoires", () => {
    const res = calculateQuotationTotals({
      vehiclePrice: 250000,
      discountAmount: 10000,
      manualFeesAmount: 3500,
      items: [
        { item_type: "accessory", quantity: 2, unit_price: 1500 },
        { item_type: "registration", quantity: 1, unit_price: 4000 },
      ],
    });
    expect(res.accessoriesTotal).toBe(3000);
    expect(res.feesTotal).toBe(7500);
    expect(res.totalPrice).toBe(250500);
  });

  it("calcule une mensualité de financement cohérente", () => {
    const m = calculateMonthlyFinancing(240000, 40000, 60, 0);
    expect(m).toBeCloseTo(3333.33, 2);
    const withRate = calculateMonthlyFinancing(240000, 40000, 60, 6);
    expect(withRate).toBeGreaterThan(3800);
    expect(withRate).toBeLessThan(3900);
  });

  it("calcule le solde restant d'une commande à partir des paiements confirmés", () => {
    const res = calculateOrderBalance(200000, [
      { amount: 50000, status: "confirmed" },
      { amount: 30000, status: "pending" },
      { amount: 25000, status: "confirmed" },
    ]);
    expect(res.paidAmount).toBe(75000);
    expect(res.remainingBalance).toBe(125000);
    expect(res.isFullyPaid).toBe(false);
  });

  it("considère une vente finalisée uniquement si le statut est delivered", () => {
    expect(isCompletedSale({ status: "confirmed", delivered_at: null })).toBe(false);
    expect(isCompletedSale({ status: "delivered", delivered_at: null })).toBe(false);
    expect(
      isCompletedSale({ status: "delivered", delivered_at: "2026-12-20T12:00:00Z" })
    ).toBe(true);
    expect(isAwaitingDelivery("ready_for_delivery")).toBe(true);
    expect(isAwaitingDelivery("delivered")).toBe(false);
    expect(isAwaitingDelivery("cancelled")).toBe(false);
  });

  it("détecte les doublons clients par téléphone normalisé et e-mail", () => {
    const existing = [
      {
        id: "1",
        full_name: "Ali Amrani",
        phone: "0612345678",
        phone_normalized: "+212612345678",
        email: "ali@exemple.ma",
        email_normalized: "ali@exemple.ma",
        is_archived: false,
      },
    ];
    expect(
      findDuplicateCustomer({ phone: "+212 6 12 34 56 78" }, existing)?.matchField
    ).toBe("phone");
    expect(
      findDuplicateCustomer({ email: "ALI@EXEMPLE.MA" }, existing)?.matchField
    ).toBe("email");
    expect(
      findDuplicateCustomer({ phone: "+212612345678", excludeId: "1" }, existing)
    ).toBeNull();
  });

  it("détecte les conflits horaires sur un même véhicule", () => {
    const existing = [
      {
        id: "td1",
        vehicle_id: "veh-1",
        starts_at: "2026-12-26T10:00:00Z",
        ends_at: "2026-12-26T11:00:00Z",
        status: "scheduled" as const,
      },
      {
        id: "td2",
        vehicle_id: "veh-1",
        starts_at: "2026-12-26T14:00:00Z",
        ends_at: "2026-12-26T15:00:00Z",
        status: "cancelled" as const,
      },
    ];
    expect(
      findVehicleConflict("veh-1", "2026-12-26T10:30:00Z", "2026-12-26T11:30:00Z", existing)
    ).toBe(true);
    expect(
      findVehicleConflict("veh-1", "2026-12-26T11:00:00Z", "2026-12-26T12:00:00Z", existing)
    ).toBe(false);
    expect(
      findVehicleConflict("veh-1", "2026-12-26T14:15:00Z", "2026-12-26T14:45:00Z", existing)
    ).toBe(false);
  });

  it("détecte les relances en retard", () => {
    const now = new Date("2026-12-26T12:00:00Z");
    expect(isFollowUpOverdue("pending", "2026-12-25T12:00:00Z", now)).toBe(true);
    expect(isFollowUpOverdue("completed", "2026-12-25T12:00:00Z", now)).toBe(false);
    expect(isFollowUpOverdue("pending", "2026-12-27T12:00:00Z", now)).toBe(false);
  });

  it("applique correctement les permissions RBAC", () => {
    expect(Permissions.canManageDealership("admin")).toBe(true);
    expect(Permissions.canManageDealership("sales_manager")).toBe(false);
    expect(Permissions.canManageVehicles("sales_manager")).toBe(true);
    expect(Permissions.canManageVehicles("salesperson")).toBe(false);
    expect(Permissions.canViewAllDealershipData("salesperson")).toBe(false);
  });

  it("protège les cellules CSV contre l'injection de formules", () => {
    expect(escapeCsvCell("=SUM(A1:A2)")).toBe("'=SUM(A1:A2)");
    expect(escapeCsvCell("Casablanca; Maroc")).toBe('"Casablanca; Maroc"');
  });

  it("calcule des pourcentages sûrs sans division par zéro", () => {
    expect(safePercent(5, 0)).toBe(0);
    expect(safePercent(3, 12)).toBe(25);
  });
});

describe("Validations Zod", () => {
  it("valide un client marocain correct", () => {
    const res = customerSchema.safeParse({
      full_name: "Salma Berrada",
      phone: "0612345678",
      city: "Rabat",
      email: "salma@exemple.ma",
    });
    expect(res.success).toBe(true);
  });

  it("rejette un devis avec un montant négatif", () => {
    const res = quotationSchema.safeParse({
      customer_id: "11111111-1111-1111-1111-111111111111",
      vehicle_id: "22222222-2222-2222-2222-222222222222",
      vehicle_price: -100,
      valid_until: "2027-01-15",
    });
    expect(res.success).toBe(false);
  });
});
