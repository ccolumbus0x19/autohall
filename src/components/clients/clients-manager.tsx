"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Archive,
  Building2,
  Download,
  ExternalLink,
  MessageCircle,
  Pencil,
  Phone,
  Plus,
  RotateCcw,
  Search,
  User,
  Users,
} from "lucide-react";
import { toast } from "sonner";
import {
  createCustomerAction,
  toggleArchiveCustomerAction,
  updateCustomerAction,
} from "@/actions/customers";
import {
  CHANNEL_LABELS,
  CUSTOMER_TYPE_LABELS,
  LEAD_SOURCE_LABELS,
  MOROCCAN_CITIES,
} from "@/lib/constants";
import {
  buildWhatsAppLink,
  formatDateFR,
  formatMoroccanPhone,
} from "@/lib/domain/formatters";
import { PageHeader, EmptyState } from "@/components/layout/page-header";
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
  CommunicationChannel,
  Customer,
  CustomerType,
  LeadSource,
  Profile,
} from "@/types/database";

interface ClientsManagerProps {
  initialCustomers: Customer[];
  teamMembers: Pick<Profile, "id" | "full_name">[];
  canAssign: boolean;
}

const emptyForm = {
  full_name: "",
  phone: "",
  secondary_phone: "",
  email: "",
  cin: "",
  city: "Casablanca",
  address: "",
  profession: "",
  company_name: "",
  customer_type: "individual" as CustomerType,
  preferred_channel: "whatsapp" as CommunicationChannel,
  source: "walk_in" as LeadSource,
  assigned_to: "",
  notes: "",
};

export function ClientsManager({
  initialCustomers,
  teamMembers,
  canAssign,
}: ClientsManagerProps) {
  const router = useRouter();
  const [search, setSearch] = useState("");
  const [typeFilter, setTypeFilter] = useState<string>("all");
  const [sourceFilter, setSourceFilter] = useState<string>("all");
  const [showArchived, setShowArchived] = useState(false);
  const [sortBy, setSortBy] = useState<"recent" | "name">("recent");
  const [page, setPage] = useState(1);
  const pageSize = 12;

  const [dialogOpen, setDialogOpen] = useState(false);
  const [editing, setEditing] = useState<Customer | null>(null);
  const [form, setForm] = useState(emptyForm);
  const [saving, setSaving] = useState(false);
  const [duplicateInfo, setDuplicateInfo] = useState<{
    id: string;
    full_name: string;
    phone: string;
    matchField: "phone" | "email";
  } | null>(null);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = initialCustomers.filter((c) => {
      if (c.is_archived !== showArchived) return false;
      if (typeFilter !== "all" && c.customer_type !== typeFilter) return false;
      if (sourceFilter !== "all" && c.source !== sourceFilter) return false;
      if (!q) return true;
      return (
        c.full_name.toLowerCase().includes(q) ||
        c.phone.toLowerCase().includes(q) ||
        c.phone_normalized.toLowerCase().includes(q) ||
        (c.email ?? "").toLowerCase().includes(q) ||
        (c.cin ?? "").toLowerCase().includes(q) ||
        c.city.toLowerCase().includes(q) ||
        (c.company_name ?? "").toLowerCase().includes(q)
      );
    });
    return list.sort((a, b) =>
      sortBy === "name"
        ? a.full_name.localeCompare(b.full_name, "fr")
        : new Date(b.created_at).getTime() - new Date(a.created_at).getTime()
    );
  }, [initialCustomers, search, typeFilter, sourceFilter, showArchived, sortBy]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const paginated = filtered.slice((page - 1) * pageSize, page * pageSize);

  const openCreate = () => {
    setEditing(null);
    setDuplicateInfo(null);
    setForm(emptyForm);
    setDialogOpen(true);
  };

  const openEdit = (c: Customer) => {
    setEditing(c);
    setDuplicateInfo(null);
    setForm({
      full_name: c.full_name,
      phone: c.phone,
      secondary_phone: c.secondary_phone ?? "",
      email: c.email ?? "",
      cin: c.cin ?? "",
      city: c.city,
      address: c.address ?? "",
      profession: c.profession ?? "",
      company_name: c.company_name ?? "",
      customer_type: c.customer_type,
      preferred_channel: c.preferred_channel,
      source: c.source,
      assigned_to: c.assigned_to ?? "",
      notes: c.notes ?? "",
    });
    setDialogOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setDuplicateInfo(null);
    try {
      const res = editing
        ? await updateCustomerAction(editing.id, form)
        : await createCustomerAction(form);

      if (!res.success) {
        if (res.duplicate) {
          setDuplicateInfo({
            id: res.duplicate.id,
            full_name: res.duplicate.full_name,
            phone: res.duplicate.phone,
            matchField: res.duplicate.matchField,
          });
        }
        toast.error(res.error ?? "Impossible d'enregistrer le client.");
        return;
      }

      toast.success(editing ? "Fiche client mise à jour" : "Client créé avec succès");
      setDialogOpen(false);
      router.refresh();
    } finally {
      setSaving(false);
    }
  };

  const handleArchiveToggle = async (c: Customer) => {
    const res = await toggleArchiveCustomerAction(c.id, !c.is_archived);
    if (!res.success) {
      toast.error(res.error ?? "Erreur lors de l'opération");
      return;
    }
    toast.success(c.is_archived ? "Client restauré" : "Client archivé");
    router.refresh();
  };

  return (
    <div className="space-y-5">
      <PageHeader
        title="Gestion des clients"
        description={`${filtered.length} client(s) ${showArchived ? "archivé(s)" : "actif(s)"} · Détection automatique des doublons (+212 / e-mail)`}
        actions={
          <>
            <Button asChild variant="outline" size="sm">
              <a href="/api/customers/export">
                <Download className="h-4 w-4" />
                Exporter CSV
              </a>
            </Button>
            <Button variant="navy" size="sm" onClick={openCreate}>
              <Plus className="h-4 w-4" />
              Nouveau client
            </Button>
          </>
        }
      />

      {/* Filtres */}
      <Card className="p-4">
        <div className="grid gap-3 md:grid-cols-12">
          <div className="relative md:col-span-4">
            <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
            <Input
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
              placeholder="Nom, téléphone, e-mail, CIN, ville..."
              className="pl-9"
            />
          </div>
          <div className="md:col-span-2">
            <Select
              value={typeFilter}
              onValueChange={(v) => {
                setTypeFilter(v);
                setPage(1);
              }}
            >
              <SelectTrigger>
                <SelectValue placeholder="Type" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">Tous les types</SelectItem>
                <SelectItem value="individual">Particulier</SelectItem>
                <SelectItem value="company">Entreprise</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div className="md:col-span-2">
            <Select
              value={sourceFilter}
              onValueChange={(v) => {
                setSourceFilter(v);
                setPage(1);
              }}
            >
              <SelectTrigger>
                <SelectValue placeholder="Source" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">Toutes sources</SelectItem>
                {Object.entries(LEAD_SOURCE_LABELS).map(([k, label]) => (
                  <SelectItem key={k} value={k}>
                    {label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="md:col-span-2">
            <Select value={sortBy} onValueChange={(v) => setSortBy(v as "recent" | "name")}>
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="recent">Plus récents</SelectItem>
                <SelectItem value="name">Nom (A-Z)</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div className="md:col-span-2">
            <Button
              variant={showArchived ? "secondary" : "outline"}
              className="w-full"
              onClick={() => {
                setShowArchived(!showArchived);
                setPage(1);
              }}
            >
              <Archive className="h-4 w-4" />
              {showArchived ? "Voir actifs" : "Voir archivés"}
            </Button>
          </div>
        </div>
      </Card>

      {/* Tableau */}
      {paginated.length === 0 ? (
        <EmptyState
          icon={Users}
          title={showArchived ? "Aucun client archivé" : "Aucun client trouvé"}
          description={
            search
              ? "Essayez de modifier vos filtres ou votre recherche."
              : "Ajoutez votre premier client pour démarrer le suivi commercial."
          }
          action={
            !showArchived && (
              <Button variant="navy" size="sm" onClick={openCreate}>
                <Plus className="h-4 w-4" />
                Créer un client
              </Button>
            )
          }
        />
      ) : (
        <Card className="overflow-hidden">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Client</TableHead>
                <TableHead>Type</TableHead>
                <TableHead>Téléphone</TableHead>
                <TableHead>Ville</TableHead>
                <TableHead>Source</TableHead>
                <TableHead>Créé le</TableHead>
                <TableHead className="text-right">Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {paginated.map((c) => (
                <TableRow key={c.id}>
                  <TableCell>
                    <Link
                      href={`/clients/${c.id}`}
                      className="font-semibold text-[#0b192c] hover:text-[#1d4ed8] transition-colors"
                    >
                      {c.full_name}
                    </Link>
                    {c.company_name && (
                      <p className="text-xs text-slate-500">{c.company_name}</p>
                    )}
                    {c.email && <p className="text-xs text-slate-400">{c.email}</p>}
                  </TableCell>
                  <TableCell>
                    <Badge variant={c.customer_type === "company" ? "navy" : "secondary"}>
                      {c.customer_type === "company" ? (
                        <Building2 className="h-3 w-3" />
                      ) : (
                        <User className="h-3 w-3" />
                      )}
                      {CUSTOMER_TYPE_LABELS[c.customer_type]}
                    </Badge>
                  </TableCell>
                  <TableCell className="tabular-nums whitespace-nowrap">
                    {formatMoroccanPhone(c.phone)}
                  </TableCell>
                  <TableCell>{c.city}</TableCell>
                  <TableCell>
                    <Badge variant="outline">{LEAD_SOURCE_LABELS[c.source]}</Badge>
                  </TableCell>
                  <TableCell className="tabular-nums text-xs text-slate-500 whitespace-nowrap">
                    {formatDateFR(c.created_at)}
                  </TableCell>
                  <TableCell className="text-right">
                    <div className="inline-flex items-center gap-1">
                      <Button asChild variant="ghost" size="icon-sm" title="Appeler">
                        <a href={`tel:${c.phone_normalized}`}>
                          <Phone className="h-3.5 w-3.5 text-slate-600" />
                        </a>
                      </Button>
                      <Button asChild variant="ghost" size="icon-sm" title="Ouvrir WhatsApp">
                        <a
                          href={buildWhatsAppLink(c.phone)}
                          target="_blank"
                          rel="noopener noreferrer"
                        >
                          <MessageCircle className="h-3.5 w-3.5 text-emerald-600" />
                        </a>
                      </Button>
                      <Button
                        variant="ghost"
                        size="icon-sm"
                        title="Modifier"
                        onClick={() => openEdit(c)}
                      >
                        <Pencil className="h-3.5 w-3.5 text-slate-600" />
                      </Button>
                      <Button
                        variant="ghost"
                        size="icon-sm"
                        title={c.is_archived ? "Restaurer" : "Archiver"}
                        onClick={() => handleArchiveToggle(c)}
                      >
                        {c.is_archived ? (
                          <RotateCcw className="h-3.5 w-3.5 text-blue-600" />
                        ) : (
                          <Archive className="h-3.5 w-3.5 text-slate-500" />
                        )}
                      </Button>
                      <Button asChild variant="ghost" size="icon-sm" title="Voir la fiche">
                        <Link href={`/clients/${c.id}`}>
                          <ExternalLink className="h-3.5 w-3.5 text-[#1d4ed8]" />
                        </Link>
                      </Button>
                    </div>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>

          {/* Pagination */}
          {totalPages > 1 && (
            <div className="flex items-center justify-between border-t border-slate-100 px-4 py-3 text-xs text-slate-500">
              <span>
                Page {page} sur {totalPages} ({filtered.length} résultats)
              </span>
              <div className="flex gap-2">
                <Button
                  variant="outline"
                  size="sm"
                  disabled={page === 1}
                  onClick={() => setPage((p) => p - 1)}
                >
                  Précédent
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  disabled={page === totalPages}
                  onClick={() => setPage((p) => p + 1)}
                >
                  Suivant
                </Button>
              </div>
            </div>
          )}
        </Card>
      )}

      {/* Modal création / édition */}
      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent className="max-w-2xl">
          <DialogHeader>
            <DialogTitle>
              {editing ? "Modifier la fiche client" : "Nouveau client"}
            </DialogTitle>
            <DialogDescription>
              La détection de doublons vérifie automatiquement le téléphone (+212) et
              l&apos;e-mail dans votre concession.
            </DialogDescription>
          </DialogHeader>

          {duplicateInfo && (
            <div className="flex items-center justify-between gap-3 rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">
              <span>
                Doublon détecté ({duplicateInfo.matchField === "phone" ? "téléphone" : "e-mail"}) :{" "}
                <strong>{duplicateInfo.full_name}</strong> ({duplicateInfo.phone})
              </span>
              <Button asChild size="sm" variant="outline">
                <Link href={`/clients/${duplicateInfo.id}`}>Ouvrir la fiche</Link>
              </Button>
            </div>
          )}

          <form onSubmit={handleSave} className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1 sm:col-span-2">
              <Label>Nom complet *</Label>
              <Input
                required
                value={form.full_name}
                onChange={(e) => setForm({ ...form, full_name: e.target.value })}
                placeholder="Ex : Karim El Fassi"
              />
            </div>

            <div className="space-y-1">
              <Label>Téléphone principal (+212) *</Label>
              <Input
                required
                value={form.phone}
                onChange={(e) => setForm({ ...form, phone: e.target.value })}
                placeholder="+212 6 12 34 56 78"
              />
            </div>

            <div className="space-y-1">
              <Label>Téléphone secondaire</Label>
              <Input
                value={form.secondary_phone}
                onChange={(e) => setForm({ ...form, secondary_phone: e.target.value })}
                placeholder="+212 5 22 ..."
              />
            </div>

            <div className="space-y-1">
              <Label>E-mail</Label>
              <Input
                type="email"
                value={form.email}
                onChange={(e) => setForm({ ...form, email: e.target.value })}
                placeholder="client@exemple.ma"
              />
            </div>

            <div className="space-y-1">
              <Label>CIN (optionnel)</Label>
              <Input
                value={form.cin}
                onChange={(e) => setForm({ ...form, cin: e.target.value })}
                placeholder="Ex : AB123456"
              />
            </div>

            <div className="space-y-1">
              <Label>Type de client</Label>
              <Select
                value={form.customer_type}
                onValueChange={(v) =>
                  setForm({ ...form, customer_type: v as CustomerType })
                }
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="individual">Particulier</SelectItem>
                  <SelectItem value="company">Entreprise</SelectItem>
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1">
              <Label htmlFor="customer-city">Ville *</Label>
              <Input
                id="customer-city"
                list="moroccan-cities-list"
                required
                minLength={2}
                maxLength={80}
                value={form.city}
                onChange={(e) => setForm({ ...form, city: e.target.value })}
                placeholder="Ex : Casablanca, Settat, Khouribga..."
              />
              <datalist id="moroccan-cities-list">
                {MOROCCAN_CITIES.map((city) => (
                  <option key={city} value={city} />
                ))}
              </datalist>
            </div>

            <div className="space-y-1">
              <Label>Société (optionnel)</Label>
              <Input
                value={form.company_name}
                onChange={(e) => setForm({ ...form, company_name: e.target.value })}
              />
            </div>

            <div className="space-y-1">
              <Label>Profession</Label>
              <Input
                value={form.profession}
                onChange={(e) => setForm({ ...form, profession: e.target.value })}
              />
            </div>

            <div className="space-y-1">
              <Label>Canal préféré</Label>
              <Select
                value={form.preferred_channel}
                onValueChange={(v) =>
                  setForm({ ...form, preferred_channel: v as CommunicationChannel })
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

            <div className="space-y-1 sm:col-span-2">
              <Label>Adresse</Label>
              <Input
                value={form.address}
                onChange={(e) => setForm({ ...form, address: e.target.value })}
              />
            </div>

            {canAssign && teamMembers.length > 0 && (
              <div className="space-y-1 sm:col-span-2">
                <Label>Conseiller commercial assigné</Label>
                <Select
                  value={form.assigned_to || "auto"}
                  onValueChange={(v) =>
                    setForm({ ...form, assigned_to: v === "auto" ? "" : v })
                  }
                >
                  <SelectTrigger>
                    <SelectValue placeholder="Sélectionner un conseiller" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="auto">Assignation automatique (moi)</SelectItem>
                    {teamMembers.map((m) => (
                      <SelectItem key={m.id} value={m.id}>
                        {m.full_name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            )}

            <div className="space-y-1 sm:col-span-2">
              <Label>Notes générales</Label>
              <Textarea
                value={form.notes}
                onChange={(e) => setForm({ ...form, notes: e.target.value })}
                placeholder="Préférences, disponibilité horaire, reprise envisagée..."
              />
            </div>

            <DialogFooter className="sm:col-span-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => setDialogOpen(false)}
              >
                Annuler
              </Button>
              <Button type="submit" variant="navy" disabled={saving}>
                {saving
                  ? "Enregistrement..."
                  : editing
                  ? "Enregistrer les modifications"
                  : "Créer le client"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
