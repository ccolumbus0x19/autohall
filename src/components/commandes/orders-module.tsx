"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import {
  CheckCircle2,
  CreditCard,
  Eye,
  Plus,
  ShoppingCart,
} from "lucide-react";
import { toast } from "sonner";
import {
  addPaymentAction,
  createOrderAction,
  updateOrderChecklistAction,
  updateOrderStatusAction,
} from "@/actions/orders";
import {
  CHECKLIST_LABELS,
  FINANCING_STATUS_LABELS,
  ORDER_STATUS_COLORS,
  ORDER_STATUS_LABELS,
  PAYMENT_METHOD_LABELS,
} from "@/lib/constants";
import { formatDateFR, formatMAD } from "@/lib/domain/formatters";
import { cn } from "@/lib/utils";
import { EmptyState, PageHeader } from "@/components/layout/page-header";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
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
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import type {
  Customer,
  DocumentChecklist,
  FinancingStatus,
  Order,
  OrderStatus,
  PaymentMethod,
  Vehicle,
} from "@/types/database";

export function OrdersModule({
  orders,
  customers,
  vehicles,
}: {
  orders: Order[];
  customers: Pick<Customer, "id" | "full_name" | "phone">[];
  vehicles: Pick<Vehicle, "id" | "brand" | "model" | "version" | "selling_price">[];
}) {
  const router = useRouter();
  const [createOpen, setCreateOpen] = useState(false);
  const [selectedOrder, setSelectedOrder] = useState<Order | null>(null);
  const [saving, setSaving] = useState(false);

  const [form, setForm] = useState({
    customer_id: "",
    vehicle_id: "",
    agreed_price: "",
    discount_amount: "0",
    deposit_amount: "0",
    payment_method: "bank_transfer" as PaymentMethod,
    financing_status: "not_applicable" as FinancingStatus,
    order_date: new Date().toISOString().slice(0, 10),
    estimated_delivery_date: "",
    chassis_number: "",
  });

  const [paymentForm, setPaymentForm] = useState({
    amount: "",
    payment_method: "bank_transfer" as PaymentMethod,
    payment_date: new Date().toISOString().slice(0, 10),
    reference: "",
    notes: "",
  });

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await createOrderAction({
        ...form,
        agreed_price: Number(form.agreed_price || 0),
        discount_amount: Number(form.discount_amount || 0),
        deposit_amount: Number(form.deposit_amount || 0),
      });
      if (!res.success) {
        toast.error(res.error ?? "Impossible de créer la commande");
        return;
      }
      toast.success("Commande enregistrée");
      setCreateOpen(false);
      router.refresh();
    } finally {
      setSaving(false);
    }
  };

  const handleAddPayment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedOrder) return;
    setSaving(true);
    try {
      const res = await addPaymentAction({
        order_id: selectedOrder.id,
        amount: Number(paymentForm.amount),
        payment_method: paymentForm.payment_method,
        status: "confirmed",
        payment_date: paymentForm.payment_date,
        reference: paymentForm.reference,
        notes: paymentForm.notes,
      });
      if (!res.success) {
        toast.error(res.error ?? "Erreur paiement");
        return;
      }
      toast.success("Paiement enregistré et solde recalculé");
      setPaymentForm({
        amount: "",
        payment_method: "bank_transfer",
        payment_date: new Date().toISOString().slice(0, 10),
        reference: "",
        notes: "",
      });
      setSelectedOrder(null);
      router.refresh();
    } finally {
      setSaving(false);
    }
  };

  const handleChecklistToggle = async (
    order: Order,
    key: keyof DocumentChecklist,
    checked: boolean
  ) => {
    const next = { ...order.document_checklist, [key]: checked };
    const res = await updateOrderChecklistAction(order.id, next);
    if (!res.success) {
      toast.error(res.error ?? "Erreur");
      return;
    }
    setSelectedOrder({ ...order, document_checklist: next });
    toast.success("Checklist documentaire mise à jour");
    router.refresh();
  };

  return (
    <div className="space-y-5">
      <PageHeader
        title="Commandes & Ventes"
        description="Une vente est comptabilisée comme finalisée uniquement après confirmation de livraison."
        actions={
          <Button variant="navy" size="sm" onClick={() => setCreateOpen(true)}>
            <Plus className="h-4 w-4" />
            Nouvelle commande
          </Button>
        }
      />

      {orders.length === 0 ? (
        <EmptyState
          icon={ShoppingCart}
          title="Aucune commande enregistrée"
          description="Convertissez un devis accepté ou créez une commande manuellement pour suivre les paiements et livraisons."
          action={
            <Button variant="navy" size="sm" onClick={() => setCreateOpen(true)}>
              <Plus className="h-4 w-4" />
              Nouvelle commande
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
                <TableHead>Prix convenu</TableHead>
                <TableHead>Payé / Solde</TableHead>
                <TableHead>Livraison est.</TableHead>
                <TableHead>Statut</TableHead>
                <TableHead className="text-right">Détails</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {orders.map((o) => (
                <TableRow key={o.id}>
                  <TableCell>
                    <p className="font-semibold text-[#0b192c]">{o.reference}</p>
                    <p className="text-[11px] text-slate-400">
                      {formatDateFR(o.order_date)}
                    </p>
                  </TableCell>
                  <TableCell className="font-medium">
                    {o.customer?.full_name ?? "Client"}
                  </TableCell>
                  <TableCell>
                    {o.vehicle ? `${o.vehicle.brand} ${o.vehicle.model}` : "—"}
                  </TableCell>
                  <TableCell className="font-semibold tabular-nums">
                    {formatMAD(o.agreed_price)}
                  </TableCell>
                  <TableCell className="text-xs tabular-nums">
                    <p className="text-emerald-700 font-medium">
                      Payé : {formatMAD(o.paid_amount)}
                    </p>
                    <p className="text-slate-500">
                      Solde : {formatMAD(o.remaining_balance)}
                    </p>
                  </TableCell>
                  <TableCell className="text-xs tabular-nums text-slate-500">
                    {o.status === "delivered" && o.delivered_at ? (
                      <Badge variant="success">
                        <CheckCircle2 className="h-3 w-3" />
                        Livrée {formatDateFR(o.delivered_at)}
                      </Badge>
                    ) : (
                      formatDateFR(o.estimated_delivery_date)
                    )}
                  </TableCell>
                  <TableCell>
                    <Select
                      value={o.status}
                      onValueChange={async (val) => {
                        const res = await updateOrderStatusAction(
                          o.id,
                          val as OrderStatus
                        );
                        if (!res.success) {
                          toast.error(res.error ?? "Erreur");
                          return;
                        }
                        toast.success(
                          val === "delivered"
                            ? "Livraison confirmée — vente finalisée !"
                            : "Statut commande mis à jour"
                        );
                        router.refresh();
                      }}
                    >
                      <SelectTrigger
                        className={cn(
                          "h-7 w-40 text-xs font-medium",
                          ORDER_STATUS_COLORS[o.status]
                        )}
                      >
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {Object.entries(ORDER_STATUS_LABELS).map(([k, l]) => (
                          <SelectItem key={k} value={k}>
                            {l}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </TableCell>
                  <TableCell className="text-right">
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => setSelectedOrder(o)}
                    >
                      <Eye className="h-3.5 w-3.5" />
                      Gérer
                    </Button>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </Card>
      )}

      {/* Sheet Détails : Paiements + Checklist documentaire */}
      <Sheet
        open={Boolean(selectedOrder)}
        onOpenChange={(open) => !open && setSelectedOrder(null)}
      >
        <SheetContent>
          {selectedOrder && (
            <>
              <SheetHeader>
                <SheetTitle>Commande {selectedOrder.reference}</SheetTitle>
                <SheetDescription>
                  {selectedOrder.customer?.full_name} ·{" "}
                  {selectedOrder.vehicle
                    ? `${selectedOrder.vehicle.brand} ${selectedOrder.vehicle.model}`
                    : ""}
                </SheetDescription>
              </SheetHeader>

              <div className="space-y-6 p-6">
                <div className="grid grid-cols-3 gap-2.5 text-center">
                  <div className="rounded-lg bg-slate-50 p-3">
                    <p className="text-[10px] uppercase text-slate-400">Prix convenu</p>
                    <p className="mt-1 text-sm font-bold text-[#0b192c] tabular-nums">
                      {formatMAD(selectedOrder.agreed_price)}
                    </p>
                  </div>
                  <div className="rounded-lg bg-emerald-50 p-3">
                    <p className="text-[10px] uppercase text-emerald-700">Payé</p>
                    <p className="mt-1 text-sm font-bold text-emerald-700 tabular-nums">
                      {formatMAD(selectedOrder.paid_amount)}
                    </p>
                  </div>
                  <div className="rounded-lg bg-amber-50 p-3">
                    <p className="text-[10px] uppercase text-amber-700">Solde</p>
                    <p className="mt-1 text-sm font-bold text-amber-700 tabular-nums">
                      {formatMAD(selectedOrder.remaining_balance)}
                    </p>
                  </div>
                </div>

                {/* Checklist documents */}
                <div className="space-y-2.5">
                  <h4 className="text-sm font-semibold text-[#0b192c]">
                    Checklist documentaire
                  </h4>
                  <div className="space-y-2 rounded-lg border border-slate-200 p-3.5">
                    {Object.entries(CHECKLIST_LABELS).map(([key, label]) => {
                      const k = key as keyof DocumentChecklist;
                      const checked = Boolean(selectedOrder.document_checklist?.[k]);
                      return (
                        <label
                          key={key}
                          className="flex items-center gap-2.5 text-sm text-slate-700 cursor-pointer"
                        >
                          <Checkbox
                            checked={checked}
                            onCheckedChange={(val) =>
                              handleChecklistToggle(selectedOrder, k, Boolean(val))
                            }
                          />
                          <span>{label}</span>
                        </label>
                      );
                    })}
                  </div>
                </div>

                {/* Historique paiements */}
                <div className="space-y-2.5">
                  <h4 className="text-sm font-semibold text-[#0b192c]">
                    Historique des paiements
                  </h4>
                  {(selectedOrder.payments ?? []).length === 0 ? (
                    <p className="text-xs text-slate-400">Aucun règlement enregistré.</p>
                  ) : (
                    <div className="space-y-2">
                      {(selectedOrder.payments ?? []).map((p) => (
                        <div
                          key={p.id}
                          className="flex items-center justify-between rounded-lg border border-slate-100 bg-slate-50 px-3 py-2 text-xs"
                        >
                          <div>
                            <p className="font-semibold text-[#0b192c] tabular-nums">
                              {formatMAD(p.amount)}
                            </p>
                            <p className="text-slate-500">
                              {PAYMENT_METHOD_LABELS[p.payment_method]} ·{" "}
                              {formatDateFR(p.payment_date)}
                              {p.reference ? ` · ${p.reference}` : ""}
                            </p>
                          </div>
                          <Badge variant="success">Confirmé</Badge>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {/* Enregistrer un paiement */}
                <form
                  onSubmit={handleAddPayment}
                  className="space-y-3 rounded-lg border border-blue-200 bg-blue-50/40 p-4"
                >
                  <h4 className="flex items-center gap-2 text-sm font-semibold text-[#0b192c]">
                    <CreditCard className="h-4 w-4 text-[#1d4ed8]" />
                    Enregistrer un règlement
                  </h4>
                  <div className="grid grid-cols-2 gap-3">
                    <div className="space-y-1">
                      <Label>Montant (MAD) *</Label>
                      <Input
                        type="number"
                        min={1}
                        required
                        value={paymentForm.amount}
                        onChange={(e) =>
                          setPaymentForm({ ...paymentForm, amount: e.target.value })
                        }
                      />
                    </div>
                    <div className="space-y-1">
                      <Label>Date *</Label>
                      <Input
                        type="date"
                        required
                        value={paymentForm.payment_date}
                        onChange={(e) =>
                          setPaymentForm({ ...paymentForm, payment_date: e.target.value })
                        }
                      />
                    </div>
                    <div className="space-y-1">
                      <Label>Mode</Label>
                      <Select
                        value={paymentForm.payment_method}
                        onValueChange={(v) =>
                          setPaymentForm({
                            ...paymentForm,
                            payment_method: v as PaymentMethod,
                          })
                        }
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
                    <div className="space-y-1">
                      <Label>Référence reçu</Label>
                      <Input
                        value={paymentForm.reference}
                        onChange={(e) =>
                          setPaymentForm({ ...paymentForm, reference: e.target.value })
                        }
                        placeholder="VIR-0012"
                      />
                    </div>
                  </div>
                  <Button type="submit" variant="navy" className="w-full" disabled={saving}>
                    Enregistrer le paiement
                  </Button>
                </form>
              </div>
            </>
          )}
        </SheetContent>
      </Sheet>

      {/* Modal création commande */}
      <Dialog open={createOpen} onOpenChange={setCreateOpen}>
        <DialogContent className="max-w-xl">
          <DialogHeader>
            <DialogTitle>Nouvelle commande</DialogTitle>
            <DialogDescription>
              Si un acompte est saisi, un paiement confirmé sera automatiquement journalisé.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleCreate} className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1 sm:col-span-2">
              <Label>Client *</Label>
              <Select
                value={form.customer_id}
                onValueChange={(v) => setForm({ ...form, customer_id: v })}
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
              <Label>Véhicule *</Label>
              <Select
                value={form.vehicle_id}
                onValueChange={(v) => {
                  const veh = vehicles.find((x) => x.id === v);
                  setForm({
                    ...form,
                    vehicle_id: v,
                    agreed_price: veh ? String(veh.selling_price) : form.agreed_price,
                  });
                }}
              >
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
              <Label>Prix convenu (MAD) *</Label>
              <Input
                type="number"
                min={0}
                required
                value={form.agreed_price}
                onChange={(e) => setForm({ ...form, agreed_price: e.target.value })}
              />
            </div>
            <div className="space-y-1">
              <Label>Acompte initial (MAD)</Label>
              <Input
                type="number"
                min={0}
                value={form.deposit_amount}
                onChange={(e) => setForm({ ...form, deposit_amount: e.target.value })}
              />
            </div>
            <div className="space-y-1">
              <Label>Mode de paiement</Label>
              <Select
                value={form.payment_method}
                onValueChange={(v) =>
                  setForm({ ...form, payment_method: v as PaymentMethod })
                }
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
            <div className="space-y-1">
              <Label>Statut financement</Label>
              <Select
                value={form.financing_status}
                onValueChange={(v) =>
                  setForm({ ...form, financing_status: v as FinancingStatus })
                }
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {Object.entries(FINANCING_STATUS_LABELS).map(([k, l]) => (
                    <SelectItem key={k} value={k}>
                      {l}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1">
              <Label>Date de commande *</Label>
              <Input
                type="date"
                required
                value={form.order_date}
                onChange={(e) => setForm({ ...form, order_date: e.target.value })}
              />
            </div>
            <div className="space-y-1">
              <Label>Livraison estimée</Label>
              <Input
                type="date"
                value={form.estimated_delivery_date}
                onChange={(e) =>
                  setForm({ ...form, estimated_delivery_date: e.target.value })
                }
              />
            </div>
            <DialogFooter className="sm:col-span-2">
              <Button type="button" variant="outline" onClick={() => setCreateOpen(false)}>
                Annuler
              </Button>
              <Button type="submit" variant="navy" disabled={saving}>
                {saving ? "Création..." : "Créer la commande"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
