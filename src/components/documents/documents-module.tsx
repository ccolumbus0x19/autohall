"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Download,
  FileText,
  FolderOpen,
  ShieldCheck,
  Trash2,
  Upload,
} from "lucide-react";
import { toast } from "sonner";
import {
  deleteCustomerDocumentAction,
  uploadCustomerDocumentAction,
} from "@/actions/documents";
import { DOCUMENT_CATEGORY_LABELS } from "@/lib/constants";
import { formatDateFR, formatFileSize } from "@/lib/domain/formatters";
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
import type { Customer, CustomerDocument, DocumentCategory } from "@/types/database";

export function DocumentsModule({
  documents,
  customers,
}: {
  documents: CustomerDocument[];
  customers: Pick<Customer, "id" | "full_name">[];
}) {
  const router = useRouter();
  const [dialogOpen, setDialogOpen] = useState(false);
  const [catFilter, setCatFilter] = useState("all");
  const [customerId, setCustomerId] = useState("");
  const [category, setCategory] = useState<DocumentCategory>("cin");
  const [title, setTitle] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [uploading, setUploading] = useState(false);

  const filtered = documents.filter(
    (d) => catFilter === "all" || d.category === catFilter
  );

  const handleUpload = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!file || !customerId) {
      toast.error("Veuillez sélectionner un client et un fichier");
      return;
    }
    setUploading(true);
    try {
      const fd = new FormData();
      fd.append("file", file);
      fd.append("customer_id", customerId);
      fd.append("category", category);
      fd.append("title", title || file.name);
      const res = await uploadCustomerDocumentAction(fd);
      if (!res.success) {
        toast.error(res.error ?? "Échec du téléversement");
        return;
      }
      toast.success("Document importé dans le coffre privé Supabase");
      setDialogOpen(false);
      setFile(null);
      setTitle("");
      router.refresh();
    } finally {
      setUploading(false);
    }
  };

  const handleDelete = async (id: string) => {
    const res = await deleteCustomerDocumentAction(id);
    if (!res.success) {
      toast.error(res.error ?? "Suppression refusée");
      return;
    }
    toast.success("Document supprimé");
    router.refresh();
  };

  return (
    <div className="space-y-5">
      <PageHeader
        title="Gestion documentaire sécurisée"
        description="Stockage privé Supabase Storage avec URL signées temporaires et contrôle d'accès RLS."
        actions={
          <Button variant="navy" size="sm" onClick={() => setDialogOpen(true)}>
            <Upload className="h-4 w-4" />
            Importer un document
          </Button>
        }
      />

      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-2 text-xs text-slate-600">
          <ShieldCheck className="h-4 w-4 text-emerald-600" />
          Bucket privé chiffré : <code>customer-documents</code> (PDF, JPG, PNG, WebP · max 10 Mo)
        </div>
        <Select value={catFilter} onValueChange={setCatFilter}>
          <SelectTrigger className="w-52 bg-white">
            <SelectValue placeholder="Catégorie" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">Toutes catégories</SelectItem>
            {Object.entries(DOCUMENT_CATEGORY_LABELS).map(([k, l]) => (
              <SelectItem key={k} value={k}>
                {l}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      {filtered.length === 0 ? (
        <EmptyState
          icon={FolderOpen}
          title="Aucun document enregistré"
          description="Centralisez CIN, permis de conduire, bons de commande, dossiers de financement et reçus."
          action={
            <Button variant="navy" size="sm" onClick={() => setDialogOpen(true)}>
              <Upload className="h-4 w-4" />
              Importer un document
            </Button>
          }
        />
      ) : (
        <Card className="overflow-hidden">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Document</TableHead>
                <TableHead>Client</TableHead>
                <TableHead>Catégorie</TableHead>
                <TableHead>Taille</TableHead>
                <TableHead>Ajouté le</TableHead>
                <TableHead className="text-right">Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {filtered.map((d) => (
                <TableRow key={d.id}>
                  <TableCell>
                    <div className="flex items-center gap-2">
                      <FileText className="h-4 w-4 text-[#1d4ed8]" />
                      <span className="font-medium text-[#0b192c]">{d.title}</span>
                    </div>
                  </TableCell>
                  <TableCell>
                    <Link
                      href={`/clients/${d.customer_id}`}
                      className="text-sm text-[#1d4ed8] hover:underline"
                    >
                      {d.customer?.full_name ?? "Client"}
                    </Link>
                  </TableCell>
                  <TableCell>
                    <Badge variant="outline">{DOCUMENT_CATEGORY_LABELS[d.category]}</Badge>
                  </TableCell>
                  <TableCell className="text-xs text-slate-500 tabular-nums">
                    {formatFileSize(d.file_size)}
                  </TableCell>
                  <TableCell className="text-xs text-slate-500 tabular-nums">
                    {formatDateFR(d.created_at)}
                  </TableCell>
                  <TableCell className="text-right">
                    <div className="inline-flex gap-1">
                      <Button asChild variant="outline" size="sm">
                        <a
                          href={`/api/documents/${d.id}`}
                          target="_blank"
                          rel="noopener noreferrer"
                        >
                          <Download className="h-3.5 w-3.5" />
                          Ouvrir
                        </a>
                      </Button>
                      <Button
                        variant="ghost"
                        size="icon-sm"
                        onClick={() => handleDelete(d.id)}
                      >
                        <Trash2 className="h-3.5 w-3.5 text-rose-500" />
                      </Button>
                    </div>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </Card>
      )}

      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>Importer un document client</DialogTitle>
            <DialogDescription>
              Le fichier sera stocké dans un espace privé accessible uniquement aux membres
              autorisés de votre concession.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleUpload} className="space-y-4">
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
              <Label>Catégorie</Label>
              <Select
                value={category}
                onValueChange={(v) => setCategory(v as DocumentCategory)}
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {Object.entries(DOCUMENT_CATEGORY_LABELS).map(([k, l]) => (
                    <SelectItem key={k} value={k}>
                      {l}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1">
              <Label>Intitulé</Label>
              <Input
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Ex : CIN Recto/Verso"
              />
            </div>
            <div className="space-y-1">
              <Label>Fichier *</Label>
              <Input
                type="file"
                required
                accept="application/pdf,image/jpeg,image/png,image/webp"
                onChange={(e) => setFile(e.target.files?.[0] ?? null)}
              />
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setDialogOpen(false)}>
                Annuler
              </Button>
              <Button type="submit" variant="navy" disabled={uploading}>
                {uploading ? "Import en cours..." : "Importer"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
