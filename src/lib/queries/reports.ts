import { createClient } from "@/lib/supabase/server";
import { safePercent } from "@/lib/domain/business-logic";
import { format, startOfMonth, subMonths } from "date-fns";
import { fr } from "date-fns/locale";

export interface ReportsAnalytics {
  totalLeads: number;
  wonLeads: number;
  lostLeads: number;
  conversionRate: number;
  avgCloseDays: number;
  followUpTotal: number;
  followUpCompleted: number;
  followUpCompletionRate: number;
  deliveredUnits: number;
  deliveredRevenue: number;
  currentMonthTargetUnits: number;
  currentMonthTargetRevenue: number;
  currentMonthUnits: number;
  currentMonthRevenue: number;
  salesByMonth: { month: string; units: number; revenue: number; targetRevenue: number }[];
  salesByVehicle: { vehicle: string; units: number; revenue: number }[];
  salesBySalesperson: { name: string; units: number; revenue: number; leads: number; won: number; conversion: number }[];
  lostReasons: { reason: string; count: number }[];
}

export async function getReportsAnalytics(dealershipId: string): Promise<ReportsAnalytics> {
  const supabase = await createClient();

  const [leadsRes, ordersRes, followUpsRes, targetsRes, membersRes] = await Promise.all([
    supabase
      .from("leads")
      .select("id, status, assigned_to, created_at, closed_at, lost_reason")
      .eq("dealership_id", dealershipId),
    supabase
      .from("orders")
      .select(
        "id, status, agreed_price, delivered_at, salesperson_id, vehicles(brand, model, version)"
      )
      .eq("dealership_id", dealershipId),
    supabase.from("follow_ups").select("id, status").eq("dealership_id", dealershipId),
    supabase.from("sales_targets").select("*").eq("dealership_id", dealershipId),
    supabase
      .from("dealership_members")
      .select("user_id, profiles!dealership_members_user_id_fkey(id, full_name)")
      .eq("dealership_id", dealershipId)
      .eq("is_active", true),
  ]);

  const leads = leadsRes.data ?? [];
  const orders = ordersRes.data ?? [];
  const followUps = followUpsRes.data ?? [];
  const targets = targetsRes.data ?? [];
  const members = membersRes.data ?? [];

  const memberNameMap = new Map<string, string>();
  members.forEach((m) => {
    const prof = Array.isArray(m.profiles) ? m.profiles[0] : m.profiles;
    if (prof?.id) memberNameMap.set(prof.id, prof.full_name);
  });

  // Seules les commandes livrées sont des ventes finalisées
  const deliveredOrders = orders.filter((o) => o.status === "delivered" && o.delivered_at);
  const wonLeads = leads.filter((l) => l.status === "won");
  const lostLeads = leads.filter((l) => l.status === "lost");

  // Durée moyenne de clôture (jours)
  const closeDurations = wonLeads
    .filter((l) => l.closed_at && l.created_at)
    .map(
      (l) =>
        (new Date(l.closed_at!).getTime() - new Date(l.created_at).getTime()) /
        (1000 * 60 * 60 * 24)
    )
    .filter((d) => d >= 0);
  const avgCloseDays =
    closeDurations.length > 0
      ? Math.round((closeDurations.reduce((a, b) => a + b, 0) / closeDurations.length) * 10) / 10
      : 0;

  // Taux de réalisation des relances
  const followUpCompleted = followUps.filter((f) => f.status === "completed").length;

  // Ventes sur 6 mois glissants
  const now = new Date();
  const salesByMonth = Array.from({ length: 6 }, (_, i) => {
    const d = startOfMonth(subMonths(now, 5 - i));
    const key = format(d, "yyyy-MM");
    const monthOrders = deliveredOrders.filter(
      (o) => o.delivered_at && o.delivered_at.slice(0, 7) === key
    );
    const monthTarget = targets.find(
      (t) => !t.user_id && t.period_month.slice(0, 7) === key
    );
    return {
      month: format(d, "MMM yyyy", { locale: fr }),
      units: monthOrders.length,
      revenue: monthOrders.reduce((s, o) => s + Number(o.agreed_price || 0), 0),
      targetRevenue: Number(monthTarget?.target_revenue ?? 0),
    };
  });

  const currentMonthKey = format(startOfMonth(now), "yyyy-MM");
  const currentMonthOrders = deliveredOrders.filter(
    (o) => o.delivered_at && o.delivered_at.slice(0, 7) === currentMonthKey
  );
  const currentTarget = targets.find(
    (t) => !t.user_id && t.period_month.slice(0, 7) === currentMonthKey
  );

  // Ventes par modèle
  const vehicleMap = new Map<string, { vehicle: string; units: number; revenue: number }>();
  deliveredOrders.forEach((o) => {
    const v = Array.isArray(o.vehicles) ? o.vehicles[0] : o.vehicles;
    const label = v ? `${v.brand} ${v.model}` : "Non spécifié";
    const cur = vehicleMap.get(label) ?? { vehicle: label, units: 0, revenue: 0 };
    cur.units += 1;
    cur.revenue += Number(o.agreed_price || 0);
    vehicleMap.set(label, cur);
  });

  // Performance par commercial
  const repMap = new Map<
    string,
    { name: string; units: number; revenue: number; leads: number; won: number; conversion: number }
  >();
  memberNameMap.forEach((name, id) => {
    repMap.set(id, { name, units: 0, revenue: 0, leads: 0, won: 0, conversion: 0 });
  });
  leads.forEach((l) => {
    if (!l.assigned_to) return;
    const cur = repMap.get(l.assigned_to) ?? {
      name: memberNameMap.get(l.assigned_to) ?? "Commercial",
      units: 0,
      revenue: 0,
      leads: 0,
      won: 0,
      conversion: 0,
    };
    cur.leads += 1;
    if (l.status === "won") cur.won += 1;
    repMap.set(l.assigned_to, cur);
  });
  deliveredOrders.forEach((o) => {
    if (!o.salesperson_id) return;
    const cur = repMap.get(o.salesperson_id) ?? {
      name: memberNameMap.get(o.salesperson_id) ?? "Commercial",
      units: 0,
      revenue: 0,
      leads: 0,
      won: 0,
      conversion: 0,
    };
    cur.units += 1;
    cur.revenue += Number(o.agreed_price || 0);
    repMap.set(o.salesperson_id, cur);
  });
  const salesBySalesperson = Array.from(repMap.values())
    .map((r) => ({ ...r, conversion: safePercent(r.won, r.leads) }))
    .sort((a, b) => b.revenue - a.revenue);

  // Motifs de perte
  const reasonMap = new Map<string, number>();
  lostLeads.forEach((l) => {
    const reason = (l.lost_reason || "Non précisé").trim();
    reasonMap.set(reason, (reasonMap.get(reason) ?? 0) + 1);
  });

  return {
    totalLeads: leads.length,
    wonLeads: wonLeads.length,
    lostLeads: lostLeads.length,
    conversionRate: safePercent(wonLeads.length, leads.length),
    avgCloseDays,
    followUpTotal: followUps.length,
    followUpCompleted,
    followUpCompletionRate: safePercent(followUpCompleted, followUps.length),
    deliveredUnits: deliveredOrders.length,
    deliveredRevenue: deliveredOrders.reduce((s, o) => s + Number(o.agreed_price || 0), 0),
    currentMonthTargetUnits: Number(currentTarget?.target_units ?? 0),
    currentMonthTargetRevenue: Number(currentTarget?.target_revenue ?? 0),
    currentMonthUnits: currentMonthOrders.length,
    currentMonthRevenue: currentMonthOrders.reduce((s, o) => s + Number(o.agreed_price || 0), 0),
    salesByMonth,
    salesByVehicle: Array.from(vehicleMap.values()).sort((a, b) => b.revenue - a.revenue),
    salesBySalesperson,
    lostReasons: Array.from(reasonMap.entries())
      .map(([reason, count]) => ({ reason, count }))
      .sort((a, b) => b.count - a.count),
  };
}
