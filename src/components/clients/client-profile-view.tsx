"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowLeft,
  CalendarDays,
  CarFront,
  Download,
  FileSpreadsheet,
  FolderOpen,
  Mail,
  MessageCircle,
  Phone,
  Plus,
  ShoppingCart,
  StickyNote,
  Trash2,
} from "lucide-react";
import { toast } from "sonner";
import {
  addCustomerNoteAction,
  addCustomerVehicleInterestAction,
  removeCustomerVehicleInterestAction,
} from "@/actions/customers";
import {
  APPOINTMENT_STATUS_LABELS,
  APPOINTMENT_TYPE_LABELS,
  CHANNEL_LABELS,
  CUSTOMER_TYPE_LABELS,
  DOCUMENT_CATEGORY_LABELS,
  FOLLOW_UP_STATUS_LABELS,
  LEAD_SOURCE_LABELS,
  LICENSE_STATUS_LABELS,
  ORDER_STATUS_LABELS,
  PRIORITY_LABELS,
  QUOTATION_STATUS_LABELS,
  TEST_DRIVE_STATUS_LABELS,
} from "@/lib/constants";
import {
  buildWhatsAppLink,
  formatDateFR,
  formatDateTimeFR,
  formatFileSize,
  formatMAD,
  formatMoroccanPhone,
} from "@/lib/domain/formatters";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import type {
  Appointment,
  Customer,
  CustomerDocument,
  CustomerNote,
  CustomerVehicleInterest,
  FollowUp,
  LeadActivity,
  Order,
  PriorityLevel,
  Quotation,
  TestDrive,
  Vehicle,
} from "@/types/database";

interface ClientProfileViewProps {
  customer: Customer;
  interests: CustomerVehicleInterest[];
  activities: LeadActivity[];
  appointments: Appointment[];
  testDrives: TestDrive[];
  quotations: Quotation[];
  orders: Order[];
  documents: CustomerDocument[];
  followUps: FollowUp[];
  notes: CustomerNote[];
  catalogVehicles: Vehicle[];
}

export function ClientProfileView({
  customer,
  interests,
  activities,
  appointments,
  testDrives,
  quotations,
  orders,
  documents,
  followUps,
  notes,
  catalogVehicles,
}: ClientProfileViewProps) {
  const router = useRouter();
  const [newNote, setNewNote] = useState("");
  const [savingNote, setSavingNote] = useState(false);
  const [selectedVehicleId, setSelectedVehicleId] = useState("");
  const [interestLevel, setInterestLevel] = useState<PriorityLevel>("medium");

  const handleAddNote = async () => {
    if (!newNote.trim()) return;
    setSavingNote(true);
    try {
      const res = await addCustomerNoteAction(customer.id, newNote);
      if (!res.success) {
        toast.error(res.error ?? "Erreur");
        return;
      }
      setNewNote("");
      toast.success("Note interne ajoutée");
      router.refresh();
    } finally {
      setSavingNote(false);
    }
  };

  const handleAddInterest = async () => {
    if (!selectedVehicleId) return;
    const res = await addCustomerVehicleInterestAction({
      customerId: customer.id,
      vehicleId: selectedVehicleId,
      interestLevel,
    });
    if (!res.success) {
      toast.error(res.error ?? "Erreur");
      return;
    }
    setSelectedVehicleId("");
    toast.success("Véhicule ajouté aux intérêts du client");
    router.refresh();
  };

  const handleRemoveInterest = async (interestId: string) => {
    const res = await removeCustomerVehicleInterestAction(customer.id, interestId);
    if (!res.success) {
      toast.error(res.error ?? "Erreur");
      return;
    }
    toast.success("Intérêt retiré");
    router.refresh();
  };

  return (
    <div className="space-y-6">
      {/* Entête */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <Link
            href="/clients"
            className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-500 hover:text-[#1d4ed8] mb-2"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Retour aux clients
          </Link>
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="text-2xl font-semibold text-[#0b192c]">{customer.full_name}</h1>
            <Badge variant={customer.customer_type === "company" ? "navy" : "secondary"}>
              {CUSTOMER_TYPE_LABELS[customer.customer_type]}
            </Badge>
            <Badge variant="outline">{LEAD_SOURCE_LABELS[customer.source]}</Badge>
          </div>
          <p className="mt-1 text-sm text-slate-500">
            {formatMoroccanPhone(customer.phone)} · {customer.city}
            {customer.email ? ` · ${customer.email}` : ""}
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          <Button asChild variant="outline" size="sm">
            <a href={`tel:${customer.phone_normalized}`}>
              <Phone className="h-4 w-4" />
              Appeler
            </a>
          </Button>
          <Button asChild variant="whatsapp" size="sm">
            <a
              href={buildWhatsAppLink(
                customer.phone,
                `Bonjour ${customer.full_name}, suite à votre demande chez Auto Hall...`
              )}
              target="_blank"
              rel="noopener noreferrer"
            >
              <MessageCircle className="h-4 w-4" />
              WhatsApp
            </a>
          </Button>
          {customer.email && (
            <Button asChild variant="outline" size="sm">
              <a href={`mailto:${customer.email}`}>
                <Mail className="h-4 w-4" />
                E-mail
              </a>
            </Button>
          )}
        </div>
      </div>

      {/* 10 onglets dédiés */}
      <Tabs defaultValue="info" className="w-full">
        <TabsList className="w-full justify-start">
          <TabsTrigger value="info">1. Informations</TabsTrigger>
          <TabsTrigger value="vehicles">2. Véhicules ({interests.length})</TabsTrigger>
          <TabsTrigger value="history">3. Historique ({activities.length})</TabsTrigger>
          <TabsTrigger value="appointments">4. Rendez-vous ({appointments.length})</TabsTrigger>
          <TabsTrigger value="testdrives">5. Essais ({testDrives.length})</TabsTrigger>
          <TabsTrigger value="quotations">6. Devis ({quotations.length})</TabsTrigger>
          <TabsTrigger value="orders">7. Commandes ({orders.length})</TabsTrigger>
          <TabsTrigger value="documents">8. Documents ({documents.length})</TabsTrigger>
          <TabsTrigger value="followups">9. Relances ({followUps.length})</TabsTrigger>
          <TabsTrigger value="notes">10. Notes ({notes.length})</TabsTrigger>
        </TabsList>

        <TabsContent value="info">
          <Card>
            <CardHeader>
              <CardTitle>Informations personnelles & commerciales</CardTitle>
            </CardHeader>
            <CardContent className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 text-sm">
              {[
                { label: "Nom complet", value: customer.full_name },
                { label: "Téléphone principal", value: formatMoroccanPhone(customer.phone) },
                { label: "Téléphone secondaire", value: customer.secondary_phone ? formatMoroccanPhone(customer.secondary_phone) : "—" },
                { label: "Adresse e-mail", value: customer.email ?? "—" },
                { label: "CIN", value: customer.cin ?? "—" },
                { label: "Ville", value: customer.city },
                { label: "Adresse", value: customer.address ?? "—" },
                { label: "Profession", value: customer.profession ?? "—" },
                { label: "Entreprise", value: customer.company_name ?? "—" },
                { label: "Canal préféré", value: CHANNEL_LABELS[customer.preferred_channel] },
                { label: "Source", value: LEAD_SOURCE_LABELS[customer.source] },
                { label: "Date de création", value: formatDateFR(customer.created_at) },
              ].map((item) => (
                <div key={item.label} className="rounded-lg border border-slate-100 bg-slate-50/70 p-3">
                  <p className="text-[11px] font-medium uppercase tracking-wide text-slate-400">
                    {item.label}
                  </p>
                  <p className="mt-1 font-medium text-[#0b192c]">{item.value}</p>
                </div>
              ))}
              {customer.notes && (
                <div className="sm:col-span-2 lg:col-span-3 rounded-lg border border-slate-100 bg-slate-50/70 p-3">
                  <p className="text-[11px] font-medium uppercase tracking-wide text-slate-400">
                    Notes générales
                  </p>
                  <p className="mt-1 text-slate-700 whitespace-pre-wrap">{customer.notes}</p>
                </div>
              )}
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="vehicles">
          <Card>
            <CardHeader>
              <CardTitle>Véhicules d&apos;intérêt</CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="flex flex-col gap-2 sm:flex-row">
                <Select value={selectedVehicleId} onValueChange={setSelectedVehicleId}>
                  <SelectTrigger className="flex-1">
                    <SelectValue placeholder="Associer un véhicule du catalogue..." />
                  </SelectTrigger>
                  <SelectContent>
                    {catalogVehicles.map((v) => (
                      <SelectItem key={v.id} value={v.id}>
                        {v.brand} {v.model} – {v.version} ({v.model_year})
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <Select
                  value={interestLevel}
                  onValueChange={(v) => setInterestLevel(v as PriorityLevel)}
                >
                  <SelectTrigger className="sm:w-40">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {Object.entries(PRIORITY_LABELS).map(([k, l]) => (
                      <SelectItem key={k} value={k}>
                        Intérêt : {l}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <Button variant="navy" onClick={handleAddInterest} disabled={!selectedVehicleId}>
                  <Plus className="h-4 w-4" />
                  Associer
                </Button>
              </div>

              {interests.length === 0 ? (
                <p className="py-8 text-center text-xs text-slate-400">
                  Aucun véhicule associé pour ce client.
                </p>
              ) : (
                <div className="grid gap-3 sm:grid-cols-2">
                  {interests.map((item) => (
                    <div
                      key={item.id}
                      className="flex items-center justify-between gap-3 rounded-lg border border-slate-200 p-3.5"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-blue-50 text-[#1d4ed8]">
                          <CarFront className="h-5 w-5" />
                        </div>
                        <div className="min-w-0">
                          <p className="truncate text-sm font-semibold text-[#0b192c]">
                            {item.vehicle
                              ? `${item.vehicle.brand} ${item.vehicle.model}`
                              : "Véhicule"}
                          </p>
                          <p className="truncate text-xs text-slate-500">
                            {item.vehicle?.version} ·{" "}
                            {item.vehicle ? formatMAD(item.vehicle.selling_price) : "—"}
                          </p>
                        </div>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <Badge>{PRIORITY_LABELS[item.interest_level]}</Badge>
                        <Button
                          variant="ghost"
                          size="icon-sm"
                          onClick={() => handleRemoveInterest(item.id)}
                        >
                          <Trash2 className="h-3.5 w-3.5 text-slate-400 hover:text-rose-600" />
                        </Button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="history">
          <Card>
            <CardHeader>
              <CardTitle>Historique des contacts & changements de statut</CardTitle>
            </CardHeader>
            <CardContent>
              {activities.length === 0 ? (
                <p className="py-8 text-center text-xs text-slate-400">Aucune interaction enregistrée.</p>
              ) : (
                <div className="space-y-3">
                  {activities.map((a) => (
                    <div key={a.id} className="flex items-start gap-3 border-b border-slate-100 pb-3 last:border-0">
                      <span className="mt-1.5 h-2.5 w-2.5 shrink-0 rounded-full bg-[#1d4ed8]" />
                      <div>
                        <p className="text-sm text-[#0b192c]">{a.summary}</p>
                        <p className="text-xs text-slate-400 mt-0.5">
                          {formatDateTimeFR(a.created_at)} · {a.activity_type}
                        </p>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="appointments">
          <Card>
            <CardHeader className="flex flex-row items-center justify-between">
              <CardTitle>Rendez-vous</CardTitle>
              <Button asChild size="sm" variant="outline">
                <Link href="/rendez-vous">
                  <CalendarDays className="h-4 w-4" />
                  Planifier
                </Link>
              </Button>
            </CardHeader>
            <CardContent className="space-y-2.5">
              {appointments.length === 0 ? (
                <p className="py-8 text-center text-xs text-slate-400">Aucun rendez-vous.</p>
              ) : (
                appointments.map((apt) => (
                  <div key={apt.id} className="flex items-center justify-between rounded-lg border border-slate-100 p-3 text-sm">
                    <div>
                      <p className="font-semibold text-[#0b192c]">{apt.title}</p>
                      <p className="text-xs text-slate-500">
                        {APPOINTMENT_TYPE_LABELS[apt.type]} · {formatDateTimeFR(apt.starts_at)}
                      </p>
                    </div>
                    <Badge>{APPOINTMENT_STATUS_LABELS[apt.status]}</Badge>
                  </div>
                ))
              )}
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="testdrives">
          <Card>
            <CardHeader>
              <CardTitle>Essais routiers</CardTitle>
            </CardHeader>
            <CardContent className="space-y-2.5">
              {testDrives.length === 0 ? (
                <p className="py-8 text-center text-xs text-slate-400">Aucun essai routier enregistré.</p>
              ) : (
                testDrives.map((td) => (
                  <div key={td.id} className="flex items-center justify-between rounded-lg border border-slate-100 p-3 text-sm">
                    <div>
                      <p className="font-semibold text-[#0b192c]">
                        {td.vehicle ? `${td.vehicle.brand} ${td.vehicle.model}` : "Véhicule"}
                      </p>
                      <p className="text-xs text-slate-500">
                        {formatDateTimeFR(td.starts_at)} · Permis :{" "}
                        {LICENSE_STATUS_LABELS[td.driving_license_status]}
                      </p>
                      {td.customer_feedback && (
                        <p className="text-xs text-slate-600 mt-1 italic">« {td.customer_feedback} »</p>
                      )}
                    </div>
                    <Badge>{TEST_DRIVE_STATUS_LABELS[td.status]}</Badge>
                  </div>
                ))
              )}
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="quotations">
          <Card>
            <CardHeader className="flex flex-row items-center justify-between">
              <CardTitle>Offres commerciales & devis</CardTitle>
              <Button asChild size="sm" variant="outline">
                <Link href="/devis">
                  <FileSpreadsheet className="h-4 w-4" />
                  Nouveau devis
                </Link>
              </Button>
            </CardHeader>
            <CardContent className="space-y-2.5">
              {quotations.length === 0 ? (
                <p className="py-8 text-center text-xs text-slate-400">Aucun devis émis.</p>
              ) : (
                quotations.map((q) => (
                  <div key={q.id} className="flex items-center justify-between gap-2 rounded-lg border border-slate-100 p-3 text-sm">
                    <div>
                      <p className="font-semibold text-[#0b192c]">
                        {q.reference} · {formatMAD(q.total_price)}
                      </p>
                      <p className="text-xs text-slate-500">
                        Valable jusqu&apos;au {formatDateFR(q.valid_until)}
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <Badge>{QUOTATION_STATUS_LABELS[q.status]}</Badge>
                      <Button asChild variant="outline" size="sm">
                        <a href={`/api/quotations/${q.id}/pdf`}>
                          <Download className="h-3.5 w-3.5" />
                          PDF
                        </a>
                      </Button>
                    </div>
                  </div>
                ))
              )}
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="orders">
          <Card>
            <CardHeader className="flex flex-row items-center justify-between">
              <CardTitle>Commandes</CardTitle>
              <Button asChild size="sm" variant="outline">
                <Link href="/commandes">
                  <ShoppingCart className="h-4 w-4" />
                  Voir commandes
                </Link>
              </Button>
            </CardHeader>
            <CardContent className="space-y-2.5">
              {orders.length === 0 ? (
                <p className="py-8 text-center text-xs text-slate-400">Aucune commande enregistrée.</p>
              ) : (
                orders.map((o) => (
                  <div key={o.id} className="flex items-center justify-between rounded-lg border border-slate-100 p-3 text-sm">
                    <div>
                      <p className="font-semibold text-[#0b192c]">
                        {o.reference} · {formatMAD(o.agreed_price)}
                      </p>
                      <p className="text-xs text-slate-500">
                        Payé : {formatMAD(o.paid_amount)} · Solde : {formatMAD(o.remaining_balance)}
                      </p>
                    </div>
                    <Badge>{ORDER_STATUS_LABELS[o.status]}</Badge>
                  </div>
                ))
              )}
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="documents">
          <Card>
            <CardHeader className="flex flex-row items-center justify-between">
              <CardTitle>Documents sécurisés</CardTitle>
              <Button asChild size="sm" variant="outline">
                <Link href="/documents">
                  <FolderOpen className="h-4 w-4" />
                  Gérer documents
                </Link>
              </Button>
            </CardHeader>
            <CardContent className="space-y-2.5">
              {documents.length === 0 ? (
                <p className="py-8 text-center text-xs text-slate-400">Aucun document importé.</p>
              ) : (
                documents.map((doc) => (
                  <div key={doc.id} className="flex items-center justify-between rounded-lg border border-slate-100 p-3 text-sm">
                    <div>
                      <p className="font-semibold text-[#0b192c]">{doc.title}</p>
                      <p className="text-xs text-slate-500">
                        {DOCUMENT_CATEGORY_LABELS[doc.category]} · {formatFileSize(doc.file_size)} ·{" "}
                        {formatDateFR(doc.created_at)}
                      </p>
                    </div>
                    <Button asChild variant="outline" size="sm">
                      <a href={`/api/documents/${doc.id}`} target="_blank" rel="noopener noreferrer">
                        <Download className="h-3.5 w-3.5" />
                        Ouvrir
                      </a>
                    </Button>
                  </div>
                ))
              )}
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="followups">
          <Card>
            <CardHeader>
              <CardTitle>Historique des relances</CardTitle>
            </CardHeader>
            <CardContent className="space-y-2.5">
              {followUps.length === 0 ? (
                <p className="py-8 text-center text-xs text-slate-400">Aucune relance programmée.</p>
              ) : (
                followUps.map((f) => (
                  <div key={f.id} className="flex items-center justify-between rounded-lg border border-slate-100 p-3 text-sm">
                    <div>
                      <p className="font-medium text-[#0b192c]">
                        {CHANNEL_LABELS[f.channel]} — {formatDateTimeFR(f.due_at)}
                      </p>
                      {f.call_result && (
                        <p className="text-xs text-slate-500">{f.call_result}</p>
                      )}
                    </div>
                    <Badge>{FOLLOW_UP_STATUS_LABELS[f.status]}</Badge>
                  </div>
                ))
              )}
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="notes">
          <Card>
            <CardHeader>
              <CardTitle>Notes internes</CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="space-y-2">
                <Textarea
                  value={newNote}
                  onChange={(e) => setNewNote(e.target.value)}
                  placeholder="Ajouter une note interne sur ce client..."
                />
                <Button variant="navy" size="sm" onClick={handleAddNote} disabled={savingNote || !newNote.trim()}>
                  <StickyNote className="h-4 w-4" />
                  Ajouter la note
                </Button>
              </div>
              {notes.length === 0 ? (
                <p className="py-6 text-center text-xs text-slate-400">Aucune note interne.</p>
              ) : (
                <div className="space-y-2.5">
                  {notes.map((n) => (
                    <div key={n.id} className="rounded-lg border border-slate-100 bg-slate-50 p-3.5 text-sm">
                      <p className="text-[#0b192c] whitespace-pre-wrap">{n.content}</p>
                      <p className="mt-1.5 text-[11px] text-slate-400">
                        {formatDateTimeFR(n.created_at)}
                      </p>
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>
    </div>
  );
}
