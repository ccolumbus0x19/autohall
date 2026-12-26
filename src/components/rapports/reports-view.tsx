"use client";

import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  Line,
  ComposedChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { FileSpreadsheet, FileText } from "lucide-react";
import type { ReportsAnalytics } from "@/lib/queries/reports";
import { formatMAD } from "@/lib/domain/formatters";
import { PageHeader } from "@/components/layout/page-header";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";

export function ReportsView({ data }: { data: ReportsAnalytics }) {
  const kpis = [
    { label: "Ventes finalisées (livrées)", value: data.deliveredUnits },
    { label: "CA livré total", value: formatMAD(data.deliveredRevenue) },
    { label: "Taux de conversion", value: `${data.conversionRate} %` },
    { label: "Délai moyen de clôture", value: `${data.avgCloseDays} j` },
    { label: "Opportunités perdues", value: data.lostLeads },
    { label: "Réalisation des relances", value: `${data.followUpCompletionRate} %` },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Rapports & Performance"
        description="Toutes les métriques sont calculées en temps réel à partir des enregistrements PostgreSQL."
        actions={
          <>
            <Button asChild variant="outline" size="sm">
              <a href="/api/reports/export?format=xlsx">
                <FileSpreadsheet className="h-4 w-4 text-emerald-600" />
                Exporter Excel
              </a>
            </Button>
            <Button asChild variant="navy" size="sm">
              <a href="/api/reports/export?format=pdf">
                <FileText className="h-4 w-4" />
                Exporter PDF
              </a>
            </Button>
          </>
        }
      />

      {/* KPIs */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">
        {kpis.map((k) => (
          <Card key={k.label} className="p-4">
            <p className="text-xs font-medium text-slate-500">{k.label}</p>
            <p className="mt-2 text-2xl font-bold text-[#0b192c] tabular-nums">{k.value}</p>
          </Card>
        ))}
      </div>

      {/* Graphique ventes mensuelles vs objectifs */}
      <Card>
        <CardHeader>
          <CardTitle>Ventes mensuelles vs objectifs</CardTitle>
          <CardDescription>Sur les 6 derniers mois glissants (MAD)</CardDescription>
        </CardHeader>
        <CardContent>
          <div className="h-[300px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <ComposedChart data={data.salesByMonth}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                <XAxis dataKey="month" tick={{ fontSize: 11, fill: "#64748b" }} />
                <YAxis
                  tick={{ fontSize: 11, fill: "#64748b" }}
                  tickFormatter={(v) => `${Math.round(Number(v) / 1000)}k`}
                />
                <Tooltip formatter={(v: number) => formatMAD(v)} />
                <Legend />
                <Bar
                  dataKey="revenue"
                  name="CA livré (MAD)"
                  fill="#1d4ed8"
                  radius={[6, 6, 0, 0]}
                />
                <Line
                  type="monotone"
                  dataKey="targetRevenue"
                  name="Objectif (MAD)"
                  stroke="#0b192c"
                  strokeWidth={2}
                />
              </ComposedChart>
            </ResponsiveContainer>
          </div>
        </CardContent>
      </Card>

      <div className="grid gap-5 lg:grid-cols-2">
        {/* Ventes par véhicule */}
        <Card className="overflow-hidden">
          <CardHeader>
            <CardTitle>Ventes par modèle</CardTitle>
            <CardDescription>Véhicules livrés et chiffre d&apos;affaires généré</CardDescription>
          </CardHeader>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Véhicule</TableHead>
                <TableHead className="text-right">Unités</TableHead>
                <TableHead className="text-right">CA (MAD)</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {data.salesByVehicle.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={3} className="py-8 text-center text-xs text-slate-400">
                    Aucune vente livrée.
                  </TableCell>
                </TableRow>
              ) : (
                data.salesByVehicle.map((v) => (
                  <TableRow key={v.vehicle}>
                    <TableCell className="font-medium">{v.vehicle}</TableCell>
                    <TableCell className="text-right tabular-nums">{v.units}</TableCell>
                    <TableCell className="text-right font-semibold tabular-nums">
                      {formatMAD(v.revenue)}
                    </TableCell>
                  </TableRow>
                ))
              )}
            </TableBody>
          </Table>
        </Card>

        {/* Performance par commercial */}
        <Card className="overflow-hidden">
          <CardHeader>
            <CardTitle>Performance par commercial</CardTitle>
            <CardDescription>Volumes, conversions et CA livré</CardDescription>
          </CardHeader>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Commercial</TableHead>
                <TableHead className="text-right">Prospects</TableHead>
                <TableHead className="text-right">Conv.</TableHead>
                <TableHead className="text-right">Livrés</TableHead>
                <TableHead className="text-right">CA (MAD)</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {data.salesBySalesperson.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={5} className="py-8 text-center text-xs text-slate-400">
                    Aucune donnée disponible.
                  </TableCell>
                </TableRow>
              ) : (
                data.salesBySalesperson.map((r) => (
                  <TableRow key={r.name}>
                    <TableCell className="font-medium">{r.name}</TableCell>
                    <TableCell className="text-right tabular-nums">{r.leads}</TableCell>
                    <TableCell className="text-right tabular-nums">{r.conversion} %</TableCell>
                    <TableCell className="text-right tabular-nums">{r.units}</TableCell>
                    <TableCell className="text-right font-semibold tabular-nums">
                      {formatMAD(r.revenue)}
                    </TableCell>
                  </TableRow>
                ))
              )}
            </TableBody>
          </Table>
        </Card>
      </div>

      {/* Motifs de perte */}
      <Card>
        <CardHeader>
          <CardTitle>Analyse des opportunités perdues</CardTitle>
          <CardDescription>Répartition par motif saisi</CardDescription>
        </CardHeader>
        <CardContent>
          {data.lostReasons.length === 0 ? (
            <p className="py-6 text-center text-xs text-slate-400">
              Aucune opportunité perdue enregistrée.
            </p>
          ) : (
            <div className="h-[220px] w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={data.lostReasons}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                  <XAxis dataKey="reason" tick={{ fontSize: 11, fill: "#64748b" }} />
                  <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: "#64748b" }} />
                  <Tooltip />
                  <Bar dataKey="count" name="Opportunités" fill="#0b192c" radius={[6, 6, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
