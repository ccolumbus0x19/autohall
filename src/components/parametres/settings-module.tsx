"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Building2, Shield, Target, Users } from "lucide-react";
import { toast } from "sonner";
import {
  updateDealershipSettingsAction,
  updateMemberRoleAction,
  upsertSalesTargetAction,
} from "@/actions/settings";
import { ROLE_LABELS } from "@/lib/constants";
import { formatDateTimeFR, formatMAD } from "@/lib/domain/formatters";
import { PageHeader } from "@/components/layout/page-header";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import type {
  AuditLog,
  Dealership,
  DealershipMember,
  SalesTarget,
  UserRole,
} from "@/types/database";

export function SettingsModule({
  dealership,
  role,
  members,
  targets,
  auditLogs,
}: {
  dealership: Dealership;
  role: UserRole;
  members: DealershipMember[];
  targets: SalesTarget[];
  auditLogs: AuditLog[];
}) {
  const router = useRouter();
  const isAdmin = role === "admin";
  const canManageTargets = role === "admin" || role === "sales_manager";

  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState({
    name: dealership.name,
    city: dealership.city,
    address: dealership.address ?? "",
    phone: dealership.phone ?? "",
    email: dealership.email ?? "",
    tax_id: dealership.tax_id ?? "",
    rc_number: dealership.rc_number ?? "",
    default_vat_rate: String(dealership.default_vat_rate ?? 20),
  });

  const [targetForm, setTargetForm] = useState({
    period_month: `${new Date().toISOString().slice(0, 7)}-01`,
    target_units: "15",
    target_revenue: "3500000",
  });

  const handleSaveDealership = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await updateDealershipSettingsAction({
        ...form,
        default_vat_rate: Number(form.default_vat_rate || 20),
      });
      if (!res.success) {
        toast.error(res.error ?? "Erreur");
        return;
      }
      toast.success("Paramètres de la concession enregistrés");
      router.refresh();
    } finally {
      setSaving(false);
    }
  };

  const handleSaveTarget = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await upsertSalesTargetAction({
        user_id: null,
        period_month: targetForm.period_month,
        target_units: Number(targetForm.target_units),
        target_revenue: Number(targetForm.target_revenue),
      });
      if (!res.success) {
        toast.error(res.error ?? "Erreur");
        return;
      }
      toast.success("Objectif mensuel mis à jour");
      router.refresh();
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-5">
      <PageHeader
        title="Paramètres & Administration"
        description="Configuration de la concession, gestion des rôles RBAC, objectifs mensuels et journal d'audit."
      />

      <Tabs defaultValue="dealership">
        <TabsList>
          <TabsTrigger value="dealership">
            <Building2 className="h-3.5 w-3.5" />
            Concession
          </TabsTrigger>
          <TabsTrigger value="team">
            <Users className="h-3.5 w-3.5" />
            Équipe & Rôles ({members.length})
          </TabsTrigger>
          <TabsTrigger value="targets">
            <Target className="h-3.5 w-3.5" />
            Objectifs mensuels
          </TabsTrigger>
          {canManageTargets && (
            <TabsTrigger value="audit">
              <Shield className="h-3.5 w-3.5" />
              Journal d&apos;audit
            </TabsTrigger>
          )}
        </TabsList>

        <TabsContent value="dealership">
          <Card>
            <CardHeader>
              <CardTitle>Informations de la concession</CardTitle>
              <CardDescription>
                Ces informations apparaissent automatiquement sur les devis PDF générés.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <form onSubmit={handleSaveDealership} className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-1 sm:col-span-2">
                  <Label>Nom de la concession</Label>
                  <Input
                    disabled={!isAdmin}
                    value={form.name}
                    onChange={(e) => setForm({ ...form, name: e.target.value })}
                  />
                </div>
                <div className="space-y-1">
                  <Label>Ville</Label>
                  <Input
                    disabled={!isAdmin}
                    value={form.city}
                    onChange={(e) => setForm({ ...form, city: e.target.value })}
                  />
                </div>
                <div className="space-y-1">
                  <Label>Téléphone</Label>
                  <Input
                    disabled={!isAdmin}
                    value={form.phone}
                    onChange={(e) => setForm({ ...form, phone: e.target.value })}
                  />
                </div>
                <div className="space-y-1">
                  <Label>E-mail</Label>
                  <Input
                    disabled={!isAdmin}
                    type="email"
                    value={form.email}
                    onChange={(e) => setForm({ ...form, email: e.target.value })}
                  />
                </div>
                <div className="space-y-1">
                  <Label>TVA par défaut (%)</Label>
                  <Input
                    disabled={!isAdmin}
                    type="number"
                    value={form.default_vat_rate}
                    onChange={(e) => setForm({ ...form, default_vat_rate: e.target.value })}
                  />
                </div>
                <div className="space-y-1">
                  <Label>ICE / Identifiant fiscal</Label>
                  <Input
                    disabled={!isAdmin}
                    value={form.tax_id}
                    onChange={(e) => setForm({ ...form, tax_id: e.target.value })}
                  />
                </div>
                <div className="space-y-1">
                  <Label>Registre de Commerce (RC)</Label>
                  <Input
                    disabled={!isAdmin}
                    value={form.rc_number}
                    onChange={(e) => setForm({ ...form, rc_number: e.target.value })}
                  />
                </div>
                <div className="space-y-1 sm:col-span-2">
                  <Label>Adresse</Label>
                  <Input
                    disabled={!isAdmin}
                    value={form.address}
                    onChange={(e) => setForm({ ...form, address: e.target.value })}
                  />
                </div>
                {isAdmin && (
                  <div className="sm:col-span-2 flex justify-end">
                    <Button type="submit" variant="navy" disabled={saving}>
                      Enregistrer
                    </Button>
                  </div>
                )}
              </form>
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="team">
          <Card className="overflow-hidden">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Collaborateur</TableHead>
                  <TableHead>E-mail</TableHead>
                  <TableHead>Rôle</TableHead>
                  <TableHead>Statut</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {members.map((m) => (
                  <TableRow key={m.id}>
                    <TableCell className="font-medium">
                      {m.profile?.full_name ?? "Utilisateur"}
                    </TableCell>
                    <TableCell className="text-xs text-slate-500">
                      {m.profile?.email ?? "—"}
                    </TableCell>
                    <TableCell>
                      {isAdmin ? (
                        <Select
                          value={m.role}
                          onValueChange={async (val) => {
                            const res = await updateMemberRoleAction(
                              m.id,
                              val as UserRole,
                              m.is_active
                            );
                            if (!res.success) {
                              toast.error(res.error ?? "Erreur");
                              return;
                            }
                            toast.success("Rôle mis à jour");
                            router.refresh();
                          }}
                        >
                          <SelectTrigger className="h-8 w-44 text-xs">
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            {Object.entries(ROLE_LABELS).map(([k, l]) => (
                              <SelectItem key={k} value={k}>
                                {l}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      ) : (
                        <Badge variant="outline">{ROLE_LABELS[m.role]}</Badge>
                      )}
                    </TableCell>
                    <TableCell>
                      <Badge variant={m.is_active ? "success" : "secondary"}>
                        {m.is_active ? "Actif" : "Inactif"}
                      </Badge>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </Card>
        </TabsContent>

        <TabsContent value="targets" className="space-y-4">
          {canManageTargets && (
            <Card>
              <CardHeader>
                <CardTitle>Définir un objectif mensuel (Concession)</CardTitle>
              </CardHeader>
              <CardContent>
                <form onSubmit={handleSaveTarget} className="grid gap-3 sm:grid-cols-4 items-end">
                  <div className="space-y-1">
                    <Label>Mois (1er jour)</Label>
                    <Input
                      type="date"
                      value={targetForm.period_month}
                      onChange={(e) =>
                        setTargetForm({ ...targetForm, period_month: e.target.value })
                      }
                    />
                  </div>
                  <div className="space-y-1">
                    <Label>Objectif unités</Label>
                    <Input
                      type="number"
                      min={0}
                      value={targetForm.target_units}
                      onChange={(e) =>
                        setTargetForm({ ...targetForm, target_units: e.target.value })
                      }
                    />
                  </div>
                  <div className="space-y-1">
                    <Label>Objectif CA (MAD)</Label>
                    <Input
                      type="number"
                      min={0}
                      value={targetForm.target_revenue}
                      onChange={(e) =>
                        setTargetForm({ ...targetForm, target_revenue: e.target.value })
                      }
                    />
                  </div>
                  <Button type="submit" variant="navy" disabled={saving}>
                    Enregistrer
                  </Button>
                </form>
              </CardContent>
            </Card>
          )}
          <Card className="overflow-hidden">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Mois</TableHead>
                  <TableHead>Objectif unités</TableHead>
                  <TableHead>Objectif CA (MAD)</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {targets.length === 0 ? (
                  <TableRow>
                    <TableCell colSpan={3} className="py-8 text-center text-xs text-slate-400">
                      Aucun objectif défini.
                    </TableCell>
                  </TableRow>
                ) : (
                  targets.map((t) => (
                    <TableRow key={t.id}>
                      <TableCell className="font-medium tabular-nums">
                        {t.period_month.slice(0, 7)}
                      </TableCell>
                      <TableCell className="tabular-nums">{t.target_units} véhicule(s)</TableCell>
                      <TableCell className="font-semibold tabular-nums">
                        {formatMAD(t.target_revenue)}
                      </TableCell>
                    </TableRow>
                  ))
                )}
              </TableBody>
            </Table>
          </Card>
        </TabsContent>

        {canManageTargets && (
          <TabsContent value="audit">
            <Card className="overflow-hidden">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Date</TableHead>
                    <TableHead>Action</TableHead>
                    <TableHead>Entité</TableHead>
                    <TableHead>Acteur</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {auditLogs.length === 0 ? (
                    <TableRow>
                      <TableCell colSpan={4} className="py-8 text-center text-xs text-slate-400">
                        Aucune entrée dans le journal d&apos;audit.
                      </TableCell>
                    </TableRow>
                  ) : (
                    auditLogs.map((log) => (
                      <TableRow key={log.id}>
                        <TableCell className="text-xs tabular-nums text-slate-500">
                          {formatDateTimeFR(log.created_at)}
                        </TableCell>
                        <TableCell>
                          <Badge variant="outline">{log.action}</Badge>
                        </TableCell>
                        <TableCell className="text-xs text-slate-600">{log.entity_type}</TableCell>
                        <TableCell className="text-xs">
                          {log.actor?.full_name ?? log.actor?.email ?? "Système"}
                        </TableCell>
                      </TableRow>
                    ))
                  )}
                </TableBody>
              </Table>
            </Card>
          </TabsContent>
        )}
      </Tabs>
    </div>
  );
}
