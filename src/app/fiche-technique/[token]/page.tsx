import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { createClient as createSupabaseClient } from "@supabase/supabase-js";
import {
  CarFront,
  Download,
  ExternalLink,
  FileText,
  Fuel,
  Gauge,
  Mail,
  MapPin,
  MessageCircle,
  Phone,
  Settings2,
} from "lucide-react";
import { getSupabaseEnv, isSupabaseConfigured } from "@/lib/supabase/env";
import { FUEL_TYPE_LABELS, TRANSMISSION_LABELS } from "@/lib/constants";
import { buildWhatsAppLink, formatMAD } from "@/lib/domain/formatters";
import { formatBytesCompact } from "@/lib/images/format-detection";
import { VEHICLE_SPEC_SHEETS_BUCKET } from "@/lib/vehicles/spec-sheet";
import type { FuelType, TransmissionType } from "@/types/database";

export const dynamic = "force-dynamic";

interface PublicSpecSheetRow {
  id: string;
  brand: string;
  model: string;
  version: string;
  model_year: number;
  fuel_type: FuelType;
  transmission: TransmissionType;
  engine: string | null;
  horsepower: number | null;
  exterior_color: string | null;
  selling_price: number;
  availability: string;
  spec_sheet_path: string;
  spec_sheet_filename: string | null;
  spec_sheet_size: number | null;
  dealership_name: string;
  dealership_city: string;
  dealership_phone: string | null;
  dealership_email: string | null;
}

const UUID_REGEX = /^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$/;

async function loadPublicSpecSheet(token: string): Promise<PublicSpecSheetRow | null> {
  if (!UUID_REGEX.test(token) || !isSupabaseConfigured()) return null;

  const { url, anonKey } = getSupabaseEnv();
  const supabase = createSupabaseClient(url, anonKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const { data, error } = await supabase.rpc("get_public_vehicle_spec_sheet", {
    p_token: token,
  });

  if (error || !data) return null;
  const row = Array.isArray(data) ? data[0] : data;
  return (row as PublicSpecSheetRow) ?? null;
}

function getPublicPdfUrl(storagePath: string, downloadName?: string | null): string {
  const { url } = getSupabaseEnv();
  const encodedPath = storagePath
    .split("/")
    .map((segment) => encodeURIComponent(segment))
    .join("/");
  const base = `${url}/storage/v1/object/public/${VEHICLE_SPEC_SHEETS_BUCKET}/${encodedPath}`;
  if (downloadName) {
    return `${base}?download=${encodeURIComponent(downloadName)}`;
  }
  return base;
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ token: string }>;
}): Promise<Metadata> {
  const { token } = await params;
  const vehicle = await loadPublicSpecSheet(token);
  if (!vehicle) {
    return { title: "Fiche technique introuvable – Auto Hall" };
  }
  const title = `Fiche technique — ${vehicle.brand} ${vehicle.model} ${vehicle.version}`;
  return {
    title: `${title} | ${vehicle.dealership_name}`,
    description: `Consultez et téléchargez la fiche technique officielle (${vehicle.model_year}) proposée par ${vehicle.dealership_name} (${vehicle.dealership_city}).`,
  };
}

export default async function PublicSpecSheetPage({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  const { token } = await params;
  const vehicle = await loadPublicSpecSheet(token);

  if (!vehicle) {
    notFound();
  }

  const pdfViewUrl = getPublicPdfUrl(vehicle.spec_sheet_path);
  const pdfDownloadUrl = getPublicPdfUrl(
    vehicle.spec_sheet_path,
    vehicle.spec_sheet_filename || `${vehicle.brand}-${vehicle.model}.pdf`
  );
  const whatsappUrl = vehicle.dealership_phone
    ? buildWhatsAppLink(
        vehicle.dealership_phone,
        `Bonjour, je souhaite plus d'informations concernant la ${vehicle.brand} ${vehicle.model} ${vehicle.version} (${vehicle.model_year}).`
      )
    : null;

  return (
    <div className="min-h-screen bg-[#f4f6f9] text-[#0b192c]">
      {/* En-tête Auto Hall */}
      <header className="border-b border-slate-200 bg-[#0b192c] text-white">
        <div className="mx-auto flex max-w-5xl items-center justify-between gap-4 px-4 py-4 sm:px-6">
          <div className="flex items-center gap-3 min-w-0">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#1d4ed8]">
              <CarFront className="h-5 w-5 text-white" />
            </div>
            <div className="min-w-0">
              <p className="truncate text-sm font-bold tracking-tight sm:text-base">
                {vehicle.dealership_name}
              </p>
              <p className="flex items-center gap-1 truncate text-xs text-slate-300">
                <MapPin className="h-3 w-3 shrink-0" />
                {vehicle.dealership_city}
              </p>
            </div>
          </div>

          <a
            href={pdfDownloadUrl}
            className="inline-flex shrink-0 items-center gap-2 rounded-lg bg-[#1d4ed8] px-3.5 py-2 text-xs font-semibold text-white shadow-sm transition-colors hover:bg-[#1e40af] sm:text-sm"
          >
            <Download className="h-4 w-4" />
            <span className="hidden sm:inline">Télécharger PDF</span>
            <span className="sm:hidden">PDF</span>
          </a>
        </div>
      </header>

      <main className="mx-auto max-w-5xl space-y-5 px-4 py-6 sm:px-6">
        {/* Carte synthèse véhicule */}
        <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs sm:p-6">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
            <div className="space-y-1">
              <p className="text-xs font-semibold uppercase tracking-wider text-[#1d4ed8]">
                {vehicle.brand} · {vehicle.model_year}
              </p>
              <h1 className="text-2xl font-bold tracking-tight text-[#0b192c] sm:text-3xl">
                {vehicle.model}
              </h1>
              <p className="text-sm text-slate-600">{vehicle.version}</p>
            </div>

            {vehicle.selling_price > 0 && (
              <div className="rounded-xl bg-slate-50 px-4 py-3 text-left sm:text-right border border-slate-100">
                <p className="text-[11px] uppercase tracking-wide text-slate-500">
                  Tarif indicatif
                </p>
                <p className="text-xl font-bold text-[#0b192c] tabular-nums sm:text-2xl">
                  {formatMAD(vehicle.selling_price)}
                </p>
              </div>
            )}
          </div>

          <div className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-4">
            <div className="rounded-xl border border-slate-100 bg-slate-50 p-3">
              <p className="flex items-center gap-1.5 text-[11px] text-slate-500">
                <Fuel className="h-3.5 w-3.5 text-[#1d4ed8]" />
                Motorisation
              </p>
              <p className="mt-1 text-sm font-semibold text-[#0b192c]">
                {FUEL_TYPE_LABELS[vehicle.fuel_type] ?? vehicle.fuel_type}
              </p>
            </div>
            <div className="rounded-xl border border-slate-100 bg-slate-50 p-3">
              <p className="flex items-center gap-1.5 text-[11px] text-slate-500">
                <Settings2 className="h-3.5 w-3.5 text-[#1d4ed8]" />
                Boîte
              </p>
              <p className="mt-1 text-sm font-semibold text-[#0b192c]">
                {TRANSMISSION_LABELS[vehicle.transmission] ?? vehicle.transmission}
              </p>
            </div>
            <div className="rounded-xl border border-slate-100 bg-slate-50 p-3">
              <p className="flex items-center gap-1.5 text-[11px] text-slate-500">
                <Gauge className="h-3.5 w-3.5 text-[#1d4ed8]" />
                Puissance
              </p>
              <p className="mt-1 text-sm font-semibold text-[#0b192c]">
                {vehicle.horsepower ? `${vehicle.horsepower} ch` : vehicle.engine || "—"}
              </p>
            </div>
            <div className="rounded-xl border border-slate-100 bg-slate-50 p-3">
              <p className="flex items-center gap-1.5 text-[11px] text-slate-500">
                <FileText className="h-3.5 w-3.5 text-red-600" />
                Document
              </p>
              <p className="mt-1 truncate text-sm font-semibold text-[#0b192c]">
                PDF{vehicle.spec_sheet_size ? ` · ${formatBytesCompact(vehicle.spec_sheet_size)}` : ""}
              </p>
            </div>
          </div>

          <div className="mt-5 flex flex-wrap items-center gap-2.5">
            <a
              href={pdfViewUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-2 rounded-lg bg-[#0b192c] px-4 py-2.5 text-sm font-medium text-white shadow-sm transition-colors hover:bg-[#132845]"
            >
              <ExternalLink className="h-4 w-4" />
              Ouvrir le PDF en plein écran
            </a>
            <a
              href={pdfDownloadUrl}
              className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-4 py-2.5 text-sm font-medium text-[#0b192c] shadow-xs transition-colors hover:bg-slate-50"
            >
              <Download className="h-4 w-4 text-[#1d4ed8]" />
              Télécharger la fiche
            </a>
          </div>
        </section>

        {/* Visualiseur PDF intégré */}
        <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xs">
          <div className="flex items-center justify-between border-b border-slate-200 bg-slate-50 px-4 py-3">
            <div className="flex min-w-0 items-center gap-2">
              <FileText className="h-4 w-4 shrink-0 text-red-600" />
              <p className="truncate text-xs font-semibold text-[#0b192c] sm:text-sm">
                {vehicle.spec_sheet_filename || "Fiche technique.pdf"}
              </p>
            </div>
            <a
              href={pdfViewUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="shrink-0 text-xs font-medium text-[#1d4ed8] hover:underline"
            >
              Agrandir
            </a>
          </div>
          <div className="h-[65vh] min-h-[420px] w-full bg-slate-100">
            <iframe
              src={`${pdfViewUrl}#toolbar=1&navpanes=0`}
              title={`Fiche technique ${vehicle.brand} ${vehicle.model}`}
              className="h-full w-full border-0"
            />
          </div>
        </section>

        {/* Contact concession */}
        {(vehicle.dealership_phone || vehicle.dealership_email) && (
          <section className="flex flex-col items-start justify-between gap-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-xs sm:flex-row sm:items-center">
            <div>
              <h2 className="text-base font-semibold text-[#0b192c]">
                Intéressé par ce véhicule ?
              </h2>
              <p className="text-xs text-slate-500">
                Contactez {vehicle.dealership_name} pour réserver un essai ou recevoir un devis.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {whatsappUrl && (
                <a
                  href={whatsappUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-2 rounded-lg bg-emerald-600 px-4 py-2 text-xs font-semibold text-white shadow-sm transition-colors hover:bg-emerald-700 sm:text-sm"
                >
                  <MessageCircle className="h-4 w-4" />
                  WhatsApp
                </a>
              )}
              {vehicle.dealership_phone && (
                <a
                  href={`tel:${vehicle.dealership_phone}`}
                  className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-[#0b192c] transition-colors hover:bg-slate-50 sm:text-sm"
                >
                  <Phone className="h-4 w-4 text-[#1d4ed8]" />
                  Appeler
                </a>
              )}
              {vehicle.dealership_email && (
                <a
                  href={`mailto:${vehicle.dealership_email}?subject=${encodeURIComponent(
                    `Demande d'information — ${vehicle.brand} ${vehicle.model}`
                  )}`}
                  className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-[#0b192c] transition-colors hover:bg-slate-50 sm:text-sm"
                >
                  <Mail className="h-4 w-4 text-[#1d4ed8]" />
                  E-mail
                </a>
              )}
            </div>
          </section>
        )}
      </main>
    </div>
  );
}
