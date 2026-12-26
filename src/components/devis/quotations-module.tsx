"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import {
  ArrowRightCircle,
  Download,
  FileSpreadsheet,
  Plus,
  Trash2,
} from "lucide-react";
import { toast } from "sonner";
import {
  convertQuotationToOrderAction,
  createQuotationAction,
  updateQuotationStatusAction,
} from "@/actions/quotations";
import {
  PAYMENT_METHOD_LABELS,
  QUOTATION_ITEM_TYPE_LABELS,
  QUOTATION_STATUS_COLORS,
  QUOTATION_STATUS_LABELS,
} from "@/lib/constants";
import {
  calculateMonthlyFinancing,
  calculateQuotationTotals,
} from "@/lib/domain/business-logic";
import { formatDateFR, formatMAD } from "@/lib/domain/formatters";
import { cn } from "@/lib/utils";
import { EmptyState, PageHeader } from "@/components/layout/page-header";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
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
import { Textarea } from "@/components/ui/textarea";
import type {
  Customer,
  PaymentMethod,
  Quotation,
  QuotationStatus,
  Vehicle,
} from "@/types/database";

interface ItemDraft {
  item_type: "accessory" | "fee" | "option" | "insurance" | "registration";
  label: string;
  quantity: number;
  unit_price: number;
}

export function QuotationsModule({
  quotations,
  customers,
  vehicles,
}: {
  quotations: Quotation[];
  customers: Pick<Customer, "id" | "full_name" | "phone">[];
  vehicles: Pick<Vehicle, "id" | "brand" | "model" | "version" | "selling_price">[];
}) {
  const router = useRouter();
  const [dialogOpen, setDialogOpen] = useState(false);
  const [saving, setSaving] = useState(false);

  const defaultValidity = new Date(Date.now() + 15 * 86400000).toISOString().slice(0, 10);

  const [customerId, setCustomerId] = useState("");
  const [vehicleId, setVehicleId] = useState("");
  const [vehiclePrice, setVehiclePrice] = useState(0);
  const [discountAmount, setDiscountAmount] = useState(0);
  const [feesAmount, setFeesAmount] = useState(0);
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>("cash");
  const [downPayment, setDownPayment] = useState(0);
  const [durationMonths, setDurationMonths] = useState(60);
  const [interestRate, setInterestRate] = useState(6.5);
  const [validUntil, setValidUntil] = useState(defaultValidity);
  const [notes, setNotes] = useState("");
  const [items, setItems] = useState<ItemDraft[]>([]);

  const totals = useMemo(
    () =>
      calculateQuotationTotals({
        vehiclePrice,
        discountAmount,
        manualFeesAmount: feesAmount,
        items,
      }),
    [vehiclePrice, discountAmount, feesAmount, items]
  );

  const monthlyEstimate = useMemo(() => {
    if (paymentMethod !== "financing" && paymentMethod !== "leasing") return 0;
    return calculateMonthlyFinancing(
      totals.totalPrice,
      downPayment,
      durationMonths,
      interestRate
    );
  }, [paymentMethod, totals.totalPrice, downPayment, durationMonths, interestRate]);

  const handleVehicleChange = (id: string) => {
    setVehicleId(id);
    const v = vehicles.find((row) => row.id === id);
    if (v) setVehiclePrice(Number(v.selling_price || 0));
  };

  const addItem = () => {
    setItems((prev) => [
      ...prev,
      { item_type: "accessory", label: "", quantity: 1, unit_price: 0 },
    ]);
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!customerId || !vehicleId) {
      toast.error("Veuillez sélectionner un client et un véhicule");
      return;
    }
    setSaving(true);
    try {
      const res = await createQuotationAction({
        customer_id: customerId,
        vehicle_id: vehicleId,
        vehicle_price: vehiclePrice,
        discount_amount: discountAmount,
        fees_amount: feesAmount,
        payment_method: paymentMethod,
        financing_details:
          paymentMethod === "financing" || paymentMethod === "leasing"
            ? {
                down_payment: downPayment,
                duration_months: durationMonths,
                interest_rate: interestRate,
                monthly_estimate: monthlyEstimate,
              }
            : {},
        valid_until: validUntil,
        notes,
        items: items.filter((i) => i.label.trim().length > 0),
      });
      if (!res.success) {
        toast.error(res.error ?? "Impossible de créer le devis");
        return;
      }
      toast.success(`Devis ${res.data?.reference ?? ""} créé`);
      setDialogOpen(false);
      setItems([]);
      router.refresh();
    } finally {
      setSaving(false);
    }
  };

  const handleConvert = async (quotationId: string) => {
    const res = await convertQuotationToOrderAction(quotationId);
    if (!res.success) {
      toast.error(res.error ?? "Conversion impossible");
      return;
    }
    toast.success(`Commande ${res.data?.reference ?? ""} créée avec succès`);
    router.refresh();
  };

  return (
    <div className="space-y-5">
      <PageHeader
        title="Offres commerciales & Devis"
        description="Calcul automatique des totaux, historique des révisions, export PDF professionnel et conversion en commande."
        actions={
          <Button variant="navy" size="sm" onClick={() => setDialogOpen(true)}>
            <Plus className="h-4 w-4" />
            Nouveau devis
          </Button>
        }
      />

      {quotations.length === 0 ? (
        <EmptyState
          icon={FileSpreadsheet}
          title="Aucun devis commercial"
          description="Créez une offre commerciale pour générer un PDF professionnel prêt à transmettre au client."
          action={
            <Button variant="navy" size="sm" onClick={() => setDialogOpen(true)}>
              <Plus className="h-4 w-4" />
              Créer un devis
            </Button>
          }
        />
      ) : (
        <Card className="overflow-hidden">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Référence</TableHead>
                <TableHead>Client</TableHead>
                <TableHead>Véhicule</TableHead>
                <TableHead>Total TTC</TableHead>
                <TableHead>Paiement</TableHead>
                <TableHead>Validité</TableHead>
                <TableHead>Statut</TableHead>
                <TableHead className="text-right">Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {quotations.map((q) => (
                <TableRow key={q.id}>
                  <TableCell>
                    <p className="font-semibold text-[#0b192c]">{q.reference}</p>
                    <p className="text-[11px] text-slate-400">Rév. {q.revision}</p>
                  </TableCell>
                  <TableCell className="font-medium">
                    {q.customer?.full_name ?? "Client"}
                  </TableCell>
                  <TableCell>
                    {q.vehicle ? `${q.vehicle.brand} ${q.vehicle.model}` : "—"}
                  </TableCell>
                  <TableCell className="font-bold tabular-nums text-[#0b192c]">
                    {formatMAD(q.total_price)}
                  </TableCell>
                  <TableCell className="text-xs text-slate-600">
                    {PAYMENT_METHOD_LABELS[q.payment_method]}
                  </TableCell>
                  <TableCell className="tabular-nums text-xs text-slate-500">
                    {formatDateFR(q.valid_until)}
                  </TableCell>
                  <TableCell>
                    <Select
                      value={q.status}
                      onValueChange={async (val) => {
                        const res = await updateQuotationStatusAction(
                          q.id,
                          val as QuotationStatus
                        );
                        if (!res.success) {
                          toast.error(res.error ?? "Erreur");
                          return;
                        }
                        toast.success("Statut devis mis à jour");
                        router.refresh();
                      }}
                    >
                      <SelectTrigger
                        className={cn(
                          "h-7 w-32 text-xs font-medium",
                          QUOTATION_STATUS_COLORS[q.status]
                        )}
                      >
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {Object.entries(QUOTATION_STATUS_LABELS).map(([k, l]) => (
                          <SelectItem key={k} value={k}>
                            {l}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </TableCell>
                  <TableCell className="text-right">
                    <div className="inline-flex items-center gap-1.5">
                      <Button asChild variant="outline" size="sm">
                        <a href={`/api/quotations/${q.id}/pdf`}>
                          <Download className="h-3.5 w-3.5" />
                          PDF
                        </a>
                      </Button>
                      {q.status === "accepted" && (
                        <Button
                          variant="default"
                          size="sm"
                          onClick={() => handleConvert(q.id)}
                          title="Convertir en commande"
                        >
                          <ArrowRightCircle className="h-3.5 w-3.5" />
                          Commander
                        </Button>
                      )}
                    </div>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </Card>
      )}

      {/* Modal création devis */}
      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent className="max-w-3xl">
          <DialogHeader>
            <DialogTitle>Nouveau devis commercial</DialogTitle>
            <DialogDescription>
              Le total net TTC et la mensualité indicative sont calculés automatiquement.
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handleCreate} className="space-y-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-1">
                <Label>Client *</Label>
                <Select value={customerId} onValueChange={setCustomerId}>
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
              <div className="space-y-1">
                <Label>Véhicule *</Label>
                <Select value={vehicleId} onValueChange={handleVehicleChange}>
                  <SelectTrigger>
                    <SelectValue placeholder="Sélectionner..." />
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
                <Label>Prix véhicule (MAD)</Label>
                <Input
                  type="number"
                  min={0}
                  value={vehiclePrice}
                  onChange={(e) => setVehiclePrice(Number(e.target.value))}
                />
              </div>
              <div className="space-y-1">
                <Label>Remise commerciale (MAD)</Label>
                <Input
                  type="number"
                  min={0}
                  value={discountAmount}
                  onChange={(e) => setDiscountAmount(Number(e.target.value))}
                />
              </div>
              <div className="space-y-1">
                <Label>Frais additionnels (MAD)</Label>
                <Input
                  type="number"
                  min={0}
                  value={feesAmount}
                  onChange={(e) => setFeesAmount(Number(e.target.value))}
                />
              </div>
              <div className="space-y-1">
                <Label>Validité de l&apos;offre *</Label>
                <Input
                  type="date"
                  required
                  value={validUntil}
                  onChange={(e) => setValidUntil(e.target.value)}
                />
              </div>
              <div className="space-y-1 sm:col-span-2">
                <Label>Mode de paiement</Label>
                <Select
                  value={paymentMethod}
                  onValueChange={(v) => setPaymentMethod(v as PaymentMethod)}
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {Object.entries(PAYMENT_METHOD_LABELS).map(([k, l]) => (
                      <SelectItem key={k} value={k}>
                        {l}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>

            {(paymentMethod === "financing" || paymentMethod === "leasing") && (
              <div className="grid gap-3 rounded-lg border border-blue-200 bg-blue-50/50 p-3.5 sm:grid-cols-3">
                <div className="space-y-1">
                  <Label>Apport (MAD)</Label>
                  <Input
                    type="number"
                    min={0}
                    value={downPayment}
                    onChange={(e) => setDownPayment(Number(e.target.value))}
                  />
                </div>
                <div className="space-y-1">
                  <Label>Durée (mois)</Label>
                  <Input
                    type="number"
                    min={6}
                    max={84}
                    value={durationMonths}
                    onChange={(e) => setDurationMonths(Number(e.target.value))}
                  />
                </div>
                <div className="space-y-1">
                  <Label>Taux annuel (%)</Label>
                  <Input
                    type="number"
                    step="0.1"
                    min={0}
                    value={interestRate}
                    onChange={(e) => setInterestRate(Number(e.target.value))}
                  />
                </div>
                <p className="sm:col-span-3 text-xs font-medium text-[#1e3a8a]">
                  Mensualité indicative estimée :{" "}
                  <strong className="tabular-nums">{formatMAD(monthlyEstimate, true)}</strong>{" "}
                  / mois
                </p>
              </div>
            )}

            {/* Lignes accessoires / frais */}
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <Label>Accessoires, options & frais détaillés</Label>
                <Button type="button" variant="outline" size="sm" onClick={addItem}>
                  <Plus className="h-3.5 w-3.5" />
                  Ajouter une ligne
                </Button>
              </div>
              {items.map((item, idx) => (
                <div key={idx} className="grid gap-2 sm:grid-cols-12 items-center">
                  <div className="sm:col-span-3">
                    <Select
                      value={item.item_type}
                      onValueChange={(v) =>
                        setItems((prev) =>
                          prev.map((row, i) =>
                            i === idx
                              ? { ...row, item_type: v as ItemDraft["item_type"] }
                              : row
                          )
                        )
                      }
                    >
                      <SelectTrigger>
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {Object.entries(QUOTATION_ITEM_TYPE_LABELS).map(([k, l]) => (
                          <SelectItem key={k} value={k}>
                            {l}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                  <Input
                    className="sm:col-span-5"
                    placeholder="Désignation (ex : Tapis, Immatriculation...)"
                    value={item.label}
                    onChange={(e) =>
                      setItems((prev) =>
                        prev.map((row, i) =>
                          i === idx ? { ...row, label: e.target.value } : row
                        )
                      )
                    }
                  />
                  <Input
                    className="sm:col-span-1"
                    type="number"
                    min={1}
                    value={item.quantity}
                    onChange={(e) =>
                      setItems((prev) =>
                        prev.map((row, i) =>
                          i === idx ? { ...row, quantity: Number(e.target.value) } : row
                        )
                      )
                    }
                  />
                  <Input
                    className="sm:col-span-2"
                    type="number"
                    min={0}
                    placeholder="PU"
                    value={item.unit_price}
                    onChange={(e) =>
                      setItems((prev) =>
                        prev.map((row, i) =>
                          i === idx ? { ...row, unit_price: Number(e.target.value) } : row
                        )
                      )
                    }
                  />
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon-sm"
                    onClick={() => setItems((prev) => prev.filter((_, i) => i !== idx))}
                  >
                    <Trash2 className="h-4 w-4 text-rose-500" />
                  </Button>
                </div>
              ))}
            </div>

            {/* Résumé financier */}
            <div className="flex flex-col gap-1 rounded-xl border border-slate-200 bg-slate-50 p-4 text-sm sm:flex-row sm:items-center sm:justify-between">
              <div className="space-y-0.5 text-xs text-slate-600">
                <p>Accessoires / options : {formatMAD(totals.accessoriesTotal)}</p>
                <p>Frais additionnels : {formatMAD(totals.feesTotal)}</p>
                <p>Remise : − {formatMAD(discountAmount)}</p>
              </div>
              <div className="text-right">
                <p className="text-[11px] font-semibold uppercase text-slate-500">
                  Total net TTC
                </p>
                <p className="text-2xl font-bold text-[#0b192c] tabular-nums">
                  {formatMAD(totals.totalPrice, true)}
                </p>
              </div>
            </div>

            <div className="space-y-1">
              <Label>Notes & conditions</Label>
              <Textarea value={notes} onChange={(e) => setNotes(e.target.value)} />
            </div>

            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setDialogOpen(false)}>
                Annuler
              </Button>
              <Button type="submit" variant="navy" disabled={saving}>
                {saving ? "Génération..." : "Créer le devis"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
