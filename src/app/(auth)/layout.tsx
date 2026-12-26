import Link from "next/link";
import { CarFront, ShieldCheck, BarChart3, Users } from "lucide-react";

export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="grid min-h-screen lg:grid-cols-12">
      {/* Panneau de marque Auto Hall (Desktop) */}
      <div className="relative hidden lg:col-span-5 lg:flex lg:flex-col lg:justify-between bg-[#0b192c] p-10 text-white overflow-hidden">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_20%_20%,rgba(29,78,216,0.32),transparent_50%),radial-gradient(circle_at_80%_90%,rgba(59,130,246,0.2),transparent_45%)]"
        />
        <div className="relative z-10 flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#1d4ed8] shadow-lg shadow-blue-900/40">
            <CarFront className="h-5 w-5 text-white" />
          </div>
          <div>
            <p className="text-lg font-bold tracking-tight leading-none">AUTO HALL</p>
            <p className="text-[11px] font-medium uppercase tracking-[0.2em] text-blue-300 mt-1">
              CRM Commercial
            </p>
          </div>
        </div>

        <div className="relative z-10 space-y-6">
          <h1 className="text-3xl font-semibold leading-tight tracking-tight">
            Pilotez tout votre cycle de vente automobile depuis une seule plateforme.
          </h1>
          <p className="text-sm leading-relaxed text-slate-300">
            Du premier contact client jusqu&apos;à la livraison du véhicule et le suivi
            après-vente : prospects, essais, devis PDF, commandes et reporting en temps réel.
          </p>

          <div className="grid gap-3 pt-2">
            {[
              {
                icon: Users,
                title: "Gestion CRM & Pipeline Kanban",
                desc: "Suivi complet des clients, relances et prévention des doublons.",
              },
              {
                icon: BarChart3,
                title: "KPI & Objectifs en temps réel",
                desc: "Données issues directement de votre base PostgreSQL sécurisée.",
              },
              {
                icon: ShieldCheck,
                title: "Sécurité & Isolation RLS",
                desc: "Accès contrôlé par concession, rôle et documents privés chiffrés.",
              },
            ].map((item) => (
              <div
                key={item.title}
                className="flex items-start gap-3 rounded-xl border border-white/10 bg-white/5 p-3.5"
              >
                <item.icon className="mt-0.5 h-4 w-4 shrink-0 text-blue-400" />
                <div>
                  <p className="text-sm font-medium text-white">{item.title}</p>
                  <p className="text-xs text-slate-300 mt-0.5">{item.desc}</p>
                </div>
              </div>
            ))}
          </div>
        </div>

        <div className="relative z-10 flex items-center justify-between text-xs text-slate-400">
          <span>Maroc · MAD (DH) · DD/MM/YYYY</span>
          <Link href="/dashboard" className="text-blue-300 hover:text-white transition-colors">
            Accès espace
          </Link>
        </div>
      </div>

      {/* Formulaire */}
      <div className="flex flex-col items-center justify-center bg-[#f4f6f9] p-6 sm:p-10 lg:col-span-7">
        <div className="w-full max-w-md">{children}</div>
      </div>
    </div>
  );
}
