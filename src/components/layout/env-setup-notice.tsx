import Link from "next/link";
import { Database, ShieldAlert, Terminal } from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";

export function EnvSetupNotice({
  mode,
  userEmail,
}: {
  mode: "unconfigured" | "unassigned";
  userEmail?: string;
}) {
  if (mode === "unassigned") {
    return (
      <Card className="mx-auto max-w-2xl border-amber-200 bg-amber-50/40">
        <CardHeader>
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-amber-100 text-amber-700">
              <ShieldAlert className="h-5 w-5" />
            </div>
            <div>
              <CardTitle className="text-lg">Compte en attente d&apos;affectation</CardTitle>
              <CardDescription>
                Connecté en tant que <strong>{userEmail}</strong>
              </CardDescription>
            </div>
          </div>
        </CardHeader>
        <CardContent className="space-y-4 text-sm text-slate-700">
          <p>
            Votre compte est bien authentifié, mais n&apos;est rattaché à aucune concession
            active. Pour protéger l&apos;isolation des données (RLS), l&apos;accès aux
            dossiers est restreint jusqu&apos;à validation par un administrateur.
          </p>
          <div className="rounded-lg bg-[#0b192c] p-4 text-xs text-slate-100 overflow-x-auto font-mono">
            <p className="text-blue-300 mb-2">-- Exécuter dans l&apos;éditeur SQL Supabase :</p>
            <p>
              INSERT INTO public.dealership_members (dealership_id, user_id, role, is_active)
            </p>
            <p>
              SELECT &apos;11111111-1111-1111-1111-111111111111&apos;, id, &apos;admin&apos;, true
            </p>
            <p>
              FROM public.profiles WHERE email = &apos;{userEmail ?? "admin@concession.ma"}&apos;
            </p>
            <p>ON CONFLICT (dealership_id, user_id) DO UPDATE SET role = &apos;admin&apos;;</p>
          </div>
        </CardContent>
      </Card>
    );
  }

  return (
    <Card className="mx-auto max-w-3xl border-blue-200 bg-white shadow-sm">
      <CardHeader>
        <div className="flex items-center gap-3">
          <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-[#0b192c] text-white">
            <Database className="h-5 w-5" />
          </div>
          <div>
            <CardTitle className="text-xl">Connexion Supabase requise</CardTitle>
            <CardDescription className="text-sm">
              Aucune donnée fictive n&apos;est affichée. Connectez votre base PostgreSQL
              Supabase pour activer tous les modules en temps réel.
            </CardDescription>
          </div>
        </div>
      </CardHeader>
      <CardContent className="space-y-4 text-sm text-slate-700">
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="rounded-lg border border-slate-200 bg-slate-50 p-3.5">
            <p className="font-semibold text-[#0b192c] flex items-center gap-2">
              <Terminal className="h-4 w-4 text-[#1d4ed8]" />
              1. Variables d&apos;environnement
            </p>
            <p className="mt-1 text-xs text-slate-600">
              Copiez <code>.env.example</code> vers <code>.env.local</code> puis renseignez{" "}
              <code>NEXT_PUBLIC_SUPABASE_URL</code> et <code>NEXT_PUBLIC_SUPABASE_ANON_KEY</code>.
            </p>
          </div>
          <div className="rounded-lg border border-slate-200 bg-slate-50 p-3.5">
            <p className="font-semibold text-[#0b192c]">2. Migrations SQL & RLS</p>
            <p className="mt-1 text-xs text-slate-600">
              Exécutez les 3 fichiers dans <code>supabase/migrations/</code> puis{" "}
              <code>supabase/seed.sql</code> dans l&apos;éditeur SQL de votre projet Supabase.
            </p>
          </div>
        </div>
        <div className="flex flex-wrap gap-2 pt-2">
          <Button asChild variant="navy" size="sm">
            <Link href="/login">Page de connexion</Link>
          </Button>
          <Button asChild variant="outline" size="sm">
            <Link href="/register">Créer un compte admin</Link>
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}
