"use client";

import {
  forwardRef,
  useCallback,
  useEffect,
  useImperativeHandle,
  useRef,
  useState,
} from "react";
import {
  AlertCircle,
  Copy,
  Download,
  ExternalLink,
  FileText,
  Loader2,
  MessageCircle,
  RefreshCw,
  Trash2,
  UploadCloud,
} from "lucide-react";
import { toast } from "sonner";
import {
  deleteVehicleSpecSheetAction,
  registerVehicleSpecSheetAction,
  type VehicleSpecSheetMeta,
} from "@/actions/vehicle-spec-sheet";
import { formatBytesCompact } from "@/lib/images/format-detection";
import {
  MAX_SPEC_SHEET_BYTES,
  generateVehicleSpecSheetPath,
  isValidPdfFile,
  sanitizePdfOriginalFilename,
} from "@/lib/vehicles/spec-sheet";
import {
  removeSpecSheetBestEffort,
  uploadVehicleSpecSheetToStorage,
} from "@/lib/vehicles/spec-sheet-upload";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";

export interface VehicleSpecSheetUploaderHandle {
  /** Téléverse le PDF en attente après la création d'un nouveau véhicule. */
  uploadPendingForVehicle: (targetVehicleId: string) => Promise<boolean>;
  hasPending: () => boolean;
  isBusy: () => boolean;
}

interface VehicleSpecSheetUploaderProps {
  dealershipId: string;
  vehicleId: string | null;
  vehicleLabel?: string;
  initialMeta?: {
    spec_sheet_path?: string | null;
    spec_sheet_filename?: string | null;
    spec_sheet_size?: number | null;
    spec_sheet_updated_at?: string | null;
    spec_sheet_share_token?: string | null;
  } | null;
  canManage: boolean;
  onChange?: (meta: VehicleSpecSheetMeta | null) => void;
  onBusyChange?: (busy: boolean) => void;
  className?: string;
}

export const VehicleSpecSheetUploader = forwardRef<
  VehicleSpecSheetUploaderHandle,
  VehicleSpecSheetUploaderProps
>(function VehicleSpecSheetUploader(
  {
    dealershipId,
    vehicleId,
    vehicleLabel,
    initialMeta,
    canManage,
    onChange,
    onBusyChange,
    className,
  },
  ref
) {
  const [savedMeta, setSavedMeta] = useState<VehicleSpecSheetMeta | null>(
    initialMeta?.spec_sheet_path
      ? {
          spec_sheet_path: initialMeta.spec_sheet_path,
          spec_sheet_filename: initialMeta.spec_sheet_filename || "fiche-technique.pdf",
          spec_sheet_size: initialMeta.spec_sheet_size ?? 0,
          spec_sheet_updated_at: initialMeta.spec_sheet_updated_at ?? "",
          spec_sheet_share_token: initialMeta.spec_sheet_share_token ?? null,
        }
      : null
  );
  const [pendingFile, setPendingFile] = useState<File | null>(null);
  const [uploading, setUploading] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [progress, setProgress] = useState(0);
  const [error, setError] = useState<string | null>(null);

  const inputRef = useRef<HTMLInputElement>(null);
  const pendingRef = useRef<File | null>(null);
  const busyRef = useRef(false);

  pendingRef.current = pendingFile;
  const isBusy = uploading || deleting;
  busyRef.current = isBusy;

  useEffect(() => {
    setSavedMeta(
      initialMeta?.spec_sheet_path
        ? {
            spec_sheet_path: initialMeta.spec_sheet_path,
            spec_sheet_filename: initialMeta.spec_sheet_filename || "fiche-technique.pdf",
            spec_sheet_size: initialMeta.spec_sheet_size ?? 0,
            spec_sheet_updated_at: initialMeta.spec_sheet_updated_at ?? "",
            spec_sheet_share_token: initialMeta.spec_sheet_share_token ?? null,
          }
        : null
    );
    setPendingFile(null);
    setError(null);
    setProgress(0);
  }, [
    vehicleId,
    initialMeta?.spec_sheet_path,
    initialMeta?.spec_sheet_filename,
    initialMeta?.spec_sheet_size,
    initialMeta?.spec_sheet_updated_at,
    initialMeta?.spec_sheet_share_token,
  ]);

  useEffect(() => {
    onBusyChange?.(isBusy);
  }, [isBusy, onBusyChange]);

  const uploadPdf = useCallback(
    async (file: File, targetVehicleId: string): Promise<boolean> => {
      setUploading(true);
      setProgress(5);
      setError(null);
      let storagePath: string | null = null;

      try {
        storagePath = generateVehicleSpecSheetPath({
          dealershipId,
          vehicleId: targetVehicleId,
        });

        await uploadVehicleSpecSheetToStorage({
          storagePath,
          file,
          onProgress: (pct) => setProgress(Math.min(92, pct)),
        });

        const res = await registerVehicleSpecSheetAction({
          vehicle_id: targetVehicleId,
          storage_path: storagePath,
          original_filename: sanitizePdfOriginalFilename(file.name),
          file_size: file.size,
        });

        if (!res.success || !res.data) {
          await removeSpecSheetBestEffort(storagePath);
          throw new Error(res.error ?? "Impossible d'enregistrer la fiche technique.");
        }

        setProgress(100);
        setSavedMeta(res.data);
        setPendingFile(null);
        onChange?.(res.data);
        toast.success("Fiche technique PDF enregistrée.");
        return true;
      } catch (err) {
        const message =
          err instanceof Error ? err.message : "Échec de l'envoi de la fiche technique PDF.";
        setError(message);
        toast.error(message);
        return false;
      } finally {
        setUploading(false);
        setProgress(0);
      }
    },
    [dealershipId, onChange]
  );

  useImperativeHandle(
    ref,
    () => ({
      uploadPendingForVehicle: async (targetVehicleId: string) => {
        if (!pendingRef.current) return true;
        return await uploadPdf(pendingRef.current, targetVehicleId);
      },
      hasPending: () => Boolean(pendingRef.current),
      isBusy: () => busyRef.current,
    }),
    [uploadPdf]
  );

  const handleFileSelected = async (file: File | null) => {
    if (!file) return;
    setError(null);

    if (file.size === 0) {
      setError("Le fichier sélectionné est vide.");
      return;
    }

    if (file.size > MAX_SPEC_SHEET_BYTES) {
      setError(
        `Fichier trop volumineux (${formatBytesCompact(file.size)}). Taille maximale : ${formatBytesCompact(MAX_SPEC_SHEET_BYTES)}.`
      );
      return;
    }

    const validPdf = await isValidPdfFile(file);
    if (!validPdf) {
      setError("Fichier invalide. Seuls les véritables documents PDF (.pdf) sont autorisés.");
      return;
    }

    if (vehicleId) {
      await uploadPdf(file, vehicleId);
    } else {
      setPendingFile(file);
    }
  };

  const handleDelete = async () => {
    if (!vehicleId || !savedMeta) return;
    setDeleting(true);
    setError(null);
    try {
      const res = await deleteVehicleSpecSheetAction(vehicleId);
      if (!res.success) {
        setError(res.error ?? "Impossible de supprimer la fiche technique.");
        toast.error(res.error ?? "Suppression impossible.");
        return;
      }
      setSavedMeta(null);
      onChange?.(null);
      toast.success("Fiche technique supprimée.");
    } finally {
      setDeleting(false);
    }
  };

  const shareUrl =
    typeof window !== "undefined" && savedMeta?.spec_sheet_share_token
      ? `${window.location.origin}/fiche-technique/${savedMeta.spec_sheet_share_token}`
      : savedMeta?.spec_sheet_share_token
        ? `/fiche-technique/${savedMeta.spec_sheet_share_token}`
        : null;

  const handleCopyShareLink = async () => {
    if (!shareUrl) return;
    try {
      await navigator.clipboard.writeText(shareUrl);
      toast.success("Lien client copié dans le presse-papiers !");
    } catch {
      toast.error("Impossible de copier automatiquement. Ouvrez le lien pour le partager.");
    }
  };

  const whatsappShareHref = shareUrl
    ? `https://wa.me/?text=${encodeURIComponent(
        `Bonjour, voici la fiche technique${vehicleLabel ? ` de la ${vehicleLabel}` : ""} : ${shareUrl}`
      )}`
    : null;

  return (
    <div className={cn("space-y-2.5", className)}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <p className="text-sm font-semibold text-[#0b192c]">Fiche technique (PDF)</p>
          <p className="text-[11px] text-slate-500">
            Brochure ou fiche constructeur au format PDF · Max {formatBytesCompact(MAX_SPEC_SHEET_BYTES)}.
          </p>
        </div>
      </div>

      <input
        ref={inputRef}
        type="file"
        accept="application/pdf,.pdf"
        className="hidden"
        onChange={(e) => {
          void handleFileSelected(e.target.files?.[0] ?? null);
          e.target.value = "";
        }}
      />

      {uploading && (
        <div className="space-y-1.5 rounded-lg border border-blue-200 bg-blue-50/60 p-3">
          <div className="flex items-center gap-2 text-xs font-medium text-[#1d4ed8]">
            <Loader2 className="h-4 w-4 animate-spin" />
            <span>Envoi de la fiche technique PDF… {progress}%</span>
          </div>
          <Progress value={progress} className="h-1.5" />
        </div>
      )}

      {!uploading && pendingFile && (
        <div className="flex items-center justify-between gap-3 rounded-lg border border-blue-200 bg-blue-50/40 p-3">
          <div className="flex min-w-0 items-center gap-2.5">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-red-50 text-red-600 border border-red-200">
              <FileText className="h-4 w-4" />
            </div>
            <div className="min-w-0">
              <p className="truncate text-xs font-medium text-[#0b192c]">{pendingFile.name}</p>
              <p className="text-[10px] text-slate-500">
                {formatBytesCompact(pendingFile.size)} · Sera envoyée à la création du véhicule
              </p>
            </div>
          </div>
          <div className="flex shrink-0 items-center gap-1">
            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              title="Remplacer"
              onClick={() => inputRef.current?.click()}
            >
              <RefreshCw className="h-3.5 w-3.5 text-slate-600" />
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              title="Retirer"
              onClick={() => {
                setPendingFile(null);
                setError(null);
              }}
            >
              <Trash2 className="h-3.5 w-3.5 text-red-500" />
            </Button>
          </div>
        </div>
      )}

      {!uploading && !pendingFile && savedMeta && vehicleId && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-slate-200 bg-slate-50/80 p-3">
          <div className="flex min-w-0 items-center gap-2.5">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-red-50 text-red-600 border border-red-200">
              <FileText className="h-4 w-4" />
            </div>
            <div className="min-w-0">
              <p className="truncate text-xs font-medium text-[#0b192c]">
                {savedMeta.spec_sheet_filename}
              </p>
              <p className="text-[10px] text-slate-500">
                PDF · {savedMeta.spec_sheet_size > 0 ? formatBytesCompact(savedMeta.spec_sheet_size) : "Document attaché"}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1">
            {shareUrl && (
              <>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="h-8 gap-1.5 text-xs"
                  onClick={() => void handleCopyShareLink()}
                >
                  <Copy className="h-3.5 w-3.5 text-[#1d4ed8]" />
                  Copier lien client
                </Button>
                {whatsappShareHref && (
                  <Button
                    asChild
                    type="button"
                    variant="whatsapp"
                    size="sm"
                    className="h-8 gap-1.5 text-xs"
                  >
                    <a href={whatsappShareHref} target="_blank" rel="noopener noreferrer">
                      <MessageCircle className="h-3.5 w-3.5" />
                      WhatsApp
                    </a>
                  </Button>
                )}
              </>
            )}
            <Button asChild type="button" variant="outline" size="sm" className="h-8 text-xs">
              <a
                href={shareUrl || `/api/vehicles/${vehicleId}/spec-sheet`}
                target="_blank"
                rel="noopener noreferrer"
              >
                <ExternalLink className="h-3.5 w-3.5" />
                Ouvrir
              </a>
            </Button>
            <Button asChild type="button" variant="ghost" size="icon-sm" title="Télécharger">
              <a href={`/api/vehicles/${vehicleId}/spec-sheet?download=1`}>
                <Download className="h-3.5 w-3.5 text-slate-600" />
              </a>
            </Button>
            {canManage && (
              <>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-sm"
                  title="Remplacer le PDF"
                  disabled={deleting}
                  onClick={() => inputRef.current?.click()}
                >
                  <RefreshCw className="h-3.5 w-3.5 text-slate-600" />
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-sm"
                  title="Supprimer la fiche technique"
                  disabled={deleting}
                  onClick={() => void handleDelete()}
                >
                  {deleting ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin text-slate-400" />
                  ) : (
                    <Trash2 className="h-3.5 w-3.5 text-red-500" />
                  )}
                </Button>
              </>
            )}
          </div>
        </div>
      )}

      {!uploading && !pendingFile && !savedMeta && canManage && (
        <Button
          type="button"
          variant="outline"
          onClick={() => inputRef.current?.click()}
          className="h-11 w-full justify-center gap-2 border-dashed border-slate-300 bg-slate-50/70 text-xs font-medium text-slate-700 hover:bg-slate-100"
        >
          <UploadCloud className="h-4 w-4 text-[#1d4ed8]" />
          Ajouter une fiche technique (.pdf)
        </Button>
      )}

      {error && (
        <div className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50/70 px-3 py-2 text-[11px] text-red-700">
          <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
          <span>{error}</span>
        </div>
      )}
    </div>
  );
});
