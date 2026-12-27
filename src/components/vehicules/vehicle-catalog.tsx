"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
  Archive,
  Camera,
  CarFront,
  FileText,
  Fuel,
  Gauge,
  Images,
  Info,
  Pencil,
  Plus,
  Search,
  Settings2,
} from "lucide-react";
import { toast } from "sonner";
import {
  archiveVehicleAction,
  createVehicleAction,
  updateVehicleAction,
} from "@/actions/vehicles";
import {
  FUEL_TYPE_LABELS,
  TRANSMISSION_LABELS,
  VEHICLE_AVAILABILITY_COLORS,
  VEHICLE_AVAILABILITY_LABELS,
} from "@/lib/constants";
import { formatMAD } from "@/lib/domain/formatters";
import { cn } from "@/lib/utils";
import { EmptyState, PageHeader } from "@/components/layout/page-header";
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
  VehicleImageManager,
  type VehicleImageManagerHandle,
} from "@/components/vehicules/vehicle-image-manager";
import {
  VehicleImageLightbox,
  type LightboxImageItem,
} from "@/components/vehicules/vehicle-image-lightbox";
import {
  VehicleSpecSheetUploader,
  type VehicleSpecSheetUploaderHandle,
} from "@/components/vehicules/vehicle-spec-sheet-uploader";
import type { VehicleSpecSheetMeta } from "@/actions/vehicle-spec-sheet";
import type {
  FuelType,
  TransmissionType,
  Vehicle,
  VehicleAvailability,
  VehicleImage,
} from "@/types/database";

const emptyForm = {
  brand: "",
  model: "",
  version: "",
  model_year: new Date().getFullYear(),
  fuel_type: "diesel" as FuelType,
  transmission: "manuelle" as TransmissionType,
  engine: "",
  horsepower: "",
  exterior_color: "",
  interior_color: "",
  selling_price: "",
  image_url: "",
  availability: "available" as VehicleAvailability,
  stock_reference: "",
};

function getPrimaryVehicleImageSrc(vehicle: Vehicle): string | null {
  const images = vehicle.images ?? [];
  if (images.length > 0) {
    const primary = images.find((img) => img.is_primary) ?? images[0];
    return primary.signed_url || `/api/vehicle-images/${primary.id}`;
  }
  return vehicle.image_url || null;
}

export function VehicleCatalog({
  dealershipId,
  initialVehicles,
  canManage,
}: {
  dealershipId: string;
  initialVehicles: Vehicle[];
  canManage: boolean;
}) {
  const router = useRouter();
  const [vehicles, setVehicles] = useState<Vehicle[]>(initialVehicles);
  const [search, setSearch] = useState("");
  const [availabilityFilter, setAvailabilityFilter] = useState("all");
  const [fuelFilter, setFuelFilter] = useState("all");
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editing, setEditing] = useState<Vehicle | null>(null);
  const [form, setForm] = useState(emptyForm);
  const [saving, setSaving] = useState(false);
  const [imagesBusy, setImagesBusy] = useState(false);
  const [specBusy, setSpecBusy] = useState(false);

  // Dialog rapide de gestion photo (accès 1 tap sur mobile)
  const [galleryVehicle, setGalleryVehicle] = useState<Vehicle | null>(null);
  const [galleryBusy, setGalleryBusy] = useState(false);

  // Lightbox plein écran depuis la carte catalogue
  const [lightboxVehicle, setLightboxVehicle] = useState<Vehicle | null>(null);

  const formImageManagerRef = useRef<VehicleImageManagerHandle>(null);
  const formSpecSheetRef = useRef<VehicleSpecSheetUploaderHandle>(null);

  useEffect(() => {
    setVehicles(initialVehicles);
  }, [initialVehicles]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return vehicles.filter((v) => {
      if (availabilityFilter !== "all" && v.availability !== availabilityFilter)
        return false;
      if (fuelFilter !== "all" && v.fuel_type !== fuelFilter) return false;
      if (!q) return true;
      return (
        v.brand.toLowerCase().includes(q) ||
        v.model.toLowerCase().includes(q) ||
        v.version.toLowerCase().includes(q) ||
        (v.stock_reference ?? "").toLowerCase().includes(q)
      );
    });
  }, [vehicles, search, availabilityFilter, fuelFilter]);

  const updateVehicleImagesLocal = (vehicleId: string, nextImages: VehicleImage[]) => {
    setVehicles((prev) =>
      prev.map((v) => (v.id === vehicleId ? { ...v, images: nextImages } : v))
    );
    setEditing((prev) => (prev && prev.id === vehicleId ? { ...prev, images: nextImages } : prev));
    setGalleryVehicle((prev) =>
      prev && prev.id === vehicleId ? { ...prev, images: nextImages } : prev
    );
  };

  const updateVehicleSpecLocal = (vehicleId: string, meta: VehicleSpecSheetMeta | null) => {
    const patch = meta ?? {
      spec_sheet_path: null,
      spec_sheet_filename: null,
      spec_sheet_size: null,
      spec_sheet_updated_at: null,
    };
    setVehicles((prev) => prev.map((v) => (v.id === vehicleId ? { ...v, ...patch } : v)));
    setEditing((prev) => (prev && prev.id === vehicleId ? { ...prev, ...patch } : prev));
  };

  const openCreate = () => {
    setEditing(null);
    setForm(emptyForm);
    setDialogOpen(true);
  };

  const openEdit = (v: Vehicle) => {
    setEditing(v);
    setForm({
      brand: v.brand,
      model: v.model,
      version: v.version,
      model_year: v.model_year,
      fuel_type: v.fuel_type,
      transmission: v.transmission,
      engine: v.engine ?? "",
      horsepower: v.horsepower ? String(v.horsepower) : "",
      exterior_color: v.exterior_color ?? "",
      interior_color: v.interior_color ?? "",
      selling_price: String(v.selling_price),
      image_url: v.image_url ?? "",
      availability: v.availability,
      stock_reference: v.stock_reference ?? "",
    });
    setDialogOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const payload = {
        ...form,
        model_year: Number(form.model_year),
        horsepower: form.horsepower ? Number(form.horsepower) : null,
        selling_price: Number(form.selling_price || 0),
        is_sample_data: false,
      };
      const res = editing
        ? await updateVehicleAction(editing.id, payload)
        : await createVehicleAction(payload);
      if (!res.success || !res.data) {
        toast.error(res.error ?? "Impossible d'enregistrer le véhicule");
        return;
      }

      const savedVehicle = res.data;
      const pendingCount = formImageManagerRef.current?.getPendingCount() ?? 0;
      const hasPendingSpec = formSpecSheetRef.current?.hasPending() ?? false;
      let hasMediaError = false;

      if (pendingCount > 0 && formImageManagerRef.current) {
        const uploadSummary = await formImageManagerRef.current.uploadPendingForVehicle(
          savedVehicle.id
        );
        if (uploadSummary.failed > 0) {
          hasMediaError = true;
        }
      }

      if (hasPendingSpec && formSpecSheetRef.current) {
        const okSpec = await formSpecSheetRef.current.uploadPendingForVehicle(savedVehicle.id);
        if (!okSpec) {
          hasMediaError = true;
        }
      }

      if (hasMediaError) {
        setEditing((prev) => prev ?? { ...savedVehicle, images: [] });
        router.refresh();
        return;
      }

      toast.success(editing ? "Véhicule mis à jour" : "Véhicule ajouté au catalogue");
      setDialogOpen(false);
      router.refresh();
    } finally {
      setSaving(false);
    }
  };

  const handleArchive = async (id: string) => {
    const res = await archiveVehicleAction(id);
    if (!res.success) {
      toast.error(res.error ?? "Erreur");
      return;
    }
    toast.success("Véhicule archivé");
    router.refresh();
  };

  const lightboxItems: LightboxImageItem[] = useMemo(() => {
    if (!lightboxVehicle) return [];
    const imgs = lightboxVehicle.images ?? [];
    if (imgs.length > 0) {
      return imgs.map((img) => ({
        id: img.id,
        url: img.signed_url || `/api/vehicle-images/${img.id}`,
        alt: `${lightboxVehicle.brand} ${lightboxVehicle.model} – ${img.original_filename}`,
        originalFilename: img.original_filename,
        originalSize: img.original_size,
        optimizedSize: img.optimized_size,
        width: img.width,
        height: img.height,
        isPrimary: img.is_primary,
        downloadHref: `/api/vehicle-images/${img.id}`,
      }));
    }
    if (lightboxVehicle.image_url) {
      return [
        {
          id: "legacy",
          url: lightboxVehicle.image_url,
          alt: `${lightboxVehicle.brand} ${lightboxVehicle.model}`,
          isPrimary: true,
        },
      ];
    }
    return [];
  }, [lightboxVehicle]);

  return (
    <div className="space-y-5">
      <PageHeader
        title="Catalogue véhicules"
        description="Catalogue configurable par les administrateurs et directeurs commerciaux."
        actions={
          canManage && (
            <Button variant="navy" size="sm" onClick={openCreate}>
              <Plus className="h-4 w-4" />
              Ajouter un véhicule
            </Button>
          )
        }
      />

      <div className="flex items-start gap-2.5 rounded-xl border border-blue-200 bg-blue-50/70 px-4 py-3 text-xs text-blue-900">
        <Info className="mt-0.5 h-4 w-4 shrink-0 text-[#1d4ed8]" />
        <p>
          Les fiches portant le badge <strong>Modèle exemple</strong> sont des modèles
          configurables d&apos;initialisation. Les photos ajoutées depuis mobile ou ordinateur sont
          automatiquement converties et optimisées en <strong>WebP</strong> avant stockage sécurisé.
        </p>
      </div>

      <Card className="p-4">
        <div className="grid gap-3 md:grid-cols-12">
          <div className="relative md:col-span-6">
            <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Marque, modèle, version, référence stock..."
              className="pl-9"
            />
          </div>
          <div className="md:col-span-3">
            <Select value={availabilityFilter} onValueChange={setAvailabilityFilter}>
              <SelectTrigger>
                <SelectValue placeholder="Disponibilité" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">Toutes disponibilités</SelectItem>
                {Object.entries(VEHICLE_AVAILABILITY_LABELS).map(([k, l]) => (
                  <SelectItem key={k} value={k}>
                    {l}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="md:col-span-3">
            <Select value={fuelFilter} onValueChange={setFuelFilter}>
              <SelectTrigger>
                <SelectValue placeholder="Motorisation" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">Toutes motorisations</SelectItem>
                {Object.entries(FUEL_TYPE_LABELS).map(([k, l]) => (
                  <SelectItem key={k} value={k}>
                    {l}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </div>
      </Card>

      {filtered.length === 0 ? (
        <EmptyState
          icon={CarFront}
          title="Aucun véhicule dans le catalogue"
          description="Ajoutez les modèles commercialisés par votre concession pour créer des devis et associer des prospects."
          action={
            canManage && (
              <Button variant="navy" size="sm" onClick={openCreate}>
                <Plus className="h-4 w-4" />
                Ajouter un véhicule
              </Button>
            )
          }
        />
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {filtered.map((v) => {
            const coverSrc = getPrimaryVehicleImageSrc(v);
            const photoCount = v.images?.length ?? 0;

            return (
              <Card
                key={v.id}
                className="overflow-hidden transition-shadow hover:shadow-md flex flex-col"
              >
                <div className="relative h-44 bg-gradient-to-br from-[#0b192c] to-[#1e3a5f] flex items-center justify-center group">
                  {coverSrc ? (
                    <img
                      src={coverSrc}
                      alt={`${v.brand} ${v.model}`}
                      loading="lazy"
                      decoding="async"
                      onClick={() => setLightboxVehicle(v)}
                      className="h-full w-full cursor-pointer object-cover transition-transform duration-300 group-hover:scale-[1.03]"
                    />
                  ) : (
                    <CarFront className="h-14 w-14 text-white/30" />
                  )}
                  <span
                    className={cn(
                      "absolute right-3 top-3 rounded-full border px-2.5 py-0.5 text-[11px] font-medium bg-white/95",
                      VEHICLE_AVAILABILITY_COLORS[v.availability]
                    )}
                  >
                    {VEHICLE_AVAILABILITY_LABELS[v.availability]}
                  </span>
                  {v.is_sample_data && (
                    <Badge variant="warning" className="absolute left-3 top-3">
                      Modèle exemple
                    </Badge>
                  )}

                  {/* Badge compteur galerie */}
                  {photoCount > 0 && (
                    <button
                      type="button"
                      onClick={() => setLightboxVehicle(v)}
                      className="absolute bottom-2.5 left-2.5 inline-flex items-center gap-1 rounded-full bg-black/65 px-2.5 py-1 text-[11px] font-medium text-white backdrop-blur-xs transition-colors hover:bg-black/80 cursor-pointer"
                    >
                      <Images className="h-3.5 w-3.5" />
                      {photoCount} photo{photoCount > 1 ? "s" : ""}
                    </button>
                  )}

                  {/* Bouton rapide appareil photo mobile/desktop */}
                  {canManage && (
                    <button
                      type="button"
                      onClick={() => setGalleryVehicle(v)}
                      title="Gérer ou prendre des photos"
                      className="absolute bottom-2.5 right-2.5 inline-flex items-center gap-1 rounded-full bg-white/95 px-2.5 py-1 text-[11px] font-medium text-[#0b192c] shadow-sm transition-colors hover:bg-white cursor-pointer"
                    >
                      <Camera className="h-3.5 w-3.5 text-[#1d4ed8]" />
                      Photos
                    </button>
                  )}
                </div>
                <CardContent className="flex flex-1 flex-col p-4">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-xs font-semibold uppercase tracking-wide text-[#1d4ed8]">
                        {v.brand} · {v.model_year}
                      </p>
                      <h3 className="truncate text-base font-semibold text-[#0b192c]">
                        {v.model}
                      </h3>
                      <p className="truncate text-xs text-slate-500">{v.version}</p>
                    </div>
                  </div>

                  <div className="mt-3 grid grid-cols-3 gap-2 rounded-lg bg-slate-50 p-2.5 text-[11px] text-slate-600">
                    <span className="flex items-center gap-1 truncate">
                      <Fuel className="h-3.5 w-3.5 text-slate-400 shrink-0" />
                      {FUEL_TYPE_LABELS[v.fuel_type]}
                    </span>
                    <span className="flex items-center gap-1 truncate">
                      <Settings2 className="h-3.5 w-3.5 text-slate-400 shrink-0" />
                      {TRANSMISSION_LABELS[v.transmission]}
                    </span>
                    <span className="flex items-center gap-1 truncate">
                      <Gauge className="h-3.5 w-3.5 text-slate-400 shrink-0" />
                      {v.horsepower ? `${v.horsepower} ch` : "—"}
                    </span>
                  </div>

                  <div className="mt-auto flex items-center justify-between border-t border-slate-100 pt-3.5 mt-4">
                    <div>
                      <p className="text-[10px] uppercase tracking-wide text-slate-400">
                        Tarif configuré
                      </p>
                      <p className="text-lg font-bold text-[#0b192c] tabular-nums">
                        {v.selling_price > 0 ? formatMAD(v.selling_price) : "À configurer"}
                      </p>
                    </div>
                    <div className="flex items-center gap-1">
                      {v.spec_sheet_path && (
                        <Button
                          asChild
                          variant="ghost"
                          size="icon-sm"
                          title={v.spec_sheet_filename || "Ouvrir la fiche technique client"}
                        >
                          <a
                            href={
                              v.spec_sheet_share_token
                                ? `/fiche-technique/${v.spec_sheet_share_token}`
                                : `/api/vehicles/${v.id}/spec-sheet`
                            }
                            target="_blank"
                            rel="noopener noreferrer"
                          >
                            <FileText className="h-4 w-4 text-red-600" />
                          </a>
                        </Button>
                      )}
                      {canManage && (
                        <>
                          <Button
                            variant="ghost"
                            size="icon-sm"
                            title="Photos du véhicule"
                            onClick={() => setGalleryVehicle(v)}
                          >
                            <Camera className="h-4 w-4 text-[#1d4ed8]" />
                          </Button>
                          <Button
                            variant="ghost"
                            size="icon-sm"
                            title="Modifier"
                            onClick={() => openEdit(v)}
                          >
                            <Pencil className="h-4 w-4 text-slate-600" />
                          </Button>
                          <Button
                            variant="ghost"
                            size="icon-sm"
                            title="Archiver"
                            onClick={() => handleArchive(v.id)}
                          >
                            <Archive className="h-4 w-4 text-slate-500" />
                          </Button>
                        </>
                      )}
                    </div>
                  </div>
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}

      {/* Modal création / édition complète avec galerie intégrée */}
      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent className="max-w-3xl">
          <DialogHeader>
            <DialogTitle>{editing ? "Modifier le véhicule" : "Ajouter un véhicule"}</DialogTitle>
            <DialogDescription>
              Renseignez les spécifications officielles, le tarif en MAD et les photos optimisées WebP.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleSave} className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1">
              <Label>Marque *</Label>
              <Input
                required
                value={form.brand}
                onChange={(e) => setForm({ ...form, brand: e.target.value })}
              />
            </div>
            <div className="space-y-1">
              <Label>Modèle *</Label>
              <Input
                required
                value={form.model}
                onChange={(e) => setForm({ ...form, model: e.target.value })}
              />
            </div>
            <div className="space-y-1">
              <Label>Version / Finition *</Label>
              <Input
                required
                value={form.version}
                onChange={(e) => setForm({ ...form, version: e.target.value })}
              />
            </div>
            <div className="space-y-1">
              <Label>Année modèle *</Label>
              <Input
                type="number"
                required
                value={form.model_year}
                onChange={(e) => setForm({ ...form, model_year: Number(e.target.value) })}
              />
            </div>
            <div className="space-y-1">
              <Label>Carburant</Label>
              <Select
                value={form.fuel_type}
                onValueChange={(v) => setForm({ ...form, fuel_type: v as FuelType })}
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {Object.entries(FUEL_TYPE_LABELS).map(([k, l]) => (
                    <SelectItem key={k} value={k}>
                      {l}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1">
              <Label>Boîte de vitesses</Label>
              <Select
                value={form.transmission}
                onValueChange={(v) =>
                  setForm({ ...form, transmission: v as TransmissionType })
                }
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {Object.entries(TRANSMISSION_LABELS).map(([k, l]) => (
                    <SelectItem key={k} value={k}>
                      {l}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1">
              <Label>Moteur</Label>
              <Input
                value={form.engine}
                onChange={(e) => setForm({ ...form, engine: e.target.value })}
                placeholder="Ex : 1.5L Turbo"
              />
            </div>
            <div className="space-y-1">
              <Label>Puissance (ch)</Label>
              <Input
                type="number"
                value={form.horsepower}
                onChange={(e) => setForm({ ...form, horsepower: e.target.value })}
              />
            </div>
            <div className="space-y-1">
              <Label>Couleur extérieure</Label>
              <Input
                value={form.exterior_color}
                onChange={(e) => setForm({ ...form, exterior_color: e.target.value })}
              />
            </div>
            <div className="space-y-1">
              <Label>Couleur intérieure</Label>
              <Input
                value={form.interior_color}
                onChange={(e) => setForm({ ...form, interior_color: e.target.value })}
              />
            </div>
            <div className="space-y-1">
              <Label>Prix de vente (MAD) *</Label>
              <Input
                type="number"
                min={0}
                required
                value={form.selling_price}
                onChange={(e) => setForm({ ...form, selling_price: e.target.value })}
              />
            </div>
            <div className="space-y-1">
              <Label>Disponibilité</Label>
              <Select
                value={form.availability}
                onValueChange={(v) =>
                  setForm({ ...form, availability: v as VehicleAvailability })
                }
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {Object.entries(VEHICLE_AVAILABILITY_LABELS).map(([k, l]) => (
                    <SelectItem key={k} value={k}>
                      {l}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1">
              <Label>Référence stock</Label>
              <Input
                value={form.stock_reference}
                onChange={(e) => setForm({ ...form, stock_reference: e.target.value })}
              />
            </div>
            <div className="space-y-1">
              <Label>URL image externe (optionnel)</Label>
              <Input
                type="url"
                value={form.image_url}
                onChange={(e) => setForm({ ...form, image_url: e.target.value })}
                placeholder="https://..."
              />
            </div>

            {/* Gestionnaire intelligent mobile & optimisation WebP */}
            <div className="sm:col-span-2 border-t border-slate-100 pt-4">
              <VehicleImageManager
                ref={formImageManagerRef}
                dealershipId={dealershipId}
                vehicleId={editing?.id ?? null}
                vehicleLabel={
                  editing
                    ? `${editing.brand} ${editing.model}`
                    : `${form.brand} ${form.model}`.trim() || "Nouveau véhicule"
                }
                initialImages={editing?.images ?? []}
                canManage={canManage}
                onImagesChange={(next) => {
                  if (editing) updateVehicleImagesLocal(editing.id, next);
                }}
                onBusyChange={setImagesBusy}
              />
            </div>

            {/* Fiche technique PDF */}
            <div className="sm:col-span-2 border-t border-slate-100 pt-4">
              <VehicleSpecSheetUploader
                ref={formSpecSheetRef}
                dealershipId={dealershipId}
                vehicleId={editing?.id ?? null}
                vehicleLabel={
                  editing
                    ? `${editing.brand} ${editing.model} ${editing.version}`
                    : `${form.brand} ${form.model}`.trim() || undefined
                }
                initialMeta={editing}
                canManage={canManage}
                onChange={(meta) => {
                  if (editing) updateVehicleSpecLocal(editing.id, meta);
                }}
                onBusyChange={setSpecBusy}
              />
            </div>

            <DialogFooter className="sm:col-span-2">
              <Button type="button" variant="outline" onClick={() => setDialogOpen(false)}>
                Annuler
              </Button>
              <Button type="submit" variant="navy" disabled={saving || imagesBusy || specBusy}>
                {saving
                  ? "Enregistrement..."
                  : imagesBusy || specBusy
                    ? "Traitement des fichiers..."
                    : editing
                      ? "Mettre à jour"
                      : "Ajouter"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Dialog rapide mobile pour gérer les photos d'un véhicule */}
      <Dialog
        open={Boolean(galleryVehicle)}
        onOpenChange={(open) => {
          if (!open) {
            setGalleryVehicle(null);
            router.refresh();
          }
        }}
      >
        <DialogContent className="max-w-3xl">
          <DialogHeader>
            <DialogTitle>
              Photos — {galleryVehicle?.brand} {galleryVehicle?.model}
            </DialogTitle>
            <DialogDescription>
              {galleryVehicle?.version} · Prenez des photos directement ou sélectionnez depuis votre galerie.
            </DialogDescription>
          </DialogHeader>
          {galleryVehicle && (
            <VehicleImageManager
              dealershipId={dealershipId}
              vehicleId={galleryVehicle.id}
              vehicleLabel={`${galleryVehicle.brand} ${galleryVehicle.model}`}
              initialImages={galleryVehicle.images ?? []}
              canManage={canManage}
              onImagesChange={(next) => updateVehicleImagesLocal(galleryVehicle.id, next)}
              onBusyChange={setGalleryBusy}
            />
          )}
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              disabled={galleryBusy}
              onClick={() => {
                setGalleryVehicle(null);
                router.refresh();
              }}
            >
              Fermer
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Lightbox plein écran depuis la carte */}
      <VehicleImageLightbox
        images={lightboxItems}
        open={Boolean(lightboxVehicle) && lightboxItems.length > 0}
        onOpenChange={(open) => {
          if (!open) setLightboxVehicle(null);
        }}
        title={
          lightboxVehicle
            ? `${lightboxVehicle.brand} ${lightboxVehicle.model} ${lightboxVehicle.version}`
            : "Galerie véhicule"
        }
      />
    </div>
  );
}
