"use client";

import { useEffect, useState } from "react";
import { ChevronLeft, ChevronRight, Download, Star } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { computeCompressionStats, formatBytesCompact } from "@/lib/images/format-detection";

export interface LightboxImageItem {
  id: string;
  url: string;
  alt: string;
  originalFilename?: string;
  originalSize?: number | null;
  optimizedSize?: number | null;
  width?: number | null;
  height?: number | null;
  isPrimary?: boolean;
  downloadHref?: string;
}

export function VehicleImageLightbox({
  images,
  initialIndex = 0,
  open,
  onOpenChange,
  title = "Galerie véhicule",
}: {
  images: LightboxImageItem[];
  initialIndex?: number;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title?: string;
}) {
  const [index, setIndex] = useState(initialIndex);

  useEffect(() => {
    if (open) {
      setIndex(Math.min(Math.max(0, initialIndex), Math.max(0, images.length - 1)));
    }
  }, [open, initialIndex, images.length]);

  useEffect(() => {
    if (!open || images.length <= 1) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "ArrowLeft") {
        setIndex((i) => (i - 1 + images.length) % images.length);
      } else if (e.key === "ArrowRight") {
        setIndex((i) => (i + 1) % images.length);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, images.length]);

  const current = images[index];
  if (!current) return null;

  const stats =
    current.originalSize && current.optimizedSize
      ? computeCompressionStats(current.originalSize, current.optimizedSize)
      : null;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-4xl p-4 sm:p-6">
        <DialogHeader className="pr-8">
          <div className="flex flex-wrap items-center gap-2">
            <DialogTitle className="text-base sm:text-lg">{title}</DialogTitle>
            {current.isPrimary && (
              <Badge variant="default" className="gap-1 bg-[#1d4ed8] text-white">
                <Star className="h-3 w-3 fill-current" />
                Principale
              </Badge>
            )}
            <span className="text-xs text-slate-500">
              {index + 1} / {images.length}
            </span>
          </div>
          <DialogDescription className="truncate text-xs">
            {current.originalFilename || current.alt}
            {current.width && current.height ? ` · ${current.width} × ${current.height} px` : ""}
          </DialogDescription>
        </DialogHeader>

        <div className="relative flex items-center justify-center overflow-hidden rounded-xl bg-slate-950 min-h-[260px] max-h-[65vh]">
          {/* Affichage sans recadrage pour préserver l'intégralité du véhicule */}
          <img
            src={current.url}
            alt={current.alt}
            className="max-h-[65vh] w-full object-contain select-none"
          />

          {images.length > 1 && (
            <>
              <Button
                type="button"
                variant="secondary"
                size="icon"
                aria-label="Photo précédente"
                onClick={() => setIndex((i) => (i - 1 + images.length) % images.length)}
                className="absolute left-2 top-1/2 -translate-y-1/2 h-10 w-10 rounded-full bg-white/90 text-[#0b192c] shadow-md hover:bg-white"
              >
                <ChevronLeft className="h-5 w-5" />
              </Button>
              <Button
                type="button"
                variant="secondary"
                size="icon"
                aria-label="Photo suivante"
                onClick={() => setIndex((i) => (i + 1) % images.length)}
                className="absolute right-2 top-1/2 -translate-y-1/2 h-10 w-10 rounded-full bg-white/90 text-[#0b192c] shadow-md hover:bg-white"
              >
                <ChevronRight className="h-5 w-5" />
              </Button>
            </>
          )}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600">
          {stats ? (
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
              <span>
                Original : <strong className="text-[#0b192c]">{formatBytesCompact(stats.originalSize)}</strong>
              </span>
              <span>
                Optimisée (WebP) :{" "}
                <strong className="text-[#0b192c]">{formatBytesCompact(stats.optimizedSize)}</strong>
              </span>
              <span className="rounded-full bg-emerald-50 px-2 py-0.5 font-medium text-emerald-700 border border-emerald-200">
                Économie : {stats.savedPercent.toFixed(1)}%
              </span>
            </div>
          ) : (
            <span className="text-slate-400">Aperçu plein format</span>
          )}

          {current.downloadHref && (
            <Button asChild variant="outline" size="sm">
              <a href={current.downloadHref} target="_blank" rel="noopener noreferrer">
                <Download className="h-3.5 w-3.5" />
                Ouvrir
              </a>
            </Button>
          )}
        </div>

        {images.length > 1 && (
          <div className="flex gap-2 overflow-x-auto pb-1">
            {images.map((img, i) => (
              <button
                key={img.id}
                type="button"
                onClick={() => setIndex(i)}
                className={`relative h-14 w-20 shrink-0 overflow-hidden rounded-lg border-2 transition-all cursor-pointer ${
                  i === index
                    ? "border-[#1d4ed8] ring-2 ring-[#1d4ed8]/20"
                    : "border-transparent opacity-70 hover:opacity-100"
                }`}
              >
                <img
                  src={img.url}
                  alt={img.alt}
                  loading="lazy"
                  className="h-full w-full object-cover"
                />
              </button>
            ))}
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
