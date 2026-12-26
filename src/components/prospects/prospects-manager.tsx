"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  DndContext,
  PointerSensor,
  closestCenter,
  useDraggable,
  useDroppable,
  useSensor,
  useSensors,
  type DragEndEvent,
} from "@dnd-kit/core";
import {
  Calendar,
  CarFront,
  LayoutGrid,
  List,
  Plus,
  Search,
  TrendingUp,
} from "lucide-react";
import { toast } from "sonner";
import { createLeadAction, updateLeadStatusAction } from "@/actions/leads";
import {
  LEAD_SOURCE_LABELS,
  LEAD_STATUS_COLORS,
  LEAD_STATUS_LABELS,
  LEAD_STATUS_ORDER,
  PAYMENT_METHOD_LABELS,
  PRIORITY_COLORS,
  PRIORITY_LABELS,
  PURCHASE_TIMELINES,
} from "@/lib/constants";
import { formatDateFR, formatMAD } from "@/lib/domain/formatters";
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
  Lead,
  LeadSource,
  LeadStatus,
  PaymentMethod,
  PriorityLevel,
  Vehicle,
} from "@/types/database";

function LeadCard({ lead }: { lead: Lead }) {
  const { attributes, listeners, setNodeRef, transform, isDragging } = useDraggable({
    id: lead.id,
    data: { status: lead.status },
  });

  const style = transform
    ? { transform: `translate3d(${transform.x}px, ${transform.y}px, 0)` }
    : undefined;

  return (
    <div
      ref={setNodeRef}
      style={style}
      {...listeners}
      {...attributes}
      className={cn(
        "rounded-lg border border-slate-200 bg-white p-3 shadow-xs transition-shadow hover:shadow-md cursor-grab active:cursor-grabbing select-none",
        isDragging && "opacity-60 ring-2 ring-[#1d4ed8] z-50"
      )}
    >
      <div className="flex items-start justify-between gap-2">
        <Link
          href={`/clients/${lead.customer_id}`}
          onClick={(e) => e.stopPropagation()}
          className="text-xs font-semibold text-[#0b192c] hover:text-[#1d4ed8] truncate"
        >
          {lead.customer?.full_name ?? "Client"}
        </Link>
        <span
          className={cn(
            "shrink-0 rounded-full border px-2 py-0.5 text-[10px] font-medium",
            PRIORITY_COLORS[lead.priority]
          )}
        >
          {PRIORITY_LABELS[lead.priority]}
        </span>
      </div>

      {lead.vehicle && (
        <p className="mt-1.5 flex items-center gap-1.5 text-[11px] text-slate-600 truncate">
          <CarFront className="h-3 w-3 text-[#1d4ed8] shrink-0" />
          {lead.vehicle.brand} {lead.vehicle.model}
        </p>
      )}

      <div className="mt-2 flex items-center justify-between text-[11px] text-slate-500">
        <span>{LEAD_SOURCE_LABELS[lead.source]}</span>
        {lead.estimated_budget ? (
          <span className="font-semibold text-[#0b192c] tabular-nums">
            {formatMAD(lead.estimated_budget)}
          </span>
        ) : null}
      </div>

      {lead.next_follow_up_at && (
        <p className="mt-2 flex items-center gap-1 text-[10px] text-slate-400">
          <Calendar className="h-3 w-3" />
          Relance : {formatDateFR(lead.next_follow_up_at)}
        </p>
      )}
    </div>
  );
}

function KanbanColumn({
  status,
  leads,
}: {
  status: LeadStatus;
  leads: Lead[];
}) {
  const { setNodeRef, isOver } = useDroppable({ id: status });
  const totalBudget = leads.reduce((s, l) => s + Number(l.estimated_budget || 0), 0);

  return (
    <div
      ref={setNodeRef}
      className={cn(
        "flex w-[272px] shrink-0 flex-col rounded-xl border border-slate-200 bg-slate-100/70 transition-colors",
        isOver && "border-[#1d4ed8] bg-blue-50/70"
      )}
    >
      <div className="flex items-center justify-between border-b border-slate-200 px-3 py-2.5">
        <div className="flex items-center gap-2 min-w-0">
          <span
            className={cn(
              "rounded-full border px-2 py-0.5 text-[11px] font-semibold",
              LEAD_STATUS_COLORS[status]
            )}
          >
            {LEAD_STATUS_LABELS[status]}
          </span>
          <span className="text-xs font-semibold text-slate-500 tabular-nums">
            {leads.length}
          </span>
        </div>
        {totalBudget > 0 && (
          <span className="text-[10px] font-medium text-slate-500 tabular-nums">
            {Math.round(totalBudget / 1000)}k DH
          </span>
        )}
      </div>

      <div className="flex-1 space-y-2.5 p-2.5 min-h-[260px]">
        {leads.length === 0 ? (
          <div className="flex h-24 items-center justify-center rounded-lg border border-dashed border-slate-300 text-[11px] text-slate-400">
            Déposer ici
          </div>
        ) : (
          leads.map((lead) => <LeadCard key={lead.id} lead={lead} />)
        )}
      </div>
    </div>
  );
}

export function ProspectsManager({
  initialLeads,
  customers,
  vehicles,
}: {
  initialLeads: Lead[];
  customers: Pick<Customer, "id" | "full_name" | "phone">[];
  vehicles: Pick<Vehicle, "id" | "brand" | "model" | "version" | "selling_price">[];
}) {
  const router = useRouter();
  const [leads, setLeads] = useState<Lead[]>(initialLeads);
  const [view, setView] = useState<"kanban" | "list">("kanban");
  const [search, setSearch] = useState("");
  const [sourceFilter, setSourceFilter] = useState("all");
  const [dialogOpen, setDialogOpen] = useState(false);
  const [saving, setSaving] = useState(false);

  const [form, setForm] = useState({
    customer_id: "",
    vehicle_id: "",
    title: "",
    status: "new" as LeadStatus,
    source: "walk_in" as LeadSource,
    priority: "medium" as PriorityLevel,
    estimated_budget: "",
    purchase_timeline: "",
    financing_preference: "" as PaymentMethod | "",
    next_follow_up_at: "",
    notes: "",
  });

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } })
  );

  const filteredLeads = useMemo(() => {
    const q = search.trim().toLowerCase();
    return leads.filter((l) => {
      if (sourceFilter !== "all" && l.source !== sourceFilter) return false;
      if (!q) return true;
      return (
        (l.customer?.full_name ?? "").toLowerCase().includes(q) ||
        (l.vehicle ? `${l.vehicle.brand} ${l.vehicle.model}` : "").toLowerCase().includes(q) ||
        (l.title ?? "").toLowerCase().includes(q)
      );
    });
  }, [leads, search, sourceFilter]);

  const handleDragEnd = async (event: DragEndEvent) => {
    const { active, over } = event;
    if (!over) return;
    const leadId = String(active.id);
    const newStatus = String(over.id) as LeadStatus;
    const current = leads.find((l) => l.id === leadId);
    if (!current || current.status === newStatus) return;

    // Mise à jour optimiste
    setLeads((prev) =>
      prev.map((l) => (l.id === leadId ? { ...l, status: newStatus } : l))
    );

    const res = await updateLeadStatusAction(leadId, newStatus);
    if (!res.success) {
      // Rollback
      setLeads((prev) =>
        prev.map((l) => (l.id === leadId ? { ...l, status: current.status } : l))
      );
      toast.error(res.error ?? "Impossible de déplacer le prospect");
      return;
    }

    toast.success(`Statut mis à jour : ${LEAD_STATUS_LABELS[newStatus]}`);
    router.refresh();
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.customer_id) {
      toast.error("Veuillez sélectionner un client");
      return;
    }
    setSaving(true);
    try {
      const res = await createLeadAction({
        ...form,
        estimated_budget: form.estimated_budget ? Number(form.estimated_budget) : null,
        next_follow_up_at: form.next_follow_up_at
          ? new Date(form.next_follow_up_at).toISOString()
          : null,
      });
      if (!res.success) {
        toast.error(res.error ?? "Erreur lors de la création");
        return;
      }
      toast.success("Prospect créé et ajouté au pipeline");
      setDialogOpen(false);
      router.refresh();
      window.location.reload();
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-5">
      <PageHeader
        title="Prospects & Pipeline Kanban"
        description="Glissez-déposez les cartes entre colonnes pour faire évoluer vos opportunités. Chaque changement est historisé."
        actions={
          <>
            <div className="inline-flex rounded-lg border border-slate-200 bg-white p-0.5">
              <Button
                variant={view === "kanban" ? "navy" : "ghost"}
                size="sm"
                onClick={() => setView("kanban")}
              >
                <LayoutGrid className="h-3.5 w-3.5" />
                Kanban
              </Button>
              <Button
                variant={view === "list" ? "navy" : "ghost"}
                size="sm"
                onClick={() => setView("list")}
              >
                <List className="h-3.5 w-3.5" />
                Liste
              </Button>
            </div>
            <Button variant="navy" size="sm" onClick={() => setDialogOpen(true)}>
              <Plus className="h-4 w-4" />
              Nouveau prospect
            </Button>
          </>
        }
      />

      <Card className="p-4">
        <div className="flex flex-col gap-3 sm:flex-row">
          <div className="relative flex-1 max-w-md">
            <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Rechercher par client ou véhicule..."
              className="pl-9"
            />
          </div>
          <Select value={sourceFilter} onValueChange={setSourceFilter}>
            <SelectTrigger className="sm:w-52">
              <SelectValue placeholder="Source" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">Toutes les sources</SelectItem>
              {Object.entries(LEAD_SOURCE_LABELS).map(([k, l]) => (
                <SelectItem key={k} value={k}>
                  {l}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </Card>

      {filteredLeads.length === 0 && view === "list" ? (
        <EmptyState
          icon={TrendingUp}
          title="Aucun prospect enregistré"
          description="Créez votre première opportunité commerciale pour alimenter le pipeline."
          action={
            <Button variant="navy" size="sm" onClick={() => setDialogOpen(true)}>
              <Plus className="h-4 w-4" />
              Nouveau prospect
            </Button>
          }
        />
      ) : view === "kanban" ? (
        <DndContext
          sensors={sensors}
          collisionDetection={closestCenter}
          onDragEnd={handleDragEnd}
        >
          <div className="flex gap-3.5 overflow-x-auto pb-4">
            {LEAD_STATUS_ORDER.map((status) => (
              <KanbanColumn
                key={status}
                status={status}
                leads={filteredLeads.filter((l) => l.status === status)}
              />
            ))}
          </div>
        </DndContext>
      ) : (
        <Card className="overflow-hidden">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Client</TableHead>
                <TableHead>Véhicule</TableHead>
                <TableHead>Statut</TableHead>
                <TableHead>Source</TableHead>
                <TableHead>Priorité</TableHead>
                <TableHead>Budget estimé</TableHead>
                <TableHead>Prochaine relance</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {filteredLeads.map((l) => (
                <TableRow key={l.id}>
                  <TableCell>
                    <Link
                      href={`/clients/${l.customer_id}`}
                      className="font-semibold text-[#0b192c] hover:text-[#1d4ed8]"
                    >
                      {l.customer?.full_name ?? "Client"}
                    </Link>
                  </TableCell>
                  <TableCell>
                    {l.vehicle ? `${l.vehicle.brand} ${l.vehicle.model}` : "—"}
                  </TableCell>
                  <TableCell>
                    <Select
                      value={l.status}
                      onValueChange={async (val) => {
                        const res = await updateLeadStatusAction(l.id, val as LeadStatus);
                        if (!res.success) {
                          toast.error(res.error ?? "Erreur");
                          return;
                        }
                        setLeads((prev) =>
                          prev.map((row) =>
                            row.id === l.id ? { ...row, status: val as LeadStatus } : row
                          )
                        );
                        toast.success("Statut mis à jour");
                      }}
                    >
                      <SelectTrigger className="h-7 w-36 text-xs">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {LEAD_STATUS_ORDER.map((s) => (
                          <SelectItem key={s} value={s}>
                            {LEAD_STATUS_LABELS[s]}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </TableCell>
                  <TableCell>
                    <Badge variant="outline">{LEAD_SOURCE_LABELS[l.source]}</Badge>
                  </TableCell>
                  <TableCell>
                    <span
                      className={cn(
                        "rounded-full border px-2 py-0.5 text-[11px] font-medium",
                        PRIORITY_COLORS[l.priority]
                      )}
                    >
                      {PRIORITY_LABELS[l.priority]}
                    </span>
                  </TableCell>
                  <TableCell className="tabular-nums font-medium">
                    {l.estimated_budget ? formatMAD(l.estimated_budget) : "—"}
                  </TableCell>
                  <TableCell className="tabular-nums text-xs text-slate-500">
                    {formatDateFR(l.next_follow_up_at)}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </Card>
      )}

      {/* Modal création */}
      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent className="max-w-xl">
          <DialogHeader>
            <DialogTitle>Nouveau prospect</DialogTitle>
            <DialogDescription>
              Associez un client et un véhicule d&apos;intérêt pour démarrer la qualification.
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
                  <SelectValue placeholder="Sélectionner un client..." />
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

            <div className="space-y-1 sm:col-span-2">
              <Label>Véhicule souhaité</Label>
              <Select
                value={form.vehicle_id || "none"}
                onValueChange={(v) =>
                  setForm({ ...form, vehicle_id: v === "none" ? "" : v })
                }
              >
                <SelectTrigger>
                  <SelectValue placeholder="Choisir un modèle..." />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="none">À définir</SelectItem>
                  {vehicles.map((v) => (
                    <SelectItem key={v.id} value={v.id}>
                      {v.brand} {v.model} – {v.version}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1">
              <Label>Source d&apos;acquisition</Label>
              <Select
                value={form.source}
                onValueChange={(v) => setForm({ ...form, source: v as LeadSource })}
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {Object.entries(LEAD_SOURCE_LABELS).map(([k, l]) => (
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
                onValueChange={(v) => setForm({ ...form, priority: v as PriorityLevel })}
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

            <div className="space-y-1">
              <Label>Budget estimé (MAD)</Label>
              <Input
                type="number"
                min={0}
                value={form.estimated_budget}
                onChange={(e) => setForm({ ...form, estimated_budget: e.target.value })}
                placeholder="Ex : 250000"
              />
            </div>

            <div className="space-y-1">
              <Label>Délai d&apos;achat</Label>
              <Select
                value={form.purchase_timeline || "none"}
                onValueChange={(v) =>
                  setForm({ ...form, purchase_timeline: v === "none" ? "" : v })
                }
              >
                <SelectTrigger>
                  <SelectValue placeholder="Sélectionner..." />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="none">Non précisé</SelectItem>
                  {PURCHASE_TIMELINES.map((t) => (
                    <SelectItem key={t} value={t}>
                      {t}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1">
              <Label>Préférence financement</Label>
              <Select
                value={form.financing_preference || "none"}
                onValueChange={(v) =>
                  setForm({
                    ...form,
                    financing_preference: v === "none" ? "" : (v as PaymentMethod),
                  })
                }
              >
                <SelectTrigger>
                  <SelectValue placeholder="Choisir..." />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="none">Non précisé</SelectItem>
                  {Object.entries(PAYMENT_METHOD_LABELS).map(([k, l]) => (
                    <SelectItem key={k} value={k}>
                      {l}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1">
              <Label>Prochaine relance</Label>
              <Input
                type="datetime-local"
                value={form.next_follow_up_at}
                onChange={(e) => setForm({ ...form, next_follow_up_at: e.target.value })}
              />
            </div>

            <div className="space-y-1 sm:col-span-2">
              <Label>Notes commerciales</Label>
              <Textarea
                value={form.notes}
                onChange={(e) => setForm({ ...form, notes: e.target.value })}
                placeholder="Besoins spécifiques, options recherchées..."
              />
            </div>

            <DialogFooter className="sm:col-span-2">
              <Button type="button" variant="outline" onClick={() => setDialogOpen(false)}>
                Annuler
              </Button>
              <Button type="submit" variant="navy" disabled={saving}>
                {saving ? "Création..." : "Ajouter au pipeline"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
