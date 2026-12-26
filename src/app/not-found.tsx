import Link from "next/link";
import { Button } from "@/components/ui/button";

export default function NotFound() {
  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-[#f4f6f9] p-6 text-center">
      <p className="text-sm font-semibold uppercase tracking-widest text-[#1d4ed8]">404</p>
      <h1 className="mt-2 text-2xl font-bold text-[#0b192c]">Page introuvable</h1>
      <p className="mt-2 text-sm text-slate-500 max-w-sm">
        La ressource demandée n&apos;existe pas ou vous n&apos;avez pas les droits nécessaires.
      </p>
      <Button asChild variant="navy" className="mt-6">
        <Link href="/dashboard">Retour au tableau de bord</Link>
      </Button>
    </div>
  );
}
