import Link from "next/link";
import {
  AlertTriangle,
  CalendarDays,
  CarFront,
  CheckCircle2,
  Clock,
  PhoneCall,
  Plus,
  ShoppingCart,
  Target,
  TrendingUp,
  Users,
} from "lucide-react";
import { format, startOfMonth, subMonths } from "date-fns";
import { fr } from "date-fns/locale";
import { getOptionalUserContext } from "@/lib/auth/context";
import { createClient } from "@/lib/supabase/server";
import {
  APPOINTMENT_TYPE_LABELS,
  LEAD_SOURCE_LABELS,
  LEAD_STATUS_LABELS,
} from "@/lib/constants";
import { isAwaitingDelivery, safePercent } from "@/lib/domain/business-logic";
import { formatDateTimeFR, formatMAD } from "@/lib/domain/formatters";
import { PageHeader } from "@/components/layout/page-header";
import { DashboardCharts } from "@/components/dashboard/dashboard-charts";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
import type { AppointmentType, LeadSource, OrderStatus } from "@/types/database";

export const dynamic = "force-dynamic";

export default async function DashboardPage() {
  const auth = await getOptionalUserContext();
  if (!auth.context) return null;

  const supabase = await createClient();
  const dealershipId = auth.context.dealership.id;
  const now = new Date();
  const nowIso = now.toISOString();
  const currentMonthKey = format(startOfMonth(now), "yyyy-MM");

  const [
    customersCountRes,
    leadsRes,
    ordersRes,
    appointmentsRes,
    followUpsRes,
    targetsRes,
    activitiesRes,
  ] = await Promise.all([
    supabase
      .from("customers")
      .select("id", { count: "exact", head: true })
      .eq("dealership_id", dealershipId)
      .eq("is_archived", false),
    supabase
      .from("leads")
      .select("id, status, source, created_at")
      .eq("dealership_id", dealershipId),
    supabase
      .from("orders")
      .select("id, status, agreed_price, delivered_at, vehicles(brand, model)")
      .eq("dealership_id", dealershipId),
    supabase
      .from("appointments")
      .select("id, title, type, starts_at, status, customers(full_name)")
      .eq("dealership_id", dealershipId)
      .gte("starts_at", nowIso)
      .not("status", "in", "(cancelled,no_show)")
      .order("starts_at", { ascending: true })
      .limit(5),
    supabase
      .from("follow_ups")
      .select("id, due_at, status, priority, channel, customers(id, full_name)")
      .eq("dealership_id", dealershipId)
      .eq("status", "pending")
      .order("due_at", { ascending: true })
      .limit(20),
    supabase
      .from("sales_targets")
      .select("id, user_id, period_month, target_units, target_revenue")
      .eq("dealership_id", dealershipId),
    supabase
      .from("lead_activities")
      .select("id, activity_type, summary, created_at, customers(id, full_name)")
      .eq("dealership_id", dealershipId)
      .order("created_at", { ascending: false })
      .limit(8),
  ]);

  const totalCustomers = customersCountRes.count ?? 0;
  const leads = leadsRes.data ?? [];
  const orders = ordersRes.data ?? [];
  const upcomingAppointments = appointmentsRes.data ?? [];
  const pendingFollowUps = followUpsRes.data ?? [];
  const targets = targetsRes.data ?? [];
  const recentActivities = activitiesRes.data ?? [];

  const newLeadsCount = leads.filter((l) => l.status === "new").length;
  const activeOpportunities = leads.filter(
    (l) => l.status !== "won" && l.status !== "lost"
  ).length;
  const wonLeadsCount = leads.filter((l) => l.status === "won").length;
  const conversionRate = safePercent(wonLeadsCount, leads.length);

  // Ventes finalisées = livrées uniquement
  const deliveredOrders = orders.filter(
    (o) => o.status === "delivered" && Boolean(o.delivered_at)
  );
  const awaitingDeliveryCount = orders.filter((o) =>
    isAwaitingDelivery(o.status as OrderStatus)
  ).length;

  const currentMonthDelivered = deliveredOrders.filter(
    (o) => o.delivered_at && o.delivered_at.slice(0, 7) === currentMonthKey
  );
  const currentMonthRevenue = currentMonthDelivered.reduce(
    (sum, o) => sum + Number(o.agreed_price || 0),
    0
  );
  const totalDeliveredRevenue = deliveredOrders.reduce(
    (sum, o) => sum + Number(o.agreed_price || 0),
    0
  );

  const monthTarget = targets.find(
    (t) => !t.user_id && t.period_month.slice(0, 7) === currentMonthKey
  );
  const targetUnits = Number(monthTarget?.target_units ?? 0);
  const targetRevenue = Number(monthTarget?.target_revenue ?? 0);
  const objectivePercent =
    targetRevenue > 0
      ? safePercent(currentMonthRevenue, targetRevenue, 0)
      : targetUnits > 0
      ? safePercent(currentMonthDelivered.length, targetUnits, 0)
      : 0;

  const overdueFollowUps = pendingFollowUps.filter(
    (f) => new Date(f.due_at).getTime() < now.getTime()
  );

  // Données graphiques réelles
  const monthlySales = Array.from({ length: 6 }, (_, i) => {
    const d = startOfMonth(subMonths(now, 5 - i));
    const key = format(d, "yyyy-MM");
    const mOrders = deliveredOrders.filter(
      (o) => o.delivered_at && o.delivered_at.slice(0, 7) === key
    );
    const mTarget = targets.find((t) => !t.user_id && t.period_month.slice(0, 7) === key);
    return {
      month: format(d, "MMM yy", { locale: fr }),
      units: mOrders.length,
      revenue: mOrders.reduce((s, o) => s + Number(o.agreed_price || 0), 0),
      targetRevenue: Number(mTarget?.target_revenue ?? 0),
    };
  });

  const modelMap = new Map<string, { name: string; units: number; revenue: number }>();
  deliveredOrders.forEach((o) => {
    const v = Array.isArray(o.vehicles) ? o.vehicles[0] : o.vehicles;
    const key = v ? `${v.brand} ${v.model}` : "Autre";
    const cur = modelMap.get(key) ?? { name: key, units: 0, revenue: 0 };
    cur.units += 1;
    cur.revenue += Number(o.agreed_price || 0);
    modelMap.set(key, cur);
  });

  const sourceMap = new Map<string, number>();
  leads.forEach((l) => {
    const label = LEAD_SOURCE_LABELS[l.source as LeadSource] ?? l.source;
    sourceMap.set(label, (sourceMap.get(label) ?? 0) + 1);
  });

  const funnelStages = [
    "new",
    "contacted",
    "qualified",
    "interested",
    "negotiation",
    "won",
  ] as const;
  const funnelData = funnelStages.map((st) => ({
    stage: LEAD_STATUS_LABELS[st],
    count: leads.filter((l) => l.status === st).length,
  }));

  const kpiCards = [
    {
      label: "Clients actifs",
      value: totalCustomers,
      sub: "Portefeuille concession",
      icon: Users,
      href: "/clients",
      tone: "text-[#1d4ed8] bg-blue-50",
    },
    {
      label: "Nouveaux prospects",
      value: newLeadsCount,
      sub: `${activeOpportunities} opportunité(s) active(s)`,
      icon: TrendingUp,
      href: "/prospects",
      tone: "text-sky-700 bg-sky-50",
    },
    {
      label: "Véhicules vendus (livrés)",
      value: deliveredOrders.length,
      sub: formatMAD(totalDeliveredRevenue),
      icon: CarFront,
      href: "/commandes",
      tone: "text-emerald-700 bg-emerald-50",
    },
    {
      label: "En attente de livraison",
      value: awaitingDeliveryCount,
      sub: "Commandes en cours",
      icon: ShoppingCart,
      href: "/commandes",
      tone: "text-indigo-700 bg-indigo-50",
    },
    {
      label: "Taux de conversion",
      value: `${conversionRate} %`,
      sub: `${wonLeadsCount} gagné(s) / ${leads.length} prospect(s)`,
      icon: Target,
      href: "/rapports",
      tone: "text-[#0b192c] bg-slate-100",
    },
    {
      label: "Relances en retard",
      value: overdueFollowUps.length,
      sub: `${pendingFollowUps.length} relance(s) planifiée(s)`,
      icon: AlertTriangle,
      href: "/relances",
      tone:
        overdueFollowUps.length > 0
          ? "text-rose-700 bg-rose-50"
          : "text-emerald-700 bg-emerald-50",
    },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title={`Bonjour, ${auth.context.profile.full_name.split(" ")[0]}`}
        description={`Tableau de bord commercial · ${auth.context.dealership.name} (${auth.context.dealership.city})`}
        actions={
          <>
            <Button asChild variant="outline" size="sm">
              <Link href="/relances">
                <PhoneCall className="h-4 w-4" />
                Relances ({overdueFollowUps.length})
              </Link>
            </Button>
            <Button asChild variant="navy" size="sm">
              <Link href="/clients">
                <Plus className="h-4 w-4" />
                Nouveau client
              </Link>
            </Button>
          </>
        }
      />

      {/* Alerte relances en retard */}
      {overdueFollowUps.length > 0 && (
        <div className="flex flex-col gap-2 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-2.5 text-sm text-rose-800">
            <AlertTriangle className="h-4 w-4 shrink-0 text-rose-600" />
            <span>
              <strong>{overdueFollowUps.length} relance(s) en retard</strong> nécessitent
              une action rapide.
            </span>
          </div>
          <Button asChild size="sm" variant="destructive">
            <Link href="/relances">Traiter maintenant</Link>
          </Button>
        </div>
      )}

      {/* KPIs */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">
        {kpiCards.map((kpi) => (
          <Link key={kpi.label} href={kpi.href} className="group">
            <Card className="h-full transition-all duration-150 hover:border-blue-300 hover:shadow-md">
              <CardContent className="p-4">
                <div className="flex items-start justify-between gap-2">
                  <p className="text-xs font-medium text-slate-500">{kpi.label}</p>
                  <div className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg ${kpi.tone}`}>
                    <kpi.icon className="h-4 w-4" />
                  </div>
                </div>
                <p className="mt-3 text-2xl font-bold tracking-tight text-[#0b192c] tabular-nums">
                  {kpi.value}
                </p>
                <p className="mt-1 truncate text-[11px] text-slate-500 tabular-nums">
                  {kpi.sub}
                </p>
              </CardContent>
            </Card>
          </Link>
        ))}
      </div>

      {/* Objectif mensuel */}
      <Card>
        <CardContent className="p-5">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <p className="text-sm font-semibold text-[#0b192c]">
                Objectif mensuel – {format(now, "MMMM yyyy", { locale: fr })}
              </p>
              <p className="text-xs text-slate-500">
                {currentMonthDelivered.length} véhicule(s) livré(s)
                {targetUnits > 0 ? ` / ${targetUnits} objectif` : ""} ·{" "}
                <span className="tabular-nums font-medium text-[#0b192c]">
                  {formatMAD(currentMonthRevenue)}
                </span>
                {targetRevenue > 0 ? ` / ${formatMAD(targetRevenue)}` : ""}
              </p>
            </div>
            <Badge variant={objectivePercent >= 100 ? "success" : "default"}>
              {objectivePercent} % atteint
            </Badge>
          </div>
          <Progress value={objectivePercent} className="mt-3 h-2.5" />
        </CardContent>
      </Card>

      {/* Graphiques interactifs Recharts */}
      <DashboardCharts
        data={{
          monthlySales,
          salesByModel: Array.from(modelMap.values()),
          leadsBySource: Array.from(sourceMap.entries()).map(([name, value]) => ({
            name,
            value,
          })),
          funnelData,
        }}
      />

      {/* Bas du dashboard : Rendez-vous à venir, Tâches & Activité récente */}
      <div className="grid gap-5 lg:grid-cols-3">
        <Card>
          <CardHeader className="flex flex-row items-center justify-between pb-3">
            <div>
              <CardTitle>Prochains rendez-vous</CardTitle>
              <CardDescription>Agenda des visites & essais</CardDescription>
            </div>
            <CalendarDays className="h-4 w-4 text-slate-400" />
          </CardHeader>
          <CardContent className="space-y-2.5">
            {upcomingAppointments.length === 0 ? (
              <p className="py-6 text-center text-xs text-slate-400">
                Aucun rendez-vous à venir.
              </p>
            ) : (
              upcomingAppointments.map((apt) => {
                const cust = Array.isArray(apt.customers)
                  ? apt.customers[0]
                  : apt.customers;
                return (
                  <Link
                    key={apt.id}
                    href="/rendez-vous"
                    className="flex items-start justify-between gap-2 rounded-lg border border-slate-100 p-3 hover:bg-blue-50/40 transition-colors"
                  >
                    <div className="min-w-0">
                      <p className="truncate text-xs font-semibold text-[#0b192c]">
                        {apt.title}
                      </p>
                      <p className="text-[11px] text-slate-500">
                        {cust?.full_name ?? "Client"} ·{" "}
                        {APPOINTMENT_TYPE_LABELS[apt.type as AppointmentType] ?? apt.type}
                      </p>
                    </div>
                    <span className="shrink-0 text-[11px] font-medium text-[#1d4ed8] tabular-nums">
                      {formatDateTimeFR(apt.starts_at)}
                    </span>
                  </Link>
                );
              })
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between pb-3">
            <div>
              <CardTitle>Tâches & relances prioritaires</CardTitle>
              <CardDescription>Actions commerciales à effectuer</CardDescription>
            </div>
            <Clock className="h-4 w-4 text-slate-400" />
          </CardHeader>
          <CardContent className="space-y-2.5">
            {pendingFollowUps.length === 0 ? (
              <div className="flex flex-col items-center py-6 text-center">
                <CheckCircle2 className="h-7 w-7 text-emerald-500 mb-1.5" />
                <p className="text-xs text-slate-500">Toutes les relances sont à jour.</p>
              </div>
            ) : (
              pendingFollowUps.slice(0, 5).map((f) => {
                const cust = Array.isArray(f.customers) ? f.customers[0] : f.customers;
                const overdue = new Date(f.due_at).getTime() < now.getTime();
                return (
                  <Link
                    key={f.id}
                    href="/relances"
                    className="flex items-center justify-between gap-2 rounded-lg border border-slate-100 p-3 hover:bg-blue-50/40 transition-colors"
                  >
                    <div className="min-w-0">
                      <p className="truncate text-xs font-semibold text-[#0b192c]">
                        {cust?.full_name ?? "Client"}
                      </p>
                      <p className="text-[11px] text-slate-500 tabular-nums">
                        Échéance : {formatDateTimeFR(f.due_at)}
                      </p>
                    </div>
                    <Badge variant={overdue ? "destructive" : "default"}>
                      {overdue ? "En retard" : "À faire"}
                    </Badge>
                  </Link>
                );
              })
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-3">
            <CardTitle>Activité récente</CardTitle>
            <CardDescription>Dernières interactions enregistrées</CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            {recentActivities.length === 0 ? (
              <p className="py-6 text-center text-xs text-slate-400">
                Aucune activité enregistrée.
              </p>
            ) : (
              recentActivities.map((act) => {
                const cust = Array.isArray(act.customers)
                  ? act.customers[0]
                  : act.customers;
                return (
                  <div
                    key={act.id}
                    className="flex items-start gap-2.5 border-b border-slate-100 pb-2.5 last:border-0 last:pb-0"
                  >
                    <span className="mt-1.5 h-2 w-2 shrink-0 rounded-full bg-[#1d4ed8]" />
                    <div className="min-w-0 flex-1">
                      <p className="text-xs text-[#0b192c] leading-snug">
                        {cust && (
                          <Link
                            href={`/clients/${cust.id}`}
                            className="font-semibold hover:text-[#1d4ed8]"
                          >
                            {cust.full_name} —{" "}
                          </Link>
                        )}
                        {act.summary}
                      </p>
                      <p className="text-[10px] text-slate-400 mt-0.5">
                        {formatDateTimeFR(act.created_at)}
                      </p>
                    </div>
                  </div>
                );
              })
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
