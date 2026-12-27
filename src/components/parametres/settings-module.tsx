"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import {
  AlertTriangle,
  Building2,
  Eye,
  EyeOff,
  KeyRound,
  RotateCcw,
  Shield,
  Target,
  Users,
} from "lucide-react";
import { toast } from "sonner";
import {
  changePasswordAction,
  resetDealershipDataAction,
  updateDealershipSettingsAction,
  updateMemberRoleAction,
  upsertSalesTargetAction,
} from "@/actions/settings";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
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
  const [resetDialogOpen, setResetDialogOpen] = useState(false);
  const [resetConfirmation, setResetConfirmation] = useState("");
  const [resetting, setResetting] = useState(false);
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

  const [passwordForm, setPasswordForm] = useState({
    currentPassword: "",
    newPassword: "",
    confirmPassword: "",
  });
  const [changingPassword, setChangingPassword] = useState(false);
  const [showPasswords, setShowPasswords] = useState(false);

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

  const handleResetAllData = async () => {
    setResetting(true);
    try {
      const res = await resetDealershipDataAction(resetConfirmation);
      if (!res.success) {
        toast.error(res.error ?? "Erreur lors de la réinitialisation");
        return;
      }
      toast.success("Toutes les données ont été réinitialisées");
      setResetDialogOpen(false);
      setResetConfirmation("");
      router.refresh();
    } finally {
      setResetting(false);
    }
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (passwordForm.newPassword.length < 8) {
      toast.error("Le nouveau mot de passe doit contenir au moins 8 caractères.");
      return;
    }
    if (passwordForm.newPassword !== passwordForm.confirmPassword) {
      toast.error("Les nouveaux mots de passe ne correspondent pas.");
      return;
    }
    setChangingPassword(true);
    try {
      const res = await changePasswordAction(passwordForm);
      if (!res.success) {
        toast.error(res.error ?? "Impossible de modifier le mot de passe.");
        return;
      }
      toast.success("Mot de passe modifié avec succès");
      setPasswordForm({
        currentPassword: "",
        newPassword: "",
        confirmPassword: "",
      });
    } finally {
      setChangingPassword(false);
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
          <TabsTrigger value="security">
            <KeyRound className="h-3.5 w-3.5" />
            Sécurité
          </TabsTrigger>
          {canManageTargets && (
            <TabsTrigger value="audit">
              <Shield className="h-3.5 w-3.5" />
              Journal d&apos;audit
            </TabsTrigger>
          )}
        </TabsList>

        <TabsContent value="dealership" className="space-y-4">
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

          {isAdmin && (
            <Card className="border-red-200 bg-red-50/40">
              <CardHeader>
                <CardTitle className="flex items-center gap-2 text-red-700">
                  <AlertTriangle className="h-4 w-4" />
                  Zone de danger — Réinitialisation des données
                </CardTitle>
                <CardDescription className="text-red-700/80">
                  Supprime définitivement toutes les données métier de la concession (clients,
                  prospects, véhicules, devis, commandes, paiements, rendez-vous, essais, relances,
                  documents et objectifs) pour repartir de zéro. Les paramètres de la concession et
                  les comptes de l&apos;équipe sont conservés.
                </CardDescription>
              </CardHeader>
              <CardContent className="flex justify-end">
                <AlertDialog
                  open={resetDialogOpen}
                  onOpenChange={(open) => {
                    setResetDialogOpen(open);
                    if (!open) setResetConfirmation("");
                  }}
                >
                  <AlertDialogTrigger asChild>
                    <Button type="button" variant="destructive">
                      <RotateCcw className="h-4 w-4" />
                      Réinitialiser toutes les données
                    </Button>
                  </AlertDialogTrigger>
                  <AlertDialogContent>
                    <AlertDialogHeader>
                      <AlertDialogTitle className="flex items-center gap-2 text-red-700">
                        <AlertTriangle className="h-4 w-4" />
                        Confirmer la réinitialisation complète
                      </AlertDialogTitle>
                      <AlertDialogDescription>
                        Cette action est irréversible. Toutes les données commerciales et fichiers
                        associés de <strong>{dealership.name}</strong> seront supprimés.
                      </AlertDialogDescription>
                    </AlertDialogHeader>
                    <div className="space-y-2 py-1">
                      <Label htmlFor="reset-confirm-input" className="text-xs text-slate-700">
                        Saisissez <span className="font-semibold text-red-700">RÉINITIALISER</span>{" "}
                        pour confirmer :
                      </Label>
                      <Input
                        id="reset-confirm-input"
                        value={resetConfirmation}
                        onChange={(e) => setResetConfirmation(e.target.value)}
                        placeholder="RÉINITIALISER"
                        autoComplete="off"
                      />
                    </div>
                    <AlertDialogFooter>
                      <AlertDialogCancel disabled={resetting}>Annuler</AlertDialogCancel>
                      <AlertDialogAction
                        disabled={
                          resetting ||
                          !["RÉINITIALISER", "REINITIALISER", "RESET"].includes(
                            resetConfirmation.trim().toUpperCase()
                          )
                        }
                        onClick={(e) => {
                          e.preventDefault();
                          void handleResetAllData();
                        }}
                        className="bg-red-600 text-white hover:bg-red-700"
                      >
                        {resetting ? "Réinitialisation..." : "Tout supprimer"}
                      </AlertDialogAction>
                    </AlertDialogFooter>
                  </AlertDialogContent>
                </AlertDialog>
              </CardContent>
            </Card>
          )}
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

        <TabsContent value="security">
          <Card className="max-w-xl">
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <KeyRound className="h-4 w-4 text-[#1d4ed8]" />
                Modifier le mot de passe
              </CardTitle>
              <CardDescription>
                Saisissez votre mot de passe actuel puis choisissez un nouveau mot de passe
                d&apos;au moins 8 caractères.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <form onSubmit={handleChangePassword} className="space-y-4">
                <div className="space-y-1">
                  <Label htmlFor="current-password">Mot de passe actuel</Label>
                  <div className="relative">
                    <Input
                      id="current-password"
                      type={showPasswords ? "text" : "password"}
                      autoComplete="current-password"
                      required
                      value={passwordForm.currentPassword}
                      onChange={(e) =>
                        setPasswordForm({ ...passwordForm, currentPassword: e.target.value })
                      }
                      className="pr-10"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPasswords((v) => !v)}
                      className="absolute right-2.5 top-2.5 text-slate-400 hover:text-slate-600 cursor-pointer"
                      aria-label={
                        showPasswords
                          ? "Masquer les mots de passe"
                          : "Afficher les mots de passe"
                      }
                    >
                      {showPasswords ? (
                        <EyeOff className="h-4 w-4" />
                      ) : (
                        <Eye className="h-4 w-4" />
                      )}
                    </button>
                  </div>
                </div>

                <div className="space-y-1">
                  <Label htmlFor="new-password">Nouveau mot de passe</Label>
                  <Input
                    id="new-password"
                    type={showPasswords ? "text" : "password"}
                    autoComplete="new-password"
                    required
                    minLength={8}
                    value={passwordForm.newPassword}
                    onChange={(e) =>
                      setPasswordForm({ ...passwordForm, newPassword: e.target.value })
                    }
                    placeholder="Minimum 8 caractères"
                  />
                </div>

                <div className="space-y-1">
                  <Label htmlFor="confirm-password">Confirmer le nouveau mot de passe</Label>
                  <Input
                    id="confirm-password"
                    type={showPasswords ? "text" : "password"}
                    autoComplete="new-password"
                    required
                    minLength={8}
                    value={passwordForm.confirmPassword}
                    onChange={(e) =>
                      setPasswordForm({ ...passwordForm, confirmPassword: e.target.value })
                    }
                  />
                </div>

                <div className="flex justify-end pt-1">
                  <Button type="submit" variant="navy" disabled={changingPassword}>
                    {changingPassword ? "Modification..." : "Mettre à jour le mot de passe"}
                  </Button>
                </div>
              </form>
            </CardContent>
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
