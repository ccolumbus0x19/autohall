"use client";

import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Line,
  ComposedChart,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { formatMAD } from "@/lib/domain/formatters";

const CHART_COLORS = [
  "#0b192c",
  "#1d4ed8",
  "#2563eb",
  "#3b82f6",
  "#0ea5e9",
  "#64748b",
  "#94a3b8",
  "#1e3a8a",
  "#38bdf8",
];

export interface DashboardChartsData {
  monthlySales: { month: string; units: number; revenue: number; targetRevenue: number }[];
  salesByModel: { name: string; units: number; revenue: number }[];
  leadsBySource: { name: string; value: number }[];
  funnelData: { stage: string; count: number }[];
}

function EmptyChart({ label }: { label: string }) {
  return (
    <div className="flex h-[240px] items-center justify-center text-xs text-slate-400">
      {label}
    </div>
  );
}

export function DashboardCharts({ data }: { data: DashboardChartsData }) {
  const hasMonthly = data.monthlySales.some((m) => m.revenue > 0 || m.targetRevenue > 0);
  const hasModels = data.salesByModel.length > 0;
  const hasSources = data.leadsBySource.length > 0;
  const hasFunnel = data.funnelData.some((f) => f.count > 0);

  return (
    <div className="grid gap-5 lg:grid-cols-12">
      {/* Évolution mensuelle & Objectifs vs Réalisé */}
      <Card className="lg:col-span-8">
        <CardHeader>
          <CardTitle>Évolution mensuelle des ventes & objectifs</CardTitle>
          <CardDescription>
            Chiffre d&apos;affaires livré (MAD) comparé à l&apos;objectif mensuel
          </CardDescription>
        </CardHeader>
        <CardContent>
          {hasMonthly ? (
            <div className="h-[280px] w-full">
              <ResponsiveContainer width="100%" height="100%">
                <ComposedChart data={data.monthlySales} margin={{ top: 8, right: 12, left: 0, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                  <XAxis dataKey="month" tick={{ fontSize: 11, fill: "#64748b" }} axisLine={false} tickLine={false} />
                  <YAxis
                    tick={{ fontSize: 11, fill: "#64748b" }}
                    axisLine={false}
                    tickLine={false}
                    tickFormatter={(v) => `${Math.round(Number(v) / 1000)}k`}
                  />
                  <Tooltip
                    formatter={(value: number, name: string) => [
                      formatMAD(value),
                      name === "revenue" ? "Réalisé (livré)" : "Objectif",
                    ]}
                    contentStyle={{
                      borderRadius: 10,
                      border: "1px solid #e2e8f0",
                      fontSize: 12,
                    }}
                  />
                  <Legend
                    formatter={(v) => (v === "revenue" ? "Réalisé (MAD)" : "Objectif (MAD)")}
                    wrapperStyle={{ fontSize: 12 }}
                  />
                  <Bar dataKey="revenue" fill="#1d4ed8" radius={[6, 6, 0, 0]} maxBarSize={44} />
                  <Line
                    type="monotone"
                    dataKey="targetRevenue"
                    stroke="#0b192c"
                    strokeWidth={2}
                    dot={{ r: 3, fill: "#0b192c" }}
                  />
                </ComposedChart>
              </ResponsiveContainer>
            </div>
          ) : (
            <EmptyChart label="Aucune vente livrée ou objectif défini sur les 6 derniers mois." />
          )}
        </CardContent>
      </Card>

      {/* Prospects par source */}
      <Card className="lg:col-span-4">
        <CardHeader>
          <CardTitle>Prospects par source</CardTitle>
          <CardDescription>Répartition des canaux d&apos;acquisition</CardDescription>
        </CardHeader>
        <CardContent>
          {hasSources ? (
            <div className="h-[280px] w-full">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={data.leadsBySource}
                    dataKey="value"
                    nameKey="name"
                    cx="50%"
                    cy="46%"
                    innerRadius={52}
                    outerRadius={84}
                    paddingAngle={2}
                  >
                    {data.leadsBySource.map((_, idx) => (
                      <Cell key={idx} fill={CHART_COLORS[idx % CHART_COLORS.length]} />
                    ))}
                  </Pie>
                  <Tooltip
                    formatter={(value: number) => [`${value} prospect(s)`, "Volume"]}
                    contentStyle={{ borderRadius: 10, border: "1px solid #e2e8f0", fontSize: 12 }}
                  />
                  <Legend wrapperStyle={{ fontSize: 11 }} />
                </PieChart>
              </ResponsiveContainer>
            </div>
          ) : (
            <EmptyChart label="Aucun prospect enregistré pour le moment." />
          )}
        </CardContent>
      </Card>

      {/* Entonnoir de vente */}
      <Card className="lg:col-span-6">
        <CardHeader>
          <CardTitle>Entonnoir commercial (Pipeline)</CardTitle>
          <CardDescription>Volume d&apos;opportunités par étape de qualification</CardDescription>
        </CardHeader>
        <CardContent>
          {hasFunnel ? (
            <div className="h-[260px] w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={data.funnelData}
                  layout="vertical"
                  margin={{ top: 4, right: 20, left: 20, bottom: 4 }}
                >
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" horizontal={false} />
                  <XAxis type="number" allowDecimals={false} tick={{ fontSize: 11, fill: "#64748b" }} />
                  <YAxis
                    type="category"
                    dataKey="stage"
                    width={92}
                    tick={{ fontSize: 11, fill: "#0b192c" }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <Tooltip
                    formatter={(v: number) => [`${v} prospect(s)`, "Nombre"]}
                    contentStyle={{ borderRadius: 10, border: "1px solid #e2e8f0", fontSize: 12 }}
                  />
                  <Bar dataKey="count" radius={[0, 6, 6, 0]} maxBarSize={24}>
                    {data.funnelData.map((_, idx) => (
                      <Cell key={idx} fill={CHART_COLORS[idx % CHART_COLORS.length]} />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
          ) : (
            <EmptyChart label="Aucune opportunité active dans le pipeline." />
          )}
        </CardContent>
      </Card>

      {/* Ventes par modèle */}
      <Card className="lg:col-span-6">
        <CardHeader>
          <CardTitle>Ventes par modèle (livrées)</CardTitle>
          <CardDescription>Nombre de véhicules livrés par modèle</CardDescription>
        </CardHeader>
        <CardContent>
          {hasModels ? (
            <div className="h-[260px] w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={data.salesByModel} margin={{ top: 8, right: 16, left: 0, bottom: 4 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                  <XAxis
                    dataKey="name"
                    tick={{ fontSize: 11, fill: "#64748b" }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <YAxis
                    allowDecimals={false}
                    tick={{ fontSize: 11, fill: "#64748b" }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <Tooltip
                    formatter={(value: number, name: string) => [
                      name === "units" ? `${value} livré(s)` : formatMAD(value),
                      name === "units" ? "Volume" : "CA",
                    ]}
                    contentStyle={{ borderRadius: 10, border: "1px solid #e2e8f0", fontSize: 12 }}
                  />
                  <Bar dataKey="units" fill="#0b192c" radius={[6, 6, 0, 0]} maxBarSize={42} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          ) : (
            <EmptyChart label="Les ventes apparaîtront dès la confirmation de livraison." />
          )}
        </CardContent>
      </Card>
    </div>
  );
}
