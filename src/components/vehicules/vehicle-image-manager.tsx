"use client";

import {
  forwardRef,
  useCallback,
  useEffect,
  useImperativeHandle,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  DndContext,
  PointerSensor,
  TouchSensor,
  closestCenter,
  useSensor,
  useSensors,
  type DragEndEvent,
} from "@dnd-kit/core";
import {
  SortableContext,
  arrayMove,
  rectSortingStrategy,
  useSortable,
} from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  Camera,
  CheckCircle2,
  Eye,
  GripVertical,
  ImagePlus,
  Loader2,
  RefreshCw,
  RotateCw,
  Star,
  Trash2,
  UploadCloud,
} from "lucide-react";
import { toast } from "sonner";
import {
  deleteVehicleImageAction,
  registerVehicleImageAction,
  reorderVehicleImagesAction,
  replaceVehicleImageAction,
  setPrimaryVehicleImageAction,
} from "@/actions/vehicle-images";
import {
  MAX_IMAGE_HEIGHT,
  MAX_IMAGE_WIDTH,
  MAX_OPTIMIZED_BYTES,
  MAX_ORIGINAL_BYTES,
  MAX_VEHICLE_IMAGES,
  computeCompressionStats,
  formatBytesCompact,
  generateVehicleImageStoragePath,
} from "@/lib/images/format-detection";
import {
  optimizeVehicleImage,
  type OptimizationStage,
  type OptimizedImageResult,
} from "@/lib/images/optimizer";
import {
  removeStorageObjectBestEffort,
  uploadOptimizedWebPToStorage,
} from "@/lib/images/upload-client";
import { cn } from "@/lib/utils";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import {
  VehicleImageLightbox,
  type LightboxImageItem,
} from "./vehicle-image-lightbox";
import type { VehicleImage } from "@/types/database";

export type QueueItemStatus =
  | "queued"
  | "optimizing"
  | "ready"
  | "uploading"
  | "uploaded"
  | "error";

export interface PendingVehicleImageItem {
  id: string;
  sourceFile: File;
  rawPreviewUrl: string;
  status: QueueItemStatus;
  stage?: OptimizationStage;
  optimizationProgress: number;
  uploadProgress: number;
  optimized: OptimizedImageResult | null;
  error: string | null;
  isPrimary: boolean;
}

export interface VehicleImageManagerHandle {
  /** Téléverse toutes les photos en file d'attente pour un véhicule nouvellement créé. */
  uploadPendingForVehicle: (targetVehicleId: string) => Promise<{
    uploaded: number;
    failed: number;
  }>;
  /** Nombre de photos en attente d'envoi. */
  getPendingCount: () => number;
  /** Indique si une optimisation ou un envoi est actuellement en cours. */
  isBusy: () => boolean;
}

interface VehicleImageManagerProps {
  dealershipId: string;
  /** Null uniquement pendant la création d'un nouveau véhicule avant sa sauvegarde. */
  vehicleId: string | null;
  vehicleLabel?: string;
  initialImages?: VehicleImage[];
  canManage: boolean;
  onImagesChange?: (images: VehicleImage[]) => void;
  onBusyChange?: (busy: boolean) => void;
  className?: string;
}

const STAGE_LABELS: Record<OptimizationStage, string> = {
  inspecting: "Analyse du format…",
  converting_heic: "Conversion HEIC…",
  compressing: "Optimisation WebP…",
  validating: "Validation…",
};

function createItemId(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return `img_${Date.now()}_${Math.random().toString(36).slice(2, 9)}`;
}

function SortableSavedCard({
  image,
  index,
  total,
  canManage,
  isReplacing,
  replaceProgress,
  onSetPrimary,
  onMoveLeft,
  onMoveRight,
  onReplace,
  onDelete,
  onPreview,
}: {
  image: VehicleImage;
  index: number;
  total: number;
  canManage: boolean;
  isReplacing: boolean;
  replaceProgress: number;
  onSetPrimary: () => void;
  onMoveLeft: () => void;
  onMoveRight: () => void;
  onReplace: () => void;
  onDelete: () => void;
  onPreview: () => void;
}) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id: image.id,
    disabled: !canManage || isReplacing,
  });

  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
  };

  const stats = computeCompressionStats(image.original_size, image.optimized_size);
  const src = image.signed_url || `/api/vehicle-images/${image.id}`;

  return (
    <div
      ref={setNodeRef}
      style={style}
      className={cn(
        "group relative flex flex-col overflow-hidden rounded-xl border bg-white transition-shadow",
        image.is_primary ? "border-[#1d4ed8] ring-2 ring-[#1d4ed8]/15" : "border-slate-200",
        isDragging && "z-20 scale-[1.02] shadow-xl opacity-90"
      )}
    >
      <div className="relative aspect-[4/3] w-full overflow-hidden bg-slate-100">
        <img
          src={src}
          alt={image.original_filename}
          loading="lazy"
          decoding="async"
          onClick={onPreview}
          className="h-full w-full cursor-pointer object-cover transition-transform duration-200 group-hover:scale-[1.02]"
        />

        {canManage && (
          <button
            type="button"
            aria-label="Déplacer la photo"
            className="absolute left-2 top-2 flex h-7 w-7 cursor-grab items-center justify-center rounded-md bg-white/90 text-slate-700 shadow-sm backdrop-blur-xs hover:bg-white active:cursor-grabbing touch-none"
            {...attributes}
            {...listeners}
          >
            <GripVertical className="h-4 w-4" />
          </button>
        )}

        <div className="absolute right-2 top-2 flex items-center gap-1">
          {image.is_primary && (
            <Badge className="gap-1 bg-[#1d4ed8] px-2 py-0.5 text-[10px] text-white shadow-sm">
              <Star className="h-2.5 w-2.5 fill-current" />
              Principale
            </Badge>
          )}
          <span className="rounded-md bg-black/65 px-1.5 py-0.5 text-[10px] font-medium text-white">
            #{index + 1}
          </span>
        </div>

        <button
          type="button"
          onClick={onPreview}
          aria-label="Agrandir l'image"
          className="absolute bottom-2 right-2 flex h-7 w-7 items-center justify-center rounded-md bg-black/55 text-white opacity-90 transition-opacity hover:bg-black/75 sm:opacity-0 sm:group-hover:opacity-100 cursor-pointer"
        >
          <Eye className="h-3.5 w-3.5" />
        </button>

        {isReplacing && (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-[#0b192c]/70 p-3 text-white">
            <Loader2 className="h-5 w-5 animate-spin" />
            <span className="text-[11px] font-medium">
              Remplacement… {replaceProgress}%
            </span>
            <Progress value={replaceProgress} className="h-1.5 bg-white/20" />
          </div>
        )}
      </div>

      <div className="flex flex-1 flex-col gap-1.5 p-2.5">
        <div className="flex items-center justify-between gap-1 text-[11px]">
          <span className="truncate font-medium text-[#0b192c]" title={image.original_filename}>
            {image.original_filename}
          </span>
          <span className="shrink-0 rounded bg-emerald-50 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-700">
            -{stats.savedPercent.toFixed(1)}%
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[10px] text-slate-500">
          <span>{formatBytesCompact(image.original_size)} →</span>
          <strong className="text-slate-700">{formatBytesCompact(image.optimized_size)}</strong>
          <span>· WebP</span>
          {image.width && image.height && (
            <span>
              · {image.width}×{image.height}
            </span>
          )}
        </div>

        {canManage && (
          <div className="mt-auto flex items-center justify-between gap-1 border-t border-slate-100 pt-2">
            <div className="flex items-center gap-0.5">
              <Button
                type="button"
                variant="ghost"
                size="icon-sm"
                title="Déplacer avant"
                disabled={index === 0 || isReplacing}
                onClick={onMoveLeft}
              >
                <ArrowLeft className="h-3.5 w-3.5" />
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="icon-sm"
                title="Déplacer après"
                disabled={index === total - 1 || isReplacing}
                onClick={onMoveRight}
              >
                <ArrowRight className="h-3.5 w-3.5" />
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="icon-sm"
                title={image.is_primary ? "Image principale" : "Définir comme principale"}
                disabled={image.is_primary || isReplacing}
                onClick={onSetPrimary}
              >
                <Star
                  className={cn(
                    "h-3.5 w-3.5",
                    image.is_primary ? "fill-[#1d4ed8] text-[#1d4ed8]" : "text-slate-500"
                  )}
                />
              </Button>
            </div>
            <div className="flex items-center gap-0.5">
              <Button
                type="button"
                variant="ghost"
                size="icon-sm"
                title="Remplacer cette photo"
                disabled={isReplacing}
                onClick={onReplace}
              >
                <RefreshCw className="h-3.5 w-3.5 text-slate-600" />
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="icon-sm"
                title="Supprimer cette photo"
                disabled={isReplacing}
                onClick={onDelete}
              >
                <Trash2 className="h-3.5 w-3.5 text-red-500" />
              </Button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

export const VehicleImageManager = forwardRef<
  VehicleImageManagerHandle,
  VehicleImageManagerProps
>(function VehicleImageManager(
  {
    dealershipId,
    vehicleId,
    vehicleLabel,
    initialImages = [],
    canManage,
    onImagesChange,
    onBusyChange,
    className,
  },
  ref
) {
  const [savedImages, setSavedImages] = useState<VehicleImage[]>(initialImages);
  const [pendingItems, setPendingItems] = useState<PendingVehicleImageItem[]>([]);
  const [isDraggingOver, setIsDraggingOver] = useState(false);
  const [replacingId, setReplacingId] = useState<string | null>(null);
  const [replaceProgress, setReplaceProgress] = useState(0);
  const [isUploadingAll, setIsUploadingAll] = useState(false);
  const [lightboxOpen, setLightboxOpen] = useState(false);
  const [lightboxIndex, setLightboxIndex] = useState(0);

  const cameraInputRef = useRef<HTMLInputElement>(null);
  const galleryInputRef = useRef<HTMLInputElement>(null);
  const replaceSavedInputRef = useRef<HTMLInputElement>(null);
  const replacePendingInputRef = useRef<HTMLInputElement>(null);
  const replaceTargetSavedIdRef = useRef<string | null>(null);
  const replaceTargetPendingIdRef = useRef<string | null>(null);

  const activeUrlsRef = useRef<Set<string>>(new Set());
  const abortControllersRef = useRef<Map<string, AbortController>>(new Map());
  const pendingRef = useRef<PendingVehicleImageItem[]>([]);
  const savedRef = useRef<VehicleImage[]>([]);
  const optimizingCountRef = useRef(0);

  pendingRef.current = pendingItems;
  savedRef.current = savedImages;

  useEffect(() => {
    setSavedImages(initialImages);
  }, [initialImages, vehicleId]);

  // Libère toutes les URLs blob créées à la destruction (essentiel sur iOS Safari)
  useEffect(() => {
    const urls = activeUrlsRef.current;
    const aborters = abortControllersRef.current;
    return () => {
      aborters.forEach((ctrl) => ctrl.abort());
      aborters.clear();
      urls.forEach((url) => URL.revokeObjectURL(url));
      urls.clear();
    };
  }, []);

  const trackUrl = (url: string) => {
    activeUrlsRef.current.add(url);
    return url;
  };

  const revokeUrl = (url: string | null | undefined) => {
    if (!url) return;
    if (activeUrlsRef.current.has(url)) {
      URL.revokeObjectURL(url);
      activeUrlsRef.current.delete(url);
    }
  };

  const isAnyOptimizing = pendingItems.some(
    (p) => p.status === "queued" || p.status === "optimizing"
  );
  const isAnyUploading =
    isUploadingAll || pendingItems.some((p) => p.status === "uploading") || replacingId !== null;
  const isBusy = isAnyOptimizing || isAnyUploading;

  useEffect(() => {
    onBusyChange?.(isBusy);
  }, [isBusy, onBusyChange]);

  const updateSavedImages = useCallback(
    (updater: (prev: VehicleImage[]) => VehicleImage[]) => {
      setSavedImages((prev) => {
        const next = updater(prev);
        onImagesChange?.(next);
        return next;
      });
    },
    [onImagesChange]
  );

  const runOptimization = useCallback(async (itemId: string, file: File) => {
    setPendingItems((prev) =>
      prev.map((item) =>
        item.id === itemId
          ? {
              ...item,
              status: "optimizing",
              stage: "inspecting",
              optimizationProgress: 5,
              error: null,
            }
          : item
      )
    );

    optimizingCountRef.current += 1;
    try {
      const result = await optimizeVehicleImage(file, {
        maxWidth: MAX_IMAGE_WIDTH,
        maxHeight: MAX_IMAGE_HEIGHT,
        maxBytes: MAX_OPTIMIZED_BYTES,
        onStageChange: (stage, progress) => {
          setPendingItems((prev) =>
            prev.map((item) =>
              item.id === itemId
                ? { ...item, stage, optimizationProgress: progress }
                : item
            )
          );
        },
      });

      trackUrl(result.previewUrl);

      setPendingItems((prev) => {
        const exists = prev.some((item) => item.id === itemId);
        if (!exists) {
          // L'élément a été retiré pendant l'optimisation
          revokeUrl(result.previewUrl);
          return prev;
        }
        return prev.map((item) => {
          if (item.id !== itemId) return item;
          revokeUrl(item.rawPreviewUrl);
          return {
            ...item,
            status: "ready",
            optimizationProgress: 100,
            optimized: result,
            rawPreviewUrl: result.previewUrl,
            error: null,
          };
        });
      });
    } catch (err) {
      const message =
        err instanceof Error ? err.message : "Échec de l'optimisation de l'image.";
      setPendingItems((prev) =>
        prev.map((item) =>
          item.id === itemId
            ? {
                ...item,
                status: "error",
                stage: undefined,
                optimizationProgress: 0,
                error: message,
              }
            : item
        )
      );
    } finally {
      optimizingCountRef.current = Math.max(0, optimizingCountRef.current - 1);
    }
  }, []);

  /** Traite les fichiers sélectionnés de manière séquentielle afin de préserver la RAM mobile. */
  const enqueueFiles = useCallback(
    async (files: FileList | File[]) => {
      const fileArray = Array.from(files);
      if (fileArray.length === 0) return;

      const currentCount = savedRef.current.length + pendingRef.current.length;
      const remainingSlots = MAX_VEHICLE_IMAGES - currentCount;

      if (remainingSlots <= 0) {
        toast.error(`Limite atteinte : maximum ${MAX_VEHICLE_IMAGES} photos par véhicule.`);
        return;
      }

      const accepted = fileArray.slice(0, remainingSlots);
      if (fileArray.length > remainingSlots) {
        toast.warning(
          `Seules ${remainingSlots} photo(s) ont été ajoutées (limite : ${MAX_VEHICLE_IMAGES} par véhicule).`
        );
      }

      const hasExistingPrimary =
        savedRef.current.some((i) => i.is_primary) ||
        pendingRef.current.some((i) => i.isPrimary);

      const newItems: PendingVehicleImageItem[] = accepted.map((file, idx) => ({
        id: createItemId(),
        sourceFile: file,
        rawPreviewUrl: trackUrl(URL.createObjectURL(file)),
        status: "queued",
        optimizationProgress: 0,
        uploadProgress: 0,
        optimized: null,
        error: null,
        isPrimary: !hasExistingPrimary && idx === 0,
      }));

      setPendingItems((prev) => [...prev, ...newItems]);

      // Traitement asynchrone séquentiel non bloquant
      for (const item of newItems) {
        const stillPresent = pendingRef.current.some((p) => p.id === item.id) || newItems.some((n) => n.id === item.id);
        if (!stillPresent) continue;
        await runOptimization(item.id, item.sourceFile);
      }
    },
    [runOptimization]
  );

  const uploadSinglePending = useCallback(
    async (
      item: PendingVehicleImageItem,
      targetVehicleId: string,
      displayOrder: number
    ): Promise<VehicleImage | null> => {
      let optimized = item.optimized;

      // Si l'utilisateur soumet avant la fin de l'optimisation, on optimise maintenant
      if (!optimized) {
        await runOptimization(item.id, item.sourceFile);
        const refreshed = pendingRef.current.find((p) => p.id === item.id);
        optimized = refreshed?.optimized ?? null;
        if (!optimized) return null;
      }

      const storagePath = generateVehicleImageStoragePath({
        dealershipId,
        vehicleId: targetVehicleId,
        index: displayOrder,
        isPrimary: item.isPrimary,
      });

      const controller = new AbortController();
      abortControllersRef.current.set(item.id, controller);

      setPendingItems((prev) =>
        prev.map((p) =>
          p.id === item.id
            ? { ...p, status: "uploading", uploadProgress: 2, error: null }
            : p
        )
      );

      try {
        await uploadOptimizedWebPToStorage({
          storagePath,
          file: optimized.file,
          signal: controller.signal,
          onProgress: (pct) => {
            setPendingItems((prev) =>
              prev.map((p) => (p.id === item.id ? { ...p, uploadProgress: pct } : p))
            );
          },
        });

        // Enregistrement métadonnées côté serveur (+ vérification réelle & rollback si échec DB)
        const registerRes = await registerVehicleImageAction({
          vehicle_id: targetVehicleId,
          storage_path: storagePath,
          original_filename: optimized.originalFilename,
          optimized_size: optimized.optimizedSize,
          original_size: optimized.originalSize,
          mime_type: "image/webp",
          width: optimized.width || null,
          height: optimized.height || null,
          is_primary: item.isPrimary,
          display_order: displayOrder,
        });

        if (!registerRes.success || !registerRes.data) {
          await removeStorageObjectBestEffort(storagePath);
          throw new Error(registerRes.error ?? "Impossible d'enregistrer la photo.");
        }

        const created = registerRes.data;

        setPendingItems((prev) => {
          const target = prev.find((p) => p.id === item.id);
          if (target) {
            revokeUrl(target.rawPreviewUrl);
            revokeUrl(target.optimized?.previewUrl);
          }
          return prev.filter((p) => p.id !== item.id);
        });

        updateSavedImages((prev) => {
          const normalized = created.is_primary
            ? prev.map((img) => ({ ...img, is_primary: false }))
            : prev;
          return [...normalized, created].sort((a, b) => a.display_order - b.display_order);
        });

        return created;
      } catch (err) {
        const message =
          err instanceof Error ? err.message : "Échec de l'envoi de l'image.";
        setPendingItems((prev) =>
          prev.map((p) =>
            p.id === item.id
              ? { ...p, status: "error", uploadProgress: 0, error: message }
              : p
          )
        );
        return null;
      } finally {
        abortControllersRef.current.delete(item.id);
      }
    },
    [dealershipId, runOptimization, updateSavedImages]
  );

  const handleUploadAllPending = useCallback(
    async (targetVehicleId: string) => {
      const candidates = pendingRef.current.filter(
        (p) => p.status !== "uploaded" && p.status !== "uploading"
      );
      if (candidates.length === 0) return { uploaded: 0, failed: 0 };

      setIsUploadingAll(true);
      let uploaded = 0;
      let failed = 0;

      try {
        let baseOrder =
          savedRef.current.length > 0
            ? Math.max(...savedRef.current.map((s) => s.display_order)) + 1
            : 0;

        for (const item of candidates) {
          const res = await uploadSinglePending(item, targetVehicleId, baseOrder);
          if (res) {
            uploaded += 1;
            baseOrder += 1;
          } else {
            failed += 1;
          }
        }
      } finally {
        setIsUploadingAll(false);
      }

      if (uploaded > 0 && failed === 0) {
        toast.success(`${uploaded} photo(s) optimisée(s) et enregistrée(s) en WebP.`);
      } else if (uploaded > 0 && failed > 0) {
        toast.warning(`${uploaded} photo(s) envoyée(s), ${failed} en échec. Vous pouvez réessayer.`);
      } else if (failed > 0) {
        toast.error(`${failed} photo(s) n'ont pas pu être envoyées.`);
      }

      return { uploaded, failed };
    },
    [uploadSinglePending]
  );

  useImperativeHandle(
    ref,
    () => ({
      uploadPendingForVehicle: handleUploadAllPending,
      getPendingCount: () => pendingRef.current.length,
      isBusy: () =>
        isUploadingAll ||
        optimizingCountRef.current > 0 ||
        pendingRef.current.some((p) => p.status === "optimizing" || p.status === "uploading"),
    }),
    [handleUploadAllPending, isUploadingAll]
  );

  const handleRemovePending = (id: string) => {
    const aborter = abortControllersRef.current.get(id);
    if (aborter) {
      aborter.abort();
      abortControllersRef.current.delete(id);
    }
    setPendingItems((prev) => {
      const target = prev.find((p) => p.id === id);
      if (target) {
        revokeUrl(target.rawPreviewUrl);
        revokeUrl(target.optimized?.previewUrl);
      }
      const remaining = prev.filter((p) => p.id !== id);
      if (target?.isPrimary && remaining.length > 0 && !savedRef.current.some((s) => s.is_primary)) {
        remaining[0] = { ...remaining[0], isPrimary: true };
      }
      return remaining;
    });
  };

  const handleSetPendingPrimary = (id: string) => {
    setPendingItems((prev) => prev.map((p) => ({ ...p, isPrimary: p.id === id })));
  };

  const handleMovePending = (index: number, delta: -1 | 1) => {
    setPendingItems((prev) => {
      const target = index + delta;
      if (target < 0 || target >= prev.length) return prev;
      return arrayMove(prev, index, target);
    });
  };

  const handleReplacePendingSelected = async (file: File | null) => {
    const targetId = replaceTargetPendingIdRef.current;
    replaceTargetPendingIdRef.current = null;
    if (!file || !targetId) return;

    const newRawUrl = trackUrl(URL.createObjectURL(file));
    setPendingItems((prev) =>
      prev.map((p) => {
        if (p.id !== targetId) return p;
        revokeUrl(p.rawPreviewUrl);
        revokeUrl(p.optimized?.previewUrl);
        return {
          ...p,
          sourceFile: file,
          rawPreviewUrl: newRawUrl,
          optimized: null,
          status: "queued",
          optimizationProgress: 0,
          uploadProgress: 0,
          error: null,
        };
      })
    );

    await runOptimization(targetId, file);
  };

  const handleRetryPending = async (item: PendingVehicleImageItem) => {
    if (!item.optimized) {
      await runOptimization(item.id, item.sourceFile);
      return;
    }
    if (vehicleId) {
      const order =
        savedRef.current.length > 0
          ? Math.max(...savedRef.current.map((s) => s.display_order)) + 1
          : 0;
      const res = await uploadSinglePending(item, vehicleId, order);
      if (res) toast.success("Photo envoyée avec succès.");
    }
  };

  // --- Actions sur la galerie persistée ---
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 180, tolerance: 6 } })
  );

  const persistOrder = useCallback(
    async (nextOrder: VehicleImage[]) => {
      if (!vehicleId) return;
      const prevSnapshot = savedRef.current;
      updateSavedImages(() =>
        nextOrder.map((img, idx) => ({ ...img, display_order: idx }))
      );
      const res = await reorderVehicleImagesAction({
        vehicle_id: vehicleId,
        image_ids: nextOrder.map((i) => i.id),
      });
      if (!res.success) {
        updateSavedImages(() => prevSnapshot);
        toast.error(res.error ?? "Impossible de réordonner la galerie.");
      } else {
        toast.success("Ordre des photos mis à jour.");
      }
    },
    [vehicleId, updateSavedImages]
  );

  const handleDragEnd = (event: DragEndEvent) => {
    const { active, over } = event;
    if (!over || active.id === over.id) return;
    const oldIndex = savedImages.findIndex((i) => i.id === active.id);
    const newIndex = savedImages.findIndex((i) => i.id === over.id);
    if (oldIndex < 0 || newIndex < 0) return;
    const next = arrayMove(savedImages, oldIndex, newIndex);
    void persistOrder(next);
  };

  const handleMoveSaved = (index: number, delta: -1 | 1) => {
    const target = index + delta;
    if (target < 0 || target >= savedImages.length) return;
    const next = arrayMove(savedImages, index, target);
    void persistOrder(next);
  };

  const handleSetSavedPrimary = async (imageId: string) => {
    if (!vehicleId) return;
    const prevSnapshot = savedRef.current;
    updateSavedImages((prev) =>
      prev.map((img) => ({ ...img, is_primary: img.id === imageId }))
    );
    const res = await setPrimaryVehicleImageAction(vehicleId, imageId);
    if (!res.success) {
      updateSavedImages(() => prevSnapshot);
      toast.error(res.error ?? "Impossible de définir l'image principale.");
      return;
    }
    toast.success("Image principale mise à jour.");
  };

  const handleDeleteSaved = async (imageId: string) => {
    const res = await deleteVehicleImageAction(imageId);
    if (!res.success) {
      toast.error(res.error ?? "Suppression impossible.");
      return;
    }
    const promoted = res.data?.promotedPrimaryId ?? null;
    updateSavedImages((prev) =>
      prev
        .filter((img) => img.id !== imageId)
        .map((img) => (promoted ? { ...img, is_primary: img.id === promoted } : img))
    );
    toast.success("Photo supprimée.");
  };

  const handleReplaceSavedSelected = async (file: File | null) => {
    const targetId = replaceTargetSavedIdRef.current;
    replaceTargetSavedIdRef.current = null;
    if (!file || !targetId || !vehicleId) return;

    const existing = savedRef.current.find((i) => i.id === targetId);
    if (!existing) return;

    setReplacingId(targetId);
    setReplaceProgress(10);
    let newStoragePath: string | null = null;

    try {
      const optimized = await optimizeVehicleImage(file, {
        maxWidth: MAX_IMAGE_WIDTH,
        maxHeight: MAX_IMAGE_HEIGHT,
        maxBytes: MAX_OPTIMIZED_BYTES,
        onStageChange: (_stage, pct) => setReplaceProgress(Math.round(pct * 0.5)),
      });

      newStoragePath = generateVehicleImageStoragePath({
        dealershipId,
        vehicleId,
        index: existing.display_order,
        isPrimary: existing.is_primary,
      });

      await uploadOptimizedWebPToStorage({
        storagePath: newStoragePath,
        file: optimized.file,
        onProgress: (pct) => setReplaceProgress(50 + Math.round(pct * 0.45)),
      });

      const res = await replaceVehicleImageAction(targetId, {
        vehicle_id: vehicleId,
        storage_path: newStoragePath,
        original_filename: optimized.originalFilename,
        optimized_size: optimized.optimizedSize,
        original_size: optimized.originalSize,
        mime_type: "image/webp",
        width: optimized.width || null,
        height: optimized.height || null,
        is_primary: existing.is_primary,
        display_order: existing.display_order,
      });

      URL.revokeObjectURL(optimized.previewUrl);

      if (!res.success || !res.data) {
        if (newStoragePath) await removeStorageObjectBestEffort(newStoragePath);
        throw new Error(res.error ?? "Impossible de remplacer la photo.");
      }

      const replaced = res.data;
      setReplaceProgress(100);
      updateSavedImages((prev) =>
        prev.map((img) => (img.id === targetId ? replaced : img))
      );
      toast.success(
        `Photo remplacée (${formatBytesCompact(optimized.originalSize)} → ${formatBytesCompact(
          optimized.optimizedSize
        )}, -${optimized.savedPercent.toFixed(1)}%).`
      );
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Échec du remplacement.");
    } finally {
      setReplacingId(null);
      setReplaceProgress(0);
    }
  };

  // --- Statistiques globales & Lightbox ---
  const totalCount = savedImages.length + pendingItems.length;
  const readyToUploadCount = pendingItems.filter(
    (p) => p.status === "ready" || (p.status === "error" && Boolean(p.optimized))
  ).length;

  const optimizationSummary = useMemo(() => {
    const itemsWithSizes = [
      ...savedImages.map((i) => ({ o: i.original_size, n: i.optimized_size })),
      ...pendingItems
        .filter((p) => p.optimized)
        .map((p) => ({ o: p.optimized!.originalSize, n: p.optimized!.optimizedSize })),
    ];
    if (itemsWithSizes.length === 0) return null;
    const totalOrig = itemsWithSizes.reduce((s, x) => s + x.o, 0);
    const totalOpt = itemsWithSizes.reduce((s, x) => s + x.n, 0);
    return computeCompressionStats(totalOrig, totalOpt);
  }, [savedImages, pendingItems]);

  const lightboxItems: LightboxImageItem[] = useMemo(() => {
    const saved: LightboxImageItem[] = savedImages.map((img) => ({
      id: img.id,
      url: img.signed_url || `/api/vehicle-images/${img.id}`,
      alt: `${vehicleLabel ?? "Véhicule"} – ${img.original_filename}`,
      originalFilename: img.original_filename,
      originalSize: img.original_size,
      optimizedSize: img.optimized_size,
      width: img.width,
      height: img.height,
      isPrimary: img.is_primary,
      downloadHref: `/api/vehicle-images/${img.id}`,
    }));
    const pending: LightboxImageItem[] = pendingItems.map((p) => ({
      id: p.id,
      url: p.optimized?.previewUrl || p.rawPreviewUrl,
      alt: p.sourceFile.name,
      originalFilename: p.sourceFile.name,
      originalSize: p.optimized?.originalSize ?? p.sourceFile.size,
      optimizedSize: p.optimized?.optimizedSize ?? null,
      width: p.optimized?.width ?? null,
      height: p.optimized?.height ?? null,
      isPrimary: p.isPrimary,
    }));
    return [...saved, ...pending];
  }, [savedImages, pendingItems, vehicleLabel]);

  const openLightbox = (idx: number) => {
    setLightboxIndex(idx);
    setLightboxOpen(true);
  };

  const atLimit = totalCount >= MAX_VEHICLE_IMAGES;

  return (
    <div className={cn("space-y-3", className)}>
      {/* En-tête + compteur */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <p className="text-sm font-semibold text-[#0b192c]">Photos du véhicule</p>
          <p className="text-[11px] text-slate-500">
            Conversion automatique en WebP ({MAX_IMAGE_WIDTH} px max, cible 300–500 Ko, max{" "}
            {formatBytesCompact(MAX_OPTIMIZED_BYTES)}) avant envoi.
          </p>
        </div>
        <Badge
          variant={atLimit ? "warning" : "secondary"}
          className="tabular-nums text-[11px]"
        >
          {totalCount} / {MAX_VEHICLE_IMAGES} photos
        </Badge>
      </div>

      {/* Résumé global de compression */}
      {optimizationSummary && (
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-lg border border-emerald-200 bg-emerald-50/70 px-3 py-2 text-[11px] text-emerald-900">
          <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-600" />
          <span>
            Original : <strong>{formatBytesCompact(optimizationSummary.originalSize)}</strong>
          </span>
          <span>
            Optimisé (WebP) :{" "}
            <strong>{formatBytesCompact(optimizationSummary.optimizedSize)}</strong>
          </span>
          <span className="font-semibold text-emerald-700">
            Économie : {optimizationSummary.savedPercent.toFixed(1)}%
          </span>
        </div>
      )}

      {/* Deux actions séparées optimisées mobile + zone glisser-déposer desktop */}
      {canManage && (
        <div
          onDragOver={(e) => {
            e.preventDefault();
            if (!atLimit) setIsDraggingOver(true);
          }}
          onDragLeave={() => setIsDraggingOver(false)}
          onDrop={(e) => {
            e.preventDefault();
            setIsDraggingOver(false);
            if (!atLimit && e.dataTransfer.files?.length) {
              void enqueueFiles(e.dataTransfer.files);
            }
          }}
          className={cn(
            "rounded-xl border-2 border-dashed p-3 transition-colors sm:p-4",
            isDraggingOver
              ? "border-[#1d4ed8] bg-blue-50/70"
              : "border-slate-200 bg-slate-50/70"
          )}
        >
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            <Button
              type="button"
              variant="navy"
              disabled={atLimit}
              onClick={() => cameraInputRef.current?.click()}
              className="h-12 w-full justify-center gap-2 text-sm font-medium sm:h-11"
            >
              <Camera className="h-4 w-4" />
              Prendre une photo
            </Button>
            <Button
              type="button"
              variant="outline"
              disabled={atLimit}
              onClick={() => galleryInputRef.current?.click()}
              className="h-12 w-full justify-center gap-2 border-slate-300 bg-white text-sm font-medium sm:h-11"
            >
              <ImagePlus className="h-4 w-4 text-[#1d4ed8]" />
              Choisir depuis la galerie
            </Button>
          </div>

          <p className="mt-2 text-center text-[11px] text-slate-500">
            JPEG, PNG, HEIC/HEIF (iPhone), WebP, AVIF · Jusqu&apos;à{" "}
            {formatBytesCompact(MAX_ORIGINAL_BYTES)} par photo · Glisser-déposer possible sur ordinateur
          </p>

          {/* Entrées cachées distinctes : caméra arrière vs galerie multi-sélection */}
          <input
            ref={cameraInputRef}
            type="file"
            accept="image/*"
            capture="environment"
            className="hidden"
            onChange={(e) => {
              if (e.target.files?.length) void enqueueFiles(e.target.files);
              e.target.value = "";
            }}
          />
          <input
            ref={galleryInputRef}
            type="file"
            accept="image/*,.heic,.heif"
            multiple
            className="hidden"
            onChange={(e) => {
              if (e.target.files?.length) void enqueueFiles(e.target.files);
              e.target.value = "";
            }}
          />
          <input
            ref={replaceSavedInputRef}
            type="file"
            accept="image/*,.heic,.heif"
            className="hidden"
            onChange={(e) => {
              void handleReplaceSavedSelected(e.target.files?.[0] ?? null);
              e.target.value = "";
            }}
          />
          <input
            ref={replacePendingInputRef}
            type="file"
            accept="image/*,.heic,.heif"
            className="hidden"
            onChange={(e) => {
              void handleReplacePendingSelected(e.target.files?.[0] ?? null);
              e.target.value = "";
            }}
          />
        </div>
      )}

      {/* File d'attente avant téléversement (aperçu optimisé + stats + retry) */}
      {pendingItems.length > 0 && (
        <div className="space-y-2.5 rounded-xl border border-blue-200 bg-blue-50/40 p-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-xs font-semibold text-[#0b192c]">
              Sélection avant envoi ({pendingItems.length})
            </p>
            {vehicleId ? (
              <Button
                type="button"
                size="sm"
                variant="default"
                disabled={isUploadingAll || readyToUploadCount === 0}
                onClick={() => void handleUploadAllPending(vehicleId)}
                className="gap-1.5"
              >
                {isUploadingAll ? (
                  <>
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    Envoi en cours…
                  </>
                ) : (
                  <>
                    <UploadCloud className="h-3.5 w-3.5" />
                    Envoyer {readyToUploadCount > 0 ? `(${readyToUploadCount})` : ""}
                  </>
                )}
              </Button>
            ) : (
              <span className="text-[11px] text-[#1d4ed8]">
                Les photos seront envoyées automatiquement à la création du véhicule.
              </span>
            )}
          </div>

          <div className="grid gap-2.5 sm:grid-cols-2">
            {pendingItems.map((item, idx) => {
              const previewSrc = item.optimized?.previewUrl || item.rawPreviewUrl;
              const isProcessing = item.status === "queued" || item.status === "optimizing";
              const isUploading = item.status === "uploading";
              const isError = item.status === "error";

              return (
                <div
                  key={item.id}
                  className={cn(
                    "flex gap-2.5 rounded-lg border bg-white p-2.5 shadow-xs",
                    item.isPrimary ? "border-[#1d4ed8]" : "border-slate-200",
                    isError && "border-red-300 bg-red-50/40"
                  )}
                >
                  <button
                    type="button"
                    onClick={() => openLightbox(savedImages.length + idx)}
                    className="relative h-20 w-24 shrink-0 overflow-hidden rounded-md bg-slate-100 cursor-pointer"
                  >
                    <img
                      src={previewSrc}
                      alt={item.sourceFile.name}
                      className="h-full w-full object-cover"
                    />
                    {item.isPrimary && (
                      <span className="absolute left-1 top-1 flex items-center gap-0.5 rounded bg-[#1d4ed8] px-1 py-0.5 text-[9px] font-semibold text-white">
                        <Star className="h-2.5 w-2.5 fill-current" />
                        1re
                      </span>
                    )}
                    {(isProcessing || isUploading) && (
                      <div className="absolute inset-0 flex items-center justify-center bg-black/45">
                        <Loader2 className="h-5 w-5 animate-spin text-white" />
                      </div>
                    )}
                  </button>

                  <div className="flex min-w-0 flex-1 flex-col gap-1">
                    <div className="flex items-start justify-between gap-1">
                      <p className="truncate text-xs font-medium text-[#0b192c]">
                        {item.sourceFile.name}
                      </p>
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon-sm"
                        className="h-6 w-6 shrink-0"
                        title="Retirer"
                        onClick={() => handleRemovePending(item.id)}
                      >
                        <Trash2 className="h-3.5 w-3.5 text-red-500" />
                      </Button>
                    </div>

                    {/* Détails d'optimisation */}
                    {item.optimized ? (
                      <div className="space-y-0.5 text-[10px] leading-tight text-slate-600">
                        <div className="flex flex-wrap items-center gap-1">
                          <span className="rounded bg-slate-100 px-1.5 py-0.5 font-medium text-slate-700">
                            {item.optimized.originalFormatLabel} → WebP
                          </span>
                          {item.optimized.convertedFromHeic && (
                            <span className="rounded bg-indigo-50 px-1.5 py-0.5 font-medium text-indigo-700">
                              HEIC converti
                            </span>
                          )}
                          <span className="rounded bg-emerald-50 px-1.5 py-0.5 font-semibold text-emerald-700">
                            -{item.optimized.savedPercent.toFixed(1)}%
                          </span>
                        </div>
                        <p className="tabular-nums">
                          Original : <strong>{formatBytesCompact(item.optimized.originalSize)}</strong>{" "}
                          · Optimisé :{" "}
                          <strong className="text-emerald-700">
                            {formatBytesCompact(item.optimized.optimizedSize)}
                          </strong>
                          {item.optimized.width > 0 && (
                            <span className="text-slate-400">
                              {" "}
                              · {item.optimized.width}×{item.optimized.height}
                            </span>
                          )}
                        </p>
                      </div>
                    ) : isProcessing ? (
                      <div className="space-y-1">
                        <p className="text-[10px] font-medium text-[#1d4ed8]">
                          {item.stage ? STAGE_LABELS[item.stage] : "En attente…"}{" "}
                          {item.optimizationProgress > 0 && `${item.optimizationProgress}%`}
                        </p>
                        <Progress value={item.optimizationProgress} className="h-1.5" />
                      </div>
                    ) : null}

                    {/* Progression upload */}
                    {isUploading && (
                      <div className="space-y-1">
                        <p className="text-[10px] font-medium text-[#1d4ed8] tabular-nums">
                          Envoi WebP… {item.uploadProgress}%
                        </p>
                        <Progress value={item.uploadProgress} className="h-1.5" />
                      </div>
                    )}

                    {/* Message d'erreur + bouton réessayer */}
                    {isError && (
                      <div className="flex flex-wrap items-center gap-1.5 text-[10px] text-red-700">
                        <AlertCircle className="h-3.5 w-3.5 shrink-0" />
                        <span className="flex-1 leading-tight">{item.error}</span>
                      </div>
                    )}

                    {/* Actions rapides par photo en attente */}
                    <div className="mt-auto flex flex-wrap items-center gap-1 pt-0.5">
                      {!isUploading && !isProcessing && (
                        <>
                          {!item.isPrimary && (
                            <button
                              type="button"
                              onClick={() => handleSetPendingPrimary(item.id)}
                              className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[10px] font-medium text-slate-600 hover:bg-slate-100 cursor-pointer"
                            >
                              <Star className="h-3 w-3" />
                              Principale
                            </button>
                          )}
                          {idx > 0 && (
                            <button
                              type="button"
                              onClick={() => handleMovePending(idx, -1)}
                              title="Déplacer avant"
                              className="rounded p-0.5 text-slate-500 hover:bg-slate-100 cursor-pointer"
                            >
                              <ArrowLeft className="h-3 w-3" />
                            </button>
                          )}
                          {idx < pendingItems.length - 1 && (
                            <button
                              type="button"
                              onClick={() => handleMovePending(idx, 1)}
                              title="Déplacer après"
                              className="rounded p-0.5 text-slate-500 hover:bg-slate-100 cursor-pointer"
                            >
                              <ArrowRight className="h-3 w-3" />
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => {
                              replaceTargetPendingIdRef.current = item.id;
                              replacePendingInputRef.current?.click();
                            }}
                            className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[10px] font-medium text-slate-600 hover:bg-slate-100 cursor-pointer"
                          >
                            <RefreshCw className="h-3 w-3" />
                            Remplacer
                          </button>
                          {isError && (
                            <button
                              type="button"
                              onClick={() => void handleRetryPending(item)}
                              className="inline-flex items-center gap-1 rounded bg-red-600 px-2 py-0.5 text-[10px] font-medium text-white hover:bg-red-700 cursor-pointer"
                            >
                              <RotateCw className="h-3 w-3" />
                              Réessayer
                            </button>
                          )}
                        </>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Galerie persistée avec glisser-déposer (@dnd-kit) + flèches tactiles */}
      {savedImages.length > 0 && (
        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <p className="text-xs font-semibold text-[#0b192c]">
              Galerie enregistrée ({savedImages.length})
            </p>
            {canManage && savedImages.length > 1 && (
              <p className="text-[10px] text-slate-500">
                Glissez les photos ou utilisez les flèches pour réordonner
              </p>
            )}
          </div>

          <DndContext
            sensors={sensors}
            collisionDetection={closestCenter}
            onDragEnd={handleDragEnd}
          >
            <SortableContext
              items={savedImages.map((img) => img.id)}
              strategy={rectSortingStrategy}
            >
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {savedImages.map((image, idx) => (
                  <SortableSavedCard
                    key={image.id}
                    image={image}
                    index={idx}
                    total={savedImages.length}
                    canManage={canManage}
                    isReplacing={replacingId === image.id}
                    replaceProgress={replaceProgress}
                    onSetPrimary={() => void handleSetSavedPrimary(image.id)}
                    onMoveLeft={() => handleMoveSaved(idx, -1)}
                    onMoveRight={() => handleMoveSaved(idx, 1)}
                    onReplace={() => {
                      replaceTargetSavedIdRef.current = image.id;
                      replaceSavedInputRef.current?.click();
                    }}
                    onDelete={() => void handleDeleteSaved(image.id)}
                    onPreview={() => openLightbox(idx)}
                  />
                ))}
              </div>
            </SortableContext>
          </DndContext>
        </div>
      )}

      {savedImages.length === 0 && pendingItems.length === 0 && (
        <p className="rounded-lg border border-dashed border-slate-200 py-4 text-center text-xs text-slate-400">
          Aucune photo enregistrée pour ce véhicule.
        </p>
      )}

      <VehicleImageLightbox
        images={lightboxItems}
        initialIndex={lightboxIndex}
        open={lightboxOpen}
        onOpenChange={setLightboxOpen}
        title={vehicleLabel || "Galerie véhicule"}
      />
    </div>
  );
});
