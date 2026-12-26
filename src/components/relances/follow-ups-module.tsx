"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertTriangle,
  CalendarPlus,
  CheckCircle2,
  Mail,
  MessageCircle,
  Phone,
  PhoneCall,
  Plus,
} from "lucide-react";
import { toast } from "sonner";
import {
  completeFollowUpAction,
  createFollowUpAction,
} from "@/actions/follow-ups";
import {
  CHANNEL_LABELS,
  FOLLOW_UP_STATUS_COLORS,
  FOLLOW_UP_STATUS_LABELS,
  PRIORITY_COLORS,
  PRIORITY_LABELS,
} from "@/lib/constants";
import { isFollowUpOverdue } from "@/lib/domain/business-logic";
import { buildWhatsAppLink, formatDateTimeFR } from "@/lib/domain/formatters";
import { cn } from "@/lib/utils";
import { EmptyState, PageHeader } from "@/components/layout/page-header";
import { Badge } from "@/components/ui/badge";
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
import { Textarea } from "@/components/ui/textarea";
import type {
  CommunicationChannel,
  Customer,
  FollowUp,
  FollowUpStatus,
  PriorityLevel,
} from "@/types/database";

export function FollowUpsModule({
  followUps,
  customers,
}: {
  followUps: FollowUp[];
  customers: Pick<Customer, "id" | "full_name" | "phone">[];
}) {
  const router = useRouter();
  const [filter, setFilter] = useState<"all" | "overdue" | "pending" | "completed">("all");
  const [createOpen, setCreateOpen] = useState(false);
  const [completeTarget, setCompleteTarget] = useState<FollowUp | null>(null);
  const [callResult, setCallResult] = useState("");
  const [nextContactAt, setNextContactAt] = useState("");
  const [saving, setSaving] = useState(false);

  const [form, setForm] = useState({
    customer_id: "",
    channel: "phone" as CommunicationChannel,
    priority: "medium" as PriorityLevel,
    due_at: "",
    notes: "",
  });

  const overdueCount = useMemo(
    () => followUps.filter((f) => isFollowUpOverdue(f.status, f.due_at)).length,
    [followUps]
  );

  const filtered = useMemo(() => {
    return followUps.filter((f) => {
      if (filter === "overdue") return isFollowUpOverdue(f.status, f.due_at);
      if (filter === "pending") return f.status === "pending";
      if (filter === "completed") return f.status === "completed";
      return true;
    });
  }, [followUps, filter]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.customer_id || !form.due_at) {
      toast.error("Veuillez renseigner le client et l'échéance");
      return;
    }
    setSaving(true);
    try {
      const res = await createFollowUpAction({
        ...form,
        due_at: new Date(form.due_at).toISOString(),
        status: "pending",
      });
      if (!res.success) {
        toast.error(res.error ?? "Erreur");
        return;
      }
      toast.success("Relance programmée");
      setCreateOpen(false);
      router.refresh();
    } finally {
      setSaving(false);
    }
  };

  const handleComplete = async (status: FollowUpStatus) => {
    if (!completeTarget) return;
    setSaving(true);
    try {
      const res = await completeFollowUpAction({
        id: completeTarget.id,
        status,
        callResult: callResult.trim() || undefined,
        nextContactAt: nextContactAt ? new Date(nextContactAt).toISOString() : null,
      });
      if (!res.success) {
        toast.error(res.error ?? "Erreur");
        return;
      }
      toast.success("Résultat de relance enregistré");
      setCompleteTarget(null);
      setCallResult("");
      setNextContactAt("");
      router.refresh();
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-5">
      <PageHeader
        title="Relances clients"
        description="Planifiez vos rappels, consignez vos résultats d'appel et ouvrez directement WhatsApp (sans prétendre à un envoi automatique)."
        actions={
          <Button variant="navy" size="sm" onClick={() => setCreateOpen(true)}>
            <Plus className="h-4 w-4" />
            Nouvelle relance
          </Button>
        }
      />

      {/* Onglets filtres */}
      <div className="flex flex-wrap gap-2">
        {[
          { id: "all", label: `Toutes (${followUps.length})` },
          { id: "overdue", label: `En retard (${overdueCount})`, danger: overdueCount > 0 },
          {
            id: "pending",
            label: `À faire (${followUps.filter((f) => f.status === "pending").length})`,
          },
          {
            id: "completed",
            label: `Terminées (${followUps.filter((f) => f.status === "completed").length})`,
          },
        ].map((tab) => (
          <Button
            key={tab.id}
            size="sm"
            variant={filter === tab.id ? (tab.danger ? "destructive" : "navy") : "outline"}
            onClick={() => setFilter(tab.id as typeof filter)}
          >
            {tab.danger && <AlertTriangle className="h-3.5 w-3.5" />}
            {tab.label}
          </Button>
        ))}
      </div>

      {filtered.length === 0 ? (
        <EmptyState
          icon={PhoneCall}
          title="Aucune relance dans cette vue"
          description="Programmez un rappel client pour ne perdre aucune opportunité commerciale."
          action={
            <Button variant="navy" size="sm" onClick={() => setCreateOpen(true)}>
              <Plus className="h-4 w-4" />
              Créer une relance
            </Button>
          }
        />
      ) : (
        <div className="grid gap-3">
          {filtered.map((f) => {
            const overdue = isFollowUpOverdue(f.status, f.due_at);
            const cust = f.customer;
            return (
              <Card
                key={f.id}
                className={cn(
                  "p-4 transition-shadow hover:shadow-md",
                  overdue && "border-rose-200 bg-rose-50/30"
                )}
              >
                <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
                  <div className="space-y-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <Link
                        href={`/clients/${f.customer_id}`}
                        className="text-sm font-semibold text-[#0b192c] hover:text-[#1d4ed8]"
                      >
                        {cust?.full_name ?? "Client"}
                      </Link>
                      <span
                        className={cn(
                          "rounded-full border px-2 py-0.5 text-[10px] font-medium",
                          FOLLOW_UP_STATUS_COLORS[f.status]
                        )}
                      >
                        {FOLLOW_UP_STATUS_LABELS[f.status]}
                      </span>
                      <span
                        className={cn(
                          "rounded-full border px-2 py-0.5 text-[10px] font-medium",
                          PRIORITY_COLORS[f.priority]
                        )}
                      >
                        {PRIORITY_LABELS[f.priority]}
                      </span>
                      {overdue && (
                        <Badge variant="destructive">
                          <AlertTriangle className="h-3 w-3" />
                          En retard
                        </Badge>
                      )}
                    </div>
                    <p className="text-xs text-slate-500 tabular-nums">
                      Canal : <strong>{CHANNEL_LABELS[f.channel]}</strong> · Échéance :{" "}
                      <strong>{formatDateTimeFR(f.due_at)}</strong>
                    </p>
                    {f.notes && <p className="text-xs text-slate-600">{f.notes}</p>}
                    {f.call_result && (
                      <p className="text-xs text-emerald-700 font-medium">
                        Résultat : {f.call_result}
                      </p>
                    )}
                  </div>

                  {/* Actions rapides */}
                  <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                    {cust?.phone && (
                      <>
                        <Button asChild variant="outline" size="sm">
                          <a href={`tel:${cust.phone_normalized || cust.phone}`}>
                            <Phone className="h-3.5 w-3.5" />
                            Appeler
                          </a>
                        </Button>
                        <Button asChild variant="whatsapp" size="sm">
                          <a
                            href={buildWhatsAppLink(
                              cust.phone,
                              `Bonjour ${cust.full_name}, je vous recontacte au sujet de votre projet automobile.`
                            )}
                            target="_blank"
                            rel="noopener noreferrer"
                          >
                            <MessageCircle className="h-3.5 w-3.5" />
                            WhatsApp
                          </a>
                        </Button>
                      </>
                    )}
                    {cust?.email && (
                      <Button asChild variant="outline" size="sm">
                        <a href={`mailto:${cust.email}`}>
                          <Mail className="h-3.5 w-3.5" />
                          E-mail
                        </a>
                      </Button>
                    )}
                    <Button asChild variant="outline" size="sm">
                      <Link href="/rendez-vous">
                        <CalendarPlus className="h-3.5 w-3.5" />
                        RDV
                      </Link>
                    </Button>
                    {f.status === "pending" && (
                      <Button
                        variant="navy"
                        size="sm"
                        onClick={() => setCompleteTarget(f)}
                      >
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        Clôturer
                      </Button>
                    )}
                  </div>
                </div>
              </Card>
            );
          })}
        </div>
      )}

      {/* Modal création */}
      <Dialog open={createOpen} onOpenChange={setCreateOpen}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>Programmer une relance</DialogTitle>
            <DialogDescription>
              Un rappel automatique apparaîtra sur votre tableau de bord en cas de retard.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleCreate} className="space-y-4">
            <div className="space-y-1">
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
                      {c.full_name} ({c.phone})
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <Label>Canal</Label>
                <Select
                  value={form.channel}
                  onValueChange={(v) =>
                    setForm({ ...form, channel: v as CommunicationChannel })
                  }
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {Object.entries(CHANNEL_LABELS).map(([k, l]) => (
                      <SelectItem key={k} value={k}>
                        {l}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1">
                <Label>Priorité</Label>
                <Select
                  value={form.priority}
                  onValueChange={(v) =>
                    setForm({ ...form, priority: v as PriorityLevel })
                  }
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {Object.entries(PRIORITY_LABELS).map(([k, l]) => (
                      <SelectItem key={k} value={k}>
                        {l}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>
            <div className="space-y-1">
              <Label>Date et heure d&apos;échéance *</Label>
              <Input
                type="datetime-local"
                required
                value={form.due_at}
                onChange={(e) => setForm({ ...form, due_at: e.target.value })}
              />
            </div>
            <div className="space-y-1">
              <Label>Objectif de la relance</Label>
              <Textarea
                value={form.notes}
                onChange={(e) => setForm({ ...form, notes: e.target.value })}
                placeholder="Ex : Confirmer la disponibilité pour essai routier..."
              />
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setCreateOpen(false)}>
                Annuler
              </Button>
              <Button type="submit" variant="navy" disabled={saving}>
                {saving ? "Enregistrement..." : "Programmer"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Modal clôture */}
      <Dialog
        open={Boolean(completeTarget)}
        onOpenChange={(open) => !open && setCompleteTarget(null)}
      >
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Consigner le résultat de la relance</DialogTitle>
            <DialogDescription>
              Client : {completeTarget?.customer?.full_name}
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            <div className="space-y-1">
              <Label>Résultat du contact</Label>
              <Textarea
                value={callResult}
                onChange={(e) => setCallResult(e.target.value)}
                placeholder="Ex : Client intéressé, souhaite recevoir une offre financement..."
              />
            </div>
            <div className="space-y-1">
              <Label>Programmer une prochaine relance (optionnel)</Label>
              <Input
                type="datetime-local"
                value={nextContactAt}
                onChange={(e) => setNextContactAt(e.target.value)}
              />
            </div>
          </div>
          <DialogFooter>
            <Button
              variant="outline"
              disabled={saving}
              onClick={() => handleComplete("postponed")}
            >
              Reporter
            </Button>
            <Button
              variant="navy"
              disabled={saving}
              onClick={() => handleComplete("completed")}
            >
              Marquer terminée
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
