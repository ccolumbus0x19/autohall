import type { Metadata } from "next";
import { Toaster } from "sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import "./globals.css";

export const metadata: Metadata = {
  title: "Auto Hall CRM – Pilotage Commercial Automobile",
  description:
    "Application CRM automobile professionnelle pour les concessions Auto Hall au Maroc : clients, prospects, essais, devis, commandes, livraisons et reporting.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="fr">
      <body className="min-h-screen bg-[#f4f6f9] font-sans text-[#0b192c]">
        <TooltipProvider delayDuration={200}>
          {children}
          <Toaster
            position="top-right"
            richColors
            closeButton
          />
        </TooltipProvider>
      </body>
    </html>
  );
}
