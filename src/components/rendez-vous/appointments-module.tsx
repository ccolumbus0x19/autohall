"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import {
  addDays,
  eachDayOfInterval,
  endOfMonth,
  endOfWeek,
  format,
  isSameDay,
  isSameMonth,
  startOfMonth,
  startOfWeek,
} from "date-fns";
import { fr } from "date-fns/locale";
import {
  CalendarDays,
  CarFront,
  ChevronLeft,
  ChevronRight,
  Plus,
  ShieldCheck,
} from "lucide-react";
import { toast } from "sonner";
import {
  createAppointmentAction,
  createTestDriveAction,
  updateAppointmentStatusAction,
  updateTestDriveAction,
} from "@/actions/appointments";
import {
  APPOINTMENT_STATUS_COLORS,
  APPOINTMENT_STATUS_LABELS,
  APPOINTMENT_TYPE_LABELS,
  LICENSE_STATUS_LABELS,
  TEST_DRIVE_STATUS_LABELS,
} from "@/lib/constants";
import { formatDateTimeFR, formatTimeFR } from "@/lib/domain/formatters";
import { cn } from "@/lib/utils";
import { PageHeader } from "@/components/layout/page-header";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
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
import { Textarea } from "@/components/ui/textarea";
import type {
  Appointment,
  AppointmentStatus,
  AppointmentType,
  Customer,
  LicenseVerificationStatus,
  TestDrive,
  TestDriveStatus,
  Vehicle,
} from "@/types/database";

export function AppointmentsModule({
  appointments,
  testDrives,
  customers,
  vehicles,
}: {
  appointments: Appointment[];
  testDrives: TestDrive[];
  customers: Pick<Customer, "id" | "full_name" | "phone">[];
  vehicles: Pick<Vehicle, "id" | "brand" | "model" | "version">[];
}) {
  const router = useRouter();
  const [currentMonth, setCurrentMonth] = useState(new Date());
  const [selectedDay, setSelectedDay] = useState<Date>(new Date());
  const [aptDialog, setAptDialog] = useState(false);
  const [tdDialog, setTdDialog] = useState(false);
  const [saving, setSaving] = useState(false);

  const [aptForm, setAptForm] = useState({
    customer_id: "",
    vehicle_id: "",
    type: "vehicle_presentation" as AppointmentType,
    title: "",
    starts_at: "",
    ends_at: "",
    location: "Showroom principal",
    notes: "",
  });

  const [tdForm, setTdForm] = useState({
    customer_id: "",
    vehicle_id: "",
    starts_at: "",
    ends_at: "",
    driving_license_status: "pending" as LicenseVerificationStatus,
    driving_license_number: "",
    comments: "",
  });

  const calendarDays = useMemo(() => {
    const start = startOfWeek(startOfMonth(currentMonth), { weekStartsOn: 1 });
    const end = endOfWeek(endOfMonth(currentMonth), { weekStartsOn: 1 });
    return eachDayOfInterval({ start, end });
  }, [currentMonth]);

  const dayAppointments = useMemo(
    () =>
      appointments
        .filter((a) => isSameDay(new Date(a.starts_at), selectedDay))
        .sort((a, b) => new Date(a.starts_at).getTime() - new Date(b.starts_at).getTime()),
    [appointments, selectedDay]
  );

  const handleCreateApt = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const startIso = new Date(aptForm.starts_at).toISOString();
      const endIso = aptForm.ends_at
        ? new Date(aptForm.ends_at).toISOString()
        : addDays(new Date(aptForm.starts_at), 0).toISOString();
      const res = await createAppointmentAction({
        ...aptForm,
        starts_at: startIso,
        ends_at: endIso,
      });
      if (!res.success) {
        toast.error(res.error ?? "Impossible de créer le rendez-vous");
        return;
      }
      toast.success("Rendez-vous planifié");
      setAptDialog(false);
      router.refresh();
    } finally {
      setSaving(false);
    }
  };

  const handleCreateTd = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await createTestDriveAction({
        ...tdForm,
        starts_at: new Date(tdForm.starts_at).toISOString(),
        ends_at: new Date(tdForm.ends_at).toISOString(),
      });
      if (!res.success) {
        toast.error(res.error ?? "Conflit ou données invalides");
        return;
      }
      toast.success("Essai routier réservé");
      setTdDialog(false);
      router.refresh();
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-5">
      <PageHeader
        title="Rendez-vous & Essais routiers"
        description="Calendrier interactif, agenda quotidien et prévention automatique des conflits véhicules."
        actions={
          <>
            <Button variant="outline" size="sm" onClick={() => setTdDialog(true)}>
              <CarFront className="h-4 w-4" />
              Réserver un essai
            </Button>
            <Button variant="navy" size="sm" onClick={() => setAptDialog(true)}>
              <Plus className="h-4 w-4" />
              Nouveau RDV
            </Button>
          </>
        }
      />

      <Tabs defaultValue="calendar">
        <TabsList>
          <TabsTrigger value="calendar">
            <CalendarDays className="h-3.5 w-3.5" />
            Calendrier & Agenda
          </TabsTrigger>
          <TabsTrigger value="testdrives">
            <CarFront className="h-3.5 w-3.5" />
            Essais routiers ({testDrives.length})
          </TabsTrigger>
        </TabsList>

        <TabsContent value="calendar" className="grid gap-5 lg:grid-cols-12">
          <Card className="lg:col-span-8 p-4">
            <div className="mb-4 flex items-center justify-between">
              <h2 className="text-base font-semibold capitalize text-[#0b192c]">
                {format(currentMonth, "MMMM yyyy", { locale: fr })}
              </h2>
              <div className="flex gap-1">
                <Button
                  variant="outline"
                  size="icon-sm"
                  onClick={() =>
                    setCurrentMonth(
                      new Date(currentMonth.getFullYear(), currentMonth.getMonth() - 1, 1)
                    )
                  }
                >
                  <ChevronLeft className="h-4 w-4" />
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    const today = new Date();
                    setCurrentMonth(today);
                    setSelectedDay(today);
                  }}
                >
                  Aujourd&apos;hui
                </Button>
                <Button
                  variant="outline"
                  size="icon-sm"
                  onClick={() =>
                    setCurrentMonth(
                      new Date(currentMonth.getFullYear(), currentMonth.getMonth() + 1, 1)
                    )
                  }
                >
                  <ChevronRight className="h-4 w-4" />
                </Button>
              </div>
            </div>

            <div className="grid grid-cols-7 gap-1 text-center text-[11px] font-semibold uppercase text-slate-400 mb-1.5">
              {["Lun", "Mar", "Mer", "Jeu", "Ven", "Sam", "Dim"].map((d) => (
                <div key={d} className="py-1">
                  {d}
                </div>
              ))}
            </div>

            <div className="grid grid-cols-7 gap-1">
              {calendarDays.map((day) => {
                const count = appointments.filter((a) =>
                  isSameDay(new Date(a.starts_at), day)
                ).length;
                const isSelected = isSameDay(day, selectedDay);
                const isToday = isSameDay(day, new Date());
                return (
                  <button
                    key={day.toISOString()}
                    type="button"
                    onClick={() => setSelectedDay(day)}
                    className={cn(
                      "flex min-h-[70px] flex-col items-start rounded-lg border p-2 text-left transition-colors cursor-pointer",
                      isSelected
                        ? "border-[#1d4ed8] bg-blue-50"
                        : "border-slate-100 hover:bg-slate-50",
                      !isSameMonth(day, currentMonth) && "opacity-40"
                    )}
                  >
                    <span
                      className={cn(
                        "inline-flex h-6 w-6 items-center justify-center rounded-full text-xs font-medium",
                        isToday && "bg-[#0b192c] text-white"
                      )}
                    >
                      {format(day, "d")}
                    </span>
                    {count > 0 && (
                      <span className="mt-auto inline-flex items-center rounded-full bg-[#1d4ed8]/10 px-2 py-0.5 text-[10px] font-semibold text-[#1d4ed8]">
                        {count} RDV
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          </Card>

          <Card className="lg:col-span-4">
            <CardContent className="p-5">
              <h3 className="text-sm font-semibold text-[#0b192c] capitalize">
                Agenda – {format(selectedDay, "EEEE dd MMMM", { locale: fr })}
              </h3>
              <p className="text-xs text-slate-500 mb-4">
                {dayAppointments.length} rendez-vous prévu(s)
              </p>

              {dayAppointments.length === 0 ? (
                <p className="py-10 text-center text-xs text-slate-400">
                  Aucun rendez-vous sur cette journée.
                </p>
              ) : (
                <div className="space-y-3">
                  {dayAppointments.map((apt) => (
                    <div
                      key={apt.id}
                      className="rounded-lg border border-slate-200 p-3 space-y-2"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <p className="text-xs font-semibold text-[#1d4ed8] tabular-nums">
                            {formatTimeFR(apt.starts_at)} – {formatTimeFR(apt.ends_at)}
                          </p>
                          <p className="text-sm font-semibold text-[#0b192c]">{apt.title}</p>
                        </div>
                        <span
                          className={cn(
                            "rounded-full border px-2 py-0.5 text-[10px] font-medium",
                            APPOINTMENT_STATUS_COLORS[apt.status]
                          )}
                        >
                          {APPOINTMENT_STATUS_LABELS[apt.status]}
                        </span>
                      </div>
                      <p className="text-xs text-slate-500">
                        {apt.customer?.full_name ?? "Client"} ·{" "}
                        {APPOINTMENT_TYPE_LABELS[apt.type]}
                      </p>
                      <Select
                        value={apt.status}
                        onValueChange={async (val) => {
                          const res = await updateAppointmentStatusAction(
                            apt.id,
                            val as AppointmentStatus
                          );
                          if (!res.success) {
                            toast.error(res.error ?? "Erreur");
                            return;
                          }
                          toast.success("Statut mis à jour");
                          router.refresh();
                        }}
                      >
                        <SelectTrigger className="h-7 text-xs">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          {Object.entries(APPOINTMENT_STATUS_LABELS).map(([k, l]) => (
                            <SelectItem key={k} value={k}>
                              {l}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="testdrives">
          <Card className="overflow-hidden">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Client</TableHead>
                  <TableHead>Véhicule</TableHead>
                  <TableHead>Créneau</TableHead>
                  <TableHead>Permis de conduire</TableHead>
                  <TableHead>Statut</TableHead>
                  <TableHead>Feedback</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {testDrives.length === 0 ? (
                  <TableRow>
                    <TableCell colSpan={6} className="py-10 text-center text-xs text-slate-400">
                      Aucun essai routier enregistré.
                    </TableCell>
                  </TableRow>
                ) : (
                  testDrives.map((td) => (
                    <TableRow key={td.id}>
                      <TableCell className="font-medium">
                        {td.customer?.full_name ?? "Client"}
                      </TableCell>
                      <TableCell>
                        {td.vehicle ? `${td.vehicle.brand} ${td.vehicle.model}` : "—"}
                      </TableCell>
                      <TableCell className="tabular-nums text-xs">
                        {formatDateTimeFR(td.starts_at)}
                      </TableCell>
                      <TableCell>
                        <Select
                          value={td.driving_license_status}
                          onValueChange={async (val) => {
                            await updateTestDriveAction(td.id, {
                              driving_license_status: val,
                            });
                            toast.success("Vérification permis mise à jour");
                            router.refresh();
                          }}
                        >
                          <SelectTrigger className="h-7 w-36 text-xs">
                            <ShieldCheck className="h-3.5 w-3.5 text-slate-400 mr-1" />
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            {Object.entries(LICENSE_STATUS_LABELS).map(([k, l]) => (
                              <SelectItem key={k} value={k}>
                                {l}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      </TableCell>
                      <TableCell>
                        <Select
                          value={td.status}
                          onValueChange={async (val) => {
                            await updateTestDriveAction(td.id, { status: val as TestDriveStatus });
                            toast.success("Statut essai mis à jour");
                            router.refresh();
                          }}
                        >
                          <SelectTrigger className="h-7 w-32 text-xs">
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            {Object.entries(TEST_DRIVE_STATUS_LABELS).map(([k, l]) => (
                              <SelectItem key={k} value={k}>
                                {l}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      </TableCell>
                      <TableCell className="text-xs text-slate-500 max-w-xs truncate">
                        {td.customer_feedback || td.comments || (
                          <Badge variant="outline">À renseigner</Badge>
                        )}
                      </TableCell>
                    </TableRow>
                  ))
                )}
              </TableBody>
            </Table>
          </Card>
        </TabsContent>
      </Tabs>

      {/* Modal RDV */}
      <Dialog open={aptDialog} onOpenChange={setAptDialog}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>Planifier un rendez-vous</DialogTitle>
            <DialogDescription>
              Les conflits horaires sont détectés automatiquement pour les essais et livraisons.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleCreateApt} className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1 sm:col-span-2">
              <Label>Titre *</Label>
              <Input
                required
                value={aptForm.title}
                onChange={(e) => setAptForm({ ...aptForm, title: e.target.value })}
                placeholder="Ex : Présentation SUV / Remise des clés"
              />
            </div>
            <div className="space-y-1 sm:col-span-2">
              <Label>Client *</Label>
              <Select
                value={aptForm.customer_id}
                onValueChange={(v) => setAptForm({ ...aptForm, customer_id: v })}
              >
                <SelectTrigger>
                  <SelectValue placeholder="Sélectionner un client..." />
                </SelectTrigger>
                <SelectContent>
                  {customers.map((c) => (
                    <SelectItem key={c.id} value={c.id}>
                      {c.full_name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1">
              <Label>Type</Label>
              <Select
                value={aptForm.type}
                onValueChange={(v) => setAptForm({ ...aptForm, type: v as AppointmentType })}
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {Object.entries(APPOINTMENT_TYPE_LABELS).map(([k, l]) => (
                    <SelectItem key={k} value={k}>
                      {l}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1">
              <Label>Véhicule</Label>
              <Select
                value={aptForm.vehicle_id || "none"}
                onValueChange={(v) =>
                  setAptForm({ ...aptForm, vehicle_id: v === "none" ? "" : v })
                }
              >
                <SelectTrigger>
                  <SelectValue placeholder="Optionnel" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="none">Aucun</SelectItem>
                  {vehicles.map((v) => (
                    <SelectItem key={v.id} value={v.id}>
                      {v.brand} {v.model}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1">
              <Label>Début *</Label>
              <Input
                type="datetime-local"
                required
                value={aptForm.starts_at}
                onChange={(e) => setAptForm({ ...aptForm, starts_at: e.target.value })}
              />
            </div>
            <div className="space-y-1">
              <Label>Fin *</Label>
              <Input
                type="datetime-local"
                required
                value={aptForm.ends_at}
                onChange={(e) => setAptForm({ ...aptForm, ends_at: e.target.value })}
              />
            </div>
            <div className="space-y-1 sm:col-span-2">
              <Label>Notes</Label>
              <Textarea
                value={aptForm.notes}
                onChange={(e) => setAptForm({ ...aptForm, notes: e.target.value })}
              />
            </div>
            <DialogFooter className="sm:col-span-2">
              <Button type="button" variant="outline" onClick={() => setAptDialog(false)}>
                Annuler
              </Button>
              <Button type="submit" variant="navy" disabled={saving}>
                {saving ? "Planification..." : "Enregistrer"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Modal Essai routier */}
      <Dialog open={tdDialog} onOpenChange={setTdDialog}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>Réserver un essai routier</DialogTitle>
            <DialogDescription>
              Vérification de disponibilité du véhicule garantie en base de données.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleCreateTd} className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1 sm:col-span-2">
              <Label>Client *</Label>
              <Select
                value={tdForm.customer_id}
                onValueChange={(v) => setTdForm({ ...tdForm, customer_id: v })}
              >
                <SelectTrigger>
                  <SelectValue placeholder="Sélectionner..." />
                </SelectTrigger>
                <SelectContent>
                  {customers.map((c) => (
                    <SelectItem key={c.id} value={c.id}>
                      {c.full_name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1 sm:col-span-2">
              <Label>Véhicule d&apos;essai *</Label>
              <Select
                value={tdForm.vehicle_id}
                onValueChange={(v) => setTdForm({ ...tdForm, vehicle_id: v })}
              >
                <SelectTrigger>
                  <SelectValue placeholder="Sélectionner un véhicule..." />
                </SelectTrigger>
                <SelectContent>
                  {vehicles.map((v) => (
                    <SelectItem key={v.id} value={v.id}>
                      {v.brand} {v.model} – {v.version}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1">
              <Label>Début *</Label>
              <Input
                type="datetime-local"
                required
                value={tdForm.starts_at}
                onChange={(e) => setTdForm({ ...tdForm, starts_at: e.target.value })}
              />
            </div>
            <div className="space-y-1">
              <Label>Fin *</Label>
              <Input
                type="datetime-local"
                required
                value={tdForm.ends_at}
                onChange={(e) => setTdForm({ ...tdForm, ends_at: e.target.value })}
              />
            </div>
            <div className="space-y-1">
              <Label>Vérification permis</Label>
              <Select
                value={tdForm.driving_license_status}
                onValueChange={(v) =>
                  setTdForm({
                    ...tdForm,
                    driving_license_status: v as LicenseVerificationStatus,
                  })
                }
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {Object.entries(LICENSE_STATUS_LABELS).map(([k, l]) => (
                    <SelectItem key={k} value={k}>
                      {l}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1">
              <Label>N° permis</Label>
              <Input
                value={tdForm.driving_license_number}
                onChange={(e) =>
                  setTdForm({ ...tdForm, driving_license_number: e.target.value })
                }
              />
            </div>
            <div className="space-y-1 sm:col-span-2">
              <Label>Commentaires</Label>
              <Textarea
                value={tdForm.comments}
                onChange={(e) => setTdForm({ ...tdForm, comments: e.target.value })}
              />
            </div>
            <DialogFooter className="sm:col-span-2">
              <Button type="button" variant="outline" onClick={() => setTdDialog(false)}>
                Annuler
              </Button>
              <Button type="submit" variant="navy" disabled={saving}>
                {saving ? "Réservation..." : "Confirmer l'essai"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
